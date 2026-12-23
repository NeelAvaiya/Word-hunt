// Game loop: spawning, movement, collisions and drawing.
// Rules (lives, score, waves) live in rules.ts; matching lives in speech/matcher.ts.
import type { WordEntry } from '../data/words';
import { twinForms } from '../data/twins';
import { TWIN_MATCH, TWIN_MATCH_RETRY, acceptedAnswers, closerToTarget, findMatches, findSoundMatch, guessesBeforeTwin, sentenceWordHeard, type GameMode, type Match } from '../speech/matcher';
import { Backdrop } from './backdrop';
import {
  ALIEN_VARIANTS,
  addParticle,
  burst,
  clamp,
  pickSpawnX,
  updateParticles,
  type Alien,
  type Flash,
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
  drawBoss,
  drawFlashes,
  drawLabel,
  drawLaser,
  drawParticles,
  drawPopups,
  drawReticle,
  drawRings,
  drawShip,
  drawTag,
  labelMetrics,
  speciesOf,
} from './render';
import {
  BLAST_STREAK,
  BOSS_POINTS_PER_WORD,
  BOSS_SHARE,
  GOLD_EVERY,
  bossSeconds,
  cheerFor,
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
  /** Aliens arrive in pairs and only the marked one can be hit, by its exact sound. */
  twins: boolean;
  /** Next sentence for the boss at the end of a wave. */
  nextSentence: () => string;
  reducedMotion: boolean;
}

/** Anything that deals out words: a shuffled deck or the twin dealer. */
export interface WordSource {
  draw(onScreen?: ReadonlySet<string>): WordEntry;
}

/** `clear` is false when the word was only close to the wanted one. */
export interface TwinHit extends Match {
  clear: boolean;
}

export interface BossView {
  words: readonly string[];
  hit: readonly boolean[];
}

interface Boss {
  words: string[];
  hit: boolean[];
  t: number;
  total: number;
  hurt: number;
  px: number;
  py: number;
}

export interface Focus {
  entry: WordEntry;
  /** Which half of the screen the alien is in. */
  side: 'left' | 'right';
}

export interface GameEvents {
  onStats(s: Readonly<ScoreState>, nextMultiplier: number): void;
  onLifeLost(entry: WordEntry | null, livesLeft: number): void;
  onWave(wave: number): void;
  /** A different alien is now closest to the ship. */
  onFocus(f: Focus | null): void;
  /** The boss arrived, lost a word, or left (null). */
  onBoss(b: BossView | null): void;
  onGameOver(s: Readonly<ScoreState>): void;
}

