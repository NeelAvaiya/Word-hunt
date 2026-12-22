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
  /** Shared by two aliens that arrive together in Sound Twins; 0 for the rest. */
  pair: number;
  /** Bonus alien. */
  gold: boolean;
  /** Progress still to be pushed back by an Echo Blast. */
  push: number;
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
  color: string;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: 'spark' | 'smoke' | 'shard' | 'letter';
  rot: number;
  spin: number;
  char?: string;
}

export interface Ring {
  x: number;
  y: number;
  t: number;
  duration: number;
  radius: number;
  color: string;
}

/** Short bright flash at the centre of an explosion or at the ship's gun. */
export interface Flash {
  x: number;
  y: number;
  t: number;
  duration: number;
  radius: number;
  color: string;
}

export interface Popup {
  text: string;
  x: number;
  y: number;
  t: number;
  big: boolean;
}

export interface Star {
  x: number;
  y: number;
  z: number;
}

export const ALIEN_VARIANTS = 4;
export const MAX_PARTICLES = 420;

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

type ParticleInit = Partial<Particle> & Pick<Particle, 'x' | 'y' | 'color'>;

export function addParticle(list: Particle[], p: ParticleInit): void {
  if (list.length >= MAX_PARTICLES) return;
  const life = p.life ?? 0.4 + Math.random() * 0.6;
  list.push({ vx: 0, vy: 0, size: 2, kind: 'spark', rot: 0, spin: 0, ...p, life, maxLife: life });
}

/** Throw particles outward in every direction. */
export function burst(
  list: Particle[],
  count: number,
  power: number,
  make: () => ParticleInit,
): void {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = power * (0.25 + Math.random() * 0.75);
    addParticle(list, {
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      rot: a,
      spin: (Math.random() - 0.5) * 12,
      ...make(),
    });
  }
}

const DRAG: Record<Particle['kind'], number> = { spark: 0.08, smoke: 0.1, shard: 0.35, letter: 0.3 };

export function updateParticles(list: Particle[], dt: number): void {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.life -= dt;
    if (p.life <= 0) {
      list.splice(i, 1);
      continue;
    }
    const drag = Math.pow(DRAG[p.kind], dt);
    p.vx *= drag;
    p.vy *= drag;
    if (p.kind === 'letter') p.vy += 160 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.spin * dt;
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
