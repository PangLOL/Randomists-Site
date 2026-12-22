// Manga speed strokes for the kart. Five drawings loop while the kart is
// at 90% or more of its top speed. Walking and the garage cars stay clear.

export const SPEED_LINE_FRAME_COUNT = 5;
export const SPEED_LINE_FRAME_MS = 90;
export const KART_SPEED_LINE_RATIO = 0.9;

export function kartSpeedLinesActive({ mode, vehicle, speed, topSpeed }) {
  if (mode !== 'drive' || vehicle !== 'kart') return false;
  if (!(topSpeed > 0) || !Number.isFinite(speed)) return false;
  return Math.abs(speed) >= topSpeed * KART_SPEED_LINE_RATIO;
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
  const count = 36;
  const strokes = [];
  for (let i = 0; i < count; i += 1) {
    const wobble = (((i * 5 + index * 3) % 7) - 3) * 0.01;
    const angle = (i / count) * Math.PI * 2 + index * 0.045 + wobble;
    const long = (i + index) % 3 !== 1;
    const inner = hole * (long ? 1 : 1.42);
    const outer = reach * (0.72 + ((i * 3 + index) % 5) * 0.055);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    strokes.push({
      x1: cx + cos * outer,
      y1: cy + sin * outer,
      x2: cx + cos * inner,
      y2: cy + sin * inner,
      width: long ? 2.6 : 1.35,
    });
  }
  return strokes;
}

export function drawSpeedLines(ctx, frame, width, height) {
  ctx.clearRect(0, 0, width, height);
  const strokes = speedLineStrokes(frame, width, height);
  ctx.lineCap = 'round';
  for (const stroke of strokes) {
    ctx.beginPath();
    ctx.moveTo(stroke.x1, stroke.y1);
    ctx.lineTo(stroke.x2, stroke.y2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.lineWidth = stroke.width + 2.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(stroke.x1, stroke.y1);
    ctx.lineTo(stroke.x2, stroke.y2);
    ctx.strokeStyle = 'rgba(17, 17, 17, 0.88)';
    ctx.lineWidth = stroke.width;
    ctx.stroke();
  }
}
