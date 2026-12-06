// Browser side of one room. Opening the site with no ?room= never connects.

import { configHash, diffConfig, normalizeConfig } from '../shared/avatarConfig.js';
import { POSE_INTERVAL_MS } from '../shared/pose.js';
import { buildPoseFrame, normalizeRoomCode, ROOM_LIMIT } from '../shared/protocol.js';

const SERVER_KEY = 'randomists.multiplayer.url';

// Set after `npx wrangler deploy` if the Pages preview should find the worker
// without pasting the origin. Empty until that deploy exists.
export const PREVIEW_WORKER_ORIGIN = '';

export function workerOrigin() {
  const fromEnv = import.meta.env.VITE_MULTIPLAYER_URL;
  if (typeof fromEnv === 'string' && fromEnv.trim()) return fromEnv.trim().replace(/\/$/, '');
  if (import.meta.env.DEV) return '';
  try {
    const stored = localStorage.getItem(SERVER_KEY);
    if (stored && stored.trim()) return stored.trim().replace(/\/$/, '');
  } catch {
    // Private mode can block storage. The room panel field still works for this visit.
  }
  return PREVIEW_WORKER_ORIGIN;
}

export function setWorkerOrigin(value) {
  let next = '';
  try {
    const url = new URL(String(value || '').trim());
    if (url.protocol === 'https:' || url.protocol === 'http:') next = url.origin;
  } catch {
    next = '';
  }
  if (!next) localStorage.removeItem(SERVER_KEY);
  else localStorage.setItem(SERVER_KEY, next);
  return next;
}

// A copied room link can carry the worker origin so the other device
// does not need the address typed in again. Dev stays on the local proxy.
export function applyLinkedServer() {
  if (import.meta.env.DEV) return '';
  const server = new URLSearchParams(location.search).get('server');
  if (!server) return workerOrigin();
  return setWorkerOrigin(server);
}

function httpBase() {
  return workerOrigin() || location.origin;
}

function wsBase() {
  return httpBase().replace(/^http/i, 'ws');
}

export function roomLink(code) {
  const url = new URL(location.href);
  url.searchParams.set('room', code);
  const origin = workerOrigin();
  if (origin && origin !== location.origin) url.searchParams.set('server', origin);
  else url.searchParams.delete('server');
  return url.toString();
}

