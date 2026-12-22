// Synonym helper: a corner panel with answers for the alien closest to the ship.
import type { Focus } from '../game/game';
import { $, el } from './dom';

/** "large" -> "l••••": a nudge that still leaves the player something to remember. */
export function mask(word: string): string {
  return word[0] + '\u2022'.repeat(Math.max(1, word.length - 1));
}

export class Hints {
  onHear: (word: string) => void = () => {};
  enabled = false;
  private root = $('#hints');
  private focus: Focus | null = null;
  /** Word whose answers the player asked to see early. */
  private revealed = '';

  constructor(canSpeak: boolean) {
    this.root.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!btn || !this.focus) return;
      if (btn.dataset.word) {
        if (canSpeak) this.onHear(btn.dataset.word);
      } else {
        this.revealed = this.focus.entry.word;
        this.render();
      }
    });
    // Keep the on-screen keyboard open in typing mode.
    this.root.addEventListener('pointerdown', (e) => e.preventDefault());
  }

  show(focus: Focus | null): void {
    this.focus = focus;
    this.render();
  }

  private render(): void {
    const f = this.focus;
    this.root.hidden = !this.enabled || !f;
    if (!this.enabled || !f) return;
    // Sit in the corner away from the alien so its word is never covered.
    this.root.dataset.corner = f.side === 'left' ? 'right' : 'left';
    const open = f.close || this.revealed === f.entry.word;
    this.root.replaceChildren(
      el('p', { className: 'hints-title' }, ['Say for ', el('b', { text: f.entry.word })]),
      ...f.entry.synonyms.slice(0, 3).map((s) =>
        open
          ? el('button', { className: 'hint-word', text: s, attrs: { type: 'button', 'data-word': s, 'aria-label': `Hear ${s}` } })
          : el('button', { className: 'hint-word masked', text: mask(s), attrs: { type: 'button', 'aria-label': 'Show the answers' } }),
      ),
    );
  }
}
