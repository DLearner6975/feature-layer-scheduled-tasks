import { createHash } from "node:crypto";

import type { SyncConfig } from "@/lib/env";

import type { ArcGisFeature, NormalizedFeatureRecord } from "./types";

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

function buildRecordHash(
  attributes: Record<string, unknown>,
  geometry: Record<string, unknown> | null,
  isDeleted: boolean,
) {
  return createHash("sha256")
    .update(
      stableStringify({
        attributes,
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

  return {
    syncKey: config.syncKey,
    sourceId: String(sourceIdValue),
    sourceUpdatedAt,
    attributes,
    geometry,
    recordHash: buildRecordHash(attributes, geometry, isDeleted),
    isDeleted,
    deletedAt: isDeleted ? lastSeenAt : null,
    lastSeenAt,
    lastSeenRunId: runId,
  };
}
