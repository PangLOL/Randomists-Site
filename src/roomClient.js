// Browser side of one room. Opening the site with no ?room= never connects.

import { configHash, diffConfig, normalizeConfig } from '../shared/avatarConfig.js';
import { POSE_INTERVAL_MS } from '../shared/pose.js';
import {
  buildPoseFrame,
  isCreatedRoom,
  joinDecision,
  normalizeRoomCode,
  roomServerBase,
} from '../shared/protocol.js';

const SERVER_KEY = 'randomists.multiplayer.url';

// Pages preview of this branch. Phones join this worker without pasting it.
// workers.dev only. Not a route on randomists.com.
export const PREVIEW_WORKER_ORIGIN = 'https://randomists-multiplayer-preview.randomist.workers.dev';

export function workerOrigin() {
  const fromEnv = import.meta.env.VITE_MULTIPLAYER_URL;
  if (typeof fromEnv === 'string' && fromEnv.trim()) return fromEnv.trim().replace(/\/$/, '');
  if (import.meta.env.DEV) return '';
  try {
    const stored = localStorage.getItem(SERVER_KEY);
    if (stored && stored.trim()) {
      const url = new URL(stored.trim());
      if ((url.protocol === 'https:' || url.protocol === 'http:') && url.origin !== location.origin) {
        return url.origin;
      }
    }
  } catch {
    // Private mode can block storage. The baked preview origin still works.
  }
  return PREVIEW_WORKER_ORIGIN;
}

export function setWorkerOrigin(value) {
  let next = '';
  try {
    const url = new URL(String(value || '').trim());
    if ((url.protocol === 'https:' || url.protocol === 'http:') && url.origin !== location.origin) {
      next = url.origin;
    }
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

function serverBase() {
  return roomServerBase({
    configured: workerOrigin(),
    pageOrigin: location.origin,
    devSameOrigin: import.meta.env.DEV === true,
  });
}

const NOT_THE_ROOM_SERVER = 'This page is not the room server, so the room was not joined.';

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
        pose.ride || '',
        pose.rideId || '',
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

  function connect(code, base = serverBase()) {
    const normal = normalizeRoomCode(code);
    if (!normal) {
      onEvent?.({ t: 'error', message: 'Enter a 4-character room code.' });
      return;
    }
    if (!base) {
      onEvent?.({ t: 'error', message: NOT_THE_ROOM_SERVER });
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
    const next = new WebSocket(`${base.replace(/^http/i, 'ws')}/rooms/${normal}/ws`);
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
          if (wantRoom === normal) connect(normal, base);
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
      const base = serverBase();
      if (!base) {
        onEvent?.({ t: 'error', message: NOT_THE_ROOM_SERVER });
        return '';
      }
      let response;
      try {
        response = await fetch(`${base}/rooms`, { method: 'POST' });
      } catch {
        onEvent?.({ t: 'error', message: 'The room server is not reachable.' });
        return '';
      }
      const body = await response.json().catch(() => null);
      if (!response.ok || !isCreatedRoom(body)) {
        onEvent?.({ t: 'error', message: 'Could not create a room.' });
        return '';
      }
      retries = 0;
      connect(body.code, base);
      return body.code;
    },
    async join(code) {
      const normal = normalizeRoomCode(String(code || '').replace(/\s+/g, ''));
      if (!normal) {
        onEvent?.({ t: 'error', message: 'Enter a 4-character room code.' });
        return;
      }
      const base = serverBase();
      if (!base) {
        onEvent?.({ t: 'error', message: NOT_THE_ROOM_SERVER });
        return;
      }
      let response;
      try {
        response = await fetch(`${base}/rooms/${normal}`);
      } catch {
        onEvent?.({ t: 'error', message: 'The room server is not reachable.' });
        return;
      }
      const body = await response.json().catch(() => null);
      const decision = joinDecision(response.status, body);
      if (!decision.connect) {
        onEvent?.({ t: 'error', message: decision.message });
        return;
      }
      retries = 0;
      connect(normal, base);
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
