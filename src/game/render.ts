// Canvas drawing for the night-vision look. Everything is drawn with shapes; no images.
import type { Alien, Box, Laser, Particle, Popup, Ring, Star } from './entities';
import { clamp } from './entities';

export const COLORS = {
  bright: '#d6ffd0',
  main: '#6dff6a',
  mid: '#3bbf3a',
  dim: '#1f6b1f',
  dark: '#061806',
  labelBg: 'rgba(2, 16, 2, 0.88)',
};

export const FONT_STACK = 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", "Courier New", monospace';

type Ctx = CanvasRenderingContext2D;

/** Stroke the current path twice: a wide faint pass then a thin bright pass (cheap glow). */
function glowStroke(ctx: Ctx, color: string, width: number): void {
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.22;
  ctx.lineWidth = width * 3.2;
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.lineWidth = width;
  ctx.stroke();
}

export function drawStars(ctx: Ctx, stars: readonly Star[], w: number, h: number): void {
  ctx.fillStyle = COLORS.main;
  for (const s of stars) {
    ctx.globalAlpha = 0.15 + s.z * 0.55;
    const size = s.z * 2;
    ctx.fillRect(s.x * w, s.y * h, size, size);
  }
  ctx.globalAlpha = 1;
}

export function drawShip(ctx: Ctx, x: number, y: number, s: number, angle: number, t: number, still: boolean): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // Engine flame
  const flame = still ? 0.8 : 0.7 + Math.sin(t * 40) * 0.15 + Math.random() * 0.15;
  ctx.beginPath();
  ctx.moveTo(-s * 0.12, s * 0.3);
  ctx.lineTo(0, s * (0.3 + 0.35 * flame));
  ctx.lineTo(s * 0.12, s * 0.3);
  ctx.fillStyle = COLORS.mid;
  ctx.globalAlpha = 0.6;
  ctx.fill();
  ctx.globalAlpha = 1;

  // Hull
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.6);
  ctx.lineTo(s * 0.16, -s * 0.12);
  ctx.lineTo(s * 0.5, s * 0.32);
  ctx.lineTo(s * 0.16, s * 0.22);
  ctx.lineTo(0, s * 0.36);
  ctx.lineTo(-s * 0.16, s * 0.22);
  ctx.lineTo(-s * 0.5, s * 0.32);
  ctx.lineTo(-s * 0.16, -s * 0.12);
  ctx.closePath();
  ctx.fillStyle = COLORS.dark;
  ctx.fill();
  glowStroke(ctx, COLORS.main, 2);

  // Cockpit
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.3);
  ctx.lineTo(s * 0.07, -s * 0.05);
  ctx.lineTo(-s * 0.07, -s * 0.05);
  ctx.closePath();
  ctx.fillStyle = COLORS.bright;
  ctx.fill();
  ctx.restore();
}

