// Manga speed strokes for the kart. Five drawings loop only after the kart
// has stayed at its top speed for more than 3 seconds. Walking and the
// garage cars stay clear. Dropping below top speed hides the strokes and
// starts the hold over.

export const SPEED_LINE_FRAME_COUNT = 5;
export const SPEED_LINE_FRAME_MS = 90;
export const KART_SPEED_LINE_HOLD_MS = 3000;

export function kartAtFullSpeed({ mode, vehicle, speed, topSpeed }) {
  if (mode !== 'drive' || vehicle !== 'kart') return false;
  if (!(topSpeed > 0) || !Number.isFinite(speed)) return false;
  return Math.abs(speed) >= topSpeed;
}

export function speedLineHold(heldSince, now, atFullSpeed) {
  if (!atFullSpeed || !Number.isFinite(now)) return { heldSince: 0, active: false };
  const since = heldSince > 0 ? heldSince : now;
  return {
    heldSince: since,
    active: now - since > KART_SPEED_LINE_HOLD_MS,
  };
}

export function speedLineFrameIndex(elapsedMs, frameMs = SPEED_LINE_FRAME_MS) {
  const step = frameMs > 0 ? frameMs : SPEED_LINE_FRAME_MS;
  const t = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  return Math.floor(t / step) % SPEED_LINE_FRAME_COUNT;
}

// Each stroke runs from the rim of the view toward the centre and stops
// short of it, so the kart stays readable. Frames shift the angles and
// which strokes are long, which is the loop.
export function speedLineStrokes(frame, width, height) {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const cx = w / 2;
  const cy = h / 2;
  const reach = Math.hypot(w, h) * 0.58;
  const hole = Math.min(w, h) * 0.17;
  const index = ((frame % SPEED_LINE_FRAME_COUNT) + SPEED_LINE_FRAME_COUNT) % SPEED_LINE_FRAME_COUNT;
  const count = 48;
  const strokes = [];
  for (let i = 0; i < count; i += 1) {
    const wobble = (((i * 5 + index * 3) % 7) - 3) * 0.012;
    const angle = (i / count) * Math.PI * 2 + index * 0.038 + wobble;
    const long = (i + index) % 3 !== 1;
    const inner = hole * (long ? 1 : 1.38);
    const outer = reach * (0.7 + ((i * 3 + index) % 5) * 0.06);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    strokes.push({
      x1: cx + cos * outer,
      y1: cy + sin * outer,
      x2: cx + cos * inner,
      y2: cy + sin * inner,
      width: long ? 5.4 : 2.6,
    });
  }
  return strokes;
}

function fillTaper(ctx, stroke, grow) {
  const dx = stroke.x1 - stroke.x2;
  const dy = stroke.y1 - stroke.y2;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const outer = stroke.width + grow;
  const inner = Math.max(0.4, stroke.width * 0.18 + grow * 0.3);
  ctx.beginPath();
  ctx.moveTo(stroke.x1 + nx * outer, stroke.y1 + ny * outer);
  ctx.lineTo(stroke.x1 - nx * outer, stroke.y1 - ny * outer);
  ctx.lineTo(stroke.x2 - nx * inner, stroke.y2 - ny * inner);
  ctx.lineTo(stroke.x2 + nx * inner, stroke.y2 + ny * inner);
  ctx.closePath();
  ctx.fill();
}

export function drawSpeedLines(ctx, frame, width, height) {
  ctx.clearRect(0, 0, width, height);
  const strokes = speedLineStrokes(frame, width, height);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  for (const stroke of strokes) fillTaper(ctx, stroke, 0);
}
