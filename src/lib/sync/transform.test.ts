import { describe, expect, it } from "vitest";

import type { SyncConfig } from "@/lib/env";

import { normalizeFeatureRecord } from "./transform";

const baseConfig: SyncConfig = {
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
};

describe("normalizeFeatureRecord", () => {
  it("extracts the same flat fields from semantically identical payloads", () => {
    const first = normalizeFeatureRecord(
      {
        attributes: {
          FID: "trail-1",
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
    );
    const second = normalizeFeatureRecord(
      {
        attributes: {
          FID: "trail-1",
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
    );

    expect(first.flat).toEqual(second.flat);
  });

  it("keeps explicit FID in flat when present", () => {
    const record = normalizeFeatureRecord(
      {
        attributes: {
          FID: "trail-42",
          OBJECTID: 42,
          last_edited_date: Date.parse("2025-01-01T12:00:00.000Z"),
          status: "DELETED",
        },
      },
      baseConfig,
    );

    expect(record.flat.fid).toBe("trail-42");
    expect(record.flat.status).toBe("DELETED");
  });

  it("uses OBJECTID as fid when FID attribute is absent (ArcGIS default)", () => {
    const record = normalizeFeatureRecord(
      {
        attributes: {
          OBJECTID: 9001,
          last_edited_date: "2025-01-01T00:00:00.000Z",
        },
      },
      baseConfig,
    );

    expect(record.flat.fid).toBe("9001");
    expect(record.flat.objectid).toBe("9001");
  });

  it("throws when no row key can be resolved", () => {
    expect(() =>
      normalizeFeatureRecord(
        {
          attributes: {
            last_edited_date: "2025-01-01T00:00:00.000Z",
          },
        },
        baseConfig,
      ),
    ).toThrow(
      "Feature is missing a row key: set FID or objectid, or OBJECTID.",
    );
  });
});
