// Canvas drawing. Everything is drawn with shapes; there are no image files.
import type { Alien, Box, Flash, Laser, Particle, Popup, Ring } from './entities';
import { clamp } from './entities';

export const COLORS = {
  text: '#f3fbff',
  accent: '#5cf2c8',
  hot: '#ffb648',
  danger: '#ff5a4d',
  labelBg: 'rgba(4, 12, 20, 0.9)',
  labelEdge: 'rgba(150, 205, 225, 0.45)',
};

export const FONT_STACK = '"Chakra Petch", ui-sans-serif, system-ui, "Segoe UI", Roboto, sans-serif';

type Ctx = CanvasRenderingContext2D;

interface Species {
  glow: string;
  light: string;
  body: string;
  dark: string;
}

/** One palette per alien variant. */
export const SPECIES: readonly Species[] = [
  { glow: '#ffb648', light: '#ffe0a3', body: '#b8722a', dark: '#3d2110' }, // saucer
  { glow: '#ff5f9a', light: '#ffc0d6', body: '#a82f63', dark: '#360c24' }, // manta
  { glow: '#58c8ff', light: '#cdeeff', body: '#25709f', dark: '#0a2439' }, // watcher
  { glow: '#a4f04a', light: '#e2ffb0', body: '#5a8f26', dark: '#1a3010' }, // crawler
];

const GOLD: Species = { glow: '#ffd23f', light: '#fff3b8', body: '#d99a12', dark: '#5a3503' };

export const speciesOf = (a: Pick<Alien, 'variant' | 'gold'>): Species =>
  a.gold ? GOLD : SPECIES[a.variant % SPECIES.length];

// ------------------------------------------------------------------ glow sprites

const glowCache = new Map<string, HTMLCanvasElement>();

/** Soft round light, painted once per colour. Far cheaper than shadowBlur every frame. */
function glowSprite(color: string): HTMLCanvasElement {
  let c = glowCache.get(color);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = 64;
    const g2 = c.getContext('2d');
    if (g2) {
      const g = g2.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, color);
      g.addColorStop(0.35, `${color}66`);
      g.addColorStop(1, `${color}00`);
      g2.fillStyle = g;
      g2.fillRect(0, 0, 64, 64);
    }
    glowCache.set(color, c);
  }
  return c;
}

export function drawGlow(ctx: Ctx, x: number, y: number, r: number, color: string, alpha: number): void {
  if (alpha <= 0 || r <= 0) return;
  const prevOp = ctx.globalCompositeOperation;
  const prevAlpha = ctx.globalAlpha;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(glowSprite(color), x - r, y - r, r * 2, r * 2);
  ctx.globalCompositeOperation = prevOp;
  ctx.globalAlpha = prevAlpha;
}

function poly(ctx: Ctx, s: number, pts: readonly number[]): void {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i += 2) {
    if (i === 0) ctx.moveTo(pts[i] * s, pts[i + 1] * s);
    else ctx.lineTo(pts[i] * s, pts[i + 1] * s);
  }
  ctx.closePath();
}

// ------------------------------------------------------------------ player ship

export interface ShipState {
  angle: number;
  /** 0..1, how charged the emitter is (rises while a voice is heard). */
  charge: number;
  /** 0..1, kicks back after a shot. */
  recoil: number;
  /** 0..1, shield ripple after a hit. */
  shield: number;
  multiplier: number;
}

