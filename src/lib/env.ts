const DEFAULT_PAGE_SIZE = 500;
const DEFAULT_TIMEOUT_MS = 30_000;

function requireEnv(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

function readNumber(name: string, fallback: number): number {
  const value = process.env[name];

  if (!value) {
    return fallback;
  }

  const parsed = Number(value);
  if (Number.isNaN(parsed)) {
    throw new Error(`Environment variable ${name} must be a valid number.`);
  }

  return parsed;
}

function readBoolean(name: string, fallback: boolean): boolean {
  const value = process.env[name];

  if (!value) {
    return fallback;
  }

  return value.toLowerCase() === 'true';
}

function readCsv(name: string): string[] {
  const value = process.env[name];

  if (!value) {
    return [];
  }

  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export type SyncConfig = {
  cronSecret: string;
  syncKey: string;
  sourceFeatureLayerUrl: string;
  sourceApiToken?: string;
  sourceArcGisUsername?: string;
  sourceArcGisPassword?: string;
  sourceArcGisTokenUrl: string;
  sourceArcGisReferer: string;
  sourceArcGisTokenExpirationMinutes: number;
  sourceIdField: string;
  sourceEditedAtField: string;
  sourceDeletedField?: string;
  sourceDeletedValues: string[];
  sourceBaseWhere: string;
  sourceOutFields: string;
  sourcePageSize: number;
  sourceReturnGeometry: boolean;
  sourceRequestTimeoutMs: number;
};

export function getDatabaseUrl(): string {
  return requireEnv('DATABASE_URL');
}

/** Owner / migration URL for `drizzle-kit` and `db:migrate`. Falls back to `DATABASE_URL`. */
export function getMigrationDatabaseUrl(): string {
  const migrateUrl = process.env.DATABASE_URL_MIGRATE;
  if (migrateUrl) {
    return migrateUrl;
  }

  return requireEnv('DATABASE_URL');
}

export function getSyncConfig(): SyncConfig {
  return {
    cronSecret: requireEnv('CRON_SECRET'),
    syncKey: process.env.SOURCE_SYNC_KEY ?? 'arcgis-feature-layer',
    sourceFeatureLayerUrl: requireEnv('SOURCE_FEATURE_LAYER_URL'),
    sourceApiToken: process.env.SOURCE_API_TOKEN,
    sourceArcGisUsername: process.env.SOURCE_ARCGIS_USERNAME,
    sourceArcGisPassword: process.env.SOURCE_ARCGIS_PASSWORD,
    sourceArcGisTokenUrl:
      process.env.SOURCE_ARCGIS_TOKEN_URL ??
      'https://www.arcgis.com/sharing/rest/generateToken',
    sourceArcGisReferer:
      process.env.SOURCE_ARCGIS_REFERER ?? 'https://www.arcgis.com',
    sourceArcGisTokenExpirationMinutes: readNumber(
      'SOURCE_ARCGIS_TOKEN_EXPIRATION_MINUTES',
      60,
    ),
    sourceIdField: process.env.SOURCE_ID_FIELD ?? 'OBJECTID',
    sourceEditedAtField:
      process.env.SOURCE_EDITED_AT_FIELD ?? 'last_edited_date',
    sourceDeletedField: process.env.SOURCE_DELETED_FIELD,
    sourceDeletedValues: readCsv('SOURCE_DELETED_VALUES'),
    sourceBaseWhere: process.env.SOURCE_BASE_WHERE ?? '1=1',
    sourceOutFields: process.env.SOURCE_OUT_FIELDS ?? '*',
    sourcePageSize: readNumber('SOURCE_PAGE_SIZE', DEFAULT_PAGE_SIZE),
    sourceReturnGeometry: readBoolean('SOURCE_RETURN_GEOMETRY', true),
    sourceRequestTimeoutMs: readNumber(
      'SOURCE_REQUEST_TIMEOUT_MS',
      DEFAULT_TIMEOUT_MS,
    ),
  };
}

export function getCronSecret(): string {
  return requireEnv('CRON_SECRET');
}
