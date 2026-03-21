import type { SyncConfig } from "@/lib/env";

import type { ArcGisFeature, ArcGisFeatureQueryResponse, SyncMode } from "./types";

type ArcGisTokenResponse = {
  token?: string;
  expires?: number;
  error?: {
    message?: string;
    details?: string[];
  };
};

type ArcGisServiceResponse = {
  currentVersion?: number;
  layers?: Array<{
    id?: number;
  }>;
  error?: {
    message?: string;
    details?: string[];
  };
};

type RequestAuth = {
  headers?: HeadersInit;
  queryParams?: Record<string, string>;
};

type CachedArcGisToken = {
  key: string;
  token: string;
  expiresAt: number;
};

const ARC_GIS_TOKEN_REFRESH_BUFFER_MS = 60_000;

let cachedArcGisToken: CachedArcGisToken | null = null;
const resolvedQueryUrlCache = new Map<string, string>();

function trimTrailingSlash(value: string): string {
  return value.replace(/\/$/, "");
}

function resolveQueryUrl(featureLayerUrl: string): string {
  const trimmed = trimTrailingSlash(featureLayerUrl);
  return trimmed.endsWith("/query") ? trimmed : `${trimmed}/query`;
}

function isLayerResourceUrl(featureLayerUrl: string): boolean {
  const trimmed = featureLayerUrl.replace(/\/$/, "");
  return /\/\d+$/.test(trimmed);
}

function isServiceRootUrl(featureLayerUrl: string): boolean {
  const trimmed = trimTrailingSlash(featureLayerUrl);
  return /\/(?:FeatureServer|MapServer)$/i.test(trimmed);
}

function buildUrlWithQueryParams(
  url: string,
  queryParams: Record<string, string> = {},
): string {
  const nextUrl = new URL(url);

  for (const [key, value] of Object.entries(queryParams)) {
    nextUrl.searchParams.set(key, value);
  }

  return nextUrl.toString();
}

function getServiceRootCacheKey(
  featureLayerUrl: string,
  queryParams: Record<string, string> = {},
): string {
  return `${trimTrailingSlash(featureLayerUrl)}|${JSON.stringify(queryParams)}`;
}

function isArcGisCredentialAuthConfigured(config: SyncConfig): boolean {
  return Boolean(config.sourceArcGisUsername && config.sourceArcGisPassword);
}

function formatArcGisTimestamp(date: Date): string {
  const iso = date.toISOString().replace("T", " ");
  return iso.slice(0, 19);
}

function buildWhereClause(
  config: SyncConfig,
  mode: SyncMode,
  checkpoint: Date | null,
): string {
  const clauses = [`(${config.sourceBaseWhere})`];

  if (mode === "incremental" && checkpoint) {
    clauses.push(
      `${config.sourceEditedAtField} >= TIMESTAMP '${formatArcGisTimestamp(
        checkpoint,
      )}'`,
    );
  }

  return clauses.join(" AND ");
}

function createAbortSignal(timeoutMs: number): AbortSignal {
  return AbortSignal.timeout(timeoutMs);
}

function resolveTokenCacheKey(config: SyncConfig): string {
  return [
    config.sourceArcGisTokenUrl,
    config.sourceArcGisUsername ?? "",
    config.sourceArcGisReferer,
  ].join("|");
}

async function requestArcGisToken(config: SyncConfig): Promise<CachedArcGisToken> {
  const username = config.sourceArcGisUsername;
  const password = config.sourceArcGisPassword;

  if (!username || !password) {
    throw new Error("ArcGIS username/password auth is not fully configured.");
  }

  const body = new URLSearchParams({
    f: "json",
    username,
    password,
    client: "referer",
    referer: config.sourceArcGisReferer,
    expiration: String(config.sourceArcGisTokenExpirationMinutes),
  });

  const response = await fetch(config.sourceArcGisTokenUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
    signal: createAbortSignal(config.sourceRequestTimeoutMs),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(
      `ArcGIS token request failed with ${response.status} ${response.statusText}.`,
    );
  }

  const tokenResponse = (await response.json()) as ArcGisTokenResponse;

  if (tokenResponse.error) {
    const details = tokenResponse.error.details?.join("; ");
    throw new Error(
      tokenResponse.error.message ?? details ?? "ArcGIS token request failed.",
    );
  }

  if (!tokenResponse.token || !tokenResponse.expires) {
    throw new Error("ArcGIS token response did not include token details.");
  }

  return {
    key: resolveTokenCacheKey(config),
    token: tokenResponse.token,
    expiresAt: tokenResponse.expires,
  };
}

async function getArcGisToken(config: SyncConfig): Promise<string> {
  const cacheKey = resolveTokenCacheKey(config);

  if (
    cachedArcGisToken &&
    cachedArcGisToken.key === cacheKey &&
    cachedArcGisToken.expiresAt - ARC_GIS_TOKEN_REFRESH_BUFFER_MS > Date.now()
  ) {
    return cachedArcGisToken.token;
  }

  const freshToken = await requestArcGisToken(config);
  cachedArcGisToken = freshToken;

  return freshToken.token;
}

