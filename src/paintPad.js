import { BRAND } from './brand.js';

// Shared 64×64 drawing pad. The suit uses an opaque fill; kart graphics
// sit on a transparent overlay so the chosen body colour still shows.

export const PAINT_PAD_SIZE = 64;

export const PAINT_COLORS = [
  '#1c1c1c',
  '#f4efe6',
  BRAND.atCyan,
  BRAND.hashMagenta,
  BRAND.figureGold,
  BRAND.questionPink,
  BRAND.bangGreen,
  '#ffffff',
];

export function exportPaint(pad, { alpha = false } = {}) {
  if (alpha) return pad.toDataURL('image/png');
  const painted = pad.toDataURL('image/webp', 0.7);
  return painted.startsWith('data:image/') ? painted : pad.toDataURL('image/png');
}

export function fillPaintPad(ctx, pad, url, fillStyle = '#1c1c1c') {
  ctx.clearRect(0, 0, pad.width, pad.height);
  if (fillStyle) {
    ctx.fillStyle = fillStyle;
    ctx.fillRect(0, 0, pad.width, pad.height);
  }
  if (!url) return Promise.resolve();
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      ctx.drawImage(image, 0, 0, pad.width, pad.height);
      resolve();
    };
    image.onerror = () => resolve();
    image.src = url;
  });
}

export function bindPaintPad(pad, { getBrush, onStrokeEnd }) {
  const ctx = pad.getContext('2d');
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
    onStrokeEnd?.();
  };
  pad.addEventListener('pointerup', endStroke);
  pad.addEventListener('pointercancel', endStroke);
}
