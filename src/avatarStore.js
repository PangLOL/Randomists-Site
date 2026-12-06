import { exportConfig, normalizeConfig, STORAGE_KEY, defaultConfig } from '../shared/avatarConfig.js';

export function loadAvatarStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { config: defaultConfig(), backupDismissed: false, hasSave: false };
    const parsed = JSON.parse(raw);
    return {
      config: normalizeConfig(parsed),
      backupDismissed: parsed.backupDismissed === true,
      hasSave: true,
    };
  } catch {
    return { config: defaultConfig(), backupDismissed: false, hasSave: false };
  }
}

export function saveAvatarStore(config, backupDismissed) {
  const payload = {
    ...exportConfig(config),
    backupDismissed: Boolean(backupDismissed),
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

export function downloadAvatarBackup(config) {
  const json = JSON.stringify(exportConfig(config), null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'randomists-avatar.json';
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function readAvatarFile(file) {
  const text = await file.text();
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('That file is not an avatar backup.');
  }
  return normalizeConfig(parsed);
}
