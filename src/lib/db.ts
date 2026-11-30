import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';

const globalForDb = globalThis as unknown as {
  __hfPool?: Pool;
  __hfMigrated?: Promise<void>;
};

export function normalizeDatabaseUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    const isLocal = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
    if (!isLocal && parsed.searchParams.get('sslmode') === 'require') {
      parsed.searchParams.set('sslmode', 'verify-full');
      return parsed.toString();
    }
    return raw;
  } catch {
    return raw;
  }
}

export function createPool(
  connectionString = process.env.DATABASE_URL_POOLED ??
    process.env.POSTGRES_URL ??
    process.env.DATABASE_URL ??
    'postgresql://habitforge:habitforge_dev@127.0.0.1:5432/habitforge',
): Pool {
  return new Pool({
    connectionString: normalizeDatabaseUrl(connectionString),
    max: 10,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000,
    query_timeout: 5000,
  });
}

export function getPool(): Pool {
  if (!globalForDb.__hfPool) {
    globalForDb.__hfPool = createPool();
  }
  return globalForDb.__hfPool;
}

export async function runMigrations(
  pool: Pool,
  migrationsDir = path.join(process.cwd(), 'migrations'),
): Promise<string[]> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  const files = fs
    .readdirSync(/*turbopackIgnore: true*/ migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b));

  const applied: string[] = [];
  for (const file of files) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query('SELECT 1 FROM schema_migrations WHERE id = $1', [file]);
      if ((existing.rowCount ?? 0) === 0) {
        const sql = fs.readFileSync(/*turbopackIgnore: true*/ path.join(migrationsDir, file), 'utf8');
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (id) VALUES ($1)', [file]);
        applied.push(file);
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
  return applied;
}

export async function ensureMigrated(pool = getPool()): Promise<void> {
  if (!globalForDb.__hfMigrated) {
    globalForDb.__hfMigrated = runMigrations(pool).then(() => undefined);
  }
  try {
    await globalForDb.__hfMigrated;
  } catch (err) {
    globalForDb.__hfMigrated = undefined;
    throw err;
  }
}

export async function checkDbHealth(pool: Pool, timeoutMs = 2000): Promise<boolean> {
  try {
    await Promise.race([
      pool.query('SELECT 1'),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('DB health timeout')), timeoutMs),
      ),
    ]);
    return true;
  } catch {
    return false;
  }
}
