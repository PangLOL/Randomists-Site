import {
  DIMENSION_AXES,
  dimensionFromScreenDelta,
  MIN_LIVE_METERS,
} from './dimensionDrag.js';

// Width, length, and height for a selected box or cylinder. Tapping the
// label (not the number) starts a resize drag. A full-viewport latch
// takes the pointer so the finger can leave the label and keep moving.
// Release rounds that axis to a whole meter. Typing in the field writes
// the number as typed.

function formatDimension(meters) {
  const nearest = Math.round(meters);
  if (Math.abs(meters - nearest) < 1e-4) return String(nearest);
  return String(Math.round(meters * 10000) / 10000);
}

function formatLive(meters) {
  return (Math.round(meters * 100) / 100).toFixed(2);
}

export function createDimensionLabels({ onResize, onStatus }) {
  const panel = document.createElement('div');
  panel.id = 'dim-panel';
  panel.className = 'dim-panel';
  panel.hidden = true;
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', 'Primitive size in meters');

  const latch = document.createElement('div');
  latch.id = 'dim-latch';
  latch.className = 'dim-latch';
  latch.hidden = true;

  const readout = document.createElement('p');
  readout.className = 'dim-latch-readout';
  latch.append(readout);

  const fields = new Map();
  for (const axis of DIMENSION_AXES) {
    const row = document.createElement('div');
    row.className = 'dim-axis';
    row.dataset.axis = axis.key;

    const label = document.createElement('button');
    label.type = 'button';
    label.className = 'dim-label';
    label.dataset.axis = axis.key;
    label.textContent = axis.label;
    label.setAttribute('aria-label', `Drag to resize ${axis.label.toLowerCase()}`);

    const input = document.createElement('input');
    input.className = 'dim-field';
    input.type = 'number';
    input.inputMode = 'decimal';
    input.step = 'any';
    input.autocomplete = 'off';
    input.enterKeyHint = 'done';
    input.setAttribute('aria-label', `${axis.label} in meters`);

    row.append(label, input);
    panel.append(row);
    fields.set(axis.key, { axis, label, input });

    label.addEventListener('pointerdown', (event) => onLabelDown(axis, event));
    label.addEventListener('contextmenu', (event) => event.preventDefault());
    input.addEventListener('input', () => onTyped(axis));
    input.addEventListener('blur', () => {
      const stored = Number(input.dataset.meters);
      const meters = Number.isFinite(stored) ? stored : current?.scale[axis.scale];
      if (!Number.isFinite(meters)) return;
      input.value = formatDimension(meters);
    });
    input.addEventListener('keydown', (event) => event.stopPropagation());
  }

  const root = document.getElementById('app') || document.body;
  root.append(panel, latch);

  let current = null;
  let dragState = null;

  function paint(axis, meters, { live = false } = {}) {
    const field = fields.get(axis.key);
    if (!Number.isFinite(meters)) {
      if (document.activeElement !== field.input && current) {
        field.input.value = formatDimension(current.scale[axis.scale]);
      }
      return;
    }
    field.input.dataset.meters = String(meters);
    if (document.activeElement === field.input && !live) return;
    field.input.value = live ? formatLive(meters) : formatDimension(meters);
  }

  function write(prop, axis, meters, { live = false, fromField = false } = {}) {
    prop.scale[axis.scale] = meters;
    const field = fields.get(axis.key);
    field.input.dataset.meters = String(meters);
    if (!fromField) field.input.value = live ? formatLive(meters) : formatDimension(meters);
    onResize(prop);
    if (live) onStatus(`${axis.label} ${formatLive(meters)} m`);
    else if (!fromField) onStatus(`${axis.label} ${formatDimension(meters)} m`);
  }

  function onTyped(axis) {
    if (!current) return;
    const field = fields.get(axis.key);
    const value = Number(field.input.value);
    if (!Number.isFinite(value) || value < MIN_LIVE_METERS) return;
    write(current, axis, value, { fromField: true });
  }

  function onMove(event) {
    if (!dragState || event.pointerId !== dragState.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    dragState.lastX = event.clientX;
    const meters = dimensionFromScreenDelta(dragState.start, event.clientX - dragState.startX);
    readout.textContent = `${dragState.axis.label} ${formatLive(meters)} m`;
    write(dragState.prop, dragState.axis, meters, { live: true });
  }

  function onUp(event) {
    if (!dragState || event.pointerId !== dragState.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    dragState.lastX = event.clientX;
    endDrag(true);
  }

  function listen(add) {
    const method = add ? 'addEventListener' : 'removeEventListener';
    window[method]('pointermove', onMove, { capture: true });
    window[method]('pointerup', onUp, { capture: true });
    window[method]('pointercancel', onUp, { capture: true });
  }

  function endDrag(commit) {
    if (!dragState) return;
    const state = dragState;
    dragState = null;
    listen(false);
    try {
      if (latch.hasPointerCapture(state.pointerId)) latch.releasePointerCapture(state.pointerId);
    } catch (error) {
      // The pointer was already released with the gesture.
    }
    latch.hidden = true;
    readout.textContent = '';
    state.label.classList.remove('is-dragging');
    state.label.setAttribute('aria-pressed', 'false');
    if (!commit) return;
    const meters = dimensionFromScreenDelta(state.start, state.lastX - state.startX, { release: true });
    write(state.prop, state.axis, meters);
  }

  function onLabelDown(axis, event) {
    if (!current) return;
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    if (dragState) return;
    event.preventDefault();
    event.stopPropagation();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const field = fields.get(axis.key);
    const start = current.scale[axis.scale];
    dragState = {
      prop: current,
      axis,
      label: field.label,
      pointerId: event.pointerId,
      startX: event.clientX,
      lastX: event.clientX,
      start,
    };
    field.label.classList.add('is-dragging');
    field.label.setAttribute('aria-pressed', 'true');
    latch.hidden = false;
    readout.textContent = `${axis.label} ${formatLive(start)} m`;
    try {
      latch.setPointerCapture(event.pointerId);
    } catch (error) {
      console.warn('Dimension drag could not capture the pointer', error);
    }
    listen(true);
  }

  function show(prop) {
    if (dragState && dragState.prop !== prop) endDrag(true);
    current = prop;
    panel.hidden = false;
    for (const axis of DIMENSION_AXES) {
      if (dragState?.prop === prop && dragState.axis.key === axis.key) continue;
      paint(axis, prop.scale[axis.scale]);
    }
  }

  function hide() {
    endDrag(true);
    current = null;
    panel.hidden = true;
  }

  return { show, hide };
}
