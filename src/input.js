// The pad and WASD only move. Look is a separate drag. Scroll and pinch
// zoom the camera, not the page.

// Lowest press on the throttle fader is a light pedal, not a closed throttle.
export const KART_THROTTLE_LIGHT = 0.16;

export function throttleFromFader(along) {
  const t = Math.max(0, Math.min(1, Number(along) || 0));
  return KART_THROTTLE_LIGHT + (1 - KART_THROTTLE_LIGHT) * t;
}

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
  let throttle = 0;
  let driveFader = false;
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
      throttle = 1;
      paintThrottle();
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
    if (event.code === 'Space' || event.code === 'KeyE') {
      held.a = false;
      if (holdIds.a == null) {
        throttle = 0;
        paintThrottle();
      }
    }
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight' || event.code === 'KeyQ') {
      held.b = false;
    }
  });

  const dpad = document.getElementById('dpad');
  const nub = dpad.querySelector('.gb-dpad-nub');
  let joyId = null;
  const slider = document.getElementById('steer-slider');
  const sliderThumb = slider?.querySelector('.gb-slider-thumb');
  let sliderOn = false;
  let sliderId = null;
  let sliderX = 0;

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

  function paintSlider() {
    if (!sliderThumb || !slider) return;
    const travel = Math.max(0, slider.clientWidth / 2 - sliderThumb.clientWidth / 2 - 4);
    sliderThumb.style.transform = `translate(calc(-50% + ${sliderX * travel}px), -50%)`;
  }

  function setSlider(event) {
    const rect = slider.getBoundingClientRect();
    // A landscape hold can rotate the page, so the slider's long side may
    // run vertically on the phone. Read the pointer along that long side.
    const x = rect.width >= rect.height
      ? ((event.clientX - rect.left) / rect.width) * 2 - 1
      : ((event.clientY - rect.top) / rect.height) * 2 - 1;
    sliderX = Math.max(-1, Math.min(1, x));
    paintSlider();
  }

  function endSlider(event) {
    if (event.pointerId !== sliderId) return;
    sliderId = null;
    sliderX = 0;
    paintSlider();
  }

  if (slider) {
    slider.addEventListener('pointerdown', (event) => {
      if (!sliderOn) return;
      sliderId = event.pointerId;
      slider.setPointerCapture(event.pointerId);
      setSlider(event);
      event.preventDefault();
    });
    slider.addEventListener('pointermove', (event) => {
      if (event.pointerId !== sliderId) return;
      setSlider(event);
      event.preventDefault();
    });
    slider.addEventListener('pointerup', endSlider);
    slider.addEventListener('pointercancel', endSlider);
  }

  // Each button remembers the finger that pressed it. A window release is
  // only that button's release when it is the same finger. Otherwise lifting
  // the steering slider would also clear a held A or B.
  const holdIds = { a: null, b: null };
  const btnA = document.getElementById('btn-a');
  const btnB = document.getElementById('btn-b');

  function paintThrottle() {
    if (!btnA) return;
    const amount = held.a ? throttle : 0;
    btnA.style.setProperty('--throttle', String(amount));
    btnA.classList.toggle('is-down', held.a);
  }

  function faderThrottle(event, element) {
    const rect = element.getBoundingClientRect();
    const heldStage = document.body.classList.contains('drive-landscape');
    // Portrait driving holds the landscape stage sideways. Turning that
    // frame until the HUD reads upright makes screen-right the driving top,
    // so a press nearer the right edge is more throttle.
    let along;
    if (heldStage) {
      along = rect.width >= rect.height
        ? (event.clientX - rect.left) / Math.max(1, rect.width)
        : (event.clientY - rect.top) / Math.max(1, rect.height);
    } else if (rect.height >= rect.width) {
      along = 1 - (event.clientY - rect.top) / Math.max(1, rect.height);
    } else {
      along = 1 - (event.clientX - rect.left) / Math.max(1, rect.width);
    }
    return throttleFromFader(along);
  }

  function bindHold(element, key) {
    const down = (event) => {
      event.preventDefault();
      if (holdIds[key] != null && event.pointerId !== holdIds[key]) return;
      holdIds[key] = event.pointerId;
      if (event.pointerId != null) element.setPointerCapture(event.pointerId);
      if (!held[key]) pressed[key] = true;
      held[key] = true;
      if (key === 'a') {
        throttle = driveFader ? faderThrottle(event, element) : 1;
        paintThrottle();
      } else {
        element.classList.add('is-down');
      }
    };
    const move = (event) => {
      if (key !== 'a' || !driveFader) return;
      if (holdIds.a == null || event.pointerId !== holdIds.a) return;
      throttle = faderThrottle(event, element);
      paintThrottle();
      event.preventDefault();
    };
    const up = (event) => {
      if (holdIds[key] == null || event.pointerId !== holdIds[key]) return;
      holdIds[key] = null;
      held[key] = false;
      if (key === 'a') {
        throttle = keys.has('Space') || keys.has('KeyE') ? 1 : 0;
        if (throttle > 0) held.a = true;
        paintThrottle();
      } else {
        element.classList.remove('is-down');
      }
    };
    element.addEventListener('pointerdown', down);
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', up);
    element.addEventListener('pointercancel', up);
    element.addEventListener('lostpointercapture', up);
    // The landscape hold moves the button under the finger. A release that
    // misses the button must still clear the throttle.
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  bindHold(btnA, 'a');
  bindHold(btnB, 'b');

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
    get throttle() {
      return held.a ? throttle : 0;
    },
    get looking() {
      return lookId !== null;
    },
    axes() {
      let x = sliderOn ? sliderX : joy.x;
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
    releaseButtons() {
      held.a = false;
      held.b = false;
      holdIds.a = null;
      holdIds.b = null;
      throttle = 0;
      paintThrottle();
      document.getElementById('btn-b')?.classList.remove('is-down');
    },
    setDriveWheel(on) {
      sliderOn = Boolean(on);
      driveFader = Boolean(on);
      sliderId = null;
      sliderX = 0;
      paintSlider();
      if (slider) slider.hidden = !sliderOn;
      if (dpad) dpad.hidden = sliderOn;
      if (!driveFader) {
        throttle = held.a ? 1 : 0;
        paintThrottle();
      }
    },
    manualSteer() {
      return sliderId !== null
        || keys.has('KeyA') || keys.has('ArrowLeft')
        || keys.has('KeyD') || keys.has('ArrowRight');
    },
  };
}
