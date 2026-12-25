import { BRAND } from './brand.js';
import { HATS, KART_COLORS, SLIDER_KEYS, SLIDERS, clampSlider, normalizeConfig } from '../shared/avatarConfig.js';
import { downloadAvatarBackup, readAvatarFile } from './avatarStore.js';
import { PAINT_COLORS, PAINT_PAD_SIZE, exportPaint, fillPaintPad } from './paintPad.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

// Kart bay and Look share this: base colour, then a suit-style pad whose
// strokes map onto the kart body.
export function mountKartCustomiser(host, { getConfig, onChange }) {
  let brush = BRAND.atCyan;
  const colorRow = el('div', 'paint-swatches');
  colorRow.setAttribute('role', 'group');
  colorRow.setAttribute('aria-label', 'Kart colour');
  const colorButtons = new Map();
  for (const entry of KART_COLORS) {
    const button = el('button', 'paint-swatch');
    button.type = 'button';
    button.style.background = entry.color;
    button.setAttribute('aria-label', `Kart ${entry.label}`);
    button.addEventListener('click', () => {
      onChange({ kartColor: entry.color });
      refresh();
    });
    colorButtons.set(entry.color, button);
    colorRow.append(button);
  }

  const overlay = document.createElement('canvas');
  overlay.width = PAINT_PAD_SIZE;
  overlay.height = PAINT_PAD_SIZE;
  const overlayCtx = overlay.getContext('2d');

  const pad = document.createElement('canvas');
  pad.className = 'paint-pad';
  pad.width = PAINT_PAD_SIZE;
  pad.height = PAINT_PAD_SIZE;
  pad.id = host.id === 'kart-customiser' ? 'kart-paint-pad' : 'look-kart-paint-pad';
  pad.setAttribute('aria-label', 'Draw kart graphics');
  const padCtx = pad.getContext('2d');

  const swatches = el('div', 'paint-swatches');
  swatches.setAttribute('role', 'group');
  swatches.setAttribute('aria-label', 'Kart graphic colour');
  for (const color of PAINT_COLORS) {
    const button = el('button', 'paint-swatch');
    button.type = 'button';
    button.style.background = color;
    button.setAttribute('aria-label', `Kart graphic ${color}`);
    button.setAttribute('aria-pressed', color === brush ? 'true' : 'false');
    button.addEventListener('click', () => {
      brush = color;
      for (const swatch of swatches.children) swatch.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-pressed', 'true');
    });
    swatches.append(button);
  }

  function redraw() {
    const config = normalizeConfig(getConfig());
    padCtx.fillStyle = config.kartColor;
    padCtx.fillRect(0, 0, pad.width, pad.height);
    padCtx.drawImage(overlay, 0, 0);
    for (const [color, button] of colorButtons) {
      button.setAttribute('aria-pressed', color === config.kartColor ? 'true' : 'false');
    }
  }

  function loadOverlay(url) {
    overlayCtx.clearRect(0, 0, overlay.width, overlay.height);
    if (!url) {
      redraw();
      return;
    }
    void fillPaintPad(overlayCtx, overlay, url, null).then(redraw);
  }

  bindKartOverlay(pad, overlayCtx, {
    getBrush: () => brush,
    onStroke: redraw,
    onStrokeEnd() {
      onChange({ kartPaint: exportPaint(overlay, { alpha: true }) });
      redraw();
    },
  });

  const clear = el('button', 'presence-secondary', 'Clear kart graphics');
  clear.type = 'button';
  clear.addEventListener('click', () => {
    overlayCtx.clearRect(0, 0, overlay.width, overlay.height);
    onChange({ kartPaint: '' });
    redraw();
  });

  host.append(
    el('p', 'presence-label', 'Kart colour'),
    colorRow,
    el('p', 'presence-label', 'Kart graphics'),
    swatches,
    pad,
    clear,
  );

  function refresh() {
    loadOverlay(normalizeConfig(getConfig()).kartPaint);
  }
  refresh();
  return { refresh };
}

