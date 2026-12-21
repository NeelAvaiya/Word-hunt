// Pure functions for normalising speech/typed text and matching it against aliens.
// No DOM access here, so everything is unit-testable.
import type { WordEntry } from '../data/words';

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
  return n ? n.split(' ') : [];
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
