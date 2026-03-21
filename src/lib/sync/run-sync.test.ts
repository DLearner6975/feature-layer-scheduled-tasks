import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SyncConfig } from '@/lib/env';

import type { ArcGisFeature, SyncMode } from './types';

const config: SyncConfig = {
  databaseUrl: 'postgres://example',
  cronSecret: 'secret',
  syncKey: 'arcgis-feature-layer',
  sourceFeatureLayerUrl:
    'https://example.com/arcgis/rest/services/Trailheads/FeatureServer',
  sourceApiToken: 'test-static-token',
  sourceArcGisUsername: 'test-user',
  sourceArcGisPassword: 'test-password',
  sourceArcGisTokenUrl: 'https://www.arcgis.com/sharing/rest/generateToken',
  sourceArcGisReferer: 'https://www.arcgis.com',
  sourceArcGisTokenExpirationMinutes: 60,
  sourceIdField: 'OBJECTID',
  sourceEditedAtField: 'last_edited_date',
  sourceDeletedField: 'status',
  sourceDeletedValues: ['deleted'],
  sourceBaseWhere: '1=1',
  sourceOutFields: '*',
  sourcePageSize: 500,
  sourceReturnGeometry: true,
  sourceRequestTimeoutMs: 30_000,
  syncOverlapSeconds: 1,
  sourceEditedAtQueryFormat: 'timestamp',
};

const sqlClient = { tag: 'sql-client' };
const startSyncRunMock = vi.fn();
const withSyncLockMock = vi.fn();
const upsertFeatureBatchMock = vi.fn();
const softDeleteMissingRecordsMock = vi.fn();
const finishSyncRunSuccessMock = vi.fn();
const finishSyncRunFailureMock = vi.fn();
const fetchFeatureBatchesMock = vi.fn();
const withDbConnectionMock = vi.fn();
const getSyncConfigMock = vi.fn();
const logInfoMock = vi.fn();
const logErrorMock = vi.fn();

vi.mock('@/lib/db', () => ({
  withDbConnection: withDbConnectionMock,
}));

vi.mock('@/lib/env', () => ({
  getSyncConfig: getSyncConfigMock,
}));

vi.mock('@/lib/logger', () => ({
  logInfo: logInfoMock,
  logError: logErrorMock,
}));

vi.mock('./repository', () => ({
  startSyncRun: startSyncRunMock,
  withSyncLock: withSyncLockMock,
  upsertFeatureBatch: upsertFeatureBatchMock,
  softDeleteMissingRecords: softDeleteMissingRecordsMock,
  finishSyncRunSuccess: finishSyncRunSuccessMock,
  finishSyncRunFailure: finishSyncRunFailureMock,
}));

vi.mock('./source-client', () => ({
  fetchFeatureBatches: fetchFeatureBatchesMock,
}));

async function* createBatchGenerator(
  batches: ArcGisFeature[][],
): AsyncGenerator<ArcGisFeature[]> {
  for (const batch of batches) {
    yield batch;
  }
}

function feature(
  id: number,
  editedAtIso: string,
  status = 'active',
): ArcGisFeature {
  return {
    attributes: {
      OBJECTID: id,
      last_edited_date: editedAtIso,
      status,
    },
    geometry: {
      x: id,
      y: id,
    },
  };
}

