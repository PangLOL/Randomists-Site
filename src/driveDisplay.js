// Fullscreen and landscape lock while driving. Browsers differ: a lock is
// reported only when screen.orientation.lock actually resolves.

const rotatePrompt = () => document.getElementById('rotate-prompt');

let drivingDisplay = false;
let enteredFullscreen = false;
let orientationLocked = false;

function touchPhone() {
  return navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches;
}

function portrait() {
  return window.innerHeight > window.innerWidth;
}

function syncRotatePrompt() {
  const prompt = rotatePrompt();
  if (!prompt) return;
  const show = drivingDisplay && touchPhone() && portrait() && !orientationLocked;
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

window.addEventListener('resize', syncRotatePrompt);
window.addEventListener('orientationchange', syncRotatePrompt);
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement) {
    enteredFullscreen = false;
    orientationLocked = false;
  }
  syncRotatePrompt();
});
