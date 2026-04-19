import { json, type ActionFunctionArgs, type LoaderFunctionArgs } from '@remix-run/cloudflare';
import { ensureMigrated, getDb, isDbAvailable } from '~/lib/db/connection.server';

// GET /api/chats
export async function loader(_args: LoaderFunctionArgs) {
  if (!isDbAvailable()) {
    return json([]);
  }

  try {
    await ensureMigrated();
    const pool = await getDb();

    const { rows } = await pool.query(
      `SELECT id, url_id, description, COALESCE(timestamp, updated_at::text) as timestamp FROM bolt_chats ORDER BY updated_at DESC LIMIT 500`,
    );

    return json(
      rows.map((r: any) => ({
        id: r.id,
        urlId: r.url_id ?? undefined,
        description: r.description ?? undefined,
        timestamp: r.timestamp,
        messages: [],
      })),
    );
  } catch (err: any) {
    console.error('[bolt-db] GET /api/chats:', err?.message);
    return json([], { status: 503 });
  }
}

// POST /api/chats — upsert
export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

  if (!isDbAvailable()) {
    return new Response(null, { status: 204 });
  }

  try {
    const body = (await request.json()) as any;

    if (!body?.id) {
      return json({ error: 'id is required' }, { status: 400 });
    }

    await ensureMigrated();
    const pool = await getDb();

    await pool.query(
      `INSERT INTO bolt_chats (id, url_id, description, messages, timestamp, metadata, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW())
       ON CONFLICT (id) DO UPDATE SET
         url_id      = EXCLUDED.url_id,
         description = EXCLUDED.description,
         messages    = EXCLUDED.messages,
         timestamp   = COALESCE(EXCLUDED.timestamp, bolt_chats.timestamp),
         metadata    = EXCLUDED.metadata,
         updated_at  = NOW()`,
      [
        body.id,
        body.urlId ?? null,
        body.description ?? null,
        JSON.stringify(body.messages ?? []),
        body.timestamp ?? null,
        body.metadata ? JSON.stringify(body.metadata) : null,
      ],
    );

    return new Response(null, { status: 204 });
  } catch (err: any) {
    console.error('[bolt-db] POST /api/chats:', err?.message);
    return new Response(null, { status: 503 });
  }
}
