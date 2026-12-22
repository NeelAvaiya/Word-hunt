import { describe, expect, it } from 'vitest';
import { WORDS } from '../data/words';
import { guessAccent } from '../storage';
import { findSoundMatch, normalizeAnswer, SOUND_MATCH_INTERIM, type MatchTarget } from './matcher';
import { soundSimilarity } from './phonetic';

const on = (...words: string[]): MatchTarget[] =>
  words.map((w, i) => {
    const entry = WORDS.find((e) => e.word === w);
    if (!entry) throw new Error(w);
    return { id: i + 1, entry };
  });
const heard = (text: string, ...words: string[]) => findSoundMatch([text], on(...words), 'pronounce')?.id ?? null;

describe('sound matching', () => {
  it.each([
    ['pig', 'big'], ['vet', 'wet'], ['wick', 'weak'], ['heart', 'hard'], ['said', 'sad'],
    ['kernal', 'colonel'], ['shuttle', 'subtle'], ['wonder', 'wander'], ['degree', 'debris'],
    ['vegetables', 'vegetable'], ['mischievious', 'mischievous'], ['thirty', 'dirty'],
  ])('accepts "%s" for %s', (h, w) => expect(heard(h, w)).toBe(1));

  it.each([
    ['banana', 'big'], ['hello', 'happy'], ['smart', 'start'], ['old', 'cold'], ['dig', 'big'],
    ['few', 'queue'], ['the', 'sea'], ['phone', 'home'],
  ])('rejects "%s" for %s', (h, w) => expect(heard(h, w)).toBeNull());

  it('picks the closest alien on screen', () => {
    expect(heard('pig', 'sad', 'big', 'home')).toBe(2);
  });

  it('does nothing when two aliens are equally close', () => {
    expect(heard('sod', 'sad', 'sad')).toBeNull();
  });

  it('needs a closer match while text is still changing', () => {
    expect(findSoundMatch(['wick'], on('weak'), 'pronounce', new Set(), SOUND_MATCH_INTERIM)).toBeNull();
  });

  it('skips consumed words', () => {
    expect(findSoundMatch(['pig'], on('big'), 'pronounce', new Set(['pig']))).toBeNull();
  });

  it('never accepts the shown word in synonym mode', () => {
    expect(findSoundMatch(['big'], on('big'), 'synonym')).toBeNull();
    expect(findSoundMatch(['larch'], on('big'), 'synonym')?.id).toBe(1);
  });

  it('keeps every word in the game apart, except medal and metal', () => {
    const mixed = WORDS.flatMap((a) =>
      WORDS.filter(
        (b) =>
          a !== b &&
          ![a.word, ...a.homophones].includes(b.word) &&
          findSoundMatch([normalizeAnswer(b.word)], [{ id: 1, entry: a }], 'pronounce'),
      ).map((b) => `${a.word}/${b.word}`),
    );
    expect(mixed.sort()).toEqual(['medal/metal', 'metal/medal']);
  });

  it('is symmetric and bounded', () => {
    expect(soundSimilarity('big', 'pig')).toBeCloseTo(soundSimilarity('pig', 'big'));
    expect(soundSimilarity('big', 'environment')).toBe(0);
  });
});

describe('accent guess', () => {
  it('uses the time zone, then the browser language', () => {
    expect(guessAccent(['en-US'], 'Asia/Kolkata')).toBe('en-IN');
    expect(guessAccent(['fr', 'en-GB'], 'Europe/London')).toBe('en-GB');
    expect(guessAccent(['fr'], 'Europe/Paris')).toBe('en-US');
  });
});