/** Time scale while a word is being played aloud. */
const SLOW_MOTION = 0.3;
const BANNER_SECONDS = 1.3;
const QUICK_ABOVE = 0.35;
const BLAST_PUSH = 0.3;
const GAME_OVER_DELAY = 1.8;
/** Brief freeze on impact; makes hits feel solid. */
const HIT_STOP = 0.05;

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
  private cfg: GameConfig = { mode: 'pronounce', difficulty: 'easy', twins: false, nextSentence: () => '', reducedMotion: false };
  private deck: WordSource | null = null;

  private aliens: Alien[] = [];
  private lasers: Laser[] = [];
  private particles: Particle[] = [];
  private rings: Ring[] = [];
  private popups: Popup[] = [];
  private flashes: Flash[] = [];
  private readonly backdrop = new Backdrop();

  private nextId = 1;
  private spawnTimer = 0;
  private bannerT = 0;
  private bannerText = '';
  private flash = 0;
  private shake = 0;
  private hitStop = 0;
  private spawned = 0;
  private focusKey = '';
  private boss: Boss | null = null;
  /** Seconds until the boss arrives; below 0 when none is due. */
  private bossIn = -1;
  private charge = 0;
  private recoil = 0;
  private shield = 0;
  private voiceActive = false;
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
    // Word widths measured with the fallback font are wrong once the real one arrives.
    void document.fonts?.load(`700 20px ${FONT_STACK}`).then(() => this.textWidths.clear());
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

  start(cfg: GameConfig, deck: WordSource): void {
    this.stopLoop();
    this.cfg = cfg;
    this.deck = deck;
    this.state = createScoreState();
    this.aliens = [];
    this.lasers = [];
    this.particles = [];
    this.rings = [];
    this.popups = [];
    this.flashes = [];
    this.hitStop = this.charge = this.recoil = this.shield = 0;
    this.voiceActive = false;
    this.spawned = 0;
    this.focusKey = '';
    this.events.onFocus(null);
    this.boss = null;
    this.bossIn = -1;
    this.events.onBoss(null);
    if (!cfg.reducedMotion) this.backdrop.warp();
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

  /** The player's voice is being picked up: charge the ship's emitter. */
  setVoiceActive(on: boolean): void {
    this.voiceActive = on;
  }

  private targets(): { id: number; entry: WordEntry }[] {
    const all = this.aliens
      .filter((a) => a.state === 'alive')
      .sort((a, b) => b.yN - a.yN)
      .map((a) => ({ id: a.id, entry: a.entry }));
    return this.cfg.twins ? all.slice(0, 1) : all;
  }

  /** The word the player should be saying now: the alien closest to the ship. */
  get target(): { id: number; entry: WordEntry } | null {
    return this.targets()[0] ?? null;
  }

  get alienCount(): number {
    return this.aliens.filter((a) => a.state === 'alive').length;
  }

  entryOf(id: number): WordEntry | undefined {
    return this.aliens.find((a) => a.id === id)?.entry;
  }

  /** True from the moment a wave ends until its boss is gone. */
  get isBossTime(): boolean {
    return this.boss !== null || this.bossIn >= 0;
  }

  /**
   * Sound Twins: the recogniser lists its guesses best first, so the word counts only
   * if it comes before its twin. `tries` is how often this alien was already missed;
   * later tries are judged more gently. `settled` is false while text is still changing.
   */
  submitTwin(alternatives: readonly string[], consumed: Set<string>, tries: number, settled: boolean): TwinHit[] {
    const hits: TwinHit[] = [];
    // Hitting one twin marks the other, so "sheep ship" in one breath can hit both.
    for (let target = this.target; target?.entry.twin && this.isAcceptingInput; target = this.target) {
      const right = twinForms(target.entry.word);
      const wrong = twinForms(target.entry.twin.word);
      const usable = tries > 0 ? alternatives : guessesBeforeTwin(alternatives, right, wrong, consumed);
      let clear = true;
      let hit = this.submit(usable, consumed);
      if (hit.length === 0 && settled && hits.length === 0) {
        const token = closerToTarget(usable, right, wrong, consumed, tries > 0 ? TWIN_MATCH_RETRY : TWIN_MATCH);
        clear = false;
        if (token) hit = this.fireAll([{ id: target.id, token }], consumed);
      }
      if (hit.length === 0) break;
      hits.push(...hit.map((m) => ({ ...m, clear })));
    }
    return hits;
  }

  /** Hit the closest alien after several honest tries, so a deaf recogniser never costs a life. */
  passTarget(consumed: Set<string>): boolean {
    const target = this.target;
    if (!target || !this.isAcceptingInput) return false;
    this.fireAll([{ id: target.id, token: target.entry.word }], consumed);
    return true;
  }

  /** Fire at every sentence word that was heard. Returns how many were new. */
  submitBoss(alternatives: readonly string[]): number {
    const b = this.boss;
    if (!b || !this.isAcceptingInput) return 0;
    let hits = 0;
    b.words.forEach((word, i) => {
      if (b.hit[i] || !sentenceWordHeard(alternatives, word)) return;
      b.hit[i] = true;
      hits += 1;
    });
    if (hits === 0) return 0;
    const L = this.layout;
    const noseY = L.shipY - L.shipSize * 0.6;
    for (let i = 0; i < Math.min(hits, 4); i++) {
      this.lasers.push({ alienId: -1, fromX: L.shipX, fromY: noseY, toX: b.px + (Math.random() - 0.5) * L.r * 2, toY: b.py, t: -i * 0.07, duration: 0.18, color: COLORS.hot });
    }
    this.recoil = 1;
    this.sfx.laser(Math.min(5, 1 + b.hit.filter(Boolean).length / 2));
    if (b.hit.filter(Boolean).length >= Math.ceil(b.words.length * BOSS_SHARE)) this.killBoss(b);
    else this.events.onBoss({ words: b.words, hit: b.hit });
    return hits;
  }

  /** Like submit(), but for words that only sound like an answer. Fires at most once. */
  submitSoundAlike(alternatives: readonly string[], consumed: Set<string>, minScore: number): Match[] {
    if (!this.isAcceptingInput) return [];
    const m = findSoundMatch(alternatives, this.targets(), this.cfg.mode, consumed, minScore);
    return m ? this.fireAll([m], consumed) : [];
  }

  /** Which alien the player was probably aiming at, without firing. */
  nearMiss(alternatives: readonly string[], minScore: number): number | null {
    return findSoundMatch(alternatives, this.targets(), this.cfg.mode, new Set(), minScore)?.id ?? null;
  }

  /** Check a transcript (or typed text) against the aliens and fire at every match. */
  submit(alternatives: readonly string[], consumed: Set<string> = new Set()): Match[] {
    if (!this.isAcceptingInput) return [];
    return this.fireAll(findMatches(alternatives, this.targets(), this.cfg.mode, consumed), consumed);
  }

  private fireAll(matches: Match[], consumed: Set<string>): Match[] {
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

  private update(realDt: number): void {
    let dt = realDt;
    if (this.hitStop > 0) {
      this.hitStop -= realDt;
      dt = realDt * 0.08;
    }
    const gdt = dt * (this.slow ? SLOW_MOTION : 1);
    const s = this.state;
    const settings = waveSettings(s.wave, this.cfg.difficulty);
    this.time += gdt;

    this.backdrop.update(this.cfg.reducedMotion ? gdt * 0.3 : gdt, 0.03 + s.wave * 0.006);

    if (!s.gameOver) {
      this.bannerT = Math.max(0, this.bannerT - dt);
      this.spawnTimer -= gdt;
      this.updateBoss(gdt);
      const holdForBanner = this.bannerT > BANNER_SECONDS * 0.45;
      const room = this.cfg.twins ? settings.maxAliens - 2 : settings.maxAliens - 1;
      if (!holdForBanner && !this.isBossTime && this.spawnTimer <= 0 && this.aliens.length <= room) {
        if (this.cfg.twins) this.spawnPair(settings.descentSeconds * 1.35);
        else this.spawn(settings.descentSeconds);
        this.spawnTimer = settings.spawnInterval * (0.85 + Math.random() * 0.3);
      }
      // Never leave the player with an empty sky for long.
      if (this.aliens.length === 0 && this.spawnTimer > 0.7) this.spawnTimer = 0.7;

      for (const a of [...this.aliens]) {
        a.phase += gdt;
        if (a.state !== 'alive') continue;
        a.yN += a.speed * gdt;
        if (a.push > 0) {
          const step = Math.min(a.push, dt * 1.1);
          a.push -= step;
          a.yN = Math.max(0.02, a.yN - step);
        }
        if (a.yN >= 1) this.reachShip(a);
      }
    } else {
      this.bannerT = Math.max(0, this.bannerT - dt);
    }

    this.updateFocus();

    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      l.t += dt;
      if (l.t >= l.duration) {
        this.lasers.splice(i, 1);
        if (l.alienId >= 0) this.explode(l.alienId);
        else if (this.boss) this.boss.hurt = 1;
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

    for (let i = this.flashes.length - 1; i >= 0; i--) {
      this.flashes[i].t += dt;
      if (this.flashes[i].t >= this.flashes[i].duration) this.flashes.splice(i, 1);
    }

    this.flash = Math.max(0, this.flash - dt * 2.2);
    this.shake = Math.max(0, this.shake - dt * 2.5);
    this.recoil = Math.max(0, this.recoil - dt * 6);
    this.shield = Math.max(0, this.shield - dt * 1.4);
    this.charge += ((this.voiceActive ? 1 : 0) - this.charge) * Math.min(1, dt * 9);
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

  private updateFocus(): void {
    let f: Alien | null = null;
    if (!this.state.gameOver) {
      for (const a of this.aliens) if (a.state === 'alive' && (!f || a.yN > f.yN)) f = a;
    }
    const key = f ? String(f.id) : '';
    if (key === this.focusKey) return;
    this.focusKey = key;
    this.events.onFocus(f && { entry: f.entry, side: f.xN < 0.5 ? 'left' : 'right' });
  }

  private updateBoss(dt: number): void {
    if (this.bossIn >= 0) {
      this.bossIn -= dt;
      if (this.bossIn < 0) {
        const words = this.cfg.nextSentence().split(' ').filter(Boolean);
        if (words.length > 0) {
          this.boss = { words, hit: words.map(() => false), t: 0, total: bossSeconds(words.length), hurt: 0, px: this.layout.w / 2, py: 0 };
          this.events.onBoss({ words, hit: this.boss.hit });
        }
      }
    }
    const b = this.boss;
    if (!b) return;
    b.t += dt;
    b.hurt = Math.max(0, b.hurt - dt * 4);
    if (b.t >= b.total) {
      this.endBoss();
      this.damage(null);
    }
  }

  private killBoss(b: Boss): void {
    const points = b.words.length * BOSS_POINTS_PER_WORD * multiplierFor(this.state.streak);
    this.state.score += points;
    const { r, w } = this.layout;
    const { px: x, py: y } = b;
    burst(this.particles, 90, r * 22, () => ({ x, y, color: Math.random() < 0.5 ? COLORS.hot : '#cdeeff', size: 1.5 + Math.random() * 3 }));
    burst(this.particles, 26, r * 11, () => ({ x, y, color: Math.random() < 0.5 ? '#25709f' : '#cdeeff', kind: 'shard', size: r * (0.15 + Math.random() * 0.3), life: 1.2 }));
    burst(this.particles, 14, r * 5, () => ({ x, y, color: COLORS.hot, kind: 'smoke', size: r * 1.2, life: 1 }));
    for (let i = 0; i < 3; i++) this.rings.push({ x, y, t: -i * 0.12, duration: 0.8, radius: r * 7, color: i === 1 ? COLORS.hot : COLORS.accent });
    this.flashes.push({ x, y, t: 0, duration: 0.45, radius: r * 7, color: COLORS.hot });
    this.popups.push({ text: `BOSS DOWN! +${points}`, x: w / 2, y: y + r * 3, t: 0, big: true });
    if (!this.cfg.reducedMotion) this.shake = 0.8;
    this.sfx.explosion();
    this.sfx.blast();
    this.endBoss();
    this.emitStats();
  }

  /** The boss is gone, one way or the other: carry on with the next wave. */
  private endBoss(): void {
    this.boss = null;
    this.events.onBoss(null);
    this.showBanner(`WAVE ${this.state.wave}`);
    this.sfx.wave();
    if (!this.cfg.reducedMotion) this.backdrop.warp();
  }

  private spawnPair(descentSeconds: number): void {
    const pair = this.nextId;
    const flip = Math.random() < 0.5;
    for (const left of [flip, !flip]) this.spawn(descentSeconds, { pair, xN: left ? 0.26 : 0.74 });
  }

  private spawn(descentSeconds: number, twin?: { pair: number; xN: number }): void {
    if (!this.deck) return;
    const onScreen = new Set(this.aliens.map((a) => a.entry.word));
    const entry = this.deck.draw(onScreen);
    this.spawned += 1;
    this.aliens.push({
      pair: twin?.pair ?? 0,
      gold: !twin && this.spawned % GOLD_EVERY === 0,
      push: 0,
      id: this.nextId++,
      entry,
      xN: twin?.xN ?? pickSpawnX(this.aliens),
      yN: 0,
      speed: (1 / descentSeconds) * (twin ? 1 : 0.9 + Math.random() * 0.2),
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
    const kill = registerKill(this.state, a.entry, { gold: a.gold, quick: a.yN < QUICK_ABOVE });
    const L = this.layout;
    const noseY = L.shipY - L.shipSize * 0.6;
    this.lasers.push({ alienId: a.id, fromX: L.shipX, fromY: noseY, toX: a.px, toY: a.py, t: 0, duration: 0.16, color: kill.multiplier >= 3 ? COLORS.hot : COLORS.accent });
    this.flashes.push({ x: L.shipX, y: noseY, t: 0, duration: 0.16, radius: L.shipSize * 0.8, color: COLORS.accent });
    this.recoil = 1;
    this.aimAngle = clamp(Math.atan2(a.px - L.shipX, noseY - a.py), -1.1, 1.1);
    this.aimHold = 0.35;
    this.sfx.laser(kill.multiplier);
    this.popups.push({
      text: kill.multiplier > 1 ? `+${kill.points} x${kill.multiplier}` : `+${kill.points}`,
      x: a.px,
      y: a.py - L.r - 6,
      t: 0,
      big: kill.multiplier > 1,
    });
    const cheer = cheerFor(this.state.streak);
    if (kill.healed || cheer) {
      this.popups.push({ text: kill.healed ? '+1 LIFE' : (cheer ?? ''), x: L.w / 2, y: L.shipY - L.shipSize * 1.1, t: 0, big: true });
    }
    if (a.gold) this.sfx.confirm();
    if (kill.blast) this.blast();
    if (kill.waveUp) {
      // Clear the sky for the boss.
      for (const other of [...this.aliens]) if (other.state === 'alive') this.explode(other.id);
      this.bossIn = 1.2;
      this.showBanner('SENTENCE BOSS!');
      this.events.onWave(kill.wave);
    }
    this.emitStats();
  }

  /** A ring of sound from the ship that throws every other alien back up the screen. */
  private blast(): void {
    const L = this.layout;
    const reach = Math.hypot(L.w, L.h);
    for (const a of this.aliens) if (a.state === 'alive') a.push = BLAST_PUSH;
    for (let i = 0; i < 3; i++) {
      this.rings.push({ x: L.shipX, y: L.shipY, t: -i * 0.09, duration: 0.8, radius: reach, color: i === 1 ? COLORS.hot : COLORS.accent });
    }
    this.flashes.push({ x: L.shipX, y: L.shipY, t: 0, duration: 0.4, radius: L.shipSize * 3, color: COLORS.hot });
    this.popups.push({ text: 'ECHO BLAST!', x: L.w / 2, y: L.h * 0.55, t: 0, big: true });
    if (!this.cfg.reducedMotion) this.shake = Math.max(this.shake, 0.55);
    this.sfx.blast();
  }

  private explode(alienId: number): void {
    const idx = this.aliens.findIndex((a) => a.id === alienId);
    if (idx < 0) return;
    const a = this.aliens[idx];
    this.aliens.splice(idx, 1);
    const { r, fontPx } = this.layout;
    const sp = speciesOf(a);
    const { px: x, py: y } = a;
    const pick = (...c: string[]) => c[Math.floor(Math.random() * c.length)];
    burst(this.particles, 10, r * 3, () => ({
      x, y, color: sp.glow, kind: 'smoke', size: r * (0.5 + Math.random() * 0.6), life: 0.5 + Math.random() * 0.5,
    }));
    burst(this.particles, 34, r * 16, () => ({
      x, y, color: pick(sp.glow, sp.light, '#ffffff'), size: 1 + Math.random() * 2,
    }));
    burst(this.particles, 11, r * 8, () => ({
      x, y, color: pick(sp.body, sp.light, sp.dark), kind: 'shard', size: r * (0.12 + Math.random() * 0.18), life: 0.7 + Math.random() * 0.5,
    }));
    // The word itself breaks into letters.
    const word = a.entry.word;
    const width = this.textWidth(word);
    [...word].forEach((char, i) => {
      const k = word.length > 1 ? i / (word.length - 1) - 0.5 : 0;
      addParticle(this.particles, {
        x: x + k * width,
        y: y + r + 4 + fontPx * 0.8,
        vx: k * 320 + (Math.random() - 0.5) * 90,
        vy: -110 - Math.random() * 130,
        spin: (Math.random() - 0.5) * 9,
        life: 0.95 + Math.random() * 0.3,
        color: sp.light,
        kind: 'letter',
        char,
      });
    });
    this.rings.push({ x, y, t: 0, duration: 0.5, radius: r * 3, color: sp.glow });
    this.flashes.push({ x, y, t: 0, duration: 0.24, radius: r * 3.4, color: sp.glow });
    if (!this.cfg.reducedMotion) {
      this.hitStop = HIT_STOP;
      this.shake = Math.max(this.shake, 0.3);
    }
    this.sfx.explosion();
  }

  private reachShip(a: Alien): void {
    // A twin leaves with its partner, so one slip never costs two lives.
    this.aliens = this.aliens.filter((o) => o !== a && (a.pair === 0 || o.pair !== a.pair || o.state !== 'alive'));
    this.damage(a.entry);
  }

  /** The ship was hit. `entry` is the missed word, or null for the boss. */
  private damage(entry: WordEntry | null): void {
    const res = registerMiss(this.state, entry);
    const L = this.layout;
    this.flash = 1;
    if (!this.cfg.reducedMotion) this.shake = 1;
    this.shield = 1;
    const power = res.gameOver ? 2 : 1;
    burst(this.particles, 40 * power, 340 * power, () => ({
      x: L.shipX, y: L.shipY, color: Math.random() < 0.5 ? COLORS.hot : COLORS.danger, size: 1 + Math.random() * 2.5,
    }));
    burst(this.particles, 8 * power, 90 * power, () => ({
      x: L.shipX, y: L.shipY, color: COLORS.danger, kind: 'smoke', size: L.shipSize * 0.6, life: 0.9,
    }));
    if (res.gameOver) {
      burst(this.particles, 22, 300, () => ({
        x: L.shipX, y: L.shipY, color: Math.random() < 0.5 ? '#93a9b8' : '#4d6476', kind: 'shard', size: 3 + Math.random() * 7, life: 1.2,
      }));
    }
    this.rings.push({ x: L.shipX, y: L.shipY, t: 0, duration: 0.7, radius: L.shipSize * 2 * power, color: COLORS.danger });
    this.flashes.push({ x: L.shipX, y: L.shipY, t: 0, duration: 0.35, radius: L.shipSize * 2.2 * power, color: COLORS.hot });
    this.sfx.hit();
    this.events.onLifeLost(entry, res.livesLeft);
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
    const r = clamp(minDim * 0.07, 20, 42);
    const shipSize = clamp(minDim * 0.17, 48, 104);
    const shipY = h - shipSize * 0.62 - 6;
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
    if (this.shake > 0) {
      const m = 14 * this.shake * this.shake;
      ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
    }
    this.backdrop.draw(ctx, L.w, L.h);

    ctx.font = `700 ${L.fontPx}px ${FONT_STACK}`;
    let danger: Alien | null = null;
    for (const a of this.aliens) {
      if (a.state === 'alive' && (!danger || a.yN > danger.yN)) danger = a;
    }

    // Reticle goes under the aliens so it never covers a word (uses last frame's position).
    if (danger && danger.py > -L.r) {
      drawReticle(ctx, danger.px, danger.py, L.r * 1.55, still ? 0 : this.time * 0.9, danger.yN > 0.6);
    }

    for (const a of this.aliens) {
      const m = labelMetrics(this.textWidth(a.entry.word), L.fontPx);
      const half = Math.max(m.boxW / 2, L.r * 1.2) + 4;
      const cx = clamp(a.xN * L.w + (still ? 0 : Math.sin(a.phase * 0.9) * 6), half, Math.max(half, L.w - half));
      const cy = L.startY + Math.min(1, a.yN) * (L.endY - L.startY);
      a.px = cx;
      a.py = cy;
      drawAlien(ctx, a, cx, cy, L.r, clamp((a.yN - 0.6) / 0.4, 0, 1), still);
      if (a.state === 'alive') {
        const warn = a.yN > 0.72 ? (still ? 1 : 0.5 + 0.5 * Math.sin(this.time * 12)) : 0;
        ctx.font = `700 ${L.fontPx}px ${FONT_STACK}`;
        a.speakerBox = drawLabel(ctx, a.entry.word, cx, cy + L.r + 4, L.fontPx, m, warn, a === danger, a.gold);
      }
    }

    if (this.cfg.twins && danger && danger.yN > 0.03) {
      drawTag(ctx, 'SAY THIS', danger.px, danger.py - L.r * 1.75, L.fontPx);
    }
    if (this.boss) {
      const b = this.boss;
      const arrive = still ? 1 : 1 - (1 - Math.min(1, b.t / 0.7)) ** 3;
      const br = Math.min(L.r * 1.5, L.h * 0.09);
      b.px = L.w / 2 + (still ? 0 : Math.sin(this.time * 0.9) * L.w * 0.08);
      b.py = -br * 2 + arrive * (br * 4 + 8);
      drawBoss(ctx, b.px, b.py, br, b.hit, 1 - b.t / b.total, b.hurt, this.time, still);
    }

    for (const l of this.lasers) if (l.t >= 0) drawLaser(ctx, l);
    drawRings(ctx, this.rings);

    if (this.state.lives > 0) {
      // Blast charge: segments of an arc around the ship.
      const lit = this.state.streak % BLAST_STREAK;
      ctx.lineWidth = 3;
      for (let i = 0; i < BLAST_STREAK - 1; i++) {
        const span = Math.PI / (BLAST_STREAK - 1);
        ctx.beginPath();
        ctx.arc(L.shipX, L.shipY, L.shipSize * 0.82, Math.PI + i * span + 0.06, Math.PI + (i + 1) * span - 0.06);
        ctx.strokeStyle = i < lit ? COLORS.hot : COLORS.labelEdge;
        ctx.globalAlpha = i < lit ? 0.95 : 0.25;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      drawShip(
        ctx,
        L.shipX,
        L.shipY,
        L.shipSize,
        {
          angle: this.shipAngle,
          charge: this.charge,
          recoil: this.recoil,
          shield: this.shield,
          multiplier: multiplierFor(this.state.streak),
        },
        this.time,
        still,
      );
    }
    drawFlashes(ctx, this.flashes);
    drawParticles(ctx, this.particles, L.fontPx);

    drawPopups(ctx, this.popups, L.fontPx);
    if (this.bannerT > 0) {
      drawBanner(ctx, this.bannerText, 1 - this.bannerT / BANNER_SECONDS, this.state.gameOver, L.w, L.h, L.fontPx, still);
    }

    if (this.flash > 0) {
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.fillStyle = COLORS.danger;
      ctx.globalAlpha = this.flash * (still ? 0.15 : 0.32);
      ctx.fillRect(0, 0, L.w, L.h);
      ctx.globalAlpha = 1;
    }
  }
}
