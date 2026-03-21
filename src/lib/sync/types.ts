export type SyncMode = "incremental" | "reconcile" | "full";
export type SyncRunStatus = "running" | "success" | "failed";

export type ArcGisFeature = {
  attributes?: Record<string, unknown>;
  geometry?: Record<string, unknown> | null;
};

export type ArcGisFeatureQueryResponse = {
  features?: ArcGisFeature[];
  exceededTransferLimit?: boolean;
  error?: {
    message?: string;
    details?: string[];
    code?: number;
  };
};

/** ArcGIS trail / trailhead-style fields stored as regular columns (no JSONB). */
export type SyncRecordFlatFields = {
  objectid: string | null;
  trlName: string | null;
  parkName: string | null;
  trlId: number | null;
  segId: string | null;
  featureCode: string | null;
  featCmnt: string | null;
  elevFt: string | null;
  cityJur: string | null;
  zipCode: string | null;
  supDist: string | null;
  xStreet: string | null;
  parking: string | null;
  photo: string | null;
  lat: number | null;
  lon: number | null;
  fid: string | null;
  pointX: number | null;
  pointY: number | null;
  objectId2: number | null;
  globalId: string | null;
  creationDate: Date | null;
  creator: string | null;
  editDate: Date | null;
  editor: string | null;
  status: string | null;
};

export type NormalizedFeatureRecord = {
  syncKey: string;
  sourceId: string;
  sourceUpdatedAt: Date;
  flat: SyncRecordFlatFields;
  geometry: Record<string, unknown> | null;
  recordHash: string;
  isDeleted: boolean;
  deletedAt: Date | null;
  lastSeenAt: Date;
  lastSeenRunId: string;
};

export type SyncCheckpoint = {
  lastSyncedAt: Date | null;
  lastReconciledAt: Date | null;
};

export type SyncRunContext = {
  runId: string;
  syncKey: string;
  mode: SyncMode;
  checkpoint: SyncCheckpoint;
};

export type SyncRunSummary = {
  runId: string;
  mode: SyncMode;
  status: "success";
  checkpointBefore: string | null;
  checkpointAfter: string | null;
  durationMs: number;
  pagesFetched: number;
  recordsFetched: number;
  recordsUpserted: number;
  recordsSoftDeleted: number;
};

export function isSyncMode(value: string): value is SyncMode {
  return (
    value === "incremental" ||
    value === "reconcile" ||
    value === "full"
  );
}