async function resolveRequestAuth(config: SyncConfig): Promise<RequestAuth> {
  if (isArcGisCredentialAuthConfigured(config)) {
    return {
      queryParams: {
        token: await getArcGisToken(config),
      },
    };
  }

  if (config.sourceApiToken) {
    return {
      queryParams: {
        token: config.sourceApiToken,
      },
    };
  }

  return {};
}

async function resolveQueryEndpoint(
  featureLayerUrl: string,
  auth: RequestAuth,
  timeoutMs: number,
): Promise<string> {
  const trimmed = trimTrailingSlash(featureLayerUrl);

  if (trimmed.endsWith("/query")) {
    return trimmed;
  }

  if (isLayerResourceUrl(trimmed)) {
    return `${trimmed}/query`;
  }

  if (!isServiceRootUrl(trimmed)) {
    return resolveQueryUrl(trimmed);
  }

  const cacheKey = getServiceRootCacheKey(trimmed, auth.queryParams);
  const cached = resolvedQueryUrlCache.get(cacheKey);

  if (cached) {
    return cached;
  }

  const metadataUrl = buildUrlWithQueryParams(`${trimmed}?f=json`, auth.queryParams);
  const response = await fetch(metadataUrl, {
    headers: auth.headers,
    signal: createAbortSignal(timeoutMs),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(
      `Source metadata request failed with ${response.status} ${response.statusText}.`,
    );
  }

  const service = (await response.json()) as ArcGisServiceResponse;

  if (service.error) {
    const details = service.error.details?.join("; ");
    throw new Error(
      service.error.message ?? details ?? "Source metadata request failed.",
    );
  }

  const layerIds = (service.layers ?? [])
    .map((layer) => layer.id)
    .filter((value): value is number => typeof value === "number");

  if (layerIds.length === 1) {
    const resolvedUrl = `${trimmed}/${layerIds[0]}/query`;
    resolvedQueryUrlCache.set(cacheKey, resolvedUrl);
    return resolvedUrl;
  }

  if (layerIds.length > 1) {
    throw new Error(
      "SOURCE_FEATURE_LAYER_URL must include a layer id like /FeatureServer/0 when the service has multiple layers.",
    );
  }

  const fallbackUrl = `${trimmed}/query`;
  resolvedQueryUrlCache.set(cacheKey, fallbackUrl);
  return fallbackUrl;
}

async function fetchFeaturePage(
  config: SyncConfig,
  mode: SyncMode,
  checkpoint: Date | null,
  resultOffset: number,
): Promise<ArcGisFeatureQueryResponse> {
  const auth = await resolveRequestAuth(config);
  const queryUrl = await resolveQueryEndpoint(
    config.sourceFeatureLayerUrl,
    auth,
    config.sourceRequestTimeoutMs,
  );
  const params = new URLSearchParams({
    f: "json",
    where: buildWhereClause(config, mode, checkpoint),
    outFields: config.sourceOutFields,
    orderByFields:
      mode === "incremental"
        ? `${config.sourceEditedAtField} ASC, ${config.sourceIdField} ASC`
        : `${config.sourceIdField} ASC`,
    resultOffset: String(resultOffset),
    resultRecordCount: String(config.sourcePageSize),
    returnGeometry: String(config.sourceReturnGeometry),
    ...(auth.queryParams ?? {}),
  });

  const response = await fetch(
    `${queryUrl}?${params}`,
    {
      headers: auth.headers,
      signal: createAbortSignal(config.sourceRequestTimeoutMs),
      cache: "no-store",
    },
  );

  if (!response.ok) {
    throw new Error(
      `Source API request failed with ${response.status} ${response.statusText}.`,
    );
  }

  const body = (await response.json()) as ArcGisFeatureQueryResponse;

  if (body.error) {
    const details = body.error.details?.join("; ");
    throw new Error(body.error.message ?? details ?? "Source API error.");
  }

  return body;
}

export async function* fetchFeatureBatches(
  config: SyncConfig,
  mode: SyncMode,
  checkpoint: Date | null,
): AsyncGenerator<ArcGisFeature[]> {
  let resultOffset = 0;

  for (;;) {
    const page = await fetchFeaturePage(config, mode, checkpoint, resultOffset);
    const features = page.features ?? [];

    if (features.length === 0) {
      return;
    }

    yield features;

    if (!page.exceededTransferLimit && features.length < config.sourcePageSize) {
      return;
    }

    resultOffset += features.length;
  }
}

export function resetArcGisTokenCacheForTests() {
  cachedArcGisToken = null;
  resolvedQueryUrlCache.clear();
}
