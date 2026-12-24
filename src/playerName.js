// The waiting-room booth stores the display name as a plain trimmed string.
// `randomists.playerName` is the key this branch was asked to write.
// The lap-record branch reads `randomists.player.name` and accepts that same
// plain string, so both keys are kept in step until the boards share one key.
export const PLAYER_NAME_KEY = 'randomists.playerName';
export const LAP_PLAYER_NAME_KEY = 'randomists.player.name';
export const NAME_MAX = 16;

function storageOrNull(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

export function cleanPlayerName(value) {
  const name = String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!name) return { ok: false, reason: 'Enter a name.' };
  if (name.length > NAME_MAX) return { ok: false, reason: `Use ${NAME_MAX} characters or fewer.` };
  return { ok: true, name };
}

function nameFromStored(raw) {
  if (raw == null) return '';
  const text = String(raw).trim();
  if (!text) return '';
  if (text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text);
      const named = cleanPlayerName(parsed?.name);
      return named.ok ? named.name : '';
    } catch {
      return '';
    }
  }
  const named = cleanPlayerName(text);
  return named.ok ? named.name : '';
}

export function readPlayerName(storage) {
  const store = storageOrNull(storage);
  if (!store) return '';
  try {
    return nameFromStored(store.getItem(PLAYER_NAME_KEY))
      || nameFromStored(store.getItem(LAP_PLAYER_NAME_KEY));
  } catch {
    return '';
  }
}

export function savePlayerName(value, storage) {
  const named = cleanPlayerName(value);
  if (!named.ok) return named;
  const store = storageOrNull(storage);
  if (!store) return { ok: false, reason: 'This browser cannot save a name.' };
  try {
    store.setItem(PLAYER_NAME_KEY, named.name);
    store.setItem(LAP_PLAYER_NAME_KEY, named.name);
  } catch {
    return { ok: false, reason: 'This browser cannot save a name.' };
  }
  return named;
}
