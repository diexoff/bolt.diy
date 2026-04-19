/**
 * serverStorage — persists bolt.diy chats server-side via Remix API routes
 * that connect to PostgreSQL (DATABASE_URL in .env.local).
 *
 * Falls back to IndexedDB-only mode when DATABASE_URL is not set
 * (the API routes return 503 and all functions here resolve silently).
 */

import type { Message } from 'ai';
import type { IChatMetadata, ChatHistoryItem } from './db';
import type { Snapshot } from './types';

// ── low-level fetch ───────────────────────────────────────────────────────────

async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(`/api/chats${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 503) {
    // DATABASE_URL not configured — silent no-op
    return res;
  }

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`serverStorage ${res.status}: ${body}`);
  }

  return res;
}

// ── public API ────────────────────────────────────────────────────────────────

/** List all chats (lightweight — no messages payload). */
export async function serverGetAll(): Promise<ChatHistoryItem[]> {
  try {
    const res = await apiFetch('');

    if (res.status === 503) {
      return [];
    }

    return (await res.json()) as ChatHistoryItem[];
  } catch (err) {
    console.warn('serverStorage.getAll failed:', err);
    return [];
  }
}

/** Save or update a chat. */
export async function serverSetMessages(
  id: string,
  messages: Message[],
  urlId?: string,
  description?: string,
  timestamp?: string,
  metadata?: IChatMetadata,
): Promise<void> {
  try {
    await apiFetch('', {
      method: 'POST',
      body: JSON.stringify({ id, messages, urlId, description, timestamp, metadata }),
    });
  } catch (err) {
    console.warn('serverStorage.setMessages failed:', err);
  }
}

/** Load a single chat by id or urlId (includes messages). */
export async function serverGetMessages(id: string): Promise<ChatHistoryItem | undefined> {
  try {
    const res = await apiFetch(`/${encodeURIComponent(id)}`);

    if (res.status === 503 || res.status === 404) {
      return undefined;
    }

    return (await res.json()) as ChatHistoryItem;
  } catch {
    return undefined;
  }
}

/** Delete a chat by id or urlId. */
export async function serverDeleteById(id: string): Promise<void> {
  try {
    await apiFetch(`/${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch (err) {
    console.warn('serverStorage.deleteById failed:', err);
  }
}

/** Load a snapshot for a chat. */
export async function serverGetSnapshot(chatId: string): Promise<Snapshot | undefined> {
  try {
    const res = await apiFetch(`/${encodeURIComponent(chatId)}/snapshot`);

    if (res.status === 503 || res.status === 404) {
      return undefined;
    }

    return (await res.json()) as Snapshot;
  } catch {
    return undefined;
  }
}

/** Save or update a snapshot for a chat. */
export async function serverSetSnapshot(chatId: string, snapshot: Snapshot): Promise<void> {
  try {
    await apiFetch(`/${encodeURIComponent(chatId)}/snapshot`, {
      method: 'POST',
      body: JSON.stringify(snapshot),
    });
  } catch (err) {
    console.warn('serverStorage.setSnapshot failed:', err);
  }
}

/**
 * Whether server storage is likely available.
 * Checked by probing /api/chats — resolves to false if server returns 503.
 * Used by Menu to decide which source to prefer for the chat list.
 */
let _serverAvailableCache: boolean | null = null;

export async function isServerStorageAvailable(): Promise<boolean> {
  if (_serverAvailableCache !== null) {
    return _serverAvailableCache;
  }

  try {
    const res = await fetch('/api/chats');
    _serverAvailableCache = res.status !== 503;
  } catch {
    _serverAvailableCache = false;
  }

  return _serverAvailableCache;
}
