// Character configuration shared by the browser and the room worker.
// A pose tick never carries this object. Peers get it once on join,
// then as a delta, and they reconcile with the hash on each pose.

export const STORAGE_KEY = 'randomists.avatar.v1';
export const CONFIG_VERSION = 1;

// The uncustomized body. Height stays 1.75 m until a slider moves.
export const DEFAULT_HEIGHT = 1.75;

// Widest point of the unscaled rig: arm pivots at ±0.30 m with 0.10 m girth.
export const BASE_BODY_WIDTH = 0.7;

// Pedestrian doors in the house are 0.78 m. Girth stays inside that.
export const DOOR_WIDTH = 0.78;

export const MAX_PAINT_CHARS = 240_000;

export const SLIDERS = {
  height: { min: 1.55, max: 1.9, step: 0.01, default: DEFAULT_HEIGHT, label: 'Height', unit: 'm' },
  girth: { min: 0.82, max: 1.08, step: 0.01, default: 1, label: 'Girth', unit: '' },
  head: { min: 0.85, max: 1.2, step: 0.01, default: 1, label: 'Head', unit: '' },
  visor: { min: 0.45, max: 1.55, step: 0.01, default: 1, label: 'Visor', unit: '' },
};

export const SLIDER_KEYS = Object.keys(SLIDERS);

export const HATS = [
  { id: 'none', label: 'None' },
  { id: 'cap', label: 'Cap' },
  { id: 'beanie', label: 'Beanie' },
  { id: 'crown', label: 'Crown' },
  { id: 'bow', label: 'Bow' },
];

export const KART_COLORS = [
  { id: 'blue', label: 'Blue', color: '#2f6fe0' },
  { id: 'red', label: 'Red', color: '#e23b2f' },
  { id: 'yellow', label: 'Yellow', color: '#f0c14a' },
  { id: 'green', label: 'Green', color: '#3ddc84' },
  { id: 'white', label: 'White', color: '#f4efe6' },
  { id: 'black', label: 'Black', color: '#1c1c1c' },
];

const KART_COLOR_SET = new Set(KART_COLORS.map((entry) => entry.color));
export const DEFAULT_KART_COLOR = '#2f6fe0';

const HAT_IDS = new Set(HATS.map((hat) => hat.id));

export function defaultConfig() {
  const sliders = {};
  for (const key of SLIDER_KEYS) sliders[key] = SLIDERS[key].default;
  return {
    v: CONFIG_VERSION,
    sliders,
    hat: 'none',
    paint: '',
    kartColor: DEFAULT_KART_COLOR,
    kartPaint: '',
    kartPaintFront: '',
    kartPaintSide: '',
    kartPaintRear: '',
    kartNumberOn: false,
    kartNumber: '',
    kartNumberPlate: false,
    kartNumberInvert: false,
  };
}

export function clampSlider(key, value) {
  const spec = SLIDERS[key];
  const number = Number(value);
  if (!spec || !Number.isFinite(number)) return spec ? spec.default : 1;
  const clamped = Math.min(spec.max, Math.max(spec.min, number));
  return Math.round(clamped * 1000) / 1000;
}

export function normalizeConfig(input) {
  const config = defaultConfig();
  const source = input && typeof input === 'object' && input.config && typeof input.config === 'object'
    ? input.config
    : input;
  if (!source || typeof source !== 'object') return config;
  const sliders = source.sliders && typeof source.sliders === 'object' ? source.sliders : {};
  for (const key of SLIDER_KEYS) config.sliders[key] = clampSlider(key, sliders[key]);
  config.hat = typeof source.hat === 'string' && HAT_IDS.has(source.hat) ? source.hat : 'none';
  config.paint = typeof source.paint === 'string' && source.paint.length <= MAX_PAINT_CHARS ? source.paint : '';
  config.kartColor = typeof source.kartColor === 'string' && KART_COLOR_SET.has(source.kartColor)
    ? source.kartColor
    : DEFAULT_KART_COLOR;
  config.kartPaint = typeof source.kartPaint === 'string' && source.kartPaint.length <= MAX_PAINT_CHARS ? source.kartPaint : '';
  config.kartPaintFront = paintField(source.kartPaintFront);
  config.kartPaintSide = paintField(source.kartPaintSide);
  config.kartPaintRear = paintField(source.kartPaintRear);
  config.kartNumberOn = source.kartNumberOn === true;
  config.kartNumber = normalizeKartNumber(source.kartNumber);
  config.kartNumberPlate = source.kartNumberPlate === true;
  config.kartNumberInvert = source.kartNumberInvert === true;
  return config;
}

function paintField(value) {
  return typeof value === 'string' && value.length <= MAX_PAINT_CHARS ? value : '';
}

// Up to 3 characters. Printable ASCII plus Chinese characters.
// Count by Unicode characters so one Chinese character uses one slot.
export function normalizeKartNumber(value) {
  const chars = [];
  for (const char of String(value ?? '')) {
    if (chars.length >= 3) break;
    const code = char.codePointAt(0);
    const ascii = code >= 0x20 && code <= 0x7e;
    const chinese = (code >= 0x3400 && code <= 0x4dbf)
      || (code >= 0x4e00 && code <= 0x9fff)
      || (code >= 0xf900 && code <= 0xfaff);
    if (ascii || chinese) chars.push(char);
  }
  return chars.join('');
}

