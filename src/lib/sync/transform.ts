import type { SyncConfig } from "@/lib/env";

import type {
  ArcGisFeature,
  NormalizedFeatureRecord,
  SyncRecordFlatFields,
} from "./types";

/**
 * Primary key for `feature_layer_write.fid` / `feature_layer.fid`: explicit FID when present, else `objectid`,
 * else the configured source id field (commonly OBJECTID). ArcGIS layers often
 * omit a separate FID attribute.
 */
function resolvePersistedFid(
  flat: SyncRecordFlatFields,
  attributes: Record<string, unknown>,
  config: SyncConfig,
): string | null {
  if (flat.fid) {
    return flat.fid;
  }

  if (flat.objectid) {
    return flat.objectid;
  }

  return strAttr(pickAttr(attributes, config.sourceIdField));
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

export function getFeatureEditedAt(
  feature: ArcGisFeature,
  config: SyncConfig,
): Date {
  const attributes = feature.attributes ?? {};
  return toDate(attributes[config.sourceEditedAtField], config.sourceEditedAtField);
}

export function normalizeFeatureRecord(
  feature: ArcGisFeature,
  config: SyncConfig,
): NormalizedFeatureRecord {
  const attributes = feature.attributes ?? {};
  const flat = buildFlatFieldsFromAttributes(attributes);
  const fid = resolvePersistedFid(flat, attributes, config);

  if (!fid) {
    throw new Error(
      `Feature is missing a row key: set FID or objectid, or ${config.sourceIdField}.`,
    );
  }

  return {
    flat: { ...flat, fid },
  };
}
