import {
  insertLap,
  lapEarnsPlace,
  normalizeBoard,
  parseStoredPlayerName,
  PLAYER_NAME_KEY,
  qualifies,
  rankForTime,
} from '../shared/leaderboard.js';
import { PREVIEW_WORKER_ORIGIN, workerOrigin } from './roomClient.js';

export const PREVIEW_LEADERBOARD_ORIGIN = 'https://randomists-leaderboard-preview.randomist.workers.dev';
export const PRODUCTION_LEADERBOARD_ORIGIN = 'https://randomists-leaderboard.randomist.workers.dev';
const LOCAL_KEY = 'randomists.lap-board.local';
const WAITING_ROOM_NAME_KEY = 'randomists.playerName';

function localBoard() {
  try {
    return normalizeBoard(JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]'));
  } catch {
    return [];
  }
}

function saveLocalBoard(entries) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(entries));
  } catch {
    // Private mode can block storage. The in-memory copy still works for this visit.
  }
}

export function storedPlayerName() {
  try {
    return parseStoredPlayerName(localStorage.getItem(PLAYER_NAME_KEY))
      || parseStoredPlayerName(localStorage.getItem(WAITING_ROOM_NAME_KEY));
  } catch {
    return '';
  }
}

function productionHost() {
  const host = location.hostname;
  return host === 'randomists.com' || host === 'www.randomists.com' || host === 'randomists-site.pages.dev';
}

export function leaderboardOrigin() {
  if (import.meta.env.DEV) return '';
  if (productionHost()) return PRODUCTION_LEADERBOARD_ORIGIN;
  const room = workerOrigin();
  if (room && room !== PREVIEW_WORKER_ORIGIN) return room;
  return PREVIEW_LEADERBOARD_ORIGIN;
}

async function requestBoard(path, options) {
  const origin = leaderboardOrigin();
  const url = `${origin}${path}`;
  const response = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || 'Leaderboard request failed');
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

export async function fetchLeaderboard() {
  try {
    const data = await requestBoard('/leaderboard', { method: 'GET' });
    const entries = normalizeBoard(data.entries);
    saveLocalBoard(entries);
    return { entries, shared: true };
  } catch {
    return { entries: localBoard(), shared: false };
  }
}

export async function submitLapTime({ name, timeMs }) {
  try {
    const data = await requestBoard('/leaderboard', {
      method: 'POST',
      body: JSON.stringify({ name, timeMs }),
    });
    const entries = normalizeBoard(data.entries);
    saveLocalBoard(entries);
    return { ok: true, shared: true, entries, rank: data.rank, entry: data.entry };
  } catch (error) {
    if (error.status && error.status < 500 && error.data) {
      return {
        ok: false,
        shared: true,
        reason: error.data.error || error.message,
        entries: normalizeBoard(error.data.entries),
        rank: error.data.rank ?? null,
      };
    }
    const result = insertLap(localBoard(), { name, timeMs, at: Date.now() });
    if (result.ok) saveLocalBoard(result.entries);
    return { ...result, shared: false };
  }
}

export function previewRank(entries, timeMs) {
  return rankForTime(entries, timeMs);
}

export function lapQualifies(entries, timeMs) {
  return qualifies(entries, timeMs);
}

export function lapMakesBoard(entries, name, timeMs) {
  return lapEarnsPlace(entries, name, timeMs);
}
