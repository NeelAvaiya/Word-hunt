import { describe, expect, it } from 'vitest';
import { WORDS, wordsForLevel, type WordEntry } from '../data/words';
import { WordDeck } from './deck';
import {
  KILLS_PER_WAVE,
  MAX_LIVES,
  MAX_MULTIPLIER,
  accuracy,
  basePoints,
  createScoreState,
  multiplierFor,
  registerKill,
  registerMiss,
  registerWrong,
  waveSettings,
  BLAST_STREAK,
  cheerFor,
} from './rules';

const word = (w: string, level: WordEntry['level'] = 'easy'): WordEntry => ({
  word: w,
  level,
  synonyms: ['a', 'b'],
  homophones: [],
  meaning: 'test',
});

/** Deterministic pseudo-random generator for repeatable shuffles. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

describe('lives', () => {
  it('starts with 5 lives', () => {
    expect(createScoreState().lives).toBe(MAX_LIVES);
    expect(MAX_LIVES).toBe(5);
  });

  it('loses one life when an alien reaches the ship and records the word', () => {
    const s = createScoreState();
    const r = registerMiss(s, word('cat'));
    expect(r).toEqual({ livesLeft: MAX_LIVES - 1, gameOver: false });
    expect(s.missed.map((m) => m.word)).toEqual(['cat']);
  });

  it('ends the game at 0 lives', () => {
    const s = createScoreState();
    for (let i = 1; i < MAX_LIVES; i++) registerMiss(s, word(`w${i}`));
    expect(s.gameOver).toBe(false);
    const r = registerMiss(s, word('last'));
    expect(r.gameOver).toBe(true);
    expect(s.lives).toBe(0);
    expect(s.gameOver).toBe(true);
  });

  it('ignores further events after game over', () => {
    const s = createScoreState();
    for (let i = 0; i < MAX_LIVES; i++) registerMiss(s, word(`w${i}`));
    registerMiss(s, word('extra'));
    expect(s.lives).toBe(0);
    expect(s.missed).toHaveLength(MAX_LIVES);
    expect(registerKill(s, word('e')).points).toBe(0);
    expect(s.score).toBe(0);
  });

  it('a wrong answer costs no life', () => {
    const s = createScoreState();
    registerWrong(s);
    expect(s.lives).toBe(MAX_LIVES);
    expect(s.wrong).toBe(1);
  });
});

describe('combo multiplier', () => {
  it('rises every 3 consecutive kills and caps at x5', () => {
    expect([0, 1, 2, 3, 5, 6, 9, 12, 50].map(multiplierFor)).toEqual([1, 1, 1, 2, 2, 3, 4, 5, 5]);
    expect(MAX_MULTIPLIER).toBe(5);
  });

  it('multiplies the score of each kill', () => {
    const s = createScoreState();
    const points = Array.from({ length: 7 }, (_, i) => registerKill(s, word(`w${i}`)).points);
    expect(points).toEqual([10, 10, 10, 20, 20, 20, 30]);
    expect(s.score).toBe(120);
  });

  it('resets when a life is lost', () => {
    const s = createScoreState();
    for (let i = 0; i < 6; i++) registerKill(s, word(`w${i}`));
    expect(multiplierFor(s.streak)).toBe(3);
    registerMiss(s, word('x'));
    expect(s.streak).toBe(0);
    expect(registerKill(s, word('y')).multiplier).toBe(1);
    expect(s.bestStreak).toBe(6);
  });

  it('is not reset by a wrong answer', () => {
    const s = createScoreState();
    for (let i = 0; i < 3; i++) registerKill(s, word(`w${i}`));
    registerWrong(s);
    expect(registerKill(s, word('z')).multiplier).toBe(2);
  });

  it('scores harder words higher', () => {
    expect(basePoints('easy')).toBeLessThan(basePoints('medium'));
    expect(basePoints('medium')).toBeLessThan(basePoints('hard'));
  });
});

describe('waves', () => {
  it('advances one wave every 10 kills', () => {
    const s = createScoreState();
    const waveUps: number[] = [];
    for (let i = 1; i <= 25; i++) {
      const r = registerKill(s, word(`w${i}`));
      if (r.waveUp) waveUps.push(i);
    }
    expect(waveUps).toEqual([KILLS_PER_WAVE, KILLS_PER_WAVE * 2]);
    expect(s.wave).toBe(3);
  });

  it('gets faster and spawns more often each wave', () => {
    for (const d of ['easy', 'medium', 'hard'] as const) {
      const w1 = waveSettings(1, d);
      const w2 = waveSettings(2, d);
      expect(w2.descentSeconds).toBeLessThan(w1.descentSeconds);
      expect(w2.spawnInterval).toBeLessThan(w1.spawnInterval);
      expect(waveSettings(5, d).maxAliens).toBeGreaterThanOrEqual(w1.maxAliens);
    }
  });

  it('harder difficulty is faster', () => {
    expect(waveSettings(1, 'hard').descentSeconds).toBeLessThan(waveSettings(1, 'easy').descentSeconds);
  });

  it('keeps speeds within playable limits', () => {
    const late = waveSettings(100, 'hard');
    expect(late.descentSeconds).toBeGreaterThanOrEqual(4);
    expect(late.spawnInterval).toBeGreaterThanOrEqual(0.8);
  });
});

describe('rewards', () => {
  it('sets off an Echo Blast every few kills in a row', () => {
    const s = createScoreState();
    const blasts: number[] = [];
    for (let i = 1; i <= BLAST_STREAK * 2; i++) if (registerKill(s, word(`w${i}`)).blast) blasts.push(i);
    expect(blasts).toEqual([BLAST_STREAK, BLAST_STREAK * 2]);
  });

  it('golden aliens triple the points and repair one life, never above the maximum', () => {
    const s = createScoreState();
    expect(registerKill(s, word('a'), { gold: true })).toMatchObject({ points: basePoints('easy') * 3, healed: false });
    registerMiss(s, word('b'));
    expect(registerKill(s, word('c'), { gold: true }).healed).toBe(true);
    expect(s.lives).toBe(MAX_LIVES);
  });

  it('cheers at milestones only', () => {
    expect([1, 3, 4, 5].map(cheerFor)).toEqual([null, 'NICE!', null, 'GREAT!']);
  });
});

describe('accuracy', () => {
  it('is correct answers over all answers', () => {
    const s = createScoreState();
    expect(accuracy(s)).toBe(0);
    registerKill(s, word('a'));
    registerKill(s, word('b'));
    registerKill(s, word('c'));
    registerWrong(s);
    expect(accuracy(s)).toBe(0.75);
  });
});

describe('word deck', () => {
  it('does not repeat a word until the list is exhausted', () => {
    const list = wordsForLevel('medium');
    const deck = new WordDeck(list, seeded(42));
    const first = Array.from({ length: list.length }, () => deck.draw().word);
    expect(new Set(first).size).toBe(list.length);
    // Second pass also covers every word exactly once.
    const second = Array.from({ length: list.length }, () => deck.draw().word);
    expect(new Set(second).size).toBe(list.length);
  });

  it('avoids words that are still on screen after a reshuffle', () => {
    const list = [word('a'), word('b'), word('c')];
    for (let seed = 1; seed < 20; seed++) {
      const deck = new WordDeck(list, seeded(seed));
      deck.draw();
      deck.draw();
      deck.draw();
      const next = deck.draw(new Set(['a', 'b']));
      expect(next.word).toBe('c');
    }
  });
});

describe('word data', () => {
  it('has at least 50 entries per level', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      expect(wordsForLevel(level).length).toBeGreaterThanOrEqual(50);
    }
    expect(WORDS.length).toBeGreaterThanOrEqual(150);
  });

  it('has no duplicate words', () => {
    const words = WORDS.map((w) => w.word);
    expect(new Set(words).size).toBe(words.length);
  });

  it('every entry has at least 2 single-word synonyms that differ from the word', () => {
    for (const w of WORDS) {
      expect(w.synonyms.length, w.word).toBeGreaterThanOrEqual(2);
      for (const s of w.synonyms) {
        expect(s, w.word).toMatch(/^[a-z]+$/);
        expect(s, w.word).not.toBe(w.word);
        expect(w.homophones, w.word).not.toContain(s);
      }
      expect(w.meaning.length, w.word).toBeGreaterThan(0);
    }
  });
});
