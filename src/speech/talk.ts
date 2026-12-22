// Measures a short talk from its transcript. Pure functions, no DOM access.
import { tokenize } from './matcher';

const FILLERS = ['you know', 'i mean', 'kind of', 'sort of', 'basically', 'actually', 'literally', 'like', 'um', 'uh', 'umm', 'hmm'];

export interface TalkReport {
  words: number;
  wordsPerMinute: number;
  differentWords: number;
  fillers: { word: string; count: number }[];
  advice: string[];
}

/**
 * Join recognised pieces. Some Android browsers send each piece again with more
 * text added, so a piece that only repeats the start of the next one is dropped.
 */
export function joinPieces(pieces: readonly string[]): string {
  const clean = pieces.map((p) => p.trim()).filter(Boolean);
  return clean.filter((p, i) => !(clean[i + 1] ?? '').toLowerCase().startsWith(p.toLowerCase())).join(' ');
}

export function analyseTalk(text: string, seconds: number): TalkReport {
  const tokens = tokenize(text);
  const joined = ` ${tokens.join(' ')} `;
  const fillers = FILLERS.map((word) => ({ word, count: joined.split(` ${word} `).length - 1 })).filter((f) => f.count > 0);
  const total = fillers.reduce((n, f) => n + f.count, 0);
  const words = tokens.length;
  const wordsPerMinute = seconds > 0 ? Math.round((words * 60) / seconds) : 0;
  const differentWords = new Set(tokens).size;

  const advice: string[] = [];
  if (words < 8) advice.push('Very little was heard. Speak louder, closer to the mic, and keep going.');
  else {
    if (wordsPerMinute < 90) advice.push('Try to pause less. Aim for 110 to 150 words a minute.');
    else if (wordsPerMinute > 170) advice.push('Slow down a little so every word is clear.');
    else advice.push('Good speed. Easy to follow.');
    if (total >= 3 && total / words > 0.04) advice.push(`Swap "${[...fillers].sort((a, b) => b.count - a.count)[0].word}" for a short silent pause.`);
    if (words >= 40 && differentWords / words < 0.5) advice.push('You repeat many words. Try a synonym or two.');
  }
  return { words, wordsPerMinute, differentWords, fillers, advice };
}
