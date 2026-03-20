import type { SyncConfig } from "@/lib/env";

import type { ArcGisFeature, ArcGisFeatureQueryResponse, SyncMode } from "./types";

function resolveQueryUrl(featureLayerUrl: string): string {
  const trimmed = featureLayerUrl.replace(/\/$/, "");
  return trimmed.endsWith("/query") ? trimmed : `${trimmed}/query`;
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

async function fetchFeaturePage(
  config: SyncConfig,
  mode: SyncMode,
  checkpoint: Date | null,
  resultOffset: number,
): Promise<ArcGisFeatureQueryResponse> {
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
  });

  const response = await fetch(`${resolveQueryUrl(config.sourceFeatureLayerUrl)}?${params}`, {
    headers: config.sourceApiToken
      ? {
          Authorization: `Bearer ${config.sourceApiToken}`,
        }
      : undefined,
    signal: createAbortSignal(config.sourceRequestTimeoutMs),
    cache: "no-store",
  });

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
