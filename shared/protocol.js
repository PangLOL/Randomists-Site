// Wire format for one room.
//
// hello / joined / config  — full character JSON, once
// delta                     — later slider, hat, suit paint, or kart paint changes
// pose                      — position stream plus the config hash, never the paint

import { POSE_MIN_GAP_MS } from './pose.js';

export const ROOM_LIMIT = 16;
export const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const CODE_LENGTH = 4;
export const MAX_MESSAGE_CHARS = 180_000;
export { POSE_MIN_GAP_MS };

const POSE_KEYS = ['t', 'id', 'x', 'y', 'z', 'yaw', 'speed', 'sitting', 'vx', 'vz', 'ride', 'rideId', 'hash', 'seq'];
const RIDE_KINDS = new Set(['kart', 'car']);
const RIDE_IDS = new Set(['personal', 'kart-red', 'kart-yellow', 'kart-blue', 'street', 'rally', 'timeattack']);

function round3(value) {
  return Math.round(value * 1000) / 1000;
}

export function normalizeRoomCode(raw) {
  if (typeof raw !== 'string') return '';
  const code = raw.trim().toUpperCase();
  if (code.length !== CODE_LENGTH) return '';
  for (const char of code) {
    if (!CODE_ALPHABET.includes(char)) return '';
  }
  return code;
}

// A real room lookup. The Pages app answers /rooms/* with the site HTML
// and status 200, which is not this shape.
export function isRoomLookup(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return false;
  if (body.created !== true) return false;
  if (typeof body.members !== 'number' || !Number.isFinite(body.members)) return false;
  if (typeof body.limit !== 'number' || !Number.isFinite(body.limit)) return false;
  if (typeof body.code !== 'string' || !normalizeRoomCode(body.code)) return false;
  return true;
}

// Whether a join may open a socket. Anything that is not a room payload
// stays single-player, including the Pages site answering for /rooms/*.
export function joinDecision(status, body) {
  if (status === 404) return { connect: false, message: 'No room with that code.' };
  if (!isRoomLookup(body)) {
    return { connect: false, message: 'This page is not the room server, so the room was not joined.' };
  }
  if (body.members >= ROOM_LIMIT) return { connect: false, message: 'That room is full (16).' };
  return { connect: true, message: '' };
}

export function isCreatedRoom(body) {
  return Boolean(body && typeof body === 'object' && !Array.isArray(body) && normalizeRoomCode(body.code));
}

// Dev may use the page origin because Vite proxies /rooms to the worker.
// A deployed page must not. An explicit origin that is the page itself is ignored.
export function roomServerBase({ configured, pageOrigin, devSameOrigin }) {
  const raw = typeof configured === 'string' ? configured.trim() : '';
  if (raw) {
    try {
      const url = new URL(raw);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
      if (url.origin === pageOrigin) return '';
      return url.origin;
    } catch {
      return '';
    }
  }
  if (devSameOrigin) return pageOrigin;
  return '';
}

// Lift a panel into the visible area while the iOS keyboard is open.
// Returns null when the keyboard is closed so the normal CSS position applies.
export function panelBoxAboveKeyboard({
  layoutHeight,
  visualHeight,
  visualOffsetTop,
  margin = 12,
}) {
  if (![layoutHeight, visualHeight, visualOffsetTop].every((value) => Number.isFinite(value))) return null;
  const covered = layoutHeight - (visualOffsetTop + visualHeight);
  if (covered < 80) return null;
  const top = Math.max(margin, visualOffsetTop + margin);
  const height = Math.max(160, visualHeight - margin * 2);
  return {
    top,
    height,
    keyboard: covered,
    bottom: top + height,
    visibleBottom: visualOffsetTop + visualHeight,
  };
}

export function randomRoomCode(bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH))) {
  let code = '';
  for (let index = 0; index < CODE_LENGTH; index += 1) {
    code += CODE_ALPHABET[bytes[index] % CODE_ALPHABET.length];
  }
  return code;
}

function clampSpeed(value) {
  return Number.isFinite(value) ? round3(Math.min(80, Math.max(-80, value))) : 0;
}

export function sanitizePose(input) {
  if (!input || typeof input !== 'object') return null;
  const x = Number(input.x);
  const y = Number(input.y);
  const z = Number(input.z);
  const yaw = Number(input.yaw);
  if (![x, y, z, yaw].every(Number.isFinite)) return null;
  const speed = Number(input.speed);
  const ride = RIDE_KINDS.has(input.ride) ? input.ride : '';
  const rideId = ride && RIDE_IDS.has(input.rideId) ? input.rideId : '';
  return {
    x: round3(x),
    y: round3(y),
    z: round3(z),
    yaw: round3(yaw),
    speed: Number.isFinite(speed) ? round3(Math.min(80, Math.max(0, speed))) : 0,
    sitting: input.sitting === true,
    vx: clampSpeed(Number(input.vx)),
    vz: clampSpeed(Number(input.vz)),
    ride,
    rideId,
  };
}

export function buildPoseFrame(id, pose, hash, seq) {
  const clean = sanitizePose(pose);
  if (!clean || typeof id !== 'string' || !id) return null;
  return {
    t: 'pose',
    id,
    x: clean.x,
    y: clean.y,
    z: clean.z,
    yaw: clean.yaw,
    speed: clean.speed,
    sitting: clean.sitting,
    vx: clean.vx,
    vz: clean.vz,
    ride: clean.ride,
    rideId: clean.rideId,
    hash: typeof hash === 'string' ? hash : '',
    seq: Number.isFinite(Number(seq)) ? Number(seq) : 0,
  };
}

export function poseFrameKeys() {
  return POSE_KEYS;
}
