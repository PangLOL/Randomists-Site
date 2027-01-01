import { BRAND } from './brand.js';
import { HATS, KART_COLORS, SLIDER_KEYS, SLIDERS, clampSlider, normalizeConfig, normalizeKartNumber } from '../shared/avatarConfig.js';
import { downloadAvatarBackup, readAvatarFile } from './avatarStore.js';
import { PAINT_COLORS, exportPaint, fillPaintPad } from './paintPad.js';
import { KART_PAINT_PARTS, KART_PAINT_SIZE, kartPaintMask, loadGoKart, stampKartNumber } from './kart.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function clipToMask(ctx, mask) {
  if (!mask) return;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(mask, 0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
}

function drawSilhouette(ctx, mask) {
  if (!mask) return;
  const size = mask.width;
  const source = mask.getContext('2d').getImageData(0, 0, size, size);
  const edge = ctx.createImageData(size, size);
  for (let y = 1; y < size - 1; y += 1) {
    for (let x = 1; x < size - 1; x += 1) {
      const i = (y * size + x) * 4;
      if (source.data[i + 3] < 20) continue;
      const open = source.data[i - 4 + 3] < 20
        || source.data[i + 4 + 3] < 20
        || source.data[i - size * 4 + 3] < 20
        || source.data[i + size * 4 + 3] < 20;
      if (!open) continue;
      edge.data[i] = 255;
      edge.data[i + 1] = 255;
      edge.data[i + 2] = 255;
      edge.data[i + 3] = 230;
    }
  }
  const outline = document.createElement('canvas');
  outline.width = size;
  outline.height = size;
  outline.getContext('2d').putImageData(edge, 0, 0);
  ctx.drawImage(outline, 0, 0, ctx.canvas.width, ctx.canvas.height);
}