export function drawAlien(ctx: Ctx, a: Alien, x: number, y: number, r: number, still: boolean): void {
  const p = still ? 0 : a.phase;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(30, 120, 30, 0.25)';
  ctx.beginPath();
  switch (a.variant) {
    case 0: {
      // Pod: saucer body, dome and three legs
      ctx.ellipse(0, 0, r, r * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      glowStroke(ctx, COLORS.main, 1.6);
      ctx.beginPath();
      ctx.arc(0, -r * 0.15, r * 0.45, Math.PI, 0);
      glowStroke(ctx, COLORS.main, 1.4);
      ctx.beginPath();
      for (const k of [-0.6, 0, 0.6]) {
        ctx.moveTo(k * r, r * 0.4);
        ctx.lineTo(k * r * 1.25, r * (0.85 + Math.sin(p * 4 + k * 3) * 0.08));
      }
      glowStroke(ctx, COLORS.mid, 1.2);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.14, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.bright;
      ctx.fill();
      break;
    }
    case 1: {
      // Manta: swept wings with two eyes
      const flap = Math.sin(p * 3) * 0.12;
      ctx.moveTo(-r, -r * flap);
      ctx.lineTo(-r * 0.4, -r * 0.5);
      ctx.lineTo(0, -r * 0.2);
      ctx.lineTo(r * 0.4, -r * 0.5);
      ctx.lineTo(r, -r * flap);
      ctx.lineTo(r * 0.3, r * 0.45);
      ctx.lineTo(0, r * 0.2);
      ctx.lineTo(-r * 0.3, r * 0.45);
      ctx.closePath();
      ctx.fill();
      glowStroke(ctx, COLORS.main, 1.6);
      ctx.fillStyle = COLORS.bright;
      ctx.fillRect(-r * 0.28, -r * 0.12, r * 0.14, r * 0.14);
      ctx.fillRect(r * 0.14, -r * 0.12, r * 0.14, r * 0.14);
      break;
    }
    case 2: {
      // Orb: sphere with a tilted spinning ring
      ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
      ctx.fill();
      glowStroke(ctx, COLORS.main, 1.6);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.1, r * 0.28, -0.35 + Math.sin(p) * 0.15, 0, Math.PI * 2);
      glowStroke(ctx, COLORS.mid, 1.2);
      ctx.beginPath();
      ctx.arc(0, 0, r * (0.16 + Math.sin(p * 5) * 0.04), 0, Math.PI * 2);
      ctx.fillStyle = COLORS.bright;
      ctx.fill();
      break;
    }
    default: {
      // Crawler: hexagon shell with jointed legs
      for (let i = 0; i < 6; i++) {
        const ang = (Math.PI / 3) * i + Math.PI / 6;
        const px = Math.cos(ang) * r * 0.6;
        const py = Math.sin(ang) * r * 0.48;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      glowStroke(ctx, COLORS.main, 1.6);
      ctx.beginPath();
      for (const side of [-1, 1]) {
        for (const k of [-0.25, 0.25]) {
          const wob = Math.sin(p * 6 + k * 8 + side) * 0.1;
          ctx.moveTo(side * r * 0.5, k * r);
          ctx.lineTo(side * r * 0.95, k * r - r * 0.3);
          ctx.lineTo(side * r * 1.1, k * r + r * (0.25 + wob));
        }
      }
      glowStroke(ctx, COLORS.mid, 1.1);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.12, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.bright;
      ctx.fill();
    }
  }
  ctx.restore();
}

export interface LabelMetrics {
  boxW: number;
  boxH: number;
  textW: number;
}

export function labelMetrics(textW: number, fontPx: number): LabelMetrics {
  const pad = fontPx * 0.45;
  const icon = fontPx * 1.05;
  return { boxW: pad + textW + pad + icon + pad * 0.6, boxH: fontPx * 1.55, textW };
}

/** Draw the word label with its speaker button; returns the speaker hit area. */
export function drawLabel(
  ctx: Ctx,
  text: string,
  cx: number,
  top: number,
  fontPx: number,
  m: LabelMetrics,
  emphasis: number,
): Box {
  const x = cx - m.boxW / 2;
  ctx.fillStyle = COLORS.labelBg;
  ctx.fillRect(x, top, m.boxW, m.boxH);
  ctx.strokeStyle = emphasis > 0 ? COLORS.bright : COLORS.mid;
  ctx.lineWidth = 1 + emphasis * 1.5;
  ctx.strokeRect(x + 0.5, top + 0.5, m.boxW - 1, m.boxH - 1);

  const pad = fontPx * 0.45;
  ctx.fillStyle = COLORS.bright;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, x + pad, top + m.boxH / 2 + 1);

  // Speaker icon
  const s = fontPx * 0.8;
  const ix = x + pad + m.textW + pad * 0.9;
  const iy = top + m.boxH / 2;
  ctx.beginPath();
  ctx.moveTo(ix, iy - s * 0.17);
  ctx.lineTo(ix + s * 0.2, iy - s * 0.17);
  ctx.lineTo(ix + s * 0.44, iy - s * 0.38);
  ctx.lineTo(ix + s * 0.44, iy + s * 0.38);
  ctx.lineTo(ix + s * 0.2, iy + s * 0.17);
  ctx.lineTo(ix, iy + s * 0.17);
  ctx.closePath();
  ctx.fillStyle = COLORS.main;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(ix + s * 0.5, iy, s * 0.22, -0.9, 0.9);
  ctx.moveTo(ix + s * 0.5 + s * 0.4 * Math.cos(-0.9), iy + s * 0.4 * Math.sin(-0.9));
  ctx.arc(ix + s * 0.5, iy, s * 0.4, -0.9, 0.9);
  ctx.strokeStyle = COLORS.main;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Hit area: at least 44x44 CSS px around the icon.
  const hit = Math.max(44, m.boxH);
  const hx = ix + s * 0.35;
  return { x: hx - hit / 2, y: iy - hit / 2, w: hit, h: hit };
}

