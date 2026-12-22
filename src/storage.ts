// Settings and high scores in localStorage. Every access is guarded because
// storage can be unavailable (private browsing, disabled cookies).
import type { Difficulty, PlayMode } from './game/rules';

export interface Settings {
  mode: PlayMode;
  difficulty: Difficulty;
  sound: boolean;
  /** Accent the recogniser listens for. */
  accent: Accent;
  /** Also accept words that only sound like the answer. */
  forgiving: boolean;
  /** Synonym helper shows whole answers instead of clues with missing letters. */
  fullHints: boolean;
}

export const ACCENTS = ['en-IN', 'en-US', 'en-GB', 'en-AU'] as const;
export type Accent = (typeof ACCENTS)[number];

/** First-run guess from the browser's languages and time zone. */
export function guessAccent(languages: readonly string[], timeZone: string): Accent {
  if (/^Asia\/(Kolkata|Calcutta)$/.test(timeZone)) return 'en-IN';
  return ACCENTS.find((a) => languages.includes(a)) ?? 'en-US';
}

function defaultAccent(): Accent {
  return guessAccent(navigator.languages ?? [], Intl.DateTimeFormat().resolvedOptions().timeZone ?? '');
}

export const PLAY_MODES: readonly PlayMode[] = ['pronounce', 'synonym', 'twins', 'weak'];

const SETTINGS_KEY = 'echo-hunter:settings';
const SCORES_KEY = 'echo-hunter:highscores';


function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or unavailable: ignore */
  }
}

export function loadSettings(): Settings {
  const s = read<Partial<Settings>>(SETTINGS_KEY) ?? {};
  return {
    mode: PLAY_MODES.find((m) => m === s.mode) ?? 'pronounce',
    difficulty: s.difficulty === 'medium' || s.difficulty === 'hard' ? s.difficulty : 'easy',
    sound: typeof s.sound === 'boolean' ? s.sound : true,
    accent: ACCENTS.find((a) => a === s.accent) ?? defaultAccent(),
    forgiving: typeof s.forgiving === 'boolean' ? s.forgiving : true,
    fullHints: s.fullHints === true,
  };
}

export function saveSettings(s: Settings): void {
  write(SETTINGS_KEY, s);
}

const scoreKey = (mode: PlayMode, difficulty: Difficulty) => `${mode}:${difficulty}`;

export function getHighScore(mode: PlayMode, difficulty: Difficulty): number {
  const all = read<Record<string, number>>(SCORES_KEY) ?? {};
  const v = all[scoreKey(mode, difficulty)];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

/** Stores the score if it beats the record. Returns true for a new high score. */
export function submitHighScore(mode: PlayMode, difficulty: Difficulty, score: number): boolean {
  const all = read<Record<string, number>>(SCORES_KEY) ?? {};
  const key = scoreKey(mode, difficulty);
  if (score > 0 && score > (all[key] ?? 0)) {
    all[key] = score;
    write(SCORES_KEY, all);
    return true;
  }
  return false;
}