describe('runSyncJob', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();

    withDbConnectionMock.mockImplementation(
      async (callback: (client: typeof sqlClient) => Promise<unknown>) =>
        callback(sqlClient),
    );
    getSyncConfigMock.mockReturnValue(config);
    withSyncLockMock.mockImplementation(
      async (
        _sql: unknown,
        _syncKey: string,
        callback: (client: typeof sqlClient) => Promise<unknown>,
      ) => callback(sqlClient),
    );
    finishSyncRunSuccessMock.mockResolvedValue(undefined);
    finishSyncRunFailureMock.mockResolvedValue(undefined);
    softDeleteMissingRecordsMock.mockResolvedValue(0);
    upsertFeatureBatchMock.mockImplementation(
      async (_sql, records) => records.length,
    );
    startSyncRunMock.mockImplementation(
      async (
        _sql: unknown,
        syncKey: string,
        mode: SyncMode,
        triggeredBy: string,
      ) => ({
        runId: `${mode}-run-1`,
        syncKey,
        mode,
        triggeredBy,
        checkpoint: {
          lastSyncedAt: new Date('2025-01-01T00:00:00.000Z'),
          lastReconciledAt: null,
        },
      }),
    );
  });

  it('keeps incremental reruns idempotent and advances to the max source timestamp', async () => {
    fetchFeatureBatchesMock.mockReturnValue(
      createBatchGenerator([
        [
          feature(1, '2025-01-01T00:00:01.000Z'),
          feature(2, '2025-01-01T00:00:02.000Z'),
        ],
        [feature(1, '2025-01-01T00:00:01.000Z')],
      ]),
    );

    const { runSyncJob } = await import('./run-sync');
    const summary = await runSyncJob('incremental', 'manual');

    expect(fetchFeatureBatchesMock).toHaveBeenCalledWith(
      config,
      'incremental',
      new Date('2024-12-31T23:59:59.000Z'),
    );
    expect(upsertFeatureBatchMock).toHaveBeenCalledTimes(2);
    expect(summary.recordsFetched).toBe(3);
    expect(summary.recordsUpserted).toBe(3);
    expect(summary.checkpointAfter).toBe('2025-01-01T00:00:02.000Z');
    expect(finishSyncRunSuccessMock).toHaveBeenCalledWith(
      sqlClient,
      expect.objectContaining({
        runId: 'incremental-run-1',
        mode: 'incremental',
      }),
      expect.objectContaining({
        recordsFetched: 3,
        recordsUpserted: 3,
        checkpointAfter: new Date('2025-01-01T00:00:02.000Z'),
      }),
    );
  });

  it('records a failed run and preserves the checkpoint when batch persistence fails', async () => {
    fetchFeatureBatchesMock.mockReturnValue(
      createBatchGenerator([[feature(1, '2025-01-01T00:00:02.000Z')]]),
    );
    upsertFeatureBatchMock.mockRejectedValue(new Error('db unavailable'));

    const { runSyncJob } = await import('./run-sync');

    await expect(runSyncJob('incremental', 'manual')).rejects.toThrow(
      'db unavailable',
    );
    expect(finishSyncRunFailureMock).toHaveBeenCalledWith(
      sqlClient,
      'incremental-run-1',
      'db unavailable',
    );
    expect(finishSyncRunSuccessMock).not.toHaveBeenCalled();
    expect(logErrorMock).toHaveBeenCalledWith(
      'sync.failed',
      expect.objectContaining({
        runId: 'incremental-run-1',
        mode: 'incremental',
        error: 'db unavailable',
      }),
    );
  });

  it('soft deletes unseen rows during reconciliation runs', async () => {
    fetchFeatureBatchesMock.mockReturnValue(
      createBatchGenerator([
        [feature(10, '2025-01-03T00:00:00.000Z', 'deleted')],
      ]),
    );
    softDeleteMissingRecordsMock.mockResolvedValue(5);

    const { runSyncJob } = await import('./run-sync');
    const summary = await runSyncJob('reconcile', 'vercel-cron');

    expect(fetchFeatureBatchesMock).toHaveBeenCalledWith(
      config,
      'reconcile',
      null,
    );
    expect(softDeleteMissingRecordsMock).toHaveBeenCalledWith(
      sqlClient,
      config.syncKey,
      'reconcile-run-1',
      expect.any(Date),
    );
    expect(summary.recordsSoftDeleted).toBe(6);
    expect(summary.checkpointAfter).toBe('2025-01-01T00:00:00.000Z');
  });

  it('loads the full layer without soft-delete reconciliation and advances checkpoint', async () => {
    fetchFeatureBatchesMock.mockReturnValue(
      createBatchGenerator([
        [feature(10, '2025-01-03T00:00:00.000Z')],
      ]),
    );

    const { runSyncJob } = await import('./run-sync');
    const summary = await runSyncJob('full', 'vercel-cron');

    expect(fetchFeatureBatchesMock).toHaveBeenCalledWith(
      config,
      'full',
      null,
    );
    expect(softDeleteMissingRecordsMock).not.toHaveBeenCalled();
    expect(summary.recordsSoftDeleted).toBe(0);
    expect(summary.checkpointAfter).toBe('2025-01-03T00:00:00.000Z');
    expect(finishSyncRunSuccessMock).toHaveBeenCalledWith(
      sqlClient,
      expect.objectContaining({ mode: 'full' }),
      expect.objectContaining({
        checkpointAfter: new Date('2025-01-03T00:00:00.000Z'),
      }),
    );
  });
});
