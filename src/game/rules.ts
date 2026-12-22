// Pure game rules: lives, scoring, combo, waves and difficulty curves. No DOM access.
import type { Level, WordEntry } from '../data/words';

export type Difficulty = Level;

/** What the player chose on the menu. Twins and weak words are said as shown. */
export type PlayMode = 'pronounce' | 'synonym' | 'twins' | 'weak';

export const MAX_LIVES = 5;
export const KILLS_PER_WAVE = 10;
export const MAX_MULTIPLIER = 5;
/** Consecutive kills needed to raise the multiplier by one step. */
export const COMBO_STEP = 3;

/** Kills in a row that charge the Echo Blast, which throws every alien back. */
export const BLAST_STREAK = 6;
/** Every this many spawns, a golden alien appears: triple points and a repaired life. */
export const GOLD_EVERY = 9;
export const GOLD_FACTOR = 3;
/** Extra points for a kill in the top part of the screen. */
export const QUICK_BONUS = 5;

export interface ScoreState {
  lives: number;
  score: number;
  /** Consecutive kills since the last lost life. */
  streak: number;
  bestStreak: number;
  kills: number;
  wave: number;
  wrong: number;
  missed: WordEntry[];
  gameOver: boolean;
}

export function createScoreState(): ScoreState {
  return {
    lives: MAX_LIVES,
    score: 0,
    streak: 0,
    bestStreak: 0,
    kills: 0,
    wave: 1,
    wrong: 0,
    missed: [],
    gameOver: false,
  };
}

/** Multiplier applied to the next kill: x1 for kills 1-3, x2 for 4-6 ... capped at x5. */
export function multiplierFor(streak: number): number {
  return Math.min(MAX_MULTIPLIER, 1 + Math.floor(streak / COMBO_STEP));
}

export function basePoints(level: Level): number {
  return level === 'easy' ? 10 : level === 'medium' ? 20 : 30;
}

export function waveForKills(kills: number): number {
  return 1 + Math.floor(kills / KILLS_PER_WAVE);
}

export interface KillResult {
  points: number;
  multiplier: number;
  waveUp: boolean;
  wave: number;
  /** This kill set off an Echo Blast. */
  blast: boolean;
  healed: boolean;
}

export interface KillExtras {
  gold?: boolean;
  quick?: boolean;
}

export function registerKill(s: ScoreState, entry: WordEntry, extras: KillExtras = {}): KillResult {
  if (s.gameOver) return { points: 0, multiplier: 1, waveUp: false, wave: s.wave, blast: false, healed: false };
  const multiplier = multiplierFor(s.streak);
  const base = basePoints(entry.level) * (extras.gold ? GOLD_FACTOR : 1) + (extras.quick ? QUICK_BONUS : 0);
  const points = base * multiplier;
  const healed = !!extras.gold && s.lives < MAX_LIVES;
  if (healed) s.lives += 1;
  s.score += points;
  s.kills += 1;
  s.streak += 1;
  s.bestStreak = Math.max(s.bestStreak, s.streak);
  const wave = waveForKills(s.kills);
  const waveUp = wave > s.wave;
  s.wave = wave;
  return { points, multiplier, waveUp, wave, blast: s.streak % BLAST_STREAK === 0, healed };
}

export interface MissResult {
  livesLeft: number;
  gameOver: boolean;
}

/** An alien reached the ship. */
export function registerMiss(s: ScoreState, entry: WordEntry | null): MissResult {
  if (s.gameOver) return { livesLeft: s.lives, gameOver: true };
  s.lives = Math.max(0, s.lives - 1);
  s.streak = 0;
  if (entry && !s.missed.some((m) => m.word === entry.word)) s.missed.push(entry);
  if (s.lives === 0) s.gameOver = true;
  return { livesLeft: s.lives, gameOver: s.gameOver };
}

/** A spoken or typed answer that matched nothing. Costs no life. */
export function registerWrong(s: ScoreState): void {
  if (!s.gameOver) s.wrong += 1;
}

/** Share of a boss sentence that must be heard. Recognisers often drop a small word. */
export const BOSS_SHARE = 0.8;
export const BOSS_POINTS_PER_WORD = 10;

/** Seconds to read a boss sentence aloud, with time for a second try. */
export const bossSeconds = (words: number): number => 8 + words * 1.3;

/** Short cheer for a streak milestone, or null. */
export function cheerFor(streak: number): string | null {
  if (streak === 3) return 'NICE!';
  if (streak === 5) return 'GREAT!';
  if (streak === 9) return 'AMAZING!';
  if (streak === 15) return 'UNSTOPPABLE!';
  return streak > 15 && streak % 10 === 0 ? 'LEGENDARY!' : null;
}

/** Correct answers divided by all answers given (0..1). */
export function accuracy(s: ScoreState): number {
  const attempts = s.kills + s.wrong;
  return attempts === 0 ? 0 : s.kills / attempts;
}

export interface WaveSettings {
  /** Seconds for an alien to travel from the top to the ship. */
  descentSeconds: number;
  /** Seconds between spawns. */
  spawnInterval: number;
  /** Maximum aliens alive at once. */
  maxAliens: number;
}

const BASE: Record<Difficulty, WaveSettings> = {
  easy: { descentSeconds: 12.5, spawnInterval: 2.4, maxAliens: 4 },
  medium: { descentSeconds: 10.5, spawnInterval: 2.1, maxAliens: 4 },
  hard: { descentSeconds: 9, spawnInterval: 1.9, maxAliens: 5 },
};

/** Each wave is faster and spawns more often than the previous one. */
export function waveSettings(wave: number, difficulty: Difficulty): WaveSettings {
  const b = BASE[difficulty];
  const n = Math.max(0, wave - 1);
  return {
    descentSeconds: Math.max(4, b.descentSeconds * Math.pow(0.9, n)),
    spawnInterval: Math.max(0.8, b.spawnInterval * Math.pow(0.9, n)),
    maxAliens: Math.min(7, b.maxAliens + Math.floor(n / 2)),
  };
}