// Kart bay: base colour, then one pad per bumper. Each pad shows the UV
// silhouette of the mesh that receives those strokes.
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

  const parts = KART_PAINT_PARTS.map((part) => {
    const overlay = document.createElement('canvas');
    overlay.width = KART_PAINT_SIZE;
    overlay.height = KART_PAINT_SIZE;
    const overlayCtx = overlay.getContext('2d');
    const pad = document.createElement('canvas');
    pad.className = 'paint-pad kart-paint-pad';
    pad.width = KART_PAINT_SIZE;
    pad.height = KART_PAINT_SIZE;
    pad.id = `kart-paint-${part.id}`;
    pad.setAttribute('aria-label', `Draw ${part.label.toLowerCase()}`);
    const padCtx = pad.getContext('2d');
    return { ...part, overlay, overlayCtx, pad, padCtx };
  });

  function redrawPart(part) {
    const config = normalizeConfig(getConfig());
    const mask = kartPaintMask(part.id);
    part.padCtx.fillStyle = '#2a2a2a';
    part.padCtx.fillRect(0, 0, part.pad.width, part.pad.height);
    if (mask) {
      part.padCtx.save();
      part.padCtx.fillStyle = config.kartColor;
      part.padCtx.fillRect(0, 0, part.pad.width, part.pad.height);
      part.padCtx.globalCompositeOperation = 'destination-in';
      part.padCtx.drawImage(mask, 0, 0, part.pad.width, part.pad.height);
      part.padCtx.restore();
    } else {
      part.padCtx.fillStyle = config.kartColor;
      part.padCtx.fillRect(0, 0, part.pad.width, part.pad.height);
    }
    part.padCtx.drawImage(part.overlay, 0, 0);
    if (config.kartNumberOn && config.kartNumber && part.id !== 'rear') {
      const overlay = document.createElement('canvas');
      overlay.width = part.pad.width;
      overlay.height = part.pad.height;
      const overlayCtx = overlay.getContext('2d');
      stampKartNumber(overlayCtx, part.id, config.kartNumber, {
        plate: config.kartNumberPlate,
        invert: config.kartNumberInvert,
      });
      clipToMask(overlayCtx, mask);
      part.padCtx.drawImage(overlay, 0, 0);
    }
    drawSilhouette(part.padCtx, mask);
    // The rear plate sits on the bumper and rises into the opening, so it
    // is drawn after the silhouette and is not clipped to the thin rail.
    if (config.kartNumberOn && config.kartNumber && part.id === 'rear') {
      stampKartNumber(part.padCtx, 'rear', config.kartNumber, {
        invert: config.kartNumberInvert,
      });
    }
  }

  function redraw() {
    const config = normalizeConfig(getConfig());
    for (const [color, button] of colorButtons) {
      button.setAttribute('aria-pressed', color === config.kartColor ? 'true' : 'false');
    }
    for (const part of parts) redrawPart(part);
  }

  function loadPart(part) {
    const url = normalizeConfig(getConfig())[part.field];
    part.overlayCtx.clearRect(0, 0, part.overlay.width, part.overlay.height);
    if (!url) {
      redrawPart(part);
      return;
    }
    void fillPaintPad(part.overlayCtx, part.overlay, url, null).then(() => {
      clipToMask(part.overlayCtx, kartPaintMask(part.id));
      redrawPart(part);
    });
  }

  for (const part of parts) {
    bindKartOverlay(part.pad, part.overlayCtx, {
      getBrush: () => brush,
      onStroke() {
        clipToMask(part.overlayCtx, kartPaintMask(part.id));
        redrawPart(part);
      },
      onStrokeEnd() {
        clipToMask(part.overlayCtx, kartPaintMask(part.id));
        onChange({ [part.field]: exportPaint(part.overlay, { alpha: true }) });
        redrawPart(part);
      },
    });
  }

  const clear = el('button', 'presence-secondary', 'Clear kart graphics');
  clear.type = 'button';
  clear.addEventListener('click', () => {
    const patch = {};
    for (const part of parts) {
      part.overlayCtx.clearRect(0, 0, part.overlay.width, part.overlay.height);
      patch[part.field] = '';
    }
    onChange(patch);
    redraw();
  });

  const numberToggle = el('button', 'kart-number-toggle', 'Kart text overlay');
  numberToggle.type = 'button';
  numberToggle.id = 'kart-number-toggle';
  numberToggle.setAttribute('aria-pressed', 'false');
  const plateToggle = el('button', 'kart-number-toggle', 'Rectangular background');
  plateToggle.type = 'button';
  plateToggle.id = 'kart-number-plate';
  plateToggle.setAttribute('aria-pressed', 'false');
  const invertToggle = el('button', 'kart-number-toggle', 'Invert black and white');
  invertToggle.type = 'button';
  invertToggle.id = 'kart-number-invert';
  invertToggle.setAttribute('aria-pressed', 'false');
  const numberStyleRow = el('div', 'kart-number-style');
  numberStyleRow.append(plateToggle, invertToggle);
  const numberInput = document.createElement('input');
  numberInput.id = 'kart-number-input';
  numberInput.className = 'kart-number-input';
  numberInput.type = 'text';
  numberInput.maxLength = 12;
  numberInput.autocomplete = 'off';
  numberInput.spellcheck = false;
  numberInput.setAttribute('aria-label', 'Kart text, up to 3 characters');
  numberInput.placeholder = 'A7车';

  function syncToggle(button, on) {
    button.setAttribute('aria-pressed', on ? 'true' : 'false');
    button.classList.toggle('is-on', on);
  }

  function syncNumberControls() {
    const config = normalizeConfig(getConfig());
    syncToggle(numberToggle, config.kartNumberOn);
    syncToggle(plateToggle, config.kartNumberPlate);
    syncToggle(invertToggle, config.kartNumberInvert);
    numberInput.disabled = !config.kartNumberOn;
    plateToggle.disabled = !config.kartNumberOn;
    invertToggle.disabled = !config.kartNumberOn;
    if (document.activeElement !== numberInput) numberInput.value = config.kartNumber;
  }

  numberToggle.addEventListener('click', () => {
    const config = normalizeConfig(getConfig());
    onChange({ kartNumberOn: !config.kartNumberOn });
    refresh();
  });
  plateToggle.addEventListener('click', () => {
    const config = normalizeConfig(getConfig());
    onChange({ kartNumberPlate: !config.kartNumberPlate });
    refresh();
  });
  invertToggle.addEventListener('click', () => {
    const config = normalizeConfig(getConfig());
    onChange({ kartNumberInvert: !config.kartNumberInvert });
    refresh();
  });
  let composingNumber = false;
  function commitKartNumber() {
    const next = normalizeKartNumber(numberInput.value);
    if (numberInput.value !== next) numberInput.value = next;
    onChange({ kartNumber: next });
    redraw();
  }
  numberInput.addEventListener('compositionstart', () => {
    composingNumber = true;
  });
  numberInput.addEventListener('compositionend', () => {
    composingNumber = false;
    commitKartNumber();
  });
  numberInput.addEventListener('input', () => {
    if (composingNumber) return;
    commitKartNumber();
  });

  host.append(
    el('p', 'presence-label', 'Kart colour'),
    colorRow,
    el('p', 'presence-label', 'Kart graphics'),
    swatches,
  );
  for (const part of parts) {
    const label = part.id === 'side' ? 'Side bumper, mirrored on the other side' : part.label;
    host.append(el('p', 'presence-label', label), part.pad);
  }
  host.append(
    el('p', 'presence-label', 'Kart text, up to 3 characters'),
    numberToggle,
    numberStyleRow,
    numberInput,
    clear,
  );

  function refresh() {
    syncNumberControls();
    for (const part of parts) loadPart(part);
  }
  void loadGoKart().then(refresh).catch(refresh);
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
