// Pure game rules: lives, scoring, combo, waves and difficulty curves. No DOM access.
import type { Level, WordEntry } from '../data/words';

export type Difficulty = Level;

export const MAX_LIVES = 3;
export const KILLS_PER_WAVE = 10;
export const MAX_MULTIPLIER = 5;
/** Consecutive kills needed to raise the multiplier by one step. */
export const COMBO_STEP = 3;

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
}

export function registerKill(s: ScoreState, entry: WordEntry): KillResult {
  if (s.gameOver) return { points: 0, multiplier: 1, waveUp: false, wave: s.wave };
  const multiplier = multiplierFor(s.streak);
  const points = basePoints(entry.level) * multiplier;
  s.score += points;
  s.kills += 1;
  s.streak += 1;
  s.bestStreak = Math.max(s.bestStreak, s.streak);
  const wave = waveForKills(s.kills);
  const waveUp = wave > s.wave;
  s.wave = wave;
  return { points, multiplier, waveUp, wave };
}

export interface MissResult {
  livesLeft: number;
  gameOver: boolean;
}

/** An alien reached the ship. */
export function registerMiss(s: ScoreState, entry: WordEntry): MissResult {
  if (s.gameOver) return { livesLeft: s.lives, gameOver: true };
  s.lives = Math.max(0, s.lives - 1);
  s.streak = 0;
  if (!s.missed.some((m) => m.word === entry.word)) s.missed.push(entry);
  if (s.lives === 0) s.gameOver = true;
  return { livesLeft: s.lives, gameOver: s.gameOver };
}

/** A spoken or typed answer that matched nothing. Costs no life. */
export function registerWrong(s: ScoreState): void {
  if (!s.gameOver) s.wrong += 1;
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
  easy: { descentSeconds: 15, spawnInterval: 3.4, maxAliens: 3 },
  medium: { descentSeconds: 12, spawnInterval: 2.8, maxAliens: 4 },
  hard: { descentSeconds: 10, spawnInterval: 2.4, maxAliens: 4 },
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
