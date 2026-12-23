// Scores a spoken interview answer from its transcript. Pure functions, no DOM access.
// It looks for key words, not meaning, so the screen presents it as practice, not a verdict.
import type { KeyPoint, Question } from '../data/interview';
import { tokenize } from './matcher';
import { analyseTalk, type TalkReport } from './talk';

export interface AnswerReport {
  talk: TalkReport;
  covered: KeyPoint[];
  missed: KeyPoint[];
  /** 0..100 */
  score: number;
}

const MIN_WORDS = 8;
/** A full answer; shorter ones lose part of the length marks. */
const GOOD_LENGTH = 60;

function mentions(tokens: readonly string[], phrase: string): boolean {
  const want = phrase.split(' ');
  const same = (heard: string | undefined, w: string) =>
    heard !== undefined && (w.endsWith('*') ? heard.startsWith(w.slice(0, -1)) : heard === w);
  return tokens.some((_, i) => want.every((w, j) => same(tokens[i + j], w)));
}

export function scoreAnswer(question: Question, text: string, seconds: number): AnswerReport {
  const talk = analyseTalk(text, seconds);
  const tokens = tokenize(text);
  // A few stray words cannot be an answer, even if one of them is a key word.
  const enough = talk.words >= MIN_WORDS;
  const covered = enough ? question.points.filter((pt) => pt.words.some((w) => mentions(tokens, w))) : [];
  const missed = question.points.filter((pt) => !covered.includes(pt));
  if (!enough) return { talk, covered, missed, score: 0 };

  const fillers = talk.fillers.reduce((n, f) => n + f.count, 0);
  const wpm = talk.wordsPerMinute;
  const speed = wpm >= 90 && wpm <= 170 ? 1 : wpm >= 60 && wpm <= 200 ? 0.6 : 0.3;
  const clean = Math.max(0, 1 - Math.max(0, fillers / talk.words - 0.02) * 10);
  const length = Math.min(1, talk.words / GOOD_LENGTH);
  const score = 60 * (covered.length / question.points.length) + 15 * speed + 10 * clean + 15 * length;
  return { talk, covered, missed, score: Math.round(score) };
}

export function verdict({ score, covered, talk }: AnswerReport): string {
  if (score === 0) return 'I could not hear an answer. Check your mic and try again.';
  if (covered.length === 0) return 'I heard you, but that did not answer my question. Look at the key points.';
  if (score >= 80) return 'Excellent answer. Welcome aboard!';
  if (score >= 60) return 'Good answer. A few more details and you are in.';
  if (score >= 35) return 'A fair start. Tell me more next time.';
  return talk.words < 25 ? 'Too short for my crew. Try again, cadet.' : 'You missed some key points. Try again, cadet.';
}

/** Pick `count` questions at random, without repeats. */
export function pickQuestions<T>(all: readonly T[], count: number, rng: () => number = Math.random): T[] {
  const pile = [...all];
  return Array.from({ length: Math.min(count, pile.length) }, () => pile.splice(Math.floor(rng() * pile.length), 1)[0]);
}