// Horizontal span after the girth slider. Height does not widen the body.
export function bodyWidth(config) {
  return BASE_BODY_WIDTH * normalizeConfig(config).sliders.girth;
}

// Default girth keeps the existing 0.28 m body radius used by the world.
export function collisionRadius(config) {
  return 0.28 * normalizeConfig(config).sliders.girth;
}

export function fitsDoor(config) {
  const width = bodyWidth(config);
  const diameter = collisionRadius(config) * 2;
  return width < DOOR_WIDTH && diameter < DOOR_WIDTH;
}

export function canonicalConfig(config) {
  const normal = normalizeConfig(config);
  return JSON.stringify({
    v: normal.v,
    sliders: {
      height: normal.sliders.height,
      girth: normal.sliders.girth,
      head: normal.sliders.head,
      visor: normal.sliders.visor,
    },
    hat: normal.hat,
    paint: normal.paint,
    kartColor: normal.kartColor,
    kartPaint: normal.kartPaint,
    kartPaintFront: normal.kartPaintFront,
    kartPaintSide: normal.kartPaintSide,
    kartPaintRear: normal.kartPaintRear,
    kartNumberOn: normal.kartNumberOn,
    kartNumber: normal.kartNumber,
    kartNumberPlate: normal.kartNumberPlate,
    kartNumberInvert: normal.kartNumberInvert,
  });
}

export async function configHash(config) {
  const bytes = new TextEncoder().encode(canonicalConfig(config));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  let hex = '';
  for (const byte of new Uint8Array(digest)) hex += byte.toString(16).padStart(2, '0');
  return hex.slice(0, 16);
}

export function diffConfig(prev, next) {
  const before = normalizeConfig(prev);
  const after = normalizeConfig(next);
  const patch = {};
  const sliders = {};
  for (const key of SLIDER_KEYS) {
    if (before.sliders[key] !== after.sliders[key]) sliders[key] = after.sliders[key];
  }
  if (Object.keys(sliders).length) patch.sliders = sliders;
  if (before.hat !== after.hat) patch.hat = after.hat;
  if (before.paint !== after.paint) patch.paint = after.paint;
  if (before.kartColor !== after.kartColor) patch.kartColor = after.kartColor;
  if (before.kartPaint !== after.kartPaint) patch.kartPaint = after.kartPaint;
  if (before.kartPaintFront !== after.kartPaintFront) patch.kartPaintFront = after.kartPaintFront;
  if (before.kartPaintSide !== after.kartPaintSide) patch.kartPaintSide = after.kartPaintSide;
  if (before.kartPaintRear !== after.kartPaintRear) patch.kartPaintRear = after.kartPaintRear;
  if (before.kartNumberOn !== after.kartNumberOn) patch.kartNumberOn = after.kartNumberOn;
  if (before.kartNumber !== after.kartNumber) patch.kartNumber = after.kartNumber;
  if (before.kartNumberPlate !== after.kartNumberPlate) patch.kartNumberPlate = after.kartNumberPlate;
  if (before.kartNumberInvert !== after.kartNumberInvert) patch.kartNumberInvert = after.kartNumberInvert;
  return patch;
}

export function applyPatch(config, patch) {
  const next = normalizeConfig(config);
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return next;
  if (patch.sliders && typeof patch.sliders === 'object' && !Array.isArray(patch.sliders)) {
    for (const key of SLIDER_KEYS) {
      if (Object.prototype.hasOwnProperty.call(patch.sliders, key)) {
        next.sliders[key] = clampSlider(key, patch.sliders[key]);
      }
    }
  }
  if (typeof patch.hat === 'string' && HAT_IDS.has(patch.hat)) next.hat = patch.hat;
  if (typeof patch.paint === 'string' && patch.paint.length <= MAX_PAINT_CHARS) next.paint = patch.paint;
  if (typeof patch.kartColor === 'string' && KART_COLOR_SET.has(patch.kartColor)) next.kartColor = patch.kartColor;
  if (typeof patch.kartPaint === 'string' && patch.kartPaint.length <= MAX_PAINT_CHARS) next.kartPaint = patch.kartPaint;
  if (typeof patch.kartPaintFront === 'string' && patch.kartPaintFront.length <= MAX_PAINT_CHARS) next.kartPaintFront = patch.kartPaintFront;
  if (typeof patch.kartPaintSide === 'string' && patch.kartPaintSide.length <= MAX_PAINT_CHARS) next.kartPaintSide = patch.kartPaintSide;
  if (typeof patch.kartPaintRear === 'string' && patch.kartPaintRear.length <= MAX_PAINT_CHARS) next.kartPaintRear = patch.kartPaintRear;
  if (typeof patch.kartNumberOn === 'boolean') next.kartNumberOn = patch.kartNumberOn;
  if (typeof patch.kartNumber === 'string' || typeof patch.kartNumber === 'number') {
    next.kartNumber = normalizeKartNumber(patch.kartNumber);
  }
  if (typeof patch.kartNumberPlate === 'boolean') next.kartNumberPlate = patch.kartNumberPlate;
  if (typeof patch.kartNumberInvert === 'boolean') next.kartNumberInvert = patch.kartNumberInvert;
  return next;
}

// Backup file. The localStorage flag that hides the prompt stays out of this.
export function exportConfig(config) {
  return normalizeConfig(config);
}