function bindKartOverlay(pad, overlayCtx, { getBrush, onStroke, onStrokeEnd }) {
  let drawing = false;
  let lastPoint = null;

  function point(event) {
    const rect = pad.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * pad.width,
      y: ((event.clientY - rect.top) / rect.height) * pad.height,
    };
  }

  function stroke(to) {
    const brush = getBrush();
    overlayCtx.strokeStyle = brush;
    overlayCtx.fillStyle = brush;
    overlayCtx.lineWidth = 5;
    overlayCtx.lineCap = 'round';
    overlayCtx.beginPath();
    if (lastPoint) {
      overlayCtx.moveTo(lastPoint.x, lastPoint.y);
      overlayCtx.lineTo(to.x, to.y);
      overlayCtx.stroke();
    } else {
      overlayCtx.arc(to.x, to.y, 2.5, 0, Math.PI * 2);
      overlayCtx.fill();
    }
    lastPoint = to;
    onStroke?.();
  }

  pad.addEventListener('pointerdown', (event) => {
    drawing = true;
    pad.setPointerCapture(event.pointerId);
    event.preventDefault();
    event.stopPropagation();
    lastPoint = null;
    stroke(point(event));
  });
  pad.addEventListener('pointermove', (event) => {
    if (!drawing) return;
    event.preventDefault();
    stroke(point(event));
  });
  const endStroke = (event) => {
    if (!drawing) return;
    drawing = false;
    lastPoint = null;
    if (event?.pointerId != null && pad.hasPointerCapture?.(event.pointerId)) {
      pad.releasePointerCapture(event.pointerId);
    }
    onStrokeEnd?.();
  };
  pad.addEventListener('pointerup', endStroke);
  pad.addEventListener('pointercancel', endStroke);
}

