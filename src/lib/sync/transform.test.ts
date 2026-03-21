import { describe, expect, it } from "vitest";

import type { SyncConfig } from "@/lib/env";

import { normalizeFeatureRecord } from "./transform";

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
  sourceDeletedValues: ["deleted", "inactive"],
  sourceBaseWhere: "1=1",
  sourceOutFields: "*",
  sourcePageSize: 500,
  sourceReturnGeometry: true,
  sourceRequestTimeoutMs: 30_000,
  syncOverlapSeconds: 1,
  sourceEditedAtQueryFormat: "timestamp",
};

describe("normalizeFeatureRecord", () => {
  it("creates the same hash for semantically identical payloads", () => {
    const seenAt = new Date("2025-01-01T00:00:00.000Z");
    const first = normalizeFeatureRecord(
      {
        attributes: {
          OBJECTID: "1",
          TRL_NAME: "Backbone Trail",
          TRL_ID: 30012,
          LAT: 34.07613002,
          LON: -118.81594009,
          last_edited_date: "2025-01-01T00:00:00.000Z",
        },
        geometry: {
          y: 2,
          x: 1,
        },
      },
      baseConfig,
      "run-1",
      seenAt,
    );
    const second = normalizeFeatureRecord(
      {
        attributes: {
          LON: -118.81594009,
          last_edited_date: "2025-01-01T00:00:00.000Z",
          TRL_ID: 30012,
          OBJECTID: "1",
          LAT: 34.07613002,
          TRL_NAME: "Backbone Trail",
        },
        geometry: {
          x: 1,
          y: 2,
        },
      },
      baseConfig,
      "run-2",
      seenAt,
    );

    expect(first.recordHash).toBe(second.recordHash);
  });

  it("marks configured delete values as soft deleted", () => {
    const seenAt = new Date("2025-01-02T00:00:00.000Z");
    const record = normalizeFeatureRecord(
      {
        attributes: {
          OBJECTID: 42,
          last_edited_date: Date.parse("2025-01-01T12:00:00.000Z"),
          status: "DELETED",
        },
      },
      baseConfig,
      "run-delete",
      seenAt,
    );

    expect(record.isDeleted).toBe(true);
    expect(record.deletedAt).toEqual(seenAt);
    expect(record.sourceUpdatedAt.toISOString()).toBe(
      "2025-01-01T12:00:00.000Z",
    );
  });

  it("throws when the source id is missing", () => {
    expect(() =>
      normalizeFeatureRecord(
        {
          attributes: {
            last_edited_date: "2025-01-01T00:00:00.000Z",
          },
        },
        baseConfig,
        "run-invalid",
        new Date("2025-01-01T00:00:00.000Z"),
      ),
    ).toThrow("Feature is missing OBJECTID.");
  });
});
