import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SyncConfig } from "@/lib/env";

const baseConfig: SyncConfig = {
  databaseUrl: "postgres://example",
  cronSecret: "secret",
  syncKey: "arcgis-feature-layer",
  sourceFeatureLayerUrl: "https://example.com/feature-layer/0",
  sourceApiToken: undefined,
  sourceArcGisUsername: undefined,
  sourceArcGisPassword: undefined,
  sourceArcGisTokenUrl: "https://www.arcgis.com/sharing/rest/generateToken",
  sourceArcGisReferer: "https://www.arcgis.com",
  sourceArcGisTokenExpirationMinutes: 60,
  sourceIdField: "OBJECTID",
  sourceEditedAtField: "last_edited_date",
  sourceDeletedField: "status",
  sourceDeletedValues: ["deleted"],
  sourceBaseWhere: "1=1",
  sourceOutFields: "*",
  sourcePageSize: 2,
  sourceReturnGeometry: true,
  sourceRequestTimeoutMs: 30_000,
  syncOverlapSeconds: 1,
  sourceEditedAtQueryFormat: "timestamp",
};

const fetchMock = vi.fn();

describe("buildWhereClause", () => {
  it("uses TIMESTAMP literals for incremental sync when format is timestamp", async () => {
    const { buildWhereClause } = await import("./source-client");
    const checkpoint = new Date("2025-01-15T12:30:45.123Z");
    const where = buildWhereClause(
      {
        ...baseConfig,
        sourceEditedAtQueryFormat: "timestamp",
        sourceEditedAtField: "EditDate",
      },
      "incremental",
      checkpoint,
    );
    expect(where).toBe(
      "(1=1) AND EditDate >= TIMESTAMP '2025-01-15 12:30:45'",
    );
  });

  it("uses epoch milliseconds for incremental sync when format is epoch_ms", async () => {
    const { buildWhereClause } = await import("./source-client");
    const checkpoint = new Date("2025-01-15T12:30:45.123Z");
    const where = buildWhereClause(
      {
        ...baseConfig,
        sourceEditedAtQueryFormat: "epoch_ms",
        sourceEditedAtField: "EditDate",
      },
      "incremental",
      checkpoint,
    );
    expect(where).toBe(
      `(1=1) AND EditDate >= ${checkpoint.getTime()}`,
    );
  });

  it("does not apply edited-at filter for full or reconcile even with a checkpoint", async () => {
    const { buildWhereClause } = await import("./source-client");
    const checkpoint = new Date("2025-01-15T12:30:45.123Z");
    expect(buildWhereClause(baseConfig, "full", checkpoint)).toBe("(1=1)");
    expect(buildWhereClause(baseConfig, "reconcile", checkpoint)).toBe(
      "(1=1)",
    );
  });
});

