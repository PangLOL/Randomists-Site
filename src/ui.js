import { BUILDS, STAT_LABELS } from './car.js';

const STAT_COLOR = {
  power: 'var(--brand-figure-gold)',
  grip: 'var(--brand-at-cyan)',
  aero: 'var(--brand-question-pink)',
  ride: 'var(--brand-wordmark-black)',
  offroad: 'var(--brand-bang-green)',
};

export function createUI() {
  const zonePill = document.getElementById('zone-pill');
  const prompt = document.getElementById('prompt');
  const hintDock = document.getElementById('hint-dock');
  const hintHelp = document.getElementById('hint-help');
  const HINT_COLLAPSE_MS = 30000;
  let hintCollapsed = false;

  function setHintCollapsed(collapsed) {
    hintCollapsed = collapsed;
    hintDock.classList.toggle('is-collapsed', collapsed);
    hintHelp.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    hintHelp.setAttribute('aria-label', collapsed ? 'Show controls' : 'Hide controls');
  }

  hintHelp.addEventListener('click', () => setHintCollapsed(!hintCollapsed));
  window.setTimeout(() => setHintCollapsed(true), HINT_COLLAPSE_MS);
  const driveHud = document.getElementById('drive-hud');
  const speedo = document.getElementById('speedo');
  const cgGauge = document.getElementById('cg-gauge');
  const cgDot = document.getElementById('cg-gauge-dot');
  const cgWheels = cgGauge ? [...cgGauge.querySelectorAll('.cg-wheel')] : [];
  const previewCg = (() => {
    const host = location.hostname;
    if (host === 'randomists.com' || host === 'www.randomists.com' || host === 'randomists-site.pages.dev') {
      return false;
    }
    return host === 'localhost' || host === '127.0.0.1' || host.endsWith('.pages.dev');
  })();
  const speedoValue = document.getElementById('speedo-value');
  const speedoArc = document.getElementById('speedo-arc');
  const speedoLength = speedoArc?.getTotalLength?.() || 188;
  if (speedoArc) {
    speedoArc.style.strokeDasharray = String(speedoLength);
    speedoArc.style.strokeDashoffset = String(speedoLength);
  }
  const menu = document.getElementById('build-menu');
  const menuStatus = document.getElementById('menu-status');
  const partsList = document.getElementById('parts-list');
  const statRows = document.getElementById('stat-rows');
  const sheet = document.getElementById('sheet');
  const sheetTitle = document.getElementById('sheet-title');
  const sheetBody = document.getElementById('sheet-body');
  const sheetStats = document.getElementById('sheet-stats');
  const sheetActions = document.getElementById('sheet-actions');
  const toast = document.getElementById('toast');
  const btnA = document.getElementById('btn-a');
  const btnB = document.getElementById('btn-b');
  const grid = document.getElementById('build-grid');

  const cards = new Map();
  for (const build of BUILDS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'build-card';
    button.dataset.build = build.id;
    const name = document.createElement('strong');
    name.textContent = build.name;
    const tag = document.createElement('span');
    tag.textContent = build.tag;
    button.append(name, tag);
    button.addEventListener('click', () => api.onSelect?.(build.id));
    grid.append(button);
    cards.set(build.id, button);
  }

  function fillStats(container, stats) {
    container.replaceChildren();
    for (const [key, label] of STAT_LABELS) {
      const row = document.createElement('div');
      row.className = 'stat';
      const name = document.createElement('span');
      name.textContent = label;
      const bar = document.createElement('div');
      bar.className = 'bar';
      const fill = document.createElement('i');
      fill.style.width = `${stats[key]}%`;
      fill.style.background = STAT_COLOR[key];
      bar.append(fill);
      const value = document.createElement('em');
      value.dataset.stat = key;
      value.textContent = String(stats[key]);
      row.append(name, bar, value);
      container.append(row);
    }
  }

  function fillParts(container, build) {
    container.replaceChildren();
    const rows = [
      ['Body', build.parts.body],
      ['Suspension', build.parts.suspension],
      ['Tires', build.parts.tires],
      ['Aero', build.parts.aero],
      ['Engine', build.parts.engine],
    ];
    for (const [label, value] of rows) {
      const item = document.createElement('li');
      const k = document.createElement('b');
      k.textContent = label;
      const v = document.createElement('span');
      v.textContent = value;
      item.append(k, v);
      container.append(item);
    }
  }

  let toastTimer = 0;
  const api = {
    onPrompt: null,
    onSelect: null,
    onEquip: null,
    onMenuClose: null,
    onExitCar: null,
    onSheetClose: null,

    setZone(name) {
      zonePill.textContent = name;
    },

    setPrompt(text) {
      if (!text || document.body.dataset.mode === 'menu' || document.body.dataset.mode === 'inspect') {
        prompt.hidden = true;
        btnA.classList.remove('is-ready');
        return;
      }
      prompt.hidden = false;
      prompt.textContent = text;
      btnA.classList.add('is-ready');
      btnA.setAttribute('aria-label', text);
    },

    setMode(mode) {
      document.body.dataset.mode = mode;
      driveHud.hidden = mode !== 'drive';
      if (speedo) speedo.hidden = mode !== 'drive';
      if (cgGauge) cgGauge.hidden = mode !== 'drive' || !previewCg;
      if (mode === 'drive') {
        btnA.setAttribute('aria-label', 'Throttle');
        btnB.setAttribute('aria-label', 'Brake');
        btnA.classList.remove('is-ready');
      } else if (mode === 'rest') {
        btnA.setAttribute('aria-label', 'Stand up');
        btnB.setAttribute('aria-label', 'Sprint');
      } else {
        btnB.setAttribute('aria-label', 'Sprint');
        if (mode === 'foot') btnA.setAttribute('aria-label', 'Use');
      }
    },

    setCg(cg) {
      if (!cgGauge || cgGauge.hidden || !cg) return;
      const x = 46 + (Number(cg.lat) || 0) * 42;
      const y = 59 - (Number(cg.long) || 0) * 52;
      if (cgDot) {
        cgDot.setAttribute('cx', x.toFixed(2));
        cgDot.setAttribute('cy', y.toFixed(2));
      }
      for (const wheel of cgWheels) {
        const load = Number(cg.wheels?.[wheel.dataset.wheel]) || 0.25;
        wheel.setAttribute('r', String(5.2 + load * 10));
      }
    },

    setDrive(name, kmh) {
      if (speedoValue) speedoValue.textContent = String(kmh);
      if (speedo) speedo.setAttribute('aria-label', `${kmh} km/h, ${name}`);
      if (speedoArc) {
        const portion = Math.max(0, Math.min(1, kmh / 120));
        speedoArc.style.strokeDashoffset = String(speedoLength * (1 - portion));
      }
    },

    hideHint() {
      setHintCollapsed(true);
    },

    toast(text, options = {}) {
      toast.textContent = text;
      toast.classList.toggle('is-low', Boolean(options.low));
      toast.hidden = false;
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => {
        toast.hidden = true;
        toast.classList.remove('is-low');
      }, 1600);
    },

    selectBuild(id, equippedId) {
      for (const [key, card] of cards) {
        const on = key === id;
        card.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      const build = BUILDS.find((entry) => entry.id === id);
      fillParts(partsList, build);
      fillStats(statRows, build.stats);
      menuStatus.textContent = equippedId
        ? `Equipped: ${BUILDS.find((entry) => entry.id === equippedId).name}`
        : 'Nothing equipped yet';
    },

    openMenu() {
      menu.hidden = false;
      document.body.dataset.mode = 'menu';
      prompt.hidden = true;
    },

    closeMenu() {
      menu.hidden = true;
    },

    openNameEntry({ name, onSave, required = false }) {
      sheet.dataset.required = required ? '1' : '';
      sheetTitle.textContent = required ? 'Your name' : 'Change name';
      sheetBody.replaceChildren();
      const copy = document.createElement('p');
      copy.textContent = required
        ? 'Enter a name to walk around. An empty name does not count.'
        : 'This name is saved on this device. You can change it here.';
      sheetBody.append(copy);
      const label = document.createElement('label');
      label.className = 'name-field';
      label.textContent = 'Name';
      const input = document.createElement('input');
      input.type = 'text';
      input.name = 'player-name';
      input.maxLength = 16;
      input.autocomplete = 'nickname';
      input.enterKeyHint = 'done';
      input.value = name || '';
      input.setAttribute('aria-label', 'Name');
      label.append(input);
      const error = document.createElement('p');
      error.className = 'name-error';
      error.hidden = true;
      sheetBody.append(label, error);
      sheetStats.replaceChildren();
      sheetActions.replaceChildren();
      const save = document.createElement('button');
      save.type = 'button';
      save.className = 'primary';
      save.textContent = required ? 'Continue' : 'Save name';
      const submit = () => {
        const result = onSave?.(input.value);
        if (result && result.ok === false) {
          error.hidden = false;
          error.textContent = result.reason || 'Enter a name.';
          input.focus();
          return;
        }
      };
      save.addEventListener('click', submit);
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          submit();
        }
      });
      sheetActions.append(save);
      if (!required) {
        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'secondary';
        close.textContent = 'Close';
        close.addEventListener('click', () => api.onSheetClose?.());
        sheetActions.append(close);
      }
      sheet.hidden = false;
      document.body.dataset.mode = 'inspect';
      prompt.hidden = true;
      window.setTimeout(() => input.focus(), 0);
    },

    nameEntryRequired() {
      return sheet.dataset.required === '1' && !sheet.hidden;
    },

    openSheet({ title, paragraphs, stats, actions }) {
      sheetTitle.textContent = title;
      sheetBody.replaceChildren();
      for (const paragraph of paragraphs) {
        const p = document.createElement('p');
        p.textContent = paragraph;
        sheetBody.append(p);
      }
      if (stats) fillStats(sheetStats, stats);
      else sheetStats.replaceChildren();
      sheetActions.replaceChildren();
      for (const action of actions) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = action.label;
        button.className = action.primary ? 'primary' : 'secondary';
        button.addEventListener('click', action.onClick);
        sheetActions.append(button);
      }
      sheet.hidden = false;
      document.body.dataset.mode = 'inspect';
      prompt.hidden = true;
    },

    closeSheet() {
      sheet.hidden = true;
      sheet.dataset.required = '';
    },

    menuOpen() {
      return !menu.hidden;
    },

    sheetOpen() {
      return !sheet.hidden;
    },
  };

  prompt.addEventListener('click', () => api.onPrompt?.());
  document.getElementById('menu-close').addEventListener('click', () => api.onMenuClose?.());
  document.getElementById('equip-btn').addEventListener('click', () => api.onEquip?.());
  document.getElementById('exit-car').addEventListener('click', () => api.onExitCar?.());
  menu.addEventListener('click', (event) => {
    if (event.target === menu) api.onMenuClose?.();
  });
  sheet.addEventListener('click', (event) => {
    if (event.target === sheet && sheet.dataset.required !== '1') api.onSheetClose?.();
  });

  return api;
}
