import { json, type ActionFunctionArgs, type LoaderFunctionArgs } from '@remix-run/cloudflare';
import { ensureMigrated, getDb, isDbAvailable } from '~/lib/db/connection.server';

// GET /api/chats/:id/snapshot
export async function loader({ params }: LoaderFunctionArgs) {
  const id = params.id;

  if (!id) {
    return json({ error: 'id required' }, { status: 400 });
  }

  if (!isDbAvailable()) {
    return json({ error: 'Database not configured' }, { status: 503 });
  }

  try {
    await ensureMigrated();
    const pool = await getDb();

    const { rows } = await pool.query(
      `SELECT bs.chat_index, bs.files, bs.summary
       FROM bolt_snapshots bs
       JOIN bolt_chats bc ON bc.id = bs.chat_id
       WHERE bc.id = $1 OR bc.url_id = $1 LIMIT 1`,
      [id],
    );

    if (rows.length === 0) {
      return json({ error: 'Not found' }, { status: 404 });
    }

    const r = rows[0];

    return json({
      chatIndex: r.chat_index,
      files: r.files ?? {},
      summary: r.summary ?? undefined,
    });
  } catch (err: any) {
    console.error('[bolt-db] GET snapshot:', err?.message);
    return json({ error: 'Database error' }, { status: 503 });
  }
}

// POST /api/chats/:id/snapshot
export async function action({ request, params }: ActionFunctionArgs) {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

  const id = params.id;

  if (!id) {
    return json({ error: 'id required' }, { status: 400 });
  }

  if (!isDbAvailable()) {
    return new Response(null, { status: 204 });
  }

  try {
    const body = (await request.json()) as any;

    await ensureMigrated();
    const pool = await getDb();

    const { rows } = await pool.query(
      `SELECT id FROM bolt_chats WHERE id = $1 OR url_id = $1 LIMIT 1`,
      [id],
    );

    if (rows.length === 0) {
      return json({ error: 'Chat not found' }, { status: 404 });
    }

    const chatId = rows[0].id;

    await pool.query(
      `INSERT INTO bolt_snapshots (chat_id, chat_index, files, summary, updated_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (chat_id) DO UPDATE SET
         chat_index = EXCLUDED.chat_index,
         files      = EXCLUDED.files,
         summary    = EXCLUDED.summary,
         updated_at = NOW()`,
      [chatId, body.chatIndex ?? '', JSON.stringify(body.files ?? {}), body.summary ?? null],
    );

    return new Response(null, { status: 204 });
  } catch (err: any) {
    console.error('[bolt-db] POST snapshot:', err?.message);
    return new Response(null, { status: 503 });
  }
}
