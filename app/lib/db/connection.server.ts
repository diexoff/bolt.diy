const DATABASE_URL = process.env.DATABASE_URL;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _pool: any | null = null;
let _migrated = false;

export function isDbAvailable(): boolean {
  return !!DATABASE_URL;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getDb(): Promise<any> {
  if (!DATABASE_URL) {
    throw new Error('DATABASE_URL is not set.');
  }

  if (!_pool) {
    // Dynamic import so Vite doesn't try to bundle pg at module-load time
    const { Pool } = await import('pg');
    _pool = new Pool({
      connectionString: DATABASE_URL,
      max: 5,
      idleTimeoutMillis: 20000,
      connectionTimeoutMillis: 5000,
    });

    _pool.on('error', (err: Error) => {
      console.error('[bolt-db] pool error:', err.message);
    });
  }

  return _pool;
}

export async function ensureMigrated(): Promise<void> {
  if (_migrated) {
    return;
  }

  const pool = await getDb();

  await pool.query(`
    CREATE TABLE IF NOT EXISTS bolt_chats (
      id          TEXT PRIMARY KEY,
      url_id      TEXT UNIQUE,
      description TEXT,
      messages    JSONB NOT NULL DEFAULT '[]',
      timestamp   TEXT,
      metadata    JSONB,
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS bolt_snapshots (
      chat_id     TEXT PRIMARY KEY REFERENCES bolt_chats(id) ON DELETE CASCADE,
      chat_index  TEXT NOT NULL DEFAULT '',
      files       JSONB NOT NULL DEFAULT '{}',
      summary     TEXT,
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  _migrated = true;
}
