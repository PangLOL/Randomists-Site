// Preview-only room server. Deploy with:
//   npx wrangler deploy --config wrangler.jsonc
// The worker name is randomists-multiplayer-preview. It has no route on
// randomists.com and it does not change the Pages project.

import { DurableObject } from 'cloudflare:workers';
import { configHash, normalizeConfig } from '../shared/avatarConfig.js';
import { MAX_MESSAGE_CHARS, normalizeRoomCode, randomRoomCode, ROOM_LIMIT, sanitizePose } from '../shared/protocol.js';
import { membersFromStored, RoomSession } from './roomSession.js';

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

function empty(status, extra = {}) {
  return new Response(null, { status, headers: { ...CORS, ...extra } });
}

async function acceptHello(message) {
  if (!message || message.t !== 'hello') return { ok: false, reason: 'Expected hello' };
  if (typeof message.id !== 'string' || message.id.length < 8 || message.id.length > 64) {
    return { ok: false, reason: 'Bad id' };
  }
  if (!message.config || typeof message.config !== 'object') return { ok: false, reason: 'Bad config' };
  const config = normalizeConfig(message.config);
  const hash = await configHash(config);
  return {
    ok: true,
    id: message.id,
    config,
    hash,
    pose: sanitizePose(message.pose),
    hashMismatch: typeof message.hash === 'string' && message.hash !== hash,
  };
}

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.session = null;
    ctx.blockConcurrencyWhile(async () => {
      ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS member (
          id TEXT PRIMARY KEY,
          config TEXT NOT NULL,
          hash TEXT NOT NULL,
          pose TEXT,
          seen INTEGER NOT NULL
        )
      `);
    });
  }

  boot() {
    if (this.session) return;
    const rows = this.ctx.storage.sql.exec('SELECT id, config, hash, pose FROM member').toArray();
    const live = [];
    for (const socket of this.ctx.getWebSockets()) {
      const attachment = socket.deserializeAttachment();
      if (attachment?.id) live.push({ id: attachment.id, pose: attachment.pose || null });
    }
    const liveIds = new Set(live.map((socket) => socket.id));
    const members = membersFromStored(rows, live);
    this.session = new RoomSession(members);
    for (const row of rows) {
      if (liveIds.has(row.id)) continue;
      this.ctx.storage.sql.exec('DELETE FROM member WHERE id = ?', row.id);
      this.broadcast({ t: 'left', id: row.id });
    }
  }

  liveCount() {
    let count = 0;
    for (const socket of this.ctx.getWebSockets()) {
      if (socket.deserializeAttachment()?.id) count += 1;
    }
    return count;
  }

  socketFor(id) {
    for (const socket of this.ctx.getWebSockets()) {
      if (socket.deserializeAttachment()?.id === id) return socket;
    }
    return null;
  }

  broadcast(message, except = null) {
    const data = JSON.stringify(message);
    for (const socket of this.ctx.getWebSockets()) {
      if (socket === except) continue;
      try {
        socket.send(data);
      } catch {
        // A closing socket is removed on its own close event.
      }
    }
  }

  persist(id) {
    const member = this.session.get(id);
    if (!member) return;
    this.ctx.storage.sql.exec('DELETE FROM member WHERE id = ?', id);
    this.ctx.storage.sql.exec(
      'INSERT INTO member (id, config, hash, pose, seen) VALUES (?, ?, ?, ?, ?)',
      id,
      JSON.stringify(member.config),
      member.hash,
      member.pose ? JSON.stringify(member.pose) : null,
      Date.now(),
    );
  }

  deliver(socket, id, outcome) {
    if (!outcome || outcome.drop) return;
    if (outcome.error) {
      socket.send(JSON.stringify({ t: 'error', message: outcome.error }));
      return;
    }
    if (outcome.pose) {
      const attachment = socket.deserializeAttachment() || {};
      attachment.id = id;
      attachment.pose = outcome.pose;
      socket.serializeAttachment(attachment);
    }
    if (outcome.persist) this.persist(id);
    if (outcome.sendToSelf) socket.send(JSON.stringify(outcome.sendToSelf));
    if (outcome.broadcastExcept) this.broadcast(outcome.broadcastExcept, socket);
    if (outcome.sendToId && outcome.message) {
      const target = this.socketFor(outcome.sendToId);
      if (target) target.send(JSON.stringify(outcome.message));
    }
  }

  async reserve() {
    this.boot();
    const existing = await this.ctx.storage.get('created');
    if (existing) return false;
    await this.ctx.storage.put('created', Date.now());
    return true;
  }

  async status() {
    this.boot();
    const created = await this.ctx.storage.get('created');
    if (!created) return { created: false, members: 0, limit: ROOM_LIMIT };
    return { created: true, members: this.liveCount(), limit: ROOM_LIMIT };
  }

  async fetch(request) {
    this.boot();
    if (request.headers.get('Upgrade') !== 'websocket') return this.status().then((info) => json(info));
    const created = await this.ctx.storage.get('created');
    if (!created) return json({ error: 'No such room' }, 404);
    if (this.ctx.getWebSockets().length >= ROOM_LIMIT) {
      console.log(JSON.stringify({ level: 'info', event: 'room_full', limit: ROOM_LIMIT }));
      return json({ error: 'full', limit: ROOM_LIMIT }, 403);
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ id: null, pose: null });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(socket, message) {
    this.boot();
    const text = typeof message === 'string' ? message : new TextDecoder().decode(message);
    if (text.length > MAX_MESSAGE_CHARS) {
      socket.close(1009, 'Message too large');
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      socket.close(1008, 'Bad message');
      return;
    }
    const attachment = socket.deserializeAttachment() || {};
    if (!attachment.id) {
      await this.hello(socket, parsed);
      return;
    }
    const outcome = await this.session.handle(attachment.id, parsed);
    this.deliver(socket, attachment.id, outcome);
  }

  async hello(socket, message) {
    const accepted = await acceptHello(message);
    if (!accepted.ok) {
      socket.close(1008, accepted.reason);
      return;
    }
    if (this.liveCount() >= ROOM_LIMIT && !this.socketFor(accepted.id)) {
      socket.close(1013, 'Room is full');
      return;
    }
    // Claim the id before closing the previous socket so its close handler
    // sees the replacement and does not announce a leave.
    socket.serializeAttachment({ id: accepted.id, pose: accepted.pose });
    for (const other of this.ctx.getWebSockets()) {
      if (other !== socket && other.deserializeAttachment()?.id === accepted.id) {
        other.close(4000, 'Replaced');
      }
    }
    const result = this.session.join(accepted);
    if (!result.ok) {
      socket.serializeAttachment({ id: null, pose: null });
      socket.close(1013, 'Room is full');
      return;
    }
    this.persist(accepted.id);
    const welcome = result.welcome;
    welcome.peers = welcome.peers.filter((peer) => this.socketFor(peer.id));
    socket.send(JSON.stringify(welcome));
    if (accepted.hashMismatch) socket.send(JSON.stringify({ t: 'need' }));
    this.broadcast(result.joined, socket);
    console.log(JSON.stringify({
      level: 'info',
      event: 'room_join',
      members: this.session.size(),
      limit: ROOM_LIMIT,
    }));
  }

  async webSocketClose(socket, code, reason, wasClean) {
    this.boot();
    const attachment = socket.deserializeAttachment();
    const sendable = code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code);
    try {
      if (sendable) socket.close(code, reason);
      else socket.close();
    } catch {
      // Already closed.
    }
    const id = attachment?.id;
    if (!id) return;
    const replaced = this.ctx.getWebSockets().some((other) => {
      return other !== socket && other.deserializeAttachment()?.id === id;
    });
    if (replaced) return;
    const left = this.session.leave(id);
    this.ctx.storage.sql.exec('DELETE FROM member WHERE id = ?', id);
    if (left) this.broadcast(left);
    if (!wasClean) {
      console.log(JSON.stringify({ level: 'info', event: 'room_leave', code }));
    }
  }

  async webSocketError(socket, error) {
    console.log(JSON.stringify({
      level: 'error',
      event: 'ws_error',
      message: error instanceof Error ? error.message : String(error),
    }));
    try {
      socket.close(1011, 'error');
    } catch {
      // Already closed.
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return empty(204);
    if (url.pathname === '/' && request.method === 'GET') {
      return json({
        service: 'randomists-multiplayer-preview',
        roomLimit: ROOM_LIMIT,
      });
    }
    if (url.pathname === '/rooms' && request.method === 'POST') {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const code = randomRoomCode();
        const created = await env.ROOM.getByName(code).reserve();
        if (created) return json({ code, limit: ROOM_LIMIT });
      }
      return json({ error: 'Could not create a room' }, 503);
    }
    const match = url.pathname.match(/^\/rooms\/([^/]+)(\/ws)?$/);
    if (!match) return json({ error: 'Not found' }, 404);
    const code = normalizeRoomCode(decodeURIComponent(match[1]));
    if (!code) return json({ error: 'Bad room code' }, 400);
    const stub = env.ROOM.getByName(code);
    if (match[2] === '/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') return json({ error: 'Expected WebSocket' }, 426);
      return stub.fetch(request);
    }
    if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
    const info = await stub.status();
    if (!info.created) return json({ error: 'No such room', code }, 404);
    return json({ ...info, code });
  },
};
