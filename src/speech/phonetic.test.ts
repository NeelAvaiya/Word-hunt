import { describe, expect, it } from 'vitest';
import { MISHEARD } from '../data/misheard';
import { WORDS } from '../data/words';
import { guessAccent } from '../storage';
import { findMatches, findSoundMatch, isAccepted, normalizeAnswer, SOUND_MATCH_INTERIM, type MatchTarget } from './matcher';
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
    ['the', 'sea'], ['phone', 'home'],
  ])('rejects "%s" for %s', (h, w) => expect(heard(h, w)).toBeNull());

  it('picks the closest alien on screen', () => {
    expect(heard('pig', 'sad', 'big', 'home')).toBe(2);
  });

  it('on an exact tie, waits while text is changing, then hits the alien nearest the ship', () => {
    expect(findSoundMatch(['said'], on('sad', 'sad'), 'pronounce', new Set(), SOUND_MATCH_INTERIM)).toBeNull();
    expect(heard('said', 'sad', 'sad')).toBe(1);
  });

  it.each([
    ['and', 'end'], ['hand', 'end'], ['hall', 'whole'], ['wall', 'whole'], ['hold', 'whole'],
    ['heart', 'hard'], ['said', 'sad'], ['massage', 'message'], ['pacific', 'specific'],
  ])('accepts the common mishearing "%s" for %s at once', (h, w) =>
    expect(findSoundMatch([h], on(w), 'pronounce', new Set(), SOUND_MATCH_INTERIM)?.id).toBe(1));

  it.each(['weak weak', 'weekweek', 'wick wick', 'wickwick', 'wheat', 'wiki', 'we we', 'vk', 'beak beak', 'work work'])(
    'hears "%s" as weak',
    (h) => {
      const t = on('weak');
      expect(findMatches([h], t, 'pronounce').length > 0 || findSoundMatch([h], t, 'pronounce') !== null).toBe(true);
    },
  );

  it('hears every word when it is said twice, together or apart', () => {
    for (const { word } of WORDS) {
      for (const h of [`${word} ${word}`, word + word]) {
        expect(findMatches([h], on(word), 'pronounce'), h).toHaveLength(1);
      }
    }
  });

  it('still rejects an unrelated word said twice', () => {
    for (const h of ['banana banana', 'hello hello', 'smart smart']) expect(heard(h, 'weak', 'start', 'big')).toBeNull();
  });

  it('ignores filler words inside a phrase', () => {
    expect(heard('hello and goodbye', 'big')).toBeNull();
    expect(heard('the she of it', 'whole')).toBeNull();
  });

  it('never lets a misheard spelling beat the real word on screen', () => {
    const both = on('metal', 'medal');
    expect(findMatches(['medal'], both, 'pronounce').map((m) => m.id)).toEqual([2]);
  });

  it('needs a closer match while text is still changing', () => {
    expect(findSoundMatch(['sod'], on('sad'), 'pronounce', new Set(), SOUND_MATCH_INTERIM)).toBeNull();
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

describe('words joined into one phrase', () => {
  const others = (w: string, m: string) =>
    WORDS.filter(
      (c) => c.word !== w && c.level === 'easy' && !isAccepted(m, c, 'pronounce') && !MISHEARD.get(c.word)?.has(m),
    ).slice(0, 3);

  it('hears "and" as END after, before and between other words', () => {
    const screen = on('end', 'cold', 'old', 'pain');
    for (const h of ['cold and', 'and pain', 'old and pain', 'and']) {
      expect(findSoundMatch([h], screen, 'pronounce', new Set(['cold', 'old', 'pain']))?.id, h).toBe(1);
    }
  });

  it('hears every known mishearing in the middle of a phrase', () => {
    for (const entry of WORDS) {
      for (const m of MISHEARD.get(entry.word) ?? []) {
        const [a, b] = others(entry.word, m);
        const targets = [entry, a, b].map((e, i) => ({ id: i + 1, entry: e }));
        const said = new Set([a, b].flatMap((e) => [e.word, ...e.homophones]));
        expect(findSoundMatch([`${a.word} ${m} ${b.word}`], targets, 'pronounce', said)?.id, `${entry.word} <- ${m}`).toBe(1);
      }
    }
  });

  it('always hits something when two aliens share a mishearing', () => {
    expect(heard('gold', 'cold', 'old')).not.toBeNull();
    expect(heard('what', 'hot', 'wet')).not.toBeNull();
    expect(heard('saw', 'sew', 'sword')).not.toBeNull();
  });
});

describe('accent guess', () => {
  it('uses the time zone, then the browser language', () => {
    expect(guessAccent(['en-US'], 'Asia/Kolkata')).toBe('en-IN');
    expect(guessAccent(['fr', 'en-GB'], 'Europe/London')).toBe('en-GB');
    expect(guessAccent(['fr'], 'Europe/Paris')).toBe('en-US');
  });
});