export function drawShip(ctx: Ctx, x: number, y: number, s: number, st: ShipState, t: number, still: boolean): void {
  const hot = st.multiplier >= 3;
  const engine = hot ? COLORS.hot : COLORS.accent;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(st.angle * 0.55);
  ctx.translate(0, st.recoil * s * 0.14 + (still ? 0 : Math.sin(t * 1.7) * s * 0.025));

  // Engines
  for (const side of [-1, 1]) {
    const ex = side * s * 0.2;
    const f = (still ? 0.9 : 0.8 + Math.sin(t * 43 + side) * 0.12 + Math.random() * 0.16) * (1 + st.multiplier * 0.12);
    drawGlow(ctx, ex, s * 0.42, s * 0.34 * f, engine, 0.75);
    const g = ctx.createLinearGradient(0, s * 0.32, 0, s * (0.34 + 0.4 * f));
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.3, engine);
    g.addColorStop(1, `${engine}00`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(ex - s * 0.065, s * 0.32);
    ctx.quadraticCurveTo(ex, s * (0.34 + 0.55 * f), ex + s * 0.065, s * 0.32);
    ctx.fill();
  }

  // Wings
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    const g = ctx.createLinearGradient(0, 0, s * 0.62, s * 0.2);
    g.addColorStop(0, '#93a9b8');
    g.addColorStop(1, '#33475a');
    poly(ctx, s, [0.1, -0.12, 0.6, 0.22, 0.62, 0.38, 0.3, 0.3, 0.1, 0.3]);
    ctx.fillStyle = g;
    ctx.fill();
    poly(ctx, s, [0.36, 0.06, 0.6, 0.22, 0.61, 0.3, 0.38, 0.14]);
    ctx.fillStyle = hot ? COLORS.hot : '#e8623c';
    ctx.fill();
    // Wing-tip emitter
    ctx.fillStyle = '#22313f';
    ctx.fillRect(s * 0.57, s * 0.0, s * 0.055, s * 0.38);
    drawGlow(ctx, s * 0.597, 0, s * 0.12, engine, 0.7);
    ctx.fillStyle = '#4d6476';
    ctx.fillRect(s * 0.13, s * 0.12, s * 0.14, s * 0.22);
    ctx.restore();
  }

  // Hull
  const hull = ctx.createLinearGradient(-s * 0.17, 0, s * 0.17, 0);
  hull.addColorStop(0, '#6d8495');
  hull.addColorStop(0.42, '#eef6fa');
  hull.addColorStop(1, '#566c7d');
  poly(ctx, s, [0, -0.62, 0.075, -0.4, 0.16, 0.02, 0.14, 0.34, 0, 0.4, -0.14, 0.34, -0.16, 0.02, -0.075, -0.4]);
  ctx.fillStyle = hull;
  ctx.fill();
  ctx.strokeStyle = 'rgba(8, 18, 28, 0.55)';
  ctx.lineWidth = Math.max(1, s * 0.015);
  ctx.beginPath();
  ctx.moveTo(-s * 0.13, s * 0.12);
  ctx.lineTo(0, s * 0.18);
  ctx.lineTo(s * 0.13, s * 0.12);
  ctx.stroke();

  // Canopy
  const can = ctx.createLinearGradient(0, -s * 0.3, 0, s * 0.06);
  can.addColorStop(0, '#c9fff0');
  can.addColorStop(0.5, '#1c8a86');
  can.addColorStop(1, '#0a2c38');
  ctx.beginPath();
  ctx.ellipse(0, -s * 0.12, s * 0.065, s * 0.17, 0, 0, Math.PI * 2);
  ctx.fillStyle = can;
  ctx.fill();

  // Emitter: ripples while the player's voice is being heard
  if (st.charge > 0.02) {
    drawGlow(ctx, 0, -s * 0.62, s * (0.25 + st.charge * 0.3), engine, st.charge);
    ctx.strokeStyle = engine;
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const k = still ? (i + 1) / 3 : (t * 1.6 + i / 3) % 1;
      ctx.globalAlpha = (1 - k) * st.charge * 0.8;
      ctx.beginPath();
      ctx.arc(0, -s * 0.55, s * (0.15 + k * 0.75), -Math.PI * 0.8, -Math.PI * 0.2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  if (st.shield > 0) {
    ctx.save();
    ctx.translate(x, y);
    drawGlow(ctx, 0, 0, s * 1.3, COLORS.danger, st.shield * 0.6);
    ctx.strokeStyle = COLORS.danger;
    ctx.lineWidth = 2.5;
    ctx.globalAlpha = st.shield;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.86, a, a + 0.45);
      ctx.stroke();
    }
    ctx.restore();
  }
}

