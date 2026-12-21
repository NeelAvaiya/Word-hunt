// Game loop: spawning, movement, collisions and drawing.
// Rules (lives, score, waves) live in rules.ts; matching lives in speech/matcher.ts.
import type { WordEntry } from '../data/words';
import { acceptedAnswers, findMatches, type GameMode, type Match } from '../speech/matcher';
import type { WordDeck } from './deck';
import {
  ALIEN_VARIANTS,
  clamp,
  createStars,
  pickSpawnX,
  spawnParticles,
  updateParticles,
  updateStars,
  type Alien,
  type Laser,
  type Particle,
  type Popup,
  type Ring,
} from './entities';
import {
  COLORS,
  FONT_STACK,
  drawAlien,
  drawBanner,
  drawLabel,
  drawLaser,
  drawParticles,
  drawPopups,
  drawReticle,
  drawRings,
  drawShip,
  drawStars,
  labelMetrics,
} from './render';
import {
  createScoreState,
  multiplierFor,
  registerKill,
  registerMiss,
  registerWrong,
  waveSettings,
  type Difficulty,
  type ScoreState,
} from './rules';
import type { Sfx } from './sfx';

export interface GameConfig {
  mode: GameMode;
  difficulty: Difficulty;
  reducedMotion: boolean;
}

export interface GameEvents {
  onStats(s: Readonly<ScoreState>, nextMultiplier: number): void;
  onLifeLost(entry: WordEntry, livesLeft: number): void;
  onWave(wave: number): void;
  onGameOver(s: Readonly<ScoreState>): void;
}

/** Time scale while a word is being played aloud. */
const SLOW_MOTION = 0.3;
const BANNER_SECONDS = 1.8;
const GAME_OVER_DELAY = 1.4;

interface Layout {
  w: number;
  h: number;
  fontPx: number;
  r: number;
  shipSize: number;
  shipX: number;
  shipY: number;
  startY: number;
  endY: number;
  labelH: number;
}

export class Game {
  state: ScoreState = createScoreState();

  private readonly ctx: CanvasRenderingContext2D;
  private cfg: GameConfig = { mode: 'pronounce', difficulty: 'easy', reducedMotion: false };
  private deck: WordDeck | null = null;

  private aliens: Alien[] = [];
  private lasers: Laser[] = [];
  private particles: Particle[] = [];
  private rings: Ring[] = [];
  private popups: Popup[] = [];
  private stars = createStars(110);

  private nextId = 1;
  private spawnTimer = 0;
  private bannerT = 0;
  private bannerText = '';
  private flash = 0;
  private shake = 0;
  private shipAngle = 0;
  private aimAngle = 0;
  private aimHold = 0;
  private endTimer = -1;
  private time = 0;

  private running = false;
  private paused = false;
  private slow = false;
  private raf = 0;
  private last = 0;

