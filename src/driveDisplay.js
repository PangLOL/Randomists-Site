// Fullscreen and landscape lock while driving. Browsers differ: a lock is
// reported only when screen.orientation.lock actually resolves. When the
// browser cannot lock, driving holds its own landscape presentation so a
// portrait viewport does not turn the drive view back to portrait.

import { setGyroPresentationAngle } from './gyro.js';

const rotatePrompt = () => document.getElementById('rotate-prompt');

let drivingDisplay = false;
let enteredFullscreen = false;
let orientationLocked = false;

function touchPhone() {
  return navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches;
}

function portrait() {
  // iPhone fires orientationchange, and sometimes resize, while width and
  // height are still the previous orientation. Callers recheck after layout.
  const view = window.visualViewport;
  const width = view?.width || window.innerWidth;
  const height = view?.height || window.innerHeight;
  return height > width;
}

function holdLandscapePresentation() {
  const hold = drivingDisplay && portrait() && !orientationLocked;
  const changed = document.body.classList.contains('drive-landscape') !== hold;
  document.body.classList.toggle('drive-landscape', hold);
  // 90 degrees matches the CSS rotation used to hold landscape.
  setGyroPresentationAngle(hold ? 90 : null);
  if (changed) window.dispatchEvent(new Event('resize'));
}

function syncRotatePrompt() {
  const prompt = rotatePrompt();
  if (!prompt) return;
  const held = document.body.classList.contains('drive-landscape');
  const show = drivingDisplay && touchPhone() && portrait() && !orientationLocked && !held;
  prompt.hidden = !show;
}

async function lockLandscape() {
  const orientation = screen.orientation;
  if (!orientation || typeof orientation.lock !== 'function') {
    orientationLocked = false;
    syncRotatePrompt();
    return false;
  }
  try {
    await orientation.lock('landscape');
    orientationLocked = true;
  } catch {
    orientationLocked = false;
  }
  holdLandscapePresentation();
  syncRotatePrompt();
  return orientationLocked;
}

export function enterDriveDisplay() {
  drivingDisplay = true;
  orientationLocked = false;
  const root = document.documentElement;
  const request = root.requestFullscreen || root.webkitRequestFullscreen;
  if (typeof request === 'function') {
    Promise.resolve(request.call(root, { navigationUI: 'hide' }))
      .then(() => {
        enteredFullscreen = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
        return lockLandscape();
      })
      .catch(() => {
        enteredFullscreen = false;
        return lockLandscape();
      });
  } else {
    enteredFullscreen = false;
    lockLandscape();
  }
  holdLandscapePresentation();
  syncRotatePrompt();
}

export function leaveDriveDisplay() {
  drivingDisplay = false;
  orientationLocked = false;
  try {
    screen.orientation?.unlock?.();
  } catch {
    // Unlock is missing on the same browsers that cannot lock.
  }
  const active = document.fullscreenElement || document.webkitFullscreenElement;
  if (enteredFullscreen && active) {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    Promise.resolve(exit?.call(document)).catch(() => {});
  }
  enteredFullscreen = false;
  holdLandscapePresentation();
  syncRotatePrompt();
}

export function driveDisplayState() {
  return {
    drivingDisplay,
    enteredFullscreen,
    orientationLocked,
    fullscreen: Boolean(document.fullscreenElement || document.webkitFullscreenElement),
    orientation: screen.orientation?.type || null,
  };
}

let holdSyncTimer = 0;
function syncHoldAfterLayout() {
  holdLandscapePresentation();
  syncRotatePrompt();
  requestAnimationFrame(() => {
    holdLandscapePresentation();
    syncRotatePrompt();
  });
  window.clearTimeout(holdSyncTimer);
  holdSyncTimer = window.setTimeout(() => {
    holdLandscapePresentation();
    syncRotatePrompt();
  }, 350);
}

window.addEventListener('resize', syncHoldAfterLayout);
window.addEventListener('orientationchange', syncHoldAfterLayout);
window.visualViewport?.addEventListener('resize', syncHoldAfterLayout);
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement) {
    enteredFullscreen = false;
    orientationLocked = false;
  }
  syncHoldAfterLayout();
});
