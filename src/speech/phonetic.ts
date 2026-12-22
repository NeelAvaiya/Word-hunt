// Sound-based word comparison. Speech recognisers often return a word that sounds
// like the one spoken but is spelled differently ("pig" for "big", "vet" for "wet").
// Words are reduced to rough sound codes, then compared with a weighted edit distance
// where commonly confused sounds are cheap to swap. Pure functions, no DOM access.

/** Respellings for words whose spelling hides their sound. */
const RESPELL: Record<string, string> = {
  answer: 'anser', anxiety: 'angziety', chaos: 'kayos', choir: 'kwire', clothes: 'cloze',
  colleague: 'koleeg', colonel: 'kernel', debris: 'debree', enough: 'enuf', epitome: 'epitomee',
  facade: 'fasahd', foreign: 'foren', genre: 'zhonruh', height: 'hite', hierarchy: 'hirarkee',
  honest: 'onest', honor: 'onor', honour: 'onor', island: 'iland', isle: 'ile', jewelry: 'joolree',
  jewellery: 'joolree', knowledge: 'nolej', muscle: 'mussel', queue: 'kyoo', cue: 'kyoo',
  receipt: 'reseet', rhythm: 'rithum', schedule: 'skejool', sew: 'so', subtle: 'suttle',
  suite: 'sweet', sword: 'sord', vehicle: 'veeikl', whole: 'hole', who: 'hoo', women: 'wimin',
  thorough: 'thuroh', tough: 'tuf', rough: 'ruf', veil: 'vale', laugh: 'laf', weird: 'weerd',
};

const RULES: [RegExp, string][] = [
  [/^(kn|gn|pn)/, 'n'],
  [/^wr/, 'r'],
  [/^ps/, 's'],
  [/^wh/, 'w'],
  [/mb$/, 'm'],
  [/([aeo])lk/g, '$1k'],
  [/ght/g, 't'],
  [/gh/g, ''],
  [/ph/g, 'f'],
  [/tch|ch/g, 'C'],
  [/[ts]ion/g, 'Sn'],
  [/ture/g, 'Cr'],
  [/cious|tious/g, 'Ss'],
  [/sh|zh/g, 'S'],
  [/th/g, 'T'],
  [/dge/g, 'J'],
  [/ck/g, 'k'],
  [/qu/g, 'kw'],
  [/x/g, 'ks'],
  [/c(?=[eiy])/g, 's'],
  [/c/g, 'k'],
  [/g(?=[ey])/g, 'J'],
  [/j/g, 'J'],
  [/([^aeiou])le$/, '$1l'],
  [/([aeiou][^aeiou])e(?=s?$)/, '$1'], // silent final e
  [/([^aeiouy])\1/g, '$1'],
  [/uy/g, 'y'],
];

const isVowel = (c: string) => 'AEIOU'.includes(c);

const codeCache = new Map<string, string>();

/** Rough sound code: capital vowels are vowel groups, the rest are consonant sounds. */
export function soundCode(word: string): string {
  const cached = codeCache.get(word);
  if (cached !== undefined) return cached;
  const singular = word.endsWith('s') ? RESPELL[word.slice(0, -1)] : undefined;
  let s = RESPELL[word] ?? (singular ? `${singular}s` : word);
  for (const [re, to] of RULES) s = s.replace(re, to);
  s = s
    .replace(/^y(?=[aeiou])/, 'j') // consonant y
    .replace(/igh|ie$|y/g, 'i')
    .replace(/[aeiou]+/g, (g) => {
      if (/^(ee|ea|ei|ie|i|e)/.test(g)) return g === 'i' ? 'I' : 'E';
      if (/^(oo|u|eu)/.test(g)) return 'U';
      return g[0].toUpperCase();
    })
    .replace(/([AEIOU])h/g, '$1')
    .replace(/([AEIOU])w(?![AEIOU])/g, '$1')
    .replace(/(.)\1+/g, '$1');
  if (codeCache.size > 4000) codeCache.clear();
  codeCache.set(word, s);
  return s;
}

/** Sounds that microphones, recognisers and accents mix up most. */
const CLOSE: Record<string, number> = {};
const close = (cost: number, ...groups: string[]) => {
  for (const g of groups) for (const a of g) for (const b of g) if (a !== b) CLOSE[a + b] = cost;
};
// Neighbouring vowels: accents shift these most ("whole" / "hall", "end" / "and").
close(0.4, 'AE', 'EI', 'AO', 'OU');
close(0.5, 'bv', 'fs', 'sT', 'fT', 'lr', 'hf');
close(0.3, 'pb', 'td', 'kg', 'fv', 'sz', 'vw', 'mn', 'CJ', 'CS', 'sS', 'zJ', 'gJ', 'Td', 'tT');

function swapCost(a: string, b: string): number {
  if (a === b) return 0;
  return CLOSE[a + b] ?? (isVowel(a) && isVowel(b) ? 0.5 : 1);
}

const dropCost = (c: string) => (isVowel(c) ? 0.6 : c === 'h' || c === 'r' ? 0.7 : 1);

/** 0 (nothing alike) .. 1 (same sound). */
export function soundSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const x = soundCode(a);
  const y = soundCode(b);
  if (!x || !y) return 0;
  if (Math.abs(x.length - y.length) > 3) return 0;
  let prev = [0];
  for (let j = 0; j < y.length; j++) prev.push(prev[j] + dropCost(y[j]));
  for (let i = 0; i < x.length; i++) {
    const row = [prev[0] + dropCost(x[i])];
    for (let j = 0; j < y.length; j++) {
      row.push(
        Math.min(prev[j] + swapCost(x[i], y[j]), prev[j + 1] + dropCost(x[i]), row[j] + dropCost(y[j])),
      );
    }
    prev = row;
  }
  return Math.max(0, 1 - prev[y.length] / Math.max(x.length, y.length));
}
