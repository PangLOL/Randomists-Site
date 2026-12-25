export const BOARD_SIZE = 10;
export const NAME_MAX = 16;
export const MIN_LAP_MS = 20000;
export const MAX_LAP_MS = 30 * 60 * 1000;
export const BOARD_KEY = 'shajing-lap-board';

// Waiting-room participation booth writes this key. Circuit lap records read it.
// Value is a JSON object: {"name":"<display name>"}.
// A plain string is also accepted so a booth can store the name alone.
export const PLAYER_NAME_KEY = 'randomists.player.name';

export function parseStoredPlayerName(raw) {
  if (raw == null) return '';
  const text = String(raw).trim();
  if (!text) return '';
  if (text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text);
      const named = sanitizeName(parsed?.name);
      return named.ok ? named.name : '';
    } catch {
      return '';
    }
  }
  const named = sanitizeName(text);
  return named.ok ? named.name : '';
}

export function formatStoredPlayerName(name) {
  const named = sanitizeName(name);
  if (!named.ok) return null;
  return JSON.stringify({ name: named.name });
}

export function sanitizeName(value) {
  const name = String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!name) return { ok: false, reason: 'Name cannot be empty.' };
  if (name.length > NAME_MAX) return { ok: false, reason: `Name must be ${NAME_MAX} characters or fewer.` };
  return { ok: true, name };
}

export function sanitizeTimeMs(value) {
  const timeMs = Math.round(Number(value));
  if (!Number.isFinite(timeMs) || timeMs < MIN_LAP_MS || timeMs > MAX_LAP_MS) {
    return { ok: false, reason: 'Lap time is out of range.' };
  }
  return { ok: true, timeMs };
}

export function normalizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = sanitizeName(raw.name);
  const time = sanitizeTimeMs(raw.timeMs);
  if (!name.ok || !time.ok) return null;
  const at = Number(raw.at);
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `${name.name}-${time.timeMs}-${Number.isFinite(at) ? at : 0}`,
    name: name.name,
    timeMs: time.timeMs,
    at: Number.isFinite(at) ? at : 0,
  };
}

export function sortBoard(entries) {
  return [...entries].sort((a, b) => a.timeMs - b.timeMs || a.at - b.at || a.name.localeCompare(b.name));
}

export function normalizeBoard(raw) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.entries) ? raw.entries : [];
  return sortBoard(list.map(normalizeEntry).filter(Boolean)).slice(0, BOARD_SIZE);
}

export function rankForTime(entries, timeMs) {
  const board = normalizeBoard(entries);
  const time = sanitizeTimeMs(timeMs);
  if (!time.ok) return null;
  let rank = 1;
  for (const entry of board) {
    if (time.timeMs < entry.timeMs) return rank;
    rank += 1;
  }
  return board.length < BOARD_SIZE ? board.length + 1 : null;
}

export function qualifies(entries, timeMs) {
  return rankForTime(entries, timeMs) != null;
}

export function entryForName(entries, name) {
  const named = sanitizeName(name);
  if (!named.ok) return null;
  const board = normalizeBoard(entries);
  const index = board.findIndex((entry) => entry.name.toLowerCase() === named.name.toLowerCase());
  if (index < 0) return null;
  return { entry: board[index], rank: index + 1 };
}

export function lapEarnsPlace(entries, name, timeMs) {
  const time = sanitizeTimeMs(timeMs);
  if (!time.ok) return false;
  const held = entryForName(entries, name);
  if (held) return time.timeMs < held.entry.timeMs;
  return qualifies(entries, time.timeMs);
}

export function insertLap(entries, lap) {
  const name = sanitizeName(lap?.name);
  const time = sanitizeTimeMs(lap?.timeMs);
  if (!name.ok) return { ok: false, reason: name.reason, entries: normalizeBoard(entries) };
  if (!time.ok) return { ok: false, reason: time.reason, entries: normalizeBoard(entries) };
  const current = normalizeBoard(entries);
  const held = entryForName(current, name.name);
  if (held && time.timeMs >= held.entry.timeMs) {
    return {
      ok: false,
      reason: 'That lap did not improve this name\'s record.',
      entries: current,
      rank: held.rank,
    };
  }
  if (!held && !qualifies(current, time.timeMs)) {
    return { ok: false, reason: 'That lap did not make the top 10.', entries: current, rank: null };
  }
  const at = Number.isFinite(Number(lap.at)) ? Number(lap.at) : Date.now();
  const id = typeof lap.id === 'string' && lap.id ? lap.id : `${at}-${Math.random().toString(36).slice(2, 10)}`;
  const without = held ? current.filter((entry) => entry.id !== held.entry.id) : current;
  const next = normalizeBoard([...without, { id, name: name.name, timeMs: time.timeMs, at }]);
  const rank = next.findIndex((entry) => entry.id === id) + 1;
  if (!rank) {
    return { ok: false, reason: 'That lap did not make the top 10.', entries: current, rank: null };
  }
  return { ok: true, entries: next, rank, entry: next[rank - 1] };
}

export function formatLapTime(ms) {
  const total = Math.max(0, Math.round(Number(ms) || 0));
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const millis = total % 1000;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}
