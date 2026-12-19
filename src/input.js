// The pad and WASD only move. Look is a separate drag. Scroll and pinch
// zoom the camera, not the page.
export function createInput() {
  // Chrome reports a pinch as ctrl+wheel. iOS uses gesture events, and a
  // second tap on the view double-tap zooms the document. Those are blocked
  // here. A normal wheel, and a two-finger pinch, are forwarded as camera zoom.
  const blockGesture = (event) => event.preventDefault();
  document.addEventListener('gesturestart', blockGesture, { passive: false });
  document.addEventListener('gesturechange', blockGesture, { passive: false });
  document.addEventListener('gestureend', blockGesture, { passive: false });

  const keys = new Set();
  const joy = { x: 0, y: 0 };
  const held = { a: false, b: false };
  const pressed = { a: false, b: false };
  let lookDx = 0;
  let lookDy = 0;
  let zoomDelta = 0;
  let lookId = null;
  let suppressLook = false;
  const canvasPointers = new Map();
  let pinchDistance = 0;

  const canvas = document.getElementById('scene');

  let lastTap = 0;
  document.addEventListener(
    'touchend',
    (event) => {
      const now = Date.now();
      const clickable = event.target.closest?.('button, a, input, .map-card, .sheet-card, .presence-card, .backup-prompt');
      if (!clickable && now - lastTap < 320) event.preventDefault();
      lastTap = now;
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

  function overScrollableUI(target) {
    return Boolean(target?.closest?.('.sheet-card, .map-card, .place-panel, .presence-card, .backup-prompt'));
  }

  function setSuppressLook(value) {
    suppressLook = value;
    if (!value) return;
    lookId = null;
    lookDx = 0;
    lookDy = 0;
  }

  window.addEventListener(
    'wheel',
    (event) => {
      // Always stop the browser from zooming the page. A ctrl+wheel while
      // two fingers are already on the view is the touch pinch, which is
      // measured from the pointers instead.
      if (event.ctrlKey) event.preventDefault();
      if (overScrollableUI(event.target)) return;
      if (event.ctrlKey && canvasPointers.size >= 2) return;
      event.preventDefault();
      zoomDelta += event.deltaY * 0.02;
    },
    { passive: false },
  );

  window.addEventListener('keydown', (event) => {
    if (event.target?.closest?.('input, textarea')) return;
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
    if (event.target?.closest?.('input, textarea')) return;
    keys.delete(event.code);
    if (event.code === 'Space' || event.code === 'KeyE') held.a = false;
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight' || event.code === 'KeyQ') {
      held.b = false;
    }
  });

  const dpad = document.getElementById('dpad');
  const nub = dpad.querySelector('.gb-dpad-nub');
  let joyId = null;
  const wheel = document.getElementById('steer-wheel');
  let wheelOn = false;
  let wheelMax = (150 * Math.PI) / 180;
  let wheelAngle = 0;
  let wheelId = null;
  let wheelPointer = 0;
  let wheelAccumulates = false;
  const KART_ARC = (150 * Math.PI) / 180;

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

  function wheelPointerAngle(event) {
    const rect = wheel.getBoundingClientRect();
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    // 0 at 12 o'clock, positive clockwise toward 5 o'clock.
    return Math.atan2(dx, -dy);
  }

  function paintWheel() {
    if (!wheel) return;
    const spoke = wheel.querySelector('.gb-wheel-spoke');
    if (spoke) spoke.style.transform = `rotate(${wheelAngle}rad)`;
  }

  function kartAngleFromPointer(event) {
    const angle = wheelPointerAngle(event);
    if (angle > KART_ARC) return KART_ARC;
    if (angle < -KART_ARC) return -KART_ARC;
    return angle;
  }

  if (wheel) {
    wheel.addEventListener('pointerdown', (event) => {
      if (!wheelOn) return;
      wheelId = event.pointerId;
      wheelPointer = wheelPointerAngle(event);
      if (!wheelAccumulates) wheelAngle = kartAngleFromPointer(event);
      wheel.setPointerCapture(event.pointerId);
      paintWheel();
      event.preventDefault();
    });
    wheel.addEventListener('pointermove', (event) => {
      if (event.pointerId !== wheelId) return;
      const now = wheelPointerAngle(event);
      if (wheelAccumulates) {
        let delta = now - wheelPointer;
        while (delta > Math.PI) delta -= Math.PI * 2;
        while (delta < -Math.PI) delta += Math.PI * 2;
        wheelPointer = now;
        // Garage lock is 1.5 turns. The finger may travel past the visible arc.
        wheelAngle = Math.max(-wheelMax, Math.min(wheelMax, wheelAngle + delta));
      } else {
        wheelAngle = kartAngleFromPointer(event);
      }
      paintWheel();
      event.preventDefault();
    });
    const endWheel = (event) => {
      if (event.pointerId !== wheelId) return;
      wheelId = null;
    };
    wheel.addEventListener('pointerup', endWheel);
    wheel.addEventListener('pointercancel', endWheel);
  }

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

  function rememberPointer(event) {
    canvasPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  }

  function pinchSpan() {
    const points = [...canvasPointers.values()];
    if (points.length < 2) return 0;
    return Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (event.target !== canvas) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    rememberPointer(event);
    if (suppressLook) {
      lookId = null;
      if (canvasPointers.size >= 2) pinchDistance = pinchSpan();
      return;
    }
    if (canvasPointers.size === 1) {
      lookId = event.pointerId;
    } else {
      lookId = null;
      pinchDistance = pinchSpan();
    }
  });
  canvas.addEventListener(
    'pointermove',
    (event) => {
      if (!canvasPointers.has(event.pointerId)) return;
      const previous = canvasPointers.get(event.pointerId);
      rememberPointer(event);
      if (canvasPointers.size >= 2) {
        const span = pinchSpan();
        if (pinchDistance > 0) zoomDelta += (pinchDistance - span) * 0.085;
        pinchDistance = span;
        event.preventDefault();
        return;
      }
      if (suppressLook || event.pointerId !== lookId) return;
      lookDx += event.clientX - previous.x;
      lookDy += event.clientY - previous.y;
      event.preventDefault();
    },
    { passive: false },
  );
  const endPointer = (event) => {
    canvasPointers.delete(event.pointerId);
    if (event.pointerId === lookId) lookId = null;
    if (canvasPointers.size < 2) pinchDistance = 0;
    if (canvasPointers.size === 1) {
      const [id] = canvasPointers.keys();
      lookId = id;
    }
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  return {
    held,
    get looking() {
      return lookId !== null;
    },
    axes() {
      if (wheelOn && wheelId == null) {
        wheelAngle *= 0.82;
        if (Math.abs(wheelAngle) < 0.01) wheelAngle = 0;
        paintWheel();
      }
      let x = wheelOn ? wheelAngle / wheelMax : joy.x;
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
    consumeZoom() {
      const zoom = zoomDelta;
      zoomDelta = 0;
      return zoom;
    },
    setSuppressLook,
    setDriveWheel(on, vehicle = 'kart') {
      wheelOn = Boolean(on);
      wheelAccumulates = vehicle === 'car';
      wheelMax = wheelAccumulates ? Math.PI * 3 : KART_ARC;
      wheelAngle = 0;
      wheelId = null;
      paintWheel();
      if (wheel) wheel.hidden = !wheelOn;
      if (dpad) dpad.hidden = wheelOn;
    },
  };
}
