// Wire format for one room.
//
// hello / joined / config  — full character JSON, once
// delta                     — later slider, hat, or paint changes
// pose                      — position stream plus the config hash, never the paint

import { POSE_MIN_GAP_MS } from './pose.js';

export const ROOM_LIMIT = 16;
export const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const CODE_LENGTH = 4;
export const MAX_MESSAGE_CHARS = 96_000;
export { POSE_MIN_GAP_MS };

const POSE_KEYS = ['t', 'id', 'x', 'y', 'z', 'yaw', 'speed', 'sitting', 'hash', 'seq'];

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

export function randomRoomCode(bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH))) {
  let code = '';
  for (let index = 0; index < CODE_LENGTH; index += 1) {
    code += CODE_ALPHABET[bytes[index] % CODE_ALPHABET.length];
  }
  return code;
}

export function sanitizePose(input) {
  if (!input || typeof input !== 'object') return null;
  const x = Number(input.x);
  const y = Number(input.y);
  const z = Number(input.z);
  const yaw = Number(input.yaw);
  if (![x, y, z, yaw].every(Number.isFinite)) return null;
  const speed = Number(input.speed);
  return {
    x: round3(x),
    y: round3(y),
    z: round3(z),
    yaw: round3(yaw),
    speed: Number.isFinite(speed) ? round3(Math.min(80, Math.max(0, speed))) : 0,
    sitting: input.sitting === true,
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
    hash: typeof hash === 'string' ? hash : '',
    seq: Number.isFinite(Number(seq)) ? Number(seq) : 0,
  };
}

export function poseFrameKeys() {
  return POSE_KEYS;
}