  private w = 0;
  private h = 0;
  private dpr = 1;
  private layout: Layout = this.computeLayout(1, 1);
  private textWidths = new Map<string, number>();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly events: GameEvents,
    private readonly sfx: Sfx,
  ) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
    const parent = canvas.parentElement ?? canvas;
    if ('ResizeObserver' in window) new ResizeObserver(() => this.resize()).observe(parent);
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  get isRunning(): boolean {
    return this.running;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  get mode(): GameMode {
    return this.cfg.mode;
  }

  /** True while the game accepts answers. */
  get isAcceptingInput(): boolean {
    return this.running && !this.paused && !this.state.gameOver;
  }

  start(cfg: GameConfig, deck: WordDeck): void {
    this.stopLoop();
    this.cfg = cfg;
    this.deck = deck;
    this.state = createScoreState();
    this.aliens = [];
    this.lasers = [];
    this.particles = [];
    this.rings = [];
    this.popups = [];
    this.spawnTimer = 0.4;
    this.flash = 0;
    this.shake = 0;
    this.endTimer = -1;
    this.time = 0;
    this.slow = false;
    this.showBanner('WAVE 1');
    this.running = true;
    this.paused = false;
    this.emitStats();
    this.resize();
    this.startLoop();
  }

  stop(): void {
    this.running = false;
    this.paused = false;
    this.stopLoop();
  }

  pause(): void {
    if (!this.running || this.paused) return;
    this.paused = true;
    this.stopLoop();
    this.render();
  }

  resume(): void {
    if (!this.running || !this.paused) return;
    this.paused = false;
    this.startLoop();
  }

  setSlowMotion(on: boolean): void {
    this.slow = on;
  }

  /** Check a transcript (or typed text) against the aliens and fire at every match. */
  submit(alternatives: readonly string[], consumed: Set<string> = new Set()): Match[] {
    if (!this.isAcceptingInput) return [];
    const targets = this.aliens
      .filter((a) => a.state === 'alive')
      .sort((a, b) => b.yN - a.yN)
      .map((a) => ({ id: a.id, entry: a.entry }));
    const matches = findMatches(alternatives, targets, this.cfg.mode, consumed);
    for (const m of matches) {
      const alien = this.aliens.find((a) => a.id === m.id);
      if (!alien) continue;
      consumed.add(m.token);
      for (const t of acceptedAnswers(alien.entry, this.cfg.mode)) consumed.add(t);
      this.fire(alien);
    }
    return matches;
  }

  registerWrong(): void {
    registerWrong(this.state);
  }

  /** Word whose speaker icon is at (x, y) in CSS pixels relative to the canvas. */
  speakerAt(x: number, y: number): WordEntry | null {
    for (let i = this.aliens.length - 1; i >= 0; i--) {
      const a = this.aliens[i];
      const b = a.speakerBox;
      if (a.state === 'alive' && b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        return a.entry;
      }
    }
    return null;
  }

  resize(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const w = Math.max(1, parent.clientWidth);
    const h = Math.max(1, parent.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.layout = this.computeLayout(w, h);
    this.textWidths.clear();
    if (!this.raf) this.render();
  }

  // ---------------------------------------------------------------- loop

  private startLoop(): void {
    this.last = performance.now();
    if (!this.raf) this.raf = requestAnimationFrame(this.loop);
  }

  private stopLoop(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private loop = (now: number): void => {
    this.raf = 0;
    if (!this.running || this.paused) return;
    // Delta time keeps speed independent of frame rate; clamp long gaps (tab switches).
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.update(dt);
    this.render();
    if (this.running && !this.paused) this.raf = requestAnimationFrame(this.loop);
  };

  private update(dt: number): void {
    const gdt = dt * (this.slow ? SLOW_MOTION : 1);
    const s = this.state;
    const settings = waveSettings(s.wave, this.cfg.difficulty);
    this.time += gdt;

    updateStars(this.stars, gdt, 0.025 + s.wave * 0.004);

    if (!s.gameOver) {
      this.bannerT = Math.max(0, this.bannerT - dt);
      this.spawnTimer -= gdt;
      const holdForBanner = this.bannerT > BANNER_SECONDS * 0.45;
      if (!holdForBanner && this.spawnTimer <= 0 && this.aliens.length < settings.maxAliens) {
        this.spawn(settings.descentSeconds);
        this.spawnTimer = settings.spawnInterval * (0.85 + Math.random() * 0.3);
      }
      // Never leave the player with an empty sky for long.
      if (this.aliens.length === 0 && this.spawnTimer > 0.7) this.spawnTimer = 0.7;

      for (const a of [...this.aliens]) {
        a.phase += gdt;
        if (a.state !== 'alive') continue;
        a.yN += a.speed * gdt;
        if (a.yN >= 1) this.reachShip(a);
      }
    } else {
      this.bannerT = Math.max(0, this.bannerT - dt);
    }

    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      l.t += dt;
      if (l.t >= l.duration) {
        this.lasers.splice(i, 1);
        this.explode(l.alienId);
      }
    }

    updateParticles(this.particles, dt);
    for (let i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].t += dt;
      if (this.rings[i].t >= this.rings[i].duration) this.rings.splice(i, 1);
    }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      this.popups[i].t += dt;
      if (this.popups[i].t > 1.1) this.popups.splice(i, 1);
    }

    this.flash = Math.max(0, this.flash - dt * 2.2);
    this.shake = Math.max(0, this.shake - dt * 2.5);
    this.aimHold -= dt;
    if (this.aimHold <= 0) this.aimAngle *= Math.pow(0.02, dt);
    this.shipAngle += (this.aimAngle - this.shipAngle) * Math.min(1, dt * 18);

    if (this.endTimer > 0) {
      this.endTimer -= dt;
      if (this.endTimer <= 0) {
        this.running = false;
        this.events.onGameOver(this.state);
      }
    }
  }

  private spawn(descentSeconds: number): void {
    if (!this.deck) return;
    const onScreen = new Set(this.aliens.map((a) => a.entry.word));
    const entry = this.deck.draw(onScreen);
    this.aliens.push({
      id: this.nextId++,
      entry,
      xN: pickSpawnX(this.aliens),
      yN: 0,
      speed: (1 / descentSeconds) * (0.9 + Math.random() * 0.2),
      variant: Math.floor(Math.random() * ALIEN_VARIANTS),
      phase: Math.random() * 10,
      state: 'alive',
      px: this.w / 2,
      py: -50,
      speakerBox: null,
    });
  }

  private fire(a: Alien): void {
    a.state = 'targeted';
    a.speakerBox = null;
    const kill = registerKill(this.state, a.entry);
    const L = this.layout;
    const noseY = L.shipY - L.shipSize * 0.6;
    this.lasers.push({ alienId: a.id, fromX: L.shipX, fromY: noseY, toX: a.px, toY: a.py, t: 0, duration: 0.2 });
    this.aimAngle = clamp(Math.atan2(a.px - L.shipX, noseY - a.py), -1.1, 1.1);
    this.aimHold = 0.35;
    this.sfx.laser();
    this.popups.push({
      text: kill.multiplier > 1 ? `+${kill.points} x${kill.multiplier}` : `+${kill.points}`,
      x: a.px,
      y: a.py - L.r - 6,
      t: 0,
    });
    if (kill.waveUp) {
      this.showBanner(`WAVE ${kill.wave}`);
      this.sfx.wave();
      this.events.onWave(kill.wave);
    }
    this.emitStats();
  }

  private explode(alienId: number): void {
    const idx = this.aliens.findIndex((a) => a.id === alienId);
    if (idx < 0) return;
    const a = this.aliens[idx];
    this.aliens.splice(idx, 1);
    spawnParticles(this.particles, a.px, a.py, 26, 260);
    this.rings.push({ x: a.px, y: a.py, t: 0, duration: 0.45, radius: this.layout.r * 2.4 });
    this.sfx.explosion();
  }

  private reachShip(a: Alien): void {
    this.aliens.splice(this.aliens.indexOf(a), 1);
    const res = registerMiss(this.state, a.entry);
    const L = this.layout;
    this.flash = 1;
    if (!this.cfg.reducedMotion) this.shake = 1;
    spawnParticles(this.particles, L.shipX, L.shipY, 40, 320);
    this.rings.push({ x: L.shipX, y: L.shipY, t: 0, duration: 0.6, radius: L.shipSize * 2 });
    this.sfx.hit();
    this.events.onLifeLost(a.entry, res.livesLeft);
    this.emitStats();
    if (res.gameOver) {
      this.endTimer = GAME_OVER_DELAY;
      this.sfx.gameOver();
      this.showBanner('GAME OVER');
    }
  }

  private showBanner(text: string): void {
    this.bannerText = text;
    this.bannerT = BANNER_SECONDS;
  }

  private emitStats(): void {
    this.events.onStats(this.state, multiplierFor(this.state.streak));
  }

  // ---------------------------------------------------------------- drawing

  private computeLayout(w: number, h: number): Layout {
    const minDim = Math.min(w, h);
    const fontPx = Math.round(clamp(Math.min(w, h * 1.3) * 0.042, 20, 30));
    const r = clamp(minDim * 0.045, 13, 26);
    const shipSize = clamp(minDim * 0.1, 30, 56);
    const shipY = h - shipSize * 0.45 - 6;
    const labelH = fontPx * 1.55;
    const shipTop = shipY - shipSize * 0.6;
    return {
      w,
      h,
      fontPx,
      r,
      shipSize,
      shipX: w / 2,
      shipY,
      startY: -r,
      // At yN = 1 the bottom of the word label touches the ship's nose.
      endY: shipTop - labelH - r - 6,
      labelH,
      };
  }

  private textWidth(word: string): number {
    let tw = this.textWidths.get(word);
    if (tw === undefined) {
      tw = this.ctx.measureText(word).width;
      this.textWidths.set(word, tw);
    }
    return tw;
  }

  private render(): void {
    const ctx = this.ctx;
    const L = this.layout;
    const still = this.cfg.reducedMotion;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, L.w, L.h);

    if (this.shake > 0) {
      const m = 10 * this.shake;
      ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
    }

    drawStars(ctx, this.stars, L.w, L.h);

    // Faint horizon grid near the ship
    ctx.strokeStyle = COLORS.dim;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 1;
    ctx.beginPath();
    const gy = L.shipY - L.shipSize * 0.6 - 4;
    ctx.moveTo(0, gy);
    ctx.lineTo(L.w, gy);
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.font = `700 ${L.fontPx}px ${FONT_STACK}`;
    let danger: Alien | null = null;
    for (const a of this.aliens) {
      if (a.state === 'alive' && (!danger || a.yN > danger.yN)) danger = a;
    }

    // Reticle goes under the aliens so it never covers a word (uses last frame's position).
    if (danger && danger.py > -L.r) {
      drawReticle(ctx, danger.px, danger.py, L.r * 1.6, still ? 0 : this.time * 0.8, L.w, L.h, danger.yN > 0.5);
    } else if (!this.state.gameOver) {
      drawReticle(ctx, L.w / 2, L.h * 0.4, L.r * 1.4, still ? 0 : this.time * 0.4, L.w, L.h, false);
    }

    for (const a of this.aliens) {
      const m = labelMetrics(this.textWidth(a.entry.word), L.fontPx);
      const half = Math.max(m.boxW / 2, L.r * 1.2) + 4;
      const cx = clamp(a.xN * L.w + (still ? 0 : Math.sin(a.phase * 0.9) * 6), half, Math.max(half, L.w - half));
      const cy = L.startY + Math.min(1, a.yN) * (L.endY - L.startY);
      a.px = cx;
      a.py = cy;
      drawAlien(ctx, a, cx, cy, L.r, still);
      if (a.state === 'alive') {
        const warn = a.yN > 0.72 ? (still ? 1 : 0.5 + 0.5 * Math.sin(this.time * 12)) : a === danger ? 0.6 : 0;
        ctx.font = `700 ${L.fontPx}px ${FONT_STACK}`;
        a.speakerBox = drawLabel(ctx, a.entry.word, cx, cy + L.r + 4, L.fontPx, m, warn);
      }
    }

    for (const l of this.lasers) drawLaser(ctx, l);
    drawRings(ctx, this.rings);
    drawParticles(ctx, this.particles);

    if (this.state.lives > 0 || this.endTimer > GAME_OVER_DELAY - 0.2) {
      drawShip(ctx, L.shipX, L.shipY, L.shipSize, this.shipAngle, this.time, still);
    }

    drawPopups(ctx, this.popups, L.fontPx);
    if (this.bannerT > 0) drawBanner(ctx, this.bannerText, Math.min(1, this.bannerT * 1.5), L.w, L.h, L.fontPx);

    if (this.flash > 0) {
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.fillStyle = COLORS.main;
      ctx.globalAlpha = this.flash * (still ? 0.25 : 0.45);
      ctx.fillRect(0, 0, L.w, L.h);
      ctx.globalAlpha = 1;
    }
  }
}
