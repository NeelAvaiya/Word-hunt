import { describe, expect, it } from 'vitest';
import { SENTENCES } from './data/sentences';
import { TWIN_PAIRS, twinForms } from './data/twins';
import { WORDS } from './data/words';
import { addPractice, DAILY_GOAL_SECONDS, emptyProgress, lastDays, markClear, markWeak, streak } from './progress';
import { closerToTarget, guessesBeforeTwin, sentenceWordHeard } from './speech/matcher';
import { coach } from './speech/coach';
import { analyseTalk, joinPieces } from './speech/talk';

const word = (w: string) => WORDS.find((e) => e.word === w)!;

describe('sound twins', () => {
  it('never lets one twin count as the other', () => {
    for (const [a, b] of TWIN_PAIRS) {
      expect(twinForms(a.word).filter((f) => twinForms(b.word).includes(f)), `${a.word}/${b.word}`).toEqual([]);
      expect(a.twin?.word).toBe(b.word);
      expect(b.twin?.word).toBe(a.word);
    }
  });
});

describe('hearing twins and sentences', () => {
  const week = ['week', 'weak'];
  const wick = ['wick'];

  it('trusts the best guess, not one further down the list', () => {
    expect(guessesBeforeTwin(['wick', 'week'], week, wick)).toEqual([]);
    expect(guessesBeforeTwin(['week', 'wick'], week, wick)).toEqual(['week']);
    expect(guessesBeforeTwin(['weak'], week, wick)).toEqual(['weak']);
  });

  it('lets one breath hit both, in the order they were said', () => {
    expect(guessesBeforeTwin(['week wick'], week, wick)).toEqual(['week wick']);
    expect(guessesBeforeTwin(['week wick'], wick, week, new Set(week))).toEqual(['week wick']);
    expect(guessesBeforeTwin(['week wick'], wick, week)).toEqual([]);
  });

  it.each([
    ['shave', 'save', 'shape'], ['shave', 'save', 'shaved'], ['shave', 'save', 'shaving'], ['shave', 'save', 'chef'],
    ['veil', 'whale', 'bail'], ['veil', 'whale', 'fail'], ['veil', 'whale', 'veils'], ['veil', 'whale', 'vile'],
    ['whale', 'veil', 'well'], ['whale', 'veil', 'while'], ['wick', 'week', 'wicked'], ['vet', 'wet', 'bet'],
    ['vest', 'west', 'best'], ['thin', 'tin', 'think'], ['prize', 'price', 'prizes'],
  ])('%s (not %s) accepts "%s"', (want, twin, h) => {
    expect(closerToTarget([h], twinForms(want), twinForms(twin))).toBe(h);
    expect(closerToTarget([h], twinForms(twin), twinForms(want))).toBeNull();
  });

  it('never accepts the twin itself or an unrelated word', () => {
    for (const [a, b] of TWIN_PAIRS) {
      for (const f of twinForms(b.word)) expect(closerToTarget([f], twinForms(a.word), twinForms(b.word)), `${a.word}<-${f}`).toBeNull();
      for (const h of ['banana', 'umbrella', 'computer']) expect(closerToTarget([h], twinForms(a.word), twinForms(b.word))).toBeNull();
    }
  });

  it('hears sentence words even when slightly misheard', () => {
    expect(sentenceWordHeard(['the wether was wonder full'], 'weather')).toBe(true);
    expect(sentenceWordHeard(['the big dog'], 'weather')).toBe(false);
  });
});

describe('coach', () => {
  it('uses the twin tip when the twin was heard', () => {
    const wet = TWIN_PAIRS.find(([a]) => a.word === 'vet')![1];
    expect(coach('vet', wet)).toEqual({ heard: 'vet', tip: wet.twin!.tip });
  });

  it.each([
    ['weak', 'wick', /EE long/], ['wet', 'vet', /Round your lips/], ['big', 'pig', /Use your voice for B/],
    ['whole', 'hall', /OH/], ['end', 'and', /less/], ['cold', 'coal', /last sound/], ['sick', 'six', /extra sound/],
  ])('explains %s heard as %s', (w, h, tip) => expect(coach(h, word(w)).tip).toMatch(tip));

  it('always has something to say', () => {
    for (const e of WORDS) expect(coach('banana', e).tip.length).toBeGreaterThan(5);
    expect(coach('', word('big')).tip).toBeTruthy();
  });
});

describe('progress', () => {
  const day = (n: number) => new Date(2026, 11, n, 12);

  it('learns a weak word after 3 clear hits, and starts over after a miss', () => {
    const p = emptyProgress();
    markWeak(p, 'weak');
    expect([markClear(p, 'weak'), markClear(p, 'weak')]).toEqual([false, false]);
    markWeak(p, 'weak');
    expect([1, 2, 3].map(() => markClear(p, 'weak'))).toEqual([false, false, true]);
    expect(p.weak).toEqual({});
    expect(markClear(p, 'big')).toBe(false);
  });

  it('reports the daily goal once', () => {
    const p = emptyProgress();
    expect(addPractice(p, day(1), DAILY_GOAL_SECONDS - 1, 3)).toBe(false);
    expect(addPractice(p, day(1), 1, 0)).toBe(true);
    expect(addPractice(p, day(1), 50, 0)).toBe(false);
  });

  it('counts days in a row, across a month end, and breaks on a gap', () => {
    const p = emptyProgress();
    for (const d of [-1, 0, 1, 2]) addPractice(p, day(d), DAILY_GOAL_SECONDS, 1);
    expect(streak(p, day(2))).toBe(4);
    expect(streak(p, day(3))).toBe(4);
    expect(streak(p, day(4))).toBe(0);
  });

  it('lists the last days, oldest first', () => {
    const p = emptyProgress();
    addPractice(p, day(7), 60, 5);
    const days = lastDays(p, day(7), 7);
    expect(days).toHaveLength(7);
    expect(days[6].day).toEqual({ seconds: 60, words: 5 });
  });
});

describe('talk report', () => {
  it('measures speed, variety and fillers', () => {
    const r = analyseTalk('I like my city, you know. Actually it is, like, very green.', 6);
    expect(r).toMatchObject({ words: 12, wordsPerMinute: 120 });
    expect(r.fillers).toEqual([{ word: 'you know', count: 1 }, { word: 'actually', count: 1 }, { word: 'like', count: 2 }]);
  });

  it('copes with silence', () => {
    expect(analyseTalk('', 45).advice[0]).toMatch(/little was heard/);
  });

  it('drops pieces that are repeated with more text', () => {
    expect(joinPieces(['I live', 'I live in Surat', 'and I code'])).toBe('I live in Surat and I code');
  });
});

describe('boss sentences', () => {
  it('are short enough to read in one breath', () => {
    for (const s of Object.values(SENTENCES).flat()) {
      expect(s).toMatch(/^[A-Za-z ]+$/);
      expect(s.split(' ').length).toBeLessThanOrEqual(10);
    }
  });
});