export function createRoomClient({ getPose, getConfig, onEvent, onStatus }) {
  let socket = null;
  let roomCode = '';
  let selfId = '';
  let hash = '';
  let seq = 0;
  let timer = 0;
  let wantRoom = '';
  let retries = 0;
  let lastSent = '';
  let helloSent = false;
  const queued = [];
  const asked = new Map();

  function status(patch) {
    onStatus?.({
      code: roomCode,
      connected: Boolean(helloSent && socket?.readyState === WebSocket.OPEN),
      connecting: Boolean(wantRoom) && !helloSent,
      ...patch,
    });
  }

  function stopTimer() {
    if (timer) window.clearInterval(timer);
    timer = 0;
  }

  function send(message) {
    if (socket?.readyState !== WebSocket.OPEN) return;
    if (!helloSent) {
      if (message.t !== 'hello') {
        queued.push(message);
        return;
      }
      helloSent = true;
      socket.send(JSON.stringify(message));
      for (const item of queued.splice(0)) socket.send(JSON.stringify(item));
      status({ connected: true, connecting: false });
      return;
    }
    socket.send(JSON.stringify(message));
  }

  async function refreshHash() {
    hash = await configHash(normalizeConfig(getConfig()));
    return hash;
  }

  function startPoses() {
    stopTimer();
    let lastPoseAt = 0;
    timer = window.setInterval(() => {
      if (!helloSent || socket?.readyState !== WebSocket.OPEN || document.hidden) return;
      const pose = getPose();
      const stamp = [
        pose.x.toFixed(2),
        pose.y.toFixed(2),
        pose.z.toFixed(2),
        pose.yaw.toFixed(2),
        pose.sitting ? '1' : '0',
        hash,
      ].join('|');
      const now = performance.now();
      if (stamp === lastSent && now - lastPoseAt < 500) return;
      lastSent = stamp;
      lastPoseAt = now;
      seq += 1;
      const frame = buildPoseFrame(selfId, pose, hash, seq);
      if (frame) send(frame);
    }, POSE_INTERVAL_MS);
  }

  function handle(message) {
    if (!message || typeof message !== 'object') return;
    if (message.t === 'need') {
      void refreshHash().then((next) => {
        send({ t: 'config', config: normalizeConfig(getConfig()), hash: next });
      });
      return;
    }
    onEvent?.(message);
  }

  function connect(code) {
    const normal = normalizeRoomCode(code);
    if (!normal) {
      onEvent?.({ t: 'error', message: 'Enter a 4-character room code.' });
      return;
    }
    wantRoom = normal;
    roomCode = normal;
    selfId = '';
    helloSent = false;
    queued.length = 0;
    if (socket) {
      socket.onclose = null;
      socket.close();
    }
    status({ connecting: true, connected: false, code: normal });
    const next = new WebSocket(`${wsBase()}/rooms/${normal}/ws`);
    socket = next;
    next.onopen = async () => {
      if (socket !== next) return;
      selfId = crypto.randomUUID();
      await refreshHash();
      if (socket !== next) return;
      send({
        t: 'hello',
        id: selfId,
        config: normalizeConfig(getConfig()),
        hash,
        pose: getPose(),
      });
      startPoses();
    };
    next.onmessage = (event) => {
      if (socket !== next) return;
      try {
        handle(JSON.parse(event.data));
      } catch {
        // Ignore a frame that is not JSON.
      }
    };
    next.onerror = () => {
      if (socket !== next) return;
      status({ connected: false, connecting: false });
    };
    next.onclose = (event) => {
      if (socket !== next) return;
      stopTimer();
      helloSent = false;
      selfId = '';
      status({ connected: false, connecting: false });
      const refused = event.code === 1008 || event.code === 1013 || event.code === 1009;
      if (refused) {
        wantRoom = '';
        onEvent?.({ t: 'error', message: event.reason || 'Could not join that room.' });
        return;
      }
      if (wantRoom === normal && retries < 3) {
        retries += 1;
        window.setTimeout(() => {
          if (wantRoom === normal) connect(normal);
        }, 700);
        return;
      }
      if (wantRoom === normal) {
        wantRoom = '';
        onEvent?.({ t: 'error', message: 'Could not stay in the room. You are walking alone.' });
      }
    };
  }

  return {
    code() {
      return roomCode;
    },
    async create() {
      let response;
      try {
        response = await fetch(`${workerOrigin()}/rooms`, { method: 'POST' });
      } catch {
        onEvent?.({ t: 'error', message: 'The room server is not reachable.' });
        return '';
      }
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.code) {
        onEvent?.({ t: 'error', message: body.error || 'Could not create a room.' });
        return '';
      }
      retries = 0;
      connect(body.code);
      return body.code;
    },
    async join(code) {
      const normal = normalizeRoomCode(String(code || '').replace(/\s+/g, ''));
      if (!normal) {
        onEvent?.({ t: 'error', message: 'Enter a 4-character room code.' });
        return;
      }
      try {
        const response = await fetch(`${workerOrigin()}/rooms/${normal}`);
        const body = await response.json().catch(() => ({}));
        if (response.status === 404) {
          onEvent?.({ t: 'error', message: 'No room with that code.' });
          return;
        }
        if (!response.ok) {
          onEvent?.({ t: 'error', message: body.error || 'Could not join that room.' });
          return;
        }
        if (body.members >= ROOM_LIMIT) {
          onEvent?.({ t: 'error', message: 'That room is full (16).' });
          return;
        }
      } catch {
        onEvent?.({ t: 'error', message: 'The room server is not reachable.' });
        return;
      }
      retries = 0;
      connect(normal);
    },
    leave() {
      wantRoom = '';
      roomCode = '';
      selfId = '';
      helloSent = false;
      queued.length = 0;
      stopTimer();
      if (socket) {
        socket.onclose = null;
        socket.close();
        socket = null;
      }
      const url = new URL(location.href);
      url.searchParams.delete('room');
      history.replaceState(null, '', url);
      status({ connected: false, connecting: false, code: '' });
      onEvent?.({ t: 'cleared' });
    },
    notePeerHash(id, peerHash) {
      const previous = asked.get(id);
      if (previous?.hash === peerHash && performance.now() - previous.at < 1000) return;
      asked.set(id, { hash: peerHash, at: performance.now() });
      send({ t: 'need', id, hash: peerHash });
    },
    async publish(previous, next) {
      const patch = diffConfig(previous, next);
      if (!Object.keys(patch).length) return;
      hash = await configHash(next);
      send({ t: 'delta', patch, hash });
    },
  };
}
