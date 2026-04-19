import { json, type ActionFunctionArgs, type LoaderFunctionArgs } from '@remix-run/cloudflare';
import { ensureMigrated, getDb, isDbAvailable } from '~/lib/db/connection.server';

// GET /api/chats/:id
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
      `SELECT id, url_id, description, messages, timestamp, metadata
       FROM bolt_chats WHERE id = $1 OR url_id = $1 LIMIT 1`,
      [id],
    );

    if (rows.length === 0) {
      return json({ error: 'Not found' }, { status: 404 });
    }

    const r = rows[0];

    return json({
      id: r.id,
      urlId: r.url_id ?? undefined,
      description: r.description ?? undefined,
      messages: r.messages ?? [],
      timestamp: r.timestamp ?? undefined,
      metadata: r.metadata ?? undefined,
    });
  } catch (err: any) {
    console.error('[bolt-db] GET /api/chats/:id:', err?.message);
    return json({ error: 'Database error' }, { status: 503 });
  }
}

// DELETE /api/chats/:id
export async function action({ request, params }: ActionFunctionArgs) {
  if (request.method !== 'DELETE') {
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
    await ensureMigrated();
    const pool = await getDb();
    await pool.query(`DELETE FROM bolt_chats WHERE id = $1 OR url_id = $1`, [id]);

    return new Response(null, { status: 204 });
  } catch (err: any) {
    console.error('[bolt-db] DELETE /api/chats/:id:', err?.message);
    return new Response(null, { status: 503 });
  }
}
