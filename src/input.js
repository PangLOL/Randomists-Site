// Touch-first controls. The on-screen pad and A/B buttons are enough to
// play. Keyboard is an extra for desktop and is never required.
export function createInput() {
  // Chrome reports a pinch as a wheel event with ctrlKey set. iOS Safari
  // uses gesture* events, and a second tap within ~300ms double-tap zooms.
  // touch-action: none is not enough on those browsers by itself.
  const blockZoom = (event) => event.preventDefault();
  document.addEventListener('gesturestart', blockZoom, { passive: false });
  document.addEventListener('gesturechange', blockZoom, { passive: false });
  document.addEventListener('gestureend', blockZoom, { passive: false });
  window.addEventListener(
    'wheel',
    (event) => {
      if (event.ctrlKey) event.preventDefault();
    },
    { passive: false },
  );
  document.addEventListener(
    'touchmove',
    (event) => {
      if (event.touches.length > 1) event.preventDefault();
    },
    { passive: false },
  );
  let lastTap = 0;
  document.addEventListener(
    'touchend',
    (event) => {
      const now = Date.now();
      const clickable = event.target.closest?.('button, a');
      // A second tap on the view or the pad is what iOS turns into a page zoom.
      // Leave real buttons alone so their click still fires.
      if (!clickable && now - lastTap < 320) event.preventDefault();
      lastTap = now;
    },
    { passive: false },
  );
  const keys = new Set();
  const joy = { x: 0, y: 0 };
  const held = { a: false, b: false };
  const pressed = { a: false, b: false };
  let lookDx = 0;
  let lookDy = 0;
  let lookId = null;

  window.addEventListener('keydown', (event) => {
    keys.add(event.code);
    if (event.code === 'Space' || event.code === 'KeyE') {
      if (!event.repeat) pressed.a = true;
      held.a = true;
    }
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight' || event.code === 'KeyQ') {
      held.b = true;
    }
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
      event.preventDefault();
    }
  });
  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
    if (event.code === 'Space' || event.code === 'KeyE') held.a = false;
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight' || event.code === 'KeyQ') {
      held.b = false;
    }
  });

  const dpad = document.getElementById('dpad');
  const nub = dpad.querySelector('.gb-dpad-nub');
  let joyId = null;

  function setJoy(event) {
    const rect = dpad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let x = (event.clientX - cx) / (rect.width * 0.36);
    let y = -(event.clientY - cy) / (rect.height * 0.36);
    const mag = Math.hypot(x, y);
    if (mag > 1) {
      x /= mag;
      y /= mag;
    }
    joy.x = x;
    joy.y = y;
    nub.style.transform = `translate(calc(-50% + ${x * 32}px), calc(-50% + ${-y * 32}px))`;
  }

  function endJoy(event) {
    if (event.pointerId !== joyId) return;
    joyId = null;
    joy.x = 0;
    joy.y = 0;
    nub.style.transform = 'translate(-50%, -50%)';
  }

  dpad.addEventListener('pointerdown', (event) => {
    joyId = event.pointerId;
    dpad.setPointerCapture(event.pointerId);
    setJoy(event);
    event.preventDefault();
  });
  dpad.addEventListener('pointermove', (event) => {
    if (event.pointerId !== joyId) return;
    setJoy(event);
    event.preventDefault();
  });
  dpad.addEventListener('pointerup', endJoy);
  dpad.addEventListener('pointercancel', endJoy);

  function bindHold(element, key) {
    const down = (event) => {
      event.preventDefault();
      if (event.pointerId != null) element.setPointerCapture(event.pointerId);
      if (!held[key]) pressed[key] = true;
      held[key] = true;
      element.classList.add('is-down');
    };
    const up = () => {
      held[key] = false;
      element.classList.remove('is-down');
    };
    element.addEventListener('pointerdown', down);
    element.addEventListener('pointerup', up);
    element.addEventListener('pointercancel', up);
    element.addEventListener('lostpointercapture', up);
  }

  bindHold(document.getElementById('btn-a'), 'a');
  bindHold(document.getElementById('btn-b'), 'b');

  const canvas = document.getElementById('scene');
  let lastX = 0;
  let lastY = 0;
  canvas.addEventListener('pointerdown', (event) => {
    if (event.target !== canvas) return;
    lookId = event.pointerId;
    lastX = event.clientX;
    lastY = event.clientY;
  });
  canvas.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerId !== lookId) return;
      lookDx += event.clientX - lastX;
      lookDy += event.clientY - lastY;
      lastX = event.clientX;
      lastY = event.clientY;
      event.preventDefault();
    },
    { passive: false },
  );
  const endLook = (event) => {
    if (event.pointerId === lookId) lookId = null;
  };
  canvas.addEventListener('pointerup', endLook);
  canvas.addEventListener('pointercancel', endLook);

  return {
    held,
    get looking() {
      return lookId !== null;
    },
    axes() {
      let x = joy.x;
      let y = joy.y;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) y += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) y -= 1;
      const mag = Math.hypot(x, y);
      if (mag > 1) {
        x /= mag;
        y /= mag;
      }
      return { x, y };
    },
    consumePress() {
      const snapshot = { a: pressed.a, b: pressed.b };
      pressed.a = false;
      pressed.b = false;
      return snapshot;
    },
    consumeLook() {
      const look = { dx: lookDx, dy: lookDy };
      lookDx = 0;
      lookDy = 0;
      return look;
    },
  };
}
