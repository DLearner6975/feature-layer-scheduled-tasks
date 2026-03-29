import { drizzle } from 'drizzle-orm/neon-http';
import { neon } from '@neondatabase/serverless';
import { migrate } from 'drizzle-orm/neon-http/migrator';
// import { config } from 'dotenv';
import { getDatabaseUrl } from '../env';

// config({ path: '.env' });

const runMigrate = async () => {
  if (!getDatabaseUrl()) {
    throw new Error('DATABASE_URL is not defined');
  }

  const sql = neon(getDatabaseUrl());
  const db = drizzle({ client: sql });

  console.log('⏳ Running migrations...');

  const start = Date.now();

  await migrate(db, {
    migrationsFolder: './db/drizzle',
    // migrationsSchema: './schema',
  });

  const end = Date.now();

  console.log(`✅ Migrations completed in ${end - start}ms`);

  process.exit(0);
};

runMigrate().catch((err) => {
  console.error('❌ Migration failed');
  console.error(err);
  process.exit(1);
});