// ------------------------------------------------------------------ aliens

function bodyFill(ctx: Ctx, r: number, sp: Species): CanvasGradient {
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.45, r * 0.05, 0, 0, r * 1.15);
  g.addColorStop(0, sp.light);
  g.addColorStop(0.35, sp.body);
  g.addColorStop(1, sp.dark);
  return g;
}

function eye(ctx: Ctx, x: number, y: number, r: number, color: string, blink: boolean): void {
  drawGlow(ctx, x, y, r * 3, color, 0.8);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(x, y, r, blink ? r * 0.15 : r, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** `threat` 0..1 rises as the alien gets close; `spawn` 0..1 is the arrival animation. */
export function drawAlien(
  ctx: Ctx,
  a: Alien,
  x: number,
  y: number,
  r: number,
  threat: number,
  still: boolean,
): void {
  const p = still ? 0 : a.phase;
  const sp = speciesOf(a);
  if (a.gold) {
    drawGlow(ctx, x, y, r * 3.2, '#ffd23f', still ? 0.6 : 0.5 + 0.2 * Math.sin(p * 6));
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(p * 0.8);
    ctx.fillStyle = '#ffd23f';
    for (let i = 0; i < 8; i++) {
      ctx.rotate(Math.PI / 4);
      ctx.globalAlpha = 0.3;
      poly(ctx, r, [-0.1, 1.2, 0.1, 1.2, 0, i % 2 ? 1.65 : 2]);
      ctx.fill();
    }
    ctx.restore();
  }
  const blink = !still && a.phase % 3.1 < 0.12;
  drawGlow(ctx, x, y, r * 2.1, sp.glow, 0.32 + threat * 0.25);
  if (threat > 0) drawGlow(ctx, x, y, r * 2.4, COLORS.danger, threat * (still ? 0.5 : 0.35 + 0.25 * Math.sin(p * 10)));

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.sin(p * 1.3) * 0.09);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  switch (a.variant) {
    case 0: {
      // Saucer: glass dome with a pilot, metal disc with chasing lights
      const beam = ctx.createLinearGradient(0, r * 0.2, 0, r * 1.05);
      beam.addColorStop(0, `${sp.glow}88`);
      beam.addColorStop(1, `${sp.glow}00`);
      ctx.fillStyle = beam;
      poly(ctx, r, [-0.25, 0.25, 0.25, 0.25, 0.55, 1.05, -0.55, 1.05]);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, -r * 0.12, r * 0.5, Math.PI, 0);
      ctx.fillStyle = 'rgba(190, 235, 255, 0.32)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, -r * 0.2, r * 0.22, 0, Math.PI * 2);
      ctx.fillStyle = sp.dark;
      ctx.fill();
      eye(ctx, -r * 0.09, -r * 0.24, r * 0.055, sp.glow, blink);
      eye(ctx, r * 0.09, -r * 0.24, r * 0.055, sp.glow, blink);
      ctx.beginPath();
      ctx.ellipse(0, r * 0.05, r * 1.08, r * 0.36, 0, 0, Math.PI * 2);
      ctx.fillStyle = bodyFill(ctx, r, sp);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(0, r * 0.0, r * 0.92, r * 0.22, 0, Math.PI, 0);
      ctx.strokeStyle = sp.light;
      ctx.lineWidth = Math.max(1, r * 0.05);
      ctx.stroke();
      for (let i = 0; i < 7; i++) {
        const k = i / 6 - 0.5;
        const on = still || Math.floor(p * 7) % 7 === i;
        const lx = k * r * 1.7;
        const ly = r * (0.27 - k * k * 0.75);
        if (on) drawGlow(ctx, lx, ly, r * 0.24, sp.glow, 1);
        ctx.fillStyle = on ? '#ffffff' : sp.dark;
        ctx.beginPath();
        ctx.arc(lx, ly, r * 0.065, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 1: {
      // Manta: flapping wings, whip tail, slanted eyes
      const flap = Math.sin(p * 3.4) * 0.2;
      ctx.strokeStyle = sp.body;
      ctx.lineWidth = r * 0.09;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.3);
      ctx.quadraticCurveTo(Math.sin(p * 4) * r * 0.35, -r * 0.8, Math.sin(p * 4 - 1) * r * 0.4, -r * 1.15);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, r * 0.72);
      ctx.quadraticCurveTo(r * 0.35, r * 0.3, r * 1.2, r * (flap - 0.1));
      ctx.quadraticCurveTo(r * 0.7, -r * 0.42, 0, -r * 0.45);
      ctx.quadraticCurveTo(-r * 0.7, -r * 0.42, -r * 1.2, r * (flap - 0.1));
      ctx.quadraticCurveTo(-r * 0.35, r * 0.3, 0, r * 0.72);
      ctx.fillStyle = bodyFill(ctx, r, sp);
      ctx.fill();
      ctx.strokeStyle = `${sp.glow}bb`;
      ctx.lineWidth = Math.max(1, r * 0.045);
      ctx.stroke();
      ctx.beginPath();
      for (const side of [-1, 1]) {
        for (const k of [0.4, 0.66]) {
          ctx.moveTo(side * r * k * 0.5, -r * 0.22);
          ctx.quadraticCurveTo(side * r * k, -r * 0.08, side * r * (k + 0.12), r * (0.2 + flap * k - k * 0.2));
        }
      }
      ctx.strokeStyle = `${sp.light}88`;
      ctx.stroke();
      eye(ctx, -r * 0.17, r * 0.22, r * 0.085, sp.glow, blink);
      eye(ctx, r * 0.17, r * 0.22, r * 0.085, sp.glow, blink);
      break;
    }
    case 2: {
      // Watcher: one big eye looking at the ship, broken orbiting ring
      const ringBack = (from: number, to: number) => {
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.18, r * 0.34, -0.3, from, to);
        ctx.stroke();
      };
      ctx.strokeStyle = sp.body;
      ctx.lineWidth = r * 0.11;
      ringBack(Math.PI, Math.PI * 2);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
      ctx.fillStyle = bodyFill(ctx, r * 0.8, sp);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(0, r * 0.08, r * 0.42, blink ? r * 0.04 : r * 0.36, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#f2fbff';
      ctx.fill();
      if (!blink) {
        drawGlow(ctx, 0, r * 0.18, r * 0.55, sp.glow, 0.9);
        ctx.beginPath();
        ctx.arc(Math.sin(p * 0.8) * r * 0.08, r * 0.17, r * 0.2, 0, Math.PI * 2);
        ctx.fillStyle = '#0b3a5c';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(Math.sin(p * 0.8) * r * 0.08 - r * 0.06, r * 0.1, r * 0.06, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      }
      ctx.strokeStyle = sp.light;
      ringBack(0.15, Math.PI - 0.15);
      for (let i = 0; i < 3; i++) {
        const ang = p * 1.8 + (i * Math.PI * 2) / 3;
        const ox = Math.cos(ang) * r * 1.18;
        const oy = Math.sin(ang) * r * 0.34;
        if (Math.sin(ang) > -0.2) {
          const c = Math.cos(-0.3);
          const s = Math.sin(-0.3);
          drawGlow(ctx, ox * c - oy * s, ox * s + oy * c, r * 0.3, sp.glow, 0.95);
        }
      }
      break;
    }
    default: {
      // Crawler: armoured shell, six jointed legs, mandibles
      ctx.strokeStyle = sp.body;
      ctx.lineWidth = r * 0.1;
      ctx.beginPath();
      for (const side of [-1, 1]) {
        [-0.34, 0.02, 0.36].forEach((k, i) => {
          const w = Math.sin(p * 7 + i * 2 + side) * 0.13;
          ctx.moveTo(side * r * 0.45, k * r);
          ctx.lineTo(side * r * 0.92, (k - 0.3 + w) * r);
          ctx.lineTo(side * r * 1.16, (k + 0.18 + w) * r);
        });
      }
      ctx.stroke();
      const bite = Math.sin(p * 5) * 0.07;
      ctx.lineWidth = r * 0.12;
      ctx.beginPath();
      for (const side of [-1, 1]) {
        ctx.moveTo(side * r * 0.24, r * 0.6);
        ctx.quadraticCurveTo(side * r * 0.42, r * 0.92, side * r * (0.1 + bite), r * 1.0);
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.6, r * 0.76, 0, 0, Math.PI * 2);
      ctx.fillStyle = bodyFill(ctx, r * 0.85, sp);
      ctx.fill();
      ctx.strokeStyle = `${sp.dark}cc`;
      ctx.lineWidth = r * 0.055;
      ctx.beginPath();
      for (const k of [-0.36, -0.08, 0.2]) {
        ctx.moveTo(-r * 0.52, k * r);
        ctx.quadraticCurveTo(0, (k + 0.2) * r, r * 0.52, k * r);
      }
      ctx.stroke();
      for (const ex of [-0.26, -0.09, 0.09, 0.26]) {
        eye(ctx, ex * r, r * (0.52 - Math.abs(ex) * 0.4), r * 0.065, sp.glow, blink);
      }
    }
  }
  ctx.restore();
}

/** Sentence boss: a huge watcher inside a shield with one plate per word still to say. */
export function drawBoss(ctx: Ctx, x: number, y: number, r: number, hit: readonly boolean[], timeLeft: number, hurt: number, t: number, still: boolean): void {
  drawGlow(ctx, x, y, r * 3, COLORS.danger, 0.4 + hurt * 0.5);
  drawAlien(ctx, { variant: 2, gold: false, phase: t } as Alien, x, y, r * 1.15, 0, still);
  const n = hit.length;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(still ? 0 : t * 0.35);
  ctx.lineCap = 'round';
  hit.forEach((h, i) => {
    const a = (i / n) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.62, a + 0.07, a + (Math.PI * 2) / n - 0.07);
    ctx.strokeStyle = h ? COLORS.labelEdge : COLORS.danger;
    ctx.globalAlpha = h ? 0.2 : 1;
    ctx.lineWidth = h ? 2 : r * 0.16;
    ctx.stroke();
  });
  ctx.restore();
  // Time left before it fires
  const w = r * 3.4;
  ctx.fillStyle = 'rgba(4, 12, 20, 0.9)';
  ctx.fillRect(x - w / 2, y + r * 1.9, w, 8);
  ctx.fillStyle = timeLeft < 0.3 ? COLORS.danger : COLORS.hot;
  ctx.fillRect(x - w / 2, y + r * 1.9, w * clamp(timeLeft, 0, 1), 8);
}

/** Small tag above the twin the player has to say. */
export function drawTag(ctx: Ctx, text: string, x: number, y: number, fontPx: number): void {
  ctx.font = `700 ${Math.round(fontPx * 0.62)}px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = COLORS.hot;
  ctx.fillText(text, x, y);
}

// ------------------------------------------------------------------ word labels

export interface LabelMetrics {
  boxW: number;
  boxH: number;
  textW: number;
}

export function labelMetrics(textW: number, fontPx: number): LabelMetrics {
  const pad = fontPx * 0.5;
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
  /** 0 = normal, up to 1 = about to hit the ship. */
  warn: number,
  focused: boolean,
  gold: boolean,
): Box {
  const x = cx - m.boxW / 2;
  const cut = m.boxH * 0.26;
  const edge = warn > 0 ? COLORS.danger : gold ? '#ffd23f' : focused ? COLORS.accent : COLORS.labelEdge;
  if (warn > 0) drawGlow(ctx, cx, top + m.boxH / 2, m.boxW * 0.75, COLORS.danger, warn * 0.45);
  ctx.beginPath();
  ctx.moveTo(x + cut, top);
  ctx.lineTo(x + m.boxW, top);
  ctx.lineTo(x + m.boxW, top + m.boxH - cut);
  ctx.lineTo(x + m.boxW - cut, top + m.boxH);
  ctx.lineTo(x, top + m.boxH);
  ctx.lineTo(x, top + cut);
  ctx.closePath();
  ctx.fillStyle = COLORS.labelBg;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = focused || warn > 0 ? 2 : 1.25;
  ctx.stroke();

  const pad = fontPx * 0.5;
  ctx.fillStyle = COLORS.text;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, x + pad, top + m.boxH / 2 + 1);

  // Speaker icon
  const s = fontPx * 0.72;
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
  ctx.fillStyle = COLORS.accent;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(ix + s * 0.5, iy, s * 0.22, -0.9, 0.9);
  ctx.moveTo(ix + s * 0.5 + s * 0.4 * Math.cos(-0.9), iy + s * 0.4 * Math.sin(-0.9));
  ctx.arc(ix + s * 0.5, iy, s * 0.4, -0.9, 0.9);
  ctx.strokeStyle = COLORS.accent;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Hit area: at least 44x44 CSS px around the icon.
  const hit = Math.max(44, m.boxH);
  const hx = ix + s * 0.35;
  return { x: hx - hit / 2, y: iy - hit / 2, w: hit, h: hit };
}

/** Four corner brackets around the alien closest to the ship. */
export function drawReticle(ctx: Ctx, x: number, y: number, r: number, spin: number, danger: boolean): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(spin);
  ctx.strokeStyle = danger ? COLORS.danger : COLORS.accent;
  ctx.globalAlpha = danger ? 0.95 : 0.55;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.moveTo(Math.cos(a - 0.35) * r, Math.sin(a - 0.35) * r);
    ctx.arc(0, 0, r, a - 0.35, a + 0.35);
  }
  ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------------ weapon and effects

/** The weapon is the player's voice: a bright core inside a train of sound-wave arcs. */
export function drawLaser(ctx: Ctx, l: Laser): void {
  const k = clamp(l.t / l.duration, 0, 1);
  const dx = l.toX - l.fromX;
  const dy = l.toY - l.fromY;
  const len = Math.hypot(dx, dy) || 1;
  const head = Math.min(1, k * 1.35) * len;
  const tail = Math.max(0, k * 1.35 - 0.45) * len;
  ctx.save();
  ctx.translate(l.fromX, l.fromY);
  ctx.rotate(Math.atan2(dy, dx));
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createLinearGradient(tail, 0, head + 0.01, 0);
  g.addColorStop(0, `${l.color}00`);
  g.addColorStop(0.7, l.color);
  g.addColorStop(1, '#ffffff');
  ctx.strokeStyle = g;
  ctx.lineCap = 'round';
  for (const [w, a] of [[13, 0.22], [6, 0.55], [2.5, 1]] as const) {
    ctx.globalAlpha = a;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(tail, 0);
    ctx.lineTo(head, 0);
    ctx.stroke();
  }
  ctx.strokeStyle = l.color;
  ctx.lineWidth = 2.5;
  for (let i = 0; i < 6; i++) {
    const at = head - i * 20;
    if (at < 0) break;
    const size = 11 + (at / len) * 13;
    ctx.globalAlpha = 0.95 - i * 0.15;
    ctx.beginPath();
    ctx.arc(at - size, 0, size, -0.95, 0.95);
    ctx.stroke();
  }
  drawGlow(ctx, head, 0, 30, l.color, 1);
  ctx.restore();
}

export function drawFlashes(ctx: Ctx, list: readonly Flash[]): void {
  for (const f of list) {
    const k = f.t / f.duration;
    drawGlow(ctx, f.x, f.y, f.radius * (0.6 + k * 0.6), f.color, 1 - k);
    drawGlow(ctx, f.x, f.y, f.radius * 0.5 * (1 - k), '#ffffff', 1 - k);
  }
}

export function drawParticles(ctx: Ctx, list: readonly Particle[], fontPx: number): void {
  // Smoke first, then solid pieces, then light on top.
  for (const p of list) {
    if (p.kind !== 'smoke') continue;
    const k = p.life / p.maxLife;
    drawGlow(ctx, p.x, p.y, p.size * (2 - k), p.color, k * 0.28);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${fontPx}px ${FONT_STACK}`;
  for (const p of list) {
    if (p.kind !== 'shard' && p.kind !== 'letter') continue;
    ctx.save();
    ctx.globalAlpha = clamp((p.life / p.maxLife) * 1.6, 0, 1);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    if (p.kind === 'letter') ctx.fillText(p.char ?? '', 0, 0);
    else {
      poly(ctx, p.size, [-1, -0.5, 0.8, -0.7, 0.5, 0.7]);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (const p of list) {
    if (p.kind !== 'spark') continue;
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.strokeStyle = p.color;
    ctx.lineWidth = p.size;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045 - 0.1);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawRings(ctx: Ctx, list: readonly Ring[]): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const r of list) {
    if (r.t < 0) continue; // delayed ring
    const k = r.t / r.duration;
    const ease = 1 - (1 - k) ** 3;
    ctx.strokeStyle = r.color;
    ctx.globalAlpha = (1 - k) * 0.9;
    ctx.lineWidth = 1 + (1 - k) * 7;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.radius * (0.15 + ease), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawPopups(ctx: Ctx, list: readonly Popup[], fontPx: number): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const p of list) {
    const pop = p.t < 0.14 ? 0.5 + (p.t / 0.14) * 0.7 : Math.max(1, 1.2 - (p.t - 0.14) * 1.6);
    ctx.font = `700 ${Math.round(fontPx * (p.big ? 1.25 : 0.95) * pop)}px ${FONT_STACK}`;
    ctx.globalAlpha = clamp((1.1 - p.t) * 2.5, 0, 1);
    ctx.fillStyle = p.big ? COLORS.hot : COLORS.text;
    ctx.strokeStyle = 'rgba(3, 8, 14, 0.85)';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.strokeText(p.text, p.x, p.y - p.t * 46);
    ctx.fillText(p.text, p.x, p.y - p.t * 46);
  }
  ctx.globalAlpha = 1;
}

/** `t` runs from 0 to 1 over the life of the banner. */
export function drawBanner(ctx: Ctx, text: string, t: number, bad: boolean, w: number, h: number, fontPx: number, still: boolean): void {
  const inK = still ? 1 : clamp(t / 0.16, 0, 1);
  const out = clamp((1 - t) / 0.2, 0, 1);
  const ease = 1 - (1 - inK) ** 3;
  const y = h * 0.42;
  const bh = fontPx * 3.4 * ease;
  const color = bad ? COLORS.danger : COLORS.accent;
  ctx.save();
  ctx.globalAlpha = out;
  const g = ctx.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, 'rgba(3,10,16,0)');
  g.addColorStop(0.5, 'rgba(3,10,16,0.88)');
  g.addColorStop(1, 'rgba(3,10,16,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, y - bh / 2, w, bh);
  const lg = ctx.createLinearGradient(0, 0, w, 0);
  lg.addColorStop(0, `${color}00`);
  lg.addColorStop(0.5, color);
  lg.addColorStop(1, `${color}00`);
  ctx.fillStyle = lg;
  ctx.fillRect(0, y - bh / 2, w, 2);
  ctx.fillRect(0, y + bh / 2 - 2, w, 2);
  ctx.font = `700 ${Math.round(fontPx * 2.1)}px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = COLORS.text;
  ctx.fillText(text, w / 2 + (1 - ease) * w * 0.35, y + 2);
  ctx.restore();
}
