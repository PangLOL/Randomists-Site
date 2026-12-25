// Shared lap leaderboard. Preview deploy:
//   npx wrangler deploy --config wrangler.leaderboard.jsonc
// Production deploy:
//   npx wrangler deploy --config wrangler.leaderboard.production.jsonc
// Neither config adds a route on randomists.com. Pages stays a static site.

import {
  BOARD_KEY,
  insertLap,
  normalizeBoard,
  sanitizeName,
  sanitizeTimeMs,
} from '../shared/leaderboard.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store',
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS },
  });
}

async function readBoard(env) {
  if (!env.LEADERBOARD) return [];
  const stored = await env.LEADERBOARD.get(BOARD_KEY, { cacheTtl: 30 });
  if (!stored) return [];
  try {
    return normalizeBoard(JSON.parse(stored));
  } catch {
    return [];
  }
}

async function writeBoard(env, entries) {
  await env.LEADERBOARD.put(BOARD_KEY, JSON.stringify({ entries }));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (url.pathname === '/' && request.method === 'GET') {
      return json({ service: env.SERVICE_NAME || 'randomists-leaderboard-preview', places: 10 });
    }
    if (url.pathname !== '/leaderboard') return json({ error: 'Not found' }, 404);

    if (request.method === 'GET') {
      const entries = await readBoard(env);
      return json({ entries, shared: Boolean(env.LEADERBOARD) });
    }

    if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
    if (!env.LEADERBOARD) return json({ error: 'Leaderboard store is not bound' }, 503);

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Bad JSON' }, 400);
    }

    const name = sanitizeName(body?.name);
    if (!name.ok) return json({ error: name.reason }, 400);
    const time = sanitizeTimeMs(body?.timeMs);
    if (!time.ok) return json({ error: time.reason }, 400);

    const current = await readBoard(env);
    const result = insertLap(current, {
      name: name.name,
      timeMs: time.timeMs,
      at: Date.now(),
      id: crypto.randomUUID(),
    });
    if (!result.ok) return json({ error: result.reason, entries: result.entries }, 409);
    await writeBoard(env, result.entries);
    console.log(JSON.stringify({
      level: 'info',
      event: 'lap_record',
      rank: result.rank,
      timeMs: time.timeMs,
    }));
    return json({ entries: result.entries, rank: result.rank, entry: result.entry, shared: true });
  },
};
