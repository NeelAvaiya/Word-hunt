// Synonym helper: a corner panel with answers for the alien closest to the ship.
import type { Focus } from '../game/game';
import { $, el } from './dom';

/** "simple" -> "s_m_le": every second letter is missing, but never the first or last. */
export function mask(word: string): string {
  return [...word].map((c, i) => (i % 2 === 1 && i < word.length - 1 ? '_' : c)).join('');
}

export class Hints {
  onHear: (word: string) => void = () => {};
  onFullWords: (on: boolean) => void = () => {};
  enabled = false;
  private root = $('#hints');
  private title = $('#hints-for');
  private words = $('#hints-words');
  private full = $<HTMLInputElement>('#hints-full');
  private focus: Focus | null = null;
  /** Hints the player tapped to open, for the current alien only. */
  private opened = new Set<string>();

  constructor(canSpeak: boolean, fullWords: boolean) {
    this.full.checked = fullWords;
    this.full.addEventListener('change', () => {
      this.onFullWords(this.full.checked);
      this.render();
    });
    this.words.addEventListener('click', (e) => {
      const word = (e.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.word;
      if (!word) return;
      if (this.full.checked || this.opened.has(word)) {
        if (canSpeak) this.onHear(word);
      } else {
        this.opened.add(word);
        this.render();
      }
    });
    // Keep the on-screen keyboard open in typing mode.
    this.root.addEventListener('pointerdown', (e) => e.preventDefault());
    this.root.addEventListener('mousedown', (e) => e.preventDefault());
  }

  show(focus: Focus | null): void {
    if (focus?.entry !== this.focus?.entry) this.opened.clear();
    this.focus = focus;
    this.render();
  }

  private render(): void {
    const f = this.focus;
    this.root.hidden = !this.enabled || !f;
    if (!this.enabled || !f) return;
    // Sit in the corner away from the alien so its word is never covered.
    this.root.dataset.corner = f.side === 'left' ? 'right' : 'left';
    this.title.textContent = f.entry.word;
    this.words.replaceChildren(
      ...f.entry.synonyms.slice(0, 3).map((s) => {
        const open = this.full.checked || this.opened.has(s);
        return el('button', {
          className: open ? 'hint-word' : 'hint-word masked',
          text: open ? s : mask(s),
          attrs: { type: 'button', 'data-word': s, 'aria-label': open ? `Hear ${s}` : 'Show this answer' },
        });
      }),
    );
  }
}
