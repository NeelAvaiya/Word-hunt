import { describe, expect, it } from 'vitest';
import { WORDS } from '../data/words';
import { mask } from './hints';

describe('synonym clues', () => {
  it.each([
    ['simple', 's_m_le'],
    ['aid', 'a_d'],
    ['large', 'l_r_e'],
    ['effortless', 'e_f_r_l_ss'],
  ])('%s becomes %s', (word, clue) => expect(mask(word)).toBe(clue));

  it('never shows a full answer', () => {
    for (const s of WORDS.flatMap((w) => w.synonyms)) if (s.length > 2) expect(mask(s)).not.toBe(s);
  });
});
