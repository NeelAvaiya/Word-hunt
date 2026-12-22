// A shuffled deck of words. A word is not drawn again until the whole list is used up.
import type { WordEntry } from '../data/words';

export class WordDeck {
  private pile: WordEntry[] = [];

  constructor(
    private readonly source: readonly WordEntry[],
    private readonly rng: () => number = Math.random,
  ) {
    if (source.length === 0) throw new Error('WordDeck needs at least one word');
  }

  get remaining(): number {
    return this.pile.length;
  }

  /**
   * Draw the next word. `onScreen` words are skipped when possible, which only
   * matters right after a reshuffle (a fresh pile could start with a word that is
   * still on screen from the previous pass).
   */
  draw(onScreen: ReadonlySet<string> = new Set()): WordEntry {
    if (this.pile.length === 0) this.refill();
    let idx = this.pile.length - 1;
    while (idx >= 0 && onScreen.has(this.pile[idx].word)) idx--;
    if (idx < 0) idx = this.pile.length - 1;
    return this.pile.splice(idx, 1)[0];
  }

  private refill(): void {
    const pile = [...this.source];
    for (let i = pile.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [pile[i], pile[j]] = [pile[j], pile[i]];
    }
    this.pile = pile;
  }
}

/** Deals both halves of a sound pair one after the other, in either order. */
export class TwinDeck {
  private pile: (readonly [WordEntry, WordEntry])[] = [];
  private second: WordEntry | null = null;

  constructor(
    private readonly pairs: readonly (readonly [WordEntry, WordEntry])[],
    private readonly rng: () => number = Math.random,
  ) {}

  /** Start on a fresh pair, e.g. for a new game. */
  reset(): void {
    this.second = null;
  }

  draw(onScreen: ReadonlySet<string> = new Set()): WordEntry {
    if (this.second) {
      const w = this.second;
      this.second = null;
      return w;
    }
    if (this.pile.length === 0) this.pile = [...this.pairs];
    const free = this.pile.filter((p) => !p.some((w) => onScreen.has(w.word)));
    const from = free.length > 0 ? free : this.pile;
    const pair = from[Math.floor(this.rng() * from.length)];
    this.pile.splice(this.pile.indexOf(pair), 1);
    const [a, b] = this.rng() < 0.5 ? pair : [pair[1], pair[0]];
    this.second = b;
    return a;
  }
}