describe("fetchFeatureBatches", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(async () => {
    const { resetArcGisTokenCacheForTests } = await import("./source-client");
    resetArcGisTokenCacheForTests();
    vi.unstubAllGlobals();
  });

  it("appends a configured static token to layer queries", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        features: [],
      }),
    });

    const { fetchFeatureBatches } = await import("./source-client");

    const iterator = fetchFeatureBatches(
      {
        ...baseConfig,
        sourceApiToken: "static-token",
      },
      "incremental",
      null,
    );

    await iterator.next();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toContain("f=json");
    expect(fetchMock.mock.calls[0]?.[0]).toContain("token=static-token");
  });

  it("generates an ArcGIS token from username and password and appends it to the query", async () => {
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          token: "arcgis-token",
          expires: Date.now() + 10 * 60_000,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          features: [],
        }),
      });

    const { fetchFeatureBatches } = await import("./source-client");

    const iterator = fetchFeatureBatches(
      {
        ...baseConfig,
        sourceArcGisUsername: "user@example.com",
        sourceArcGisPassword: "password",
      },
      "incremental",
      null,
    );

    await iterator.next();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(baseConfig.sourceArcGisTokenUrl);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
    });
    expect(String(fetchMock.mock.calls[0]?.[1]?.body)).toContain(
      "username=user%40example.com",
    );
    expect(String(fetchMock.mock.calls[0]?.[1]?.body)).toContain(
      "password=password",
    );
    expect(String(fetchMock.mock.calls[0]?.[1]?.body)).toContain("client=referer");

    expect(fetchMock.mock.calls[1]?.[0]).toContain("token=arcgis-token");
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({
      headers: undefined,
    });
  });

  it("prefers generated ArcGIS credentials over a configured static token", async () => {
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          token: "fresh-token",
          expires: Date.now() + 10 * 60_000,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          features: [],
        }),
      });

    const { fetchFeatureBatches } = await import("./source-client");

    const iterator = fetchFeatureBatches(
      {
        ...baseConfig,
        sourceApiToken: "stale-token",
        sourceArcGisUsername: "user@example.com",
        sourceArcGisPassword: "password",
      },
      "incremental",
      null,
    );

    await iterator.next();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[0]).toContain("token=fresh-token");
    expect(fetchMock.mock.calls[1]?.[0]).not.toContain("token=stale-token");
  });

  it("resolves a single-layer FeatureServer root to the layer query endpoint", async () => {
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          layers: [{ id: 0 }],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          features: [],
        }),
      });

    const { fetchFeatureBatches } = await import("./source-client");

    const iterator = fetchFeatureBatches(
      {
        ...baseConfig,
        sourceFeatureLayerUrl: "https://example.com/feature-layer/FeatureServer",
      },
      "incremental",
      null,
    );

    await iterator.next();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "https://example.com/feature-layer/FeatureServer?f=json",
    );
    expect(fetchMock.mock.calls[1]?.[0]).toContain(
      "https://example.com/feature-layer/FeatureServer/0/query?",
    );
  });

  it("reuses a cached ArcGIS token across feature pages", async () => {
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          token: "cached-token",
          expires: Date.now() + 10 * 60_000,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          features: [
            { attributes: { OBJECTID: 1, last_edited_date: "2025-01-01T00:00:00.000Z" } },
            { attributes: { OBJECTID: 2, last_edited_date: "2025-01-01T00:00:01.000Z" } },
          ],
          exceededTransferLimit: true,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          features: [],
        }),
      });

    const { fetchFeatureBatches } = await import("./source-client");

    const batches: unknown[] = [];

    for await (const batch of fetchFeatureBatches(
      {
        ...baseConfig,
        sourceArcGisUsername: "user@example.com",
        sourceArcGisPassword: "password",
      },
      "incremental",
      null,
    )) {
      batches.push(batch);
    }

    expect(batches).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[1]?.[0]).toContain("token=cached-token");
    expect(fetchMock.mock.calls[2]?.[0]).toContain("token=cached-token");
  });

  it("retries layer queries after transient HTTP errors", async () => {
    vi.useFakeTimers();

    fetchMock
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        statusText: "Service Unavailable",
        json: async () => ({}),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          features: [],
        }),
      });

    const { fetchFeatureBatches } = await import("./source-client");

    const iterator = fetchFeatureBatches(
      {
        ...baseConfig,
        sourceApiToken: "static-token",
      },
      "incremental",
      null,
    );

    const nextPromise = iterator.next();
    await vi.runAllTimersAsync();
    await nextPromise;

    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("refreshes ArcGIS token once after an invalid token error", async () => {
    vi.useFakeTimers();

    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          token: "first-token",
          expires: Date.now() + 10 * 60_000,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          error: { code: 498, message: "Invalid Token." },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          token: "second-token",
          expires: Date.now() + 10 * 60_000,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          features: [],
        }),
      });

    const { fetchFeatureBatches } = await import("./source-client");

    const iterator = fetchFeatureBatches(
      {
        ...baseConfig,
        sourceArcGisUsername: "user@example.com",
        sourceArcGisPassword: "password",
      },
      "incremental",
      null,
    );

    const nextPromise = iterator.next();
    await vi.runAllTimersAsync();
    await nextPromise;

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls[3]?.[0]).toContain("token=second-token");
    vi.useRealTimers();
  });
});
