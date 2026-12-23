// Pure functions for normalising speech/typed text and matching it against aliens.
// No DOM access here, so everything is unit-testable.
import { WORDS, type WordEntry } from '../data/words';
import { MISHEARD } from '../data/misheard';
import { soundCode, soundSimilarity } from './phonetic';

export type GameMode = 'pronounce' | 'synonym';

/** Lowercase, strip accents and punctuation, collapse whitespace. */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // façade -> facade
    .toLowerCase()
    .replace(/['\u2018\u2019`]/g, '') // they're -> theyre (same rule is applied to answers)
    .replace(/[^a-z0-9\s]+/g, ' ') // hyphens and other punctuation become spaces
    .replace(/\s+/g, ' ')
    .trim();
}

/** Split text into normalised words. */
export function tokenize(text: string): string[] {
  const n = normalizeText(text);
  return n ? n.split(' ').flatMap(splitRepeat) : [];
}

/** A word said twice is sometimes written as one: "weekweek" -> "week", "week". */
function splitRepeat(token: string): string[] {
  const half = token.length / 2;
  return half >= 2 && token.slice(0, half) === token.slice(half) ? [token.slice(0, half), token.slice(half)] : [token];
}

/** Normalise a dictionary answer to a single comparable token ("on her" -> "onher"). */
export function normalizeAnswer(answer: string): string {
  return tokenize(answer).join('');
}

/**
 * Tokens to test: every word, plus adjacent pairs and triples joined together.
 * Joining lets "entre preneur" match "entrepreneur" and multi-word answers match.
 */
export function candidateTokens(tokens: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    out.push(tokens[i]);
    if (i + 1 < tokens.length) out.push(tokens[i] + tokens[i + 1]);
    if (i + 2 < tokens.length) out.push(tokens[i] + tokens[i + 1] + tokens[i + 2]);
  }
  return out;
}

/** The shown word and its homophones, normalised. */
export function shownForms(entry: WordEntry): string[] {
  return [entry.word, ...entry.homophones].map(normalizeAnswer).filter(Boolean);
}

const answerCache = new WeakMap<WordEntry, Record<GameMode, Set<string>>>();

/** Answers that destroy an alien showing `entry` in the given mode. */
export function acceptedAnswers(entry: WordEntry, mode: GameMode): Set<string> {
  let cached = answerCache.get(entry);
  if (!cached) {
    const shown = new Set(shownForms(entry));
    const synonyms = new Set(
      entry.synonyms.map(normalizeAnswer).filter((s) => s && !shown.has(s)),
    );
    cached = { pronounce: shown, synonym: synonyms };
    answerCache.set(entry, cached);
  }
  return cached[mode];
}

export function isAccepted(heard: string, entry: WordEntry, mode: GameMode): boolean {
  const target = acceptedAnswers(entry, mode);
  return candidateTokens(tokenize(heard)).some((t) => target.has(t));
}

/** How well a transcript covers one word of a sentence. */
export function sentenceWordHeard(alternatives: readonly string[], word: string): boolean {
  const want = normalizeAnswer(word);
  const need = soundCode(want).length <= 2 ? SOUND_MATCH_SURE : SOUND_MATCH_FINAL;
  return alternatives.some((alt) =>
    tokenize(alt).some((t) => t === want || MISHEARD.get(want)?.has(t) || soundSimilarity(t, want) >= need),
  );
}

/**
 * Sound Twins: keep only the guesses that come before the twin was heard. Guesses are
 * listed best first, and inside one guess the word said first decides.
 */
export function guessesBeforeTwin(
  alternatives: readonly string[],
  right: readonly string[],
  wrong: readonly string[],
  consumed: ReadonlySet<string> = new Set(),
): readonly string[] {
  const cut = alternatives.findIndex((alt) => {
    const first = tokenize(alt).find((t) => !consumed.has(t) && (right.includes(t) || wrong.includes(t)));
    return first !== undefined && wrong.includes(first);
  });
  return cut < 0 ? alternatives : alternatives.slice(0, cut);
}

/** How alike a word must sound to count for a twin, on the first and on later tries. */
export const TWIN_MATCH = 0.64;
export const TWIN_MATCH_RETRY = 0.5;
const TWIN_MARGIN = 0.04;

/**
 * Sound Twins fallback. Recognisers seldom write rare words ("shave" comes back as
 * "shape"), so a word that is neither twin counts for the one it sounds closer to.
 * Returns the heard token when that is the wanted word.
 */
export function closerToTarget(
  alternatives: readonly string[],
  right: readonly string[],
  wrong: readonly string[],
  consumed: ReadonlySet<string> = new Set(),
  minScore = TWIN_MATCH,
): string | null {
  // "shaved", "shaving" and "veils" are still attempts at "shave" and "veil".
  const stems = (t: string) => [t, t.replace(/s$/, ''), t.replace(/d$/, ''), t.replace(/ing$/, 'e'), t.replace(/ing$/, '')];
  const best = (t: string, forms: readonly string[]) =>
    Math.max(...stems(t).flatMap((s, i) => forms.map((f) => soundSimilarity(s, f) - (i ? 0.03 : 0))));
  for (const alt of alternatives) {
    const words = tokenize(alt);
    const alone = new Set(words).size === 1;
    for (const t of candidateTokens(words.slice(-3))) {
      if (consumed.has(t) || wrong.includes(t) || (!alone && IGNORED.has(t))) continue;
      const score = best(t, right);
      if (score >= minScore && score >= best(t, wrong) + TWIN_MARGIN) return t;
    }
  }
  return null;
}

