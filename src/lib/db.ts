import { Pool, neonConfig, type PoolClient } from "@neondatabase/serverless";
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless";
import ws from "ws";

import * as schema from "@/lib/db/schema";
import { getDatabaseUrl } from "@/lib/env";

declare global {
  var __syncPool: Pool | undefined;
  var __syncDb: SyncDb | undefined;
}

export type SyncDb = NeonDatabase<typeof schema>;
export type SyncDbSession = ReturnType<typeof createSessionDb>;

function configureNeon() {
  if (typeof globalThis.WebSocket === "undefined") {
    neonConfig.webSocketConstructor = ws;
  }
}

function createPool() {
  configureNeon();

  return new Pool({
    connectionString: getDatabaseUrl(),
    max: 5,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 30_000,
  });
}

function createPoolDb(pool: Pool) {
  return drizzle({
    client: pool,
    schema,
  });
}

function createSessionDb(client: PoolClient) {
  return drizzle({
    client,
    schema,
  });
}

function getPool() {
  if (!globalThis.__syncPool) {
    globalThis.__syncPool = createPool();
  }

  return globalThis.__syncPool;
}

export function getDb(): SyncDb {
  if (!globalThis.__syncDb) {
    globalThis.__syncDb = createPoolDb(getPool());
  }

  return globalThis.__syncDb;
}

export async function withDbConnection<T>(
  callback: (db: SyncDbSession) => Promise<T>,
): Promise<T> {
  const client = await getPool().connect();

  try {
    return await callback(createSessionDb(client));
  } finally {
    client.release();
  }
}
