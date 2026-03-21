import { createHash } from "node:crypto";

import type { SyncConfig } from "@/lib/env";

import type {
  ArcGisFeature,
  NormalizedFeatureRecord,
  SyncRecordFlatFields,
} from "./types";

function normalizeDeletedValues(values: string[]) {
  return values.map((value) => value.trim().toLowerCase());
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }

  const objectValue = value as Record<string, unknown>;
  const keys = Object.keys(objectValue).sort();

  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${stableStringify(objectValue[key])}`)
    .join(",")}}`;
}

function toDate(value: unknown, fieldName: string): Date {
  if (value instanceof Date) {
    return value;
  }

  if (typeof value === "number") {
    return new Date(value);
  }

  if (typeof value === "string") {
    const date = new Date(value);

    if (!Number.isNaN(date.getTime())) {
      return date;
    }
  }

  throw new Error(`Could not parse ${fieldName} as a date.`);
}

function isDeletedFeature(
  attributes: Record<string, unknown>,
  config: SyncConfig,
): boolean {
  if (!config.sourceDeletedField || config.sourceDeletedValues.length === 0) {
    return false;
  }

  const rawValue = attributes[config.sourceDeletedField];
  if (rawValue === undefined || rawValue === null) {
    return false;
  }

  const normalized = String(rawValue).trim().toLowerCase();
  return normalizeDeletedValues(config.sourceDeletedValues).includes(normalized);
}

function pickAttr(
  attributes: Record<string, unknown>,
  ...keys: string[]
): unknown {
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(attributes, key)) {
      return attributes[key];
    }
  }

  const lowerKeys = keys.map((key) => key.toLowerCase());
  for (const [attributeKey, value] of Object.entries(attributes)) {
    if (lowerKeys.includes(attributeKey.toLowerCase())) {
      return value;
    }
  }

  return undefined;
}

function strAttr(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null;
  }

  const text = String(value).trim();
  return text === "" ? null : text;
}

function intAttr(value: unknown): number | null {
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.trunc(value);
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") {
      return null;
    }

    const parsed = Number.parseInt(trimmed, 10);
    return Number.isNaN(parsed) ? null : parsed;
  }

  return null;
}

function doubleAttr(value: unknown): number | null {
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") {
      return null;
    }

    const parsed = Number.parseFloat(trimmed);
    return Number.isNaN(parsed) ? null : parsed;
  }

  return null;
}

function optionalDateAttr(value: unknown): Date | null {
  if (value === undefined || value === null) {
    return null;
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value);
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") {
      return null;
    }

    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  return null;
}

function flatFieldsForHash(flat: SyncRecordFlatFields): Record<string, unknown> {
  return {
    cityJur: flat.cityJur,
    creationDate: flat.creationDate?.toISOString() ?? null,
    editDate: flat.editDate?.toISOString() ?? null,
    editor: flat.editor,
    elevFt: flat.elevFt,
    featCmnt: flat.featCmnt,
    featureCode: flat.featureCode,
    fid: flat.fid,
    globalId: flat.globalId,
    lat: flat.lat,
    lon: flat.lon,
    objectId2: flat.objectId2,
    objectid: flat.objectid,
    parkName: flat.parkName,
    parking: flat.parking,
    photo: flat.photo,
    pointX: flat.pointX,
    pointY: flat.pointY,
    segId: flat.segId,
    status: flat.status,
    supDist: flat.supDist,
    trlId: flat.trlId,
    trlName: flat.trlName,
    xStreet: flat.xStreet,
    zipCode: flat.zipCode,
    creator: flat.creator,
  };
}

function buildFlatFieldsFromAttributes(
  attributes: Record<string, unknown>,
): SyncRecordFlatFields {
  return {
    objectid: strAttr(pickAttr(attributes, "OBJECTID", "ObjectId", "objectid")),
    trlName: strAttr(pickAttr(attributes, "TRL_NAME", "trl_name")),
    parkName: strAttr(pickAttr(attributes, "PARK_NAME", "park_name")),
    trlId: intAttr(pickAttr(attributes, "TRL_ID", "trl_id")),
    segId: strAttr(pickAttr(attributes, "SEG_ID", "seg_id")),
    featureCode: strAttr(pickAttr(attributes, "FEATURE", "feature")),
    featCmnt: strAttr(pickAttr(attributes, "FEAT_CMNT", "feat_cmnt")),
    elevFt: strAttr(pickAttr(attributes, "ELEV_FT", "elev_ft")),
    cityJur: strAttr(pickAttr(attributes, "CITY_JUR", "city_jur")),
    zipCode: strAttr(pickAttr(attributes, "ZIP_CODE", "zip_code")),
    supDist: strAttr(pickAttr(attributes, "SUP_DIST", "sup_dist")),
    xStreet: strAttr(pickAttr(attributes, "X_STREET", "x_street")),
    parking: strAttr(pickAttr(attributes, "PARKING", "parking")),
    photo: strAttr(pickAttr(attributes, "PHOTO", "photo")),
    lat: doubleAttr(pickAttr(attributes, "LAT", "lat")),
    lon: doubleAttr(pickAttr(attributes, "LON", "lon")),
    fid: strAttr(pickAttr(attributes, "FID", "fid")),
    pointX: doubleAttr(pickAttr(attributes, "x")),
    pointY: doubleAttr(pickAttr(attributes, "y")),
    objectId2: intAttr(pickAttr(attributes, "ObjectId2", "OBJECTID_2", "objectid2")),
    globalId: strAttr(pickAttr(attributes, "GlobalID", "globalid")),
    creationDate: optionalDateAttr(
      pickAttr(attributes, "CreationDate", "creationdate"),
    ),
    creator: strAttr(pickAttr(attributes, "Creator", "creator")),
    editDate: optionalDateAttr(pickAttr(attributes, "EditDate", "editdate")),
    editor: strAttr(pickAttr(attributes, "Editor", "editor")),
    status: strAttr(pickAttr(attributes, "status", "STATUS")),
  };
}

function buildRecordHash(
  flat: SyncRecordFlatFields,
  geometry: Record<string, unknown> | null,
  isDeleted: boolean,
) {
  return createHash("sha256")
    .update(
      stableStringify({
        flat: flatFieldsForHash(flat),
        geometry,
        isDeleted,
      }),
    )
    .digest("hex");
}

export function normalizeFeatureRecord(
  feature: ArcGisFeature,
  config: SyncConfig,
  runId: string,
  lastSeenAt: Date,
): NormalizedFeatureRecord {
  const attributes = feature.attributes ?? {};
  const sourceIdValue = attributes[config.sourceIdField];

  if (sourceIdValue === undefined || sourceIdValue === null) {
    throw new Error(`Feature is missing ${config.sourceIdField}.`);
  }

  const sourceUpdatedAt = toDate(
    attributes[config.sourceEditedAtField],
    config.sourceEditedAtField,
  );
  const isDeleted = isDeletedFeature(attributes, config);
  const geometry = feature.geometry ?? null;
  const flat = buildFlatFieldsFromAttributes(attributes);

  return {
    syncKey: config.syncKey,
    sourceId: String(sourceIdValue),
    sourceUpdatedAt,
    flat,
    geometry,
    recordHash: buildRecordHash(flat, geometry, isDeleted),
    isDeleted,
    deletedAt: isDeleted ? lastSeenAt : null,
    lastSeenAt,
    lastSeenRunId: runId,
  };
}
