// Manga speed strokes for the kart. Five drawings loop only after the kart
// has spent 2 seconds in the straight-only acceleration: throttle on, wheel
// straight, using the faster straight accel that steering cannot reach.
// Walking and the garage cars stay clear. Steering during those 2 seconds
// breaks the run: the hold resets to zero and the strokes hide. The hold
// also resets if the kart leaves drive, lifts off the straight throttle
// before the straight-only speed, or drops below that speed.

import { kartIsStraight } from './kartDrive.js';

export const SPEED_LINE_FRAME_COUNT = 5;
export const SPEED_LINE_FRAME_MS = 90;
export const KART_SPEED_LINE_HOLD_MS = 2000;
export const KART_SPEED_LINE_RATIO = 0.95;
export const SPEED_LINE_OPACITY = 0.25;

export function kartAtStrokeSpeed({ mode, vehicle, speed, topSpeed, steer = 0, throttle = 0 }) {
  if (mode !== 'drive' || vehicle !== 'kart') return false;
  if (!(topSpeed > 0) || !Number.isFinite(speed)) return false;
  if (!kartIsStraight(steer)) return false;
  // A parked kart with the throttle held is not a straight run yet.
  if (!(Math.abs(speed) > 1)) return false;
  const acceleratingStraight = Number(throttle) > 0.04;
  const atStraightSpeed = Math.abs(speed) >= topSpeed * KART_SPEED_LINE_RATIO;
  return acceleratingStraight || atStraightSpeed;
}

export function speedLineHold(heldSince, now, atFullSpeed) {
  if (!atFullSpeed || !Number.isFinite(now)) return { heldSince: 0, active: false };
  const since = heldSince > 0 ? heldSince : now;
  return {
    heldSince: since,
    active: now - since >= KART_SPEED_LINE_HOLD_MS,
  };
}

export function speedLineFrameIndex(elapsedMs, frameMs = SPEED_LINE_FRAME_MS) {
  const step = frameMs > 0 ? frameMs : SPEED_LINE_FRAME_MS;
  const t = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  return Math.floor(t / step) % SPEED_LINE_FRAME_COUNT;
}

// Distance from the centre to the frame edge along this angle. The outer
// end is placed past that edge so no stroke stops inside the view.
export function frameEdgeDistance(angle, width, height) {
  const cx = width / 2;
  const cy = height / 2;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  let dist = Infinity;
  if (Math.abs(cos) > 1e-6) dist = Math.min(dist, ((cos > 0 ? width : 0) - cx) / cos);
  if (Math.abs(sin) > 1e-6) dist = Math.min(dist, ((sin > 0 ? height : 0) - cy) / sin);
  return dist;
}

// Each stroke runs from past the frame edge toward the centre and stops
// short of it, so the kart stays readable. The empty centre is twice the
// earlier hole. Frames shift the angles and which strokes are long.
export function speedLineStrokes(frame, width, height) {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const cx = w / 2;
  const cy = h / 2;
  const hole = Math.min(w, h) * 0.34;
  const index = ((frame % SPEED_LINE_FRAME_COUNT) + SPEED_LINE_FRAME_COUNT) % SPEED_LINE_FRAME_COUNT;
  const count = 48;
  const strokes = [];
  for (let i = 0; i < count; i += 1) {
    const wobble = (((i * 5 + index * 3) % 7) - 3) * 0.012;
    const angle = (i / count) * Math.PI * 2 + index * 0.038 + wobble;
    const long = (i + index) % 3 !== 1;
    const inner = hole * (long ? 1 : 1.38);
    const lineWidth = long ? 5.4 : 2.6;
    const outer = frameEdgeDistance(angle, w, h) + Math.max(16, lineWidth * 3);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    strokes.push({
      x1: cx + cos * outer,
      y1: cy + sin * outer,
      x2: cx + cos * inner,
      y2: cy + sin * inner,
      width: lineWidth,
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
  for (const stroke of strokes) {
    // Inner end is the second point. Fade that end out instead of stopping
    // on a hard edge. The body of the stroke stays white at 25% opacity.
    const gradient = ctx.createLinearGradient(stroke.x2, stroke.y2, stroke.x1, stroke.y1);
    gradient.addColorStop(0, 'rgba(255, 255, 255, 0)');
    gradient.addColorStop(0.42, `rgba(255, 255, 255, ${SPEED_LINE_OPACITY})`);
    gradient.addColorStop(1, `rgba(255, 255, 255, ${SPEED_LINE_OPACITY})`);
    ctx.fillStyle = gradient;
    fillTaper(ctx, stroke, 0);
  }
}