export interface MatchTarget {
  id: number;
  entry: WordEntry;
}

export interface Match {
  id: number;
  token: string;
}

/**
 * Check every alternative transcript and every word in it against the targets.
 * - Targets should be passed most-dangerous first; a token kills the first target it fits.
 * - Each target is matched at most once, and each distinct token is used at most once.
 * - Tokens in `consumed` are skipped (used to avoid double kills as interim results grow).
 */
export function findMatches(
  alternatives: readonly string[],
  targets: readonly MatchTarget[],
  mode: GameMode,
  consumed: ReadonlySet<string> = new Set(),
): Match[] {
  const tokens: string[] = [];
  const seen = new Set<string>();
  for (const alt of alternatives) {
    for (const tok of candidateTokens(tokenize(alt))) {
      if (!seen.has(tok)) {
        seen.add(tok);
        tokens.push(tok);
      }
    }
  }

  const matches: Match[] = [];
  const claimed = new Set<number>();
  for (const tok of tokens) {
    if (consumed.has(tok)) continue;
    for (const target of targets) {
      if (claimed.has(target.id)) continue;
      if (acceptedAnswers(target.entry, mode).has(tok)) {
        claimed.add(target.id);
        matches.push({ id: target.id, token: tok });
        break;
      }
    }
  }
  return matches;
}

/** How alike a word must sound. Interim text is still changing, so it needs a closer match. */
export const SOUND_MATCH_FINAL = 0.78;
export const SOUND_MATCH_INTERIM = 0.88;
/** Good enough when the player tries the same alien twice in a row. */
export const SOUND_MATCH_RETRY = 0.6;
/** Needed when the sound is very short, or when another word in the game was clearly heard. */
const SOUND_MATCH_SURE = 0.92;
/** While text is changing, the best alien must beat the runner-up by this much. */
const SOUND_MARGIN = 0.05;

const IGNORED = new Set('a an the i is it in on of to and he she we me my at am are was um uh oh'.split(' '));

let knownWords: Set<string> | undefined;
function known(): Set<string> {
  knownWords ??= new Set(
    WORDS.flatMap((w) => [w.word, ...w.homophones, ...w.synonyms]).map(normalizeAnswer),
  );
  return knownWords;
}

/**
 * Fallback for when nothing matched exactly: find the one alien whose answer sounds
 * most like what was heard. Only the few words on screen compete, so this recovers
 * misheard words without accepting unrelated ones.
 */
export function findSoundMatch(
  alternatives: readonly string[],
  targets: readonly MatchTarget[],
  mode: GameMode,
  consumed: ReadonlySet<string> = new Set(),
  minScore = SOUND_MATCH_FINAL,
): Match | null {
  const scored = targets.map((t) => ({ id: t.id, token: '', score: 0 }));
  alternatives.forEach((alt, rank) => {
    // Only the newest words: older ones in a long phrase have already had their chance.
    const words = tokenize(alt);
    // Filler words are noise inside a phrase, unless one is a known mishearing of a word on
    // screen: browsers join separate words, so "end" often arrives as "cold and".
    const alone = new Set(words).size === 1;
    // Saying the same thing twice in a row is a deliberate attempt, so meet the player halfway.
    const enough = alone && words.length > 1 ? Math.min(minScore, SOUND_MATCH_RETRY) : minScore;
    for (const tok of candidateTokens(words.slice(-3))) {
      if (consumed.has(tok)) continue;
      const filler = !alone && (tok.length < 2 || IGNORED.has(tok));
      targets.forEach((target, i) => {
        if (mode === 'synonym' && shownForms(target.entry).includes(tok)) return;
        for (const answer of acceptedAnswers(target.entry, mode)) {
          if (MISHEARD.get(answer)?.has(tok)) {
            // Two aliens can share a mishearing ("gold" for cold and old): the closer sound wins.
            const sure = 0.95 + soundSimilarity(tok, answer) * 0.03 - rank * 0.005;
            if (sure > scored[i].score) scored[i] = { id: target.id, token: tok, score: sure };
            continue;
          }
          if (filler) continue;
          // A stray plural ("vegetables") is still the right word.
          const plural = tok.length > 3 && tok.endsWith('s') ? soundSimilarity(tok.slice(0, -1), answer) - 0.03 : 0;
          const score = Math.max(soundSimilarity(tok, answer), plural) - rank * 0.005;
          const short = Math.min(soundCode(tok).length, soundCode(answer).length) <= 2;
          const need = short || known().has(tok) ? Math.max(enough, SOUND_MATCH_SURE) : enough;
          if (score >= need && score > scored[i].score) scored[i] = { id: target.id, token: tok, score };
        }
      });
    }
  });
  scored.sort((a, b) => b.score - a.score);
  const [best, second] = scored;
  if (!best || best.score === 0) return null;
  // While text is still changing, wait if it is too close to call. Once it settles, hit the
  // best one (or, on an exact tie, the alien nearest the ship) rather than nothing at all.
  const settled = minScore <= SOUND_MATCH_FINAL;
  if (!settled && second && best.score - second.score < SOUND_MARGIN) return null;
  return { id: best.id, token: best.token };
}
