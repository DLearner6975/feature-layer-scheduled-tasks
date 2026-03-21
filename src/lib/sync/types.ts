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

export type NormalizedFeatureRecord = {
  syncKey: string;
  sourceId: string;
  sourceUpdatedAt: Date;
  attributes: Record<string, unknown>;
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