export function mountLook({ initial, hasSave, backupDismissed, onEdit, onDismissBackup, onToast }) {
  let config = normalizeConfig(initial);
  let saved = hasSave;
  let dismissed = backupDismissed;
  let applying = false;
  let brush = BRAND.atCyan;
  let drawing = false;
  let lastPoint = null;

  const toggle = el('button', 'presence-toggle look-toggle', 'Look');
  toggle.type = 'button';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', 'look-panel');

  const panel = el('section', 'presence-card look-card');
  panel.id = 'look-panel';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-labelledby', 'look-title');

  const head = el('div', 'presence-head');
  head.append(el('h2', 'presence-title', 'Your look'));
  const close = el('button', 'presence-close', 'Close');
  close.type = 'button';
  head.append(close);
  panel.append(head);
  panel.append(el('p', 'presence-copy', 'Saved on this device. Friends in your room see this look, not the plain suit.'));

  const sliders = el('div', 'look-sliders');
  const sliderInputs = new Map();
  for (const key of SLIDER_KEYS) {
    const spec = SLIDERS[key];
    const row = el('label', 'look-slider');
    const name = el('span', 'look-slider-name', spec.label);
    const value = el('span', 'look-slider-value');
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(spec.min);
    input.max = String(spec.max);
    input.step = String(spec.step);
    input.value = String(config.sliders[key]);
    input.setAttribute('aria-label', spec.label);
    const scrub = (event) => {
      const rect = input.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / (rect.width || 1)));
      const min = Number(input.min);
      const max = Number(input.max);
      const step = Number(input.step) || 0.01;
      const raw = min + (max - min) * ratio;
      input.value = String(min + Math.round((raw - min) / step) * step);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    input.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      input.setPointerCapture(event.pointerId);
      scrub(event);
      event.preventDefault();
    });
    input.addEventListener('pointermove', (event) => {
      if (!input.hasPointerCapture?.(event.pointerId)) return;
      scrub(event);
      event.preventDefault();
    });
    input.addEventListener('pointerup', (event) => {
      if (!input.hasPointerCapture?.(event.pointerId)) return;
      scrub(event);
      input.releasePointerCapture(event.pointerId);
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const write = (network) => {
      config = normalizeConfig({
        ...config,
        sliders: { ...config.sliders, [key]: clampSlider(key, input.value) },
      });
      value.textContent = spec.unit ? `${config.sliders[key].toFixed(2)} ${spec.unit}` : config.sliders[key].toFixed(2);
      commit(network ? 'change' : 'input');
    };
    input.addEventListener('input', () => {
      if (!applying) write(false);
    });
    input.addEventListener('change', () => {
      if (!applying) write(true);
    });
    value.textContent = spec.unit ? `${config.sliders[key].toFixed(2)} ${spec.unit}` : config.sliders[key].toFixed(2);
    name.append(value);
    row.append(name, input);
    sliders.append(row);
    sliderInputs.set(key, input);
  }
  panel.append(sliders);

  const hatRow = el('div', 'hat-row');
  hatRow.setAttribute('role', 'group');
  hatRow.setAttribute('aria-label', 'Hat');
  const hatButtons = new Map();
  for (const hat of HATS) {
    const button = el('button', 'hat-choice', hat.label);
    button.type = 'button';
    button.setAttribute('aria-pressed', hat.id === config.hat ? 'true' : 'false');
    button.addEventListener('click', () => {
      config = normalizeConfig({ ...config, hat: hat.id });
      syncHats();
      commit('change');
    });
    hatButtons.set(hat.id, button);
    hatRow.append(button);
  }
  panel.append(el('p', 'presence-label', 'Hat'), hatRow);

  const pad = document.createElement('canvas');
  pad.className = 'paint-pad';
  pad.width = 64;
  pad.height = 64;
  pad.setAttribute('aria-label', 'Paint the suit');
  const ctx = pad.getContext('2d');
  const swatches = el('div', 'paint-swatches');
  for (const color of PAINT_COLORS) {
    const button = el('button', 'paint-swatch');
    button.type = 'button';
    button.style.background = color;
    button.setAttribute('aria-label', `Paint ${color}`);
    button.setAttribute('aria-pressed', color === brush ? 'true' : 'false');
    button.addEventListener('click', () => {
      brush = color;
      for (const swatch of swatches.children) swatch.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-pressed', 'true');
    });
    swatches.append(button);
  }

  function fillPad(url) {
    ctx.fillStyle = '#1c1c1c';
    ctx.fillRect(0, 0, pad.width, pad.height);
    if (!url) return;
    const image = new Image();
    image.onload = () => ctx.drawImage(image, 0, 0, pad.width, pad.height);
    image.src = url;
  }
  fillPad(config.paint);

  function point(event) {
    const rect = pad.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * pad.width,
      y: ((event.clientY - rect.top) / rect.height) * pad.height,
    };
  }
  function stroke(to) {
    ctx.strokeStyle = brush;
    ctx.fillStyle = brush;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (lastPoint) {
      ctx.moveTo(lastPoint.x, lastPoint.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    } else {
      ctx.arc(to.x, to.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    lastPoint = to;
  }
  pad.addEventListener('pointerdown', (event) => {
    drawing = true;
    pad.setPointerCapture(event.pointerId);
    event.preventDefault();
    event.stopPropagation();
    lastPoint = null;
    stroke(point(event));
  });
  pad.addEventListener('pointermove', (event) => {
    if (!drawing) return;
    event.preventDefault();
    stroke(point(event));
  });
  const endStroke = (event) => {
    if (!drawing) return;
    drawing = false;
    lastPoint = null;
    if (event?.pointerId != null && pad.hasPointerCapture?.(event.pointerId)) {
      pad.releasePointerCapture(event.pointerId);
    }
    const painted = pad.toDataURL('image/webp', 0.7);
    config = normalizeConfig({ ...config, paint: painted.startsWith('data:image/') ? painted : pad.toDataURL('image/png') });
    commit('change');
  };
  pad.addEventListener('pointerup', endStroke);
  pad.addEventListener('pointercancel', endStroke);

  const clear = el('button', 'presence-secondary', 'Clear paint');
  clear.type = 'button';
  clear.addEventListener('click', () => {
    config = normalizeConfig({ ...config, paint: '' });
    fillPad('');
    commit('change');
  });
  panel.append(el('p', 'presence-label', 'Paint'), swatches, pad, clear);

  const file = document.createElement('input');
  file.type = 'file';
  file.accept = '.json,application/json,text/plain';
  file.hidden = true;
  const actions = el('div', 'presence-actions');
  const download = el('button', 'presence-primary', 'Download backup');
  download.type = 'button';
  download.addEventListener('click', () => {
    downloadAvatarBackup(config);
    dismissBackup();
  });
  const importer = el('button', 'presence-secondary', 'Import file');
  importer.type = 'button';
  importer.addEventListener('click', () => file.click());
  file.addEventListener('change', () => {
    const picked = file.files?.[0];
    if (!picked) return;
    void importFile(picked).finally(() => {
      file.value = '';
    });
  });
  actions.append(download, importer, file);
  panel.append(el('p', 'presence-copy', 'Drop a backup here, or import the file on a phone.'), actions);

  const prompt = el('div', 'backup-prompt');
  prompt.hidden = true;
  prompt.setAttribute('role', 'status');
  const promptCopy = el('p', null, 'This look is saved on this device. Download a backup to open it on another one.');
  const promptActions = el('div', 'presence-actions');
  const promptDownload = el('button', 'presence-primary', 'Download backup');
  promptDownload.type = 'button';
  const promptSkip = el('button', 'presence-secondary', 'Skip');
  promptSkip.type = 'button';
  promptActions.append(promptDownload, promptSkip);
  prompt.append(promptCopy, promptActions);
  promptDownload.addEventListener('click', () => {
    downloadAvatarBackup(config);
    dismissBackup();
  });
  promptSkip.addEventListener('click', dismissBackup);

  function syncHats() {
    for (const [id, button] of hatButtons) {
      button.setAttribute('aria-pressed', id === config.hat ? 'true' : 'false');
    }
  }
  function showBackup() {
    if (dismissed) return;
    prompt.hidden = false;
  }
  function dismissBackup() {
    dismissed = true;
    prompt.hidden = true;
    onDismissBackup?.();
  }
  function commit(reason) {
    const first = !saved;
    saved = true;
    onEdit(normalizeConfig(config), {
      network: reason !== 'input',
      imported: reason === 'import',
    });
    if (reason === 'import') return;
    if ((first && !dismissed) || (reason === 'remind' && !dismissed)) showBackup();
  }
  function applyExternal(next) {
    applying = true;
    config = normalizeConfig(next);
    for (const key of SLIDER_KEYS) sliderInputs.get(key).value = String(config.sliders[key]);
    for (const key of SLIDER_KEYS) {
      const spec = SLIDERS[key];
      const row = sliderInputs.get(key).parentElement.querySelector('.look-slider-value');
      row.textContent = spec.unit ? `${config.sliders[key].toFixed(2)} ${spec.unit}` : config.sliders[key].toFixed(2);
    }
    syncHats();
    fillPad(config.paint);
    applying = false;
  }
  async function importFile(fileBlob) {
    try {
      const next = await readAvatarFile(fileBlob);
      config = next;
      applyExternal(next);
      const first = !saved;
      saved = true;
      onEdit(next, { network: true, imported: true });
      if (first && !dismissed) showBackup();
      onToast?.('Look imported.');
    } catch {
      onToast?.('That file is not an avatar backup.');
    }
  }

  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    panel.classList.toggle('is-drop', false);
  }
  toggle.addEventListener('click', () => setOpen(panel.hidden));
  close.addEventListener('click', () => setOpen(false));

  panel.addEventListener('dragover', (event) => {
    event.preventDefault();
    panel.classList.add('is-drop');
  });
  panel.addEventListener('dragleave', () => panel.classList.remove('is-drop'));
  panel.addEventListener('drop', (event) => {
    event.preventDefault();
    event.stopPropagation();
    panel.classList.remove('is-drop');
    const dropped = event.dataTransfer?.files?.[0];
    if (dropped) void importFile(dropped);
  });
  window.addEventListener('dragover', (event) => {
    if ([...event.dataTransfer?.items || []].some((item) => item.kind === 'file')) event.preventDefault();
  });
  window.addEventListener('drop', (event) => {
    const dropped = event.dataTransfer?.files?.[0];
    if (!dropped) return;
    event.preventDefault();
    void importFile(dropped);
  });

  document.body.append(toggle, panel, prompt);
  if (saved && !dismissed) showBackup();

  return {
    close() {
      setOpen(false);
    },
    open() {
      setOpen(true);
    },
    isOpen() {
      return !panel.hidden;
    },
    showBackup,
    sync(next) {
      applyExternal(next);
    },
  };
}
