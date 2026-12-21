// Entity types and small pure helpers. Positions of aliens are normalised (0..1)
// so a resize or rotation never breaks the game state.
import type { WordEntry } from '../data/words';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Alien {
  id: number;
  entry: WordEntry;
  /** Horizontal position 0..1 across the canvas. */
  xN: number;
  /** Progress 0 (top) .. 1 (reached ship). */
  yN: number;
  /** Progress per second. */
  speed: number;
  variant: number;
  phase: number;
  state: 'alive' | 'targeted';
  /** Last drawn centre in CSS pixels (laser target, particles). */
  px: number;
  py: number;
  /** Speaker icon hit area in CSS pixels, updated each frame. */
  speakerBox: Box | null;
}

export interface Laser {
  alienId: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  t: number;
  duration: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
}

export interface Ring {
  x: number;
  y: number;
  t: number;
  duration: number;
  radius: number;
}

export interface Popup {
  text: string;
  x: number;
  y: number;
  t: number;
}

export interface Star {
  x: number;
  y: number;
  z: number;
}

export const ALIEN_VARIANTS = 4;
export const MAX_PARTICLES = 320;

export function createStars(count: number, rng: () => number = Math.random): Star[] {
  return Array.from({ length: count }, () => ({ x: rng(), y: rng(), z: 0.2 + rng() * 0.8 }));
}

export function updateStars(stars: Star[], dt: number, speed: number): void {
  for (const s of stars) {
    s.y += dt * speed * s.z;
    if (s.y > 1) {
      s.y -= 1;
      s.x = Math.random();
    }
  }
}

export function spawnParticles(list: Particle[], x: number, y: number, count: number, power: number): void {
  for (let i = 0; i < count && list.length < MAX_PARTICLES; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = power * (0.3 + Math.random() * 0.7);
    const life = 0.4 + Math.random() * 0.6;
    list.push({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      life,
      maxLife: life,
      size: 1 + Math.random() * 2.5,
    });
  }
}

export function updateParticles(list: Particle[], dt: number): void {
  const drag = Math.pow(0.12, dt);
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.life -= dt;
    if (p.life <= 0) {
      list.splice(i, 1);
      continue;
    }
    p.vx *= drag;
    p.vy *= drag;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Pick a horizontal spot away from aliens that are still near the top. */
export function pickSpawnX(aliens: readonly Alien[], rng: () => number = Math.random): number {
  let best = 0.5;
  let bestGap = -1;
  for (let i = 0; i < 10; i++) {
    const x = 0.1 + rng() * 0.8;
    let gap = 1;
    for (const a of aliens) {
      if (a.yN < 0.35) gap = Math.min(gap, Math.abs(a.xN - x));
    }
    if (gap > 0.3) return x;
    if (gap > bestGap) {
      bestGap = gap;
      best = x;
    }
  }
  return best;
}
