import { describe, expect, it } from 'vitest';
import type { WordEntry } from '../data/words';
import {
  acceptedAnswers,
  candidateTokens,
  findMatches,
  isAccepted,
  normalizeText,
  tokenize,
} from './matcher';

const entry = (word: string, synonyms: string[], homophones: string[] = []): WordEntry => ({
  word,
  level: 'easy',
  synonyms,
  homophones,
  meaning: 'test',
});

const big = entry('big', ['large', 'huge', 'enormous']);
const right = entry('right', ['correct', 'true'], ['write', 'rite']);
const there = entry('there', ['yonder', 'thither'], ['their', "they're"]);
const end = entry('end', ['finish', 'close']);
const shut = entry('shut', ['close', 'seal']);
const entrepreneur = entry('entrepreneur', ['founder', 'tycoon']);

describe('normalisation', () => {
  it('lowercases, strips punctuation and collapses spaces', () => {
    expect(normalizeText('  Big!!  DOG, please. ')).toBe('big dog please');
  });

  it('removes apostrophes inside words and accents', () => {
    expect(normalizeText("They\u2019re at the Façade")).toBe('theyre at the facade');
  });

  it('turns hyphens into word breaks', () => {
    expect(tokenize('well-known')).toEqual(['well', 'known']);
  });

  it('returns no tokens for empty or punctuation-only text', () => {
    expect(tokenize('')).toEqual([]);
    expect(tokenize(' ?!. ')).toEqual([]);
  });

  it('builds joined candidates from adjacent words', () => {
    expect(candidateTokens(['entre', 'pre', 'neur'])).toEqual([
      'entre',
      'entrepre',
      'entrepreneur',
      'pre',
      'preneur',
      'neur',
    ]);
  });
});

describe('pronounce mode', () => {
  it('accepts the shown word regardless of case and punctuation', () => {
    expect(isAccepted('BIG.', big, 'pronounce')).toBe(true);
  });

  it('rejects synonyms in pronounce mode', () => {
    expect(isAccepted('large', big, 'pronounce')).toBe(false);
  });

  it('accepts homophones', () => {
    expect(isAccepted('write', right, 'pronounce')).toBe(true);
    expect(isAccepted('their', there, 'pronounce')).toBe(true);
    expect(isAccepted("They're", there, 'pronounce')).toBe(true);
  });

  it('matches a word split by the recogniser', () => {
    expect(isAccepted('entre preneur', entrepreneur, 'pronounce')).toBe(true);
  });
});

describe('synonym mode', () => {
  it('accepts any listed synonym', () => {
    for (const s of ['large', 'huge', 'enormous']) {
      expect(isAccepted(s, big, 'synonym')).toBe(true);
    }
  });

  it('rejects the shown word itself', () => {
    expect(isAccepted('big', big, 'synonym')).toBe(false);
  });

  it('rejects homophones of the shown word', () => {
    expect(isAccepted('write', right, 'synonym')).toBe(false);
    expect(acceptedAnswers(right, 'synonym').has('right')).toBe(false);
  });

  it('removes the shown word even if it is wrongly listed as a synonym', () => {
    const bad = entry('fast', ['fast', 'quick']);
    expect([...acceptedAnswers(bad, 'synonym')]).toEqual(['quick']);
  });
});

describe('findMatches', () => {
  const targets = [
    { id: 1, entry: big },
    { id: 2, entry: right },
    { id: 3, entry: there },
  ];

  it('finds a word inside a multi-word transcript', () => {
    expect(findMatches(['I think it is big now'], targets, 'pronounce')).toEqual([
      { id: 1, token: 'big' },
    ]);
  });

  it('can destroy several aliens from one transcript', () => {
    const ids = findMatches(['big over there'], targets, 'pronounce').map((m) => m.id);
    expect(ids.sort()).toEqual([1, 3]);
  });

  it('checks every alternative, not just the first', () => {
    const m = findMatches(['pig', 'bug', 'big'], targets, 'pronounce');
    expect(m).toEqual([{ id: 1, token: 'big' }]);
  });

  it('matches each alien at most once', () => {
    const m = findMatches(['right write rite', 'right'], targets, 'pronounce');
    expect(m).toEqual([{ id: 2, token: 'right' }]);
  });

  it('returns nothing when no word matches', () => {
    expect(findMatches(['hello world'], targets, 'pronounce')).toEqual([]);
    expect(findMatches([], targets, 'pronounce')).toEqual([]);
  });

  it('skips consumed tokens', () => {
    expect(findMatches(['big'], targets, 'pronounce', new Set(['big']))).toEqual([]);
  });

  it('gives a shared synonym to the first (most dangerous) target only', () => {
    const t = [
      { id: 10, entry: shut },
      { id: 11, entry: end },
    ];
    expect(findMatches(['close'], t, 'synonym')).toEqual([{ id: 10, token: 'close' }]);
  });

  it('rejects the shown word in synonym mode while accepting a synonym in the same phrase', () => {
    const m = findMatches(['big no I mean huge'], targets, 'synonym');
    expect(m).toEqual([{ id: 1, token: 'huge' }]);
    expect(findMatches(['big'], targets, 'synonym')).toEqual([]);
  });
});
