// Settings and high scores in localStorage. Every access is guarded because
// storage can be unavailable (private browsing, disabled cookies).
import type { GameMode } from './speech/matcher';
import type { Difficulty } from './game/rules';

export interface Settings {
  mode: GameMode;
  difficulty: Difficulty;
  sound: boolean;
}

const SETTINGS_KEY = 'echo-hunter:settings';
const SCORES_KEY = 'echo-hunter:highscores';

const DEFAULTS: Settings = { mode: 'pronounce', difficulty: 'easy', sound: true };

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
    mode: s.mode === 'synonym' ? 'synonym' : 'pronounce',
    difficulty: s.difficulty === 'medium' || s.difficulty === 'hard' ? s.difficulty : 'easy',
    sound: typeof s.sound === 'boolean' ? s.sound : DEFAULTS.sound,
  };
}

export function saveSettings(s: Settings): void {
  write(SETTINGS_KEY, s);
}

const scoreKey = (mode: GameMode, difficulty: Difficulty) => `${mode}:${difficulty}`;

export function getHighScore(mode: GameMode, difficulty: Difficulty): number {
  const all = read<Record<string, number>>(SCORES_KEY) ?? {};
  const v = all[scoreKey(mode, difficulty)];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

/** Stores the score if it beats the record. Returns true for a new high score. */
export function submitHighScore(mode: GameMode, difficulty: Difficulty, score: number): boolean {
  const all = read<Record<string, number>>(SCORES_KEY) ?? {};
  const key = scoreKey(mode, difficulty);
  if (score > 0 && score > (all[key] ?? 0)) {
    all[key] = score;
    write(SCORES_KEY, all);
    return true;
  }
  return false;
}