export function drawReticle(ctx: Ctx, x: number, y: number, r: number, t: number, w: number, h: number, locked: boolean): void {
  ctx.save();
  // Faint crosshair lines through the target
  ctx.strokeStyle = COLORS.main;
  ctx.globalAlpha = 0.1;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, y);
  ctx.lineTo(x - r * 1.4, y);
  ctx.moveTo(x + r * 1.4, y);
  ctx.lineTo(w, y);
  ctx.moveTo(x, 0);
  ctx.lineTo(x, y - r * 1.4);
  ctx.moveTo(x, y + r * 1.4);
  ctx.lineTo(x, h);
  ctx.stroke();
  ctx.globalAlpha = locked ? 0.95 : 0.45;

  ctx.translate(x, y);
  ctx.rotate(t);
  const R = r;
  const L = r * 0.45;
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2);
    ctx.moveTo(R, R - L);
    ctx.lineTo(R, R);
    ctx.lineTo(R - L, R);
  }
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.rotate(-t);
  ctx.beginPath();
  ctx.moveTo(-4, 0);
  ctx.lineTo(4, 0);
  ctx.moveTo(0, -4);
  ctx.lineTo(0, 4);
  ctx.stroke();
  ctx.restore();
}

export function drawLaser(ctx: Ctx, l: Laser): void {
  const k = clamp(l.t / l.duration, 0, 1);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(l.fromX, l.fromY);
  ctx.lineTo(l.fromX + (l.toX - l.fromX) * Math.min(1, k * 1.6), l.fromY + (l.toY - l.fromY) * Math.min(1, k * 1.6));
  ctx.shadowColor = COLORS.main;
  ctx.shadowBlur = 10;
  ctx.globalAlpha = 1 - k * 0.5;
  ctx.strokeStyle = COLORS.bright;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

export function drawParticles(ctx: Ctx, list: readonly Particle[]): void {
  ctx.fillStyle = COLORS.bright;
  for (const p of list) {
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
}

export function drawRings(ctx: Ctx, list: readonly Ring[]): void {
  ctx.strokeStyle = COLORS.main;
  for (const r of list) {
    const k = r.t / r.duration;
    ctx.globalAlpha = 1 - k;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.radius * (0.3 + k), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

export function drawPopups(ctx: Ctx, list: readonly Popup[], fontPx: number): void {
  ctx.font = `700 ${Math.round(fontPx * 0.85)}px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = COLORS.bright;
  for (const p of list) {
    ctx.globalAlpha = clamp(1 - p.t / 1.1, 0, 1);
    ctx.fillText(p.text, p.x, p.y - p.t * 40);
  }
  ctx.globalAlpha = 1;
}

export function drawBanner(ctx: Ctx, text: string, alpha: number, w: number, h: number, fontPx: number): void {
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.font = `700 ${Math.round(fontPx * 2.1)}px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = COLORS.bright;
  ctx.shadowColor = COLORS.main;
  ctx.shadowBlur = 14;
  ctx.fillText(text, w / 2, h * 0.42);
  ctx.restore();
}
