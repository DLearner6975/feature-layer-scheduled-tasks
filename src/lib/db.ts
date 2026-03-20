import postgres from "postgres";

declare global {
  var __syncSql: ReturnType<typeof postgres> | undefined;
}

function createSqlClient() {
  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    throw new Error("Missing required environment variable: DATABASE_URL");
  }

  return postgres(databaseUrl, {
    max: 5,
    idle_timeout: 20,
    connect_timeout: 30,
    prepare: false,
  });
}

export function getSql() {
  if (!globalThis.__syncSql) {
    globalThis.__syncSql = createSqlClient();
  }

  return globalThis.__syncSql;
}
