// Practice history: weak words, minutes per day and the daily streak.
// Kept in this browser's localStorage; there is no server.
const KEY = 'echo-hunter:progress';

/** Clear hits needed before a weak word counts as learned. */
export const HITS_TO_LEARN = 3;
export const DAILY_GOAL_SECONDS = 5 * 60;
const KEEP_DAYS = 90;

export interface Day {
  seconds: number;
  words: number;
}

export interface Progress {
  /** Weak word -> clear hits still needed. */
  weak: Record<string, number>;
  days: Record<string, Day>;
}

export const emptyProgress = (): Progress => ({ weak: {}, days: {} });

/** Local calendar day, e.g. "2026-12-22". */
export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function daysBefore(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - n);
}

export function markWeak(p: Progress, word: string): void {
  p.weak[word] = HITS_TO_LEARN;
}

/** A clear hit. Returns true when the word has just been learned. */
export function markClear(p: Progress, word: string): boolean {
  if (!(word in p.weak)) return false;
  p.weak[word] -= 1;
  if (p.weak[word] > 0) return false;
  delete p.weak[word];
  return true;
}

/** Returns true when this pushes today over the daily goal. */
export function addPractice(p: Progress, now: Date, seconds: number, words: number): boolean {
  const key = dayKey(now);
  const day = (p.days[key] ??= { seconds: 0, words: 0 });
  const before = day.seconds;
  day.seconds += seconds;
  day.words += words;
  const oldest = dayKey(daysBefore(now, KEEP_DAYS));
  for (const k of Object.keys(p.days)) if (k < oldest) delete p.days[k];
  return before < DAILY_GOAL_SECONDS && day.seconds >= DAILY_GOAL_SECONDS;
}

/** Days in a row that met the goal. Today only adds to it; it cannot break it yet. */
export function streak(p: Progress, now: Date): number {
  const met = (n: number) => (p.days[dayKey(daysBefore(now, n))]?.seconds ?? 0) >= DAILY_GOAL_SECONDS;
  let count = met(0) ? 1 : 0;
  for (let n = 1; met(n); n++) count++;
  return count;
}

export function lastDays(p: Progress, now: Date, count: number): { date: Date; day: Day }[] {
  return Array.from({ length: count }, (_, i) => {
    const date = daysBefore(now, count - 1 - i);
    return { date, day: p.days[dayKey(date)] ?? { seconds: 0, words: 0 } };
  });
}

export function loadProgress(): Progress {
  const p = emptyProgress();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Progress> | null;
    for (const [w, n] of Object.entries(raw?.weak ?? {})) if (typeof n === 'number' && n > 0) p.weak[w] = n;
    for (const [k, d] of Object.entries(raw?.days ?? {})) {
      if (typeof d?.seconds === 'number' && typeof d.words === 'number') p.days[k] = { seconds: d.seconds, words: d.words };
    }
  } catch {
    /* missing or unreadable: start fresh */
  }
  return p;
}

export function saveProgress(p: Progress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage full or unavailable: ignore */
  }
}
