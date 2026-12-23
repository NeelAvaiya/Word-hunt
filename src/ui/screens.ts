// Screen switching and the dynamic parts of the start and game-over screens.
import type { WordEntry } from '../data/words';
import { $, el } from './dom';

export type ScreenName = 'start' | 'mic' | 'game' | 'over' | 'talk' | 'interview';

const SCREENS: ScreenName[] = ['start', 'mic', 'game', 'over', 'talk', 'interview'];

export function showScreen(name: ScreenName): void {
  for (const s of SCREENS) {
    const node = $(`#screen-${s}`);
    const active = s === name;
    node.classList.toggle('active', active);
    node.toggleAttribute('hidden', !active);
  }
  document.body.dataset.screen = name;
  // Move focus to the new screen's heading for keyboard and screen-reader users.
  const heading = document.querySelector<HTMLElement>(`#screen-${name} [data-autofocus]`);
  heading?.focus({ preventScroll: true });
}

export function setPauseVisible(visible: boolean): void {
  const p = $('#screen-pause');
  p.classList.toggle('active', visible);
  p.toggleAttribute('hidden', !visible);
  if (visible) $('#btn-resume').focus({ preventScroll: true });
}

export interface GameOverInfo {
  score: number;
  highScore: number;
  isNewHigh: boolean;
  accuracy: number;
  kills: number;
  wave: number;
  bestStreak: number;
  missed: readonly WordEntry[];
  canSpeak: boolean;
  onHear: (word: string) => void;
}

export function renderGameOver(info: GameOverInfo): void {
  $('#over-score').textContent = String(info.score);
  $('#over-high').textContent = String(info.highScore);
  $('#over-new-high').toggleAttribute('hidden', !info.isNewHigh);
  $('#over-accuracy').textContent = `${Math.round(info.accuracy * 100)}%`;
  $('#over-kills').textContent = String(info.kills);
  $('#over-wave').textContent = String(info.wave);
  $('#over-streak').textContent = String(info.bestStreak);

  const list = $('#over-missed');
  $('#over-missed-empty').toggleAttribute('hidden', info.missed.length > 0);
  list.replaceChildren(
    ...info.missed.map((w) => {
      const children: Node[] = [
        el('div', { className: 'missed-head' }, [
          el('strong', { className: 'missed-word', text: w.word }),
          el('span', { className: 'missed-level', text: w.level }),
        ]),
        el('p', { className: 'missed-meaning', text: w.meaning }),
      ];
      if (w.synonyms.length) {
        children.push(el('p', { className: 'missed-syn' }, [el('span', { text: 'synonyms: ' }), w.synonyms.join(', ')]));
      }
      if (w.twin) {
        children.push(el('p', { className: 'missed-syn' }, [el('span', { text: `not “${w.twin.word}”: ` }), w.twin.tip]));
      }
      if (w.homophones.length) {
        children.push(el('p', { className: 'missed-syn' }, [el('span', { text: 'sounds like: ' }), w.homophones.join(', ')]));
      }
      const li = el('li', { className: 'missed-item' }, children);
      if (info.canSpeak) {
        const btn = el('button', {
          className: 'btn-hear',
          text: 'Hear it',
          attrs: { type: 'button', 'aria-label': `Hear ${w.word}` },
        });
        btn.addEventListener('click', () => info.onHear(w.word));
        li.querySelector('.missed-head')?.append(btn);
      }
      return li;
    }),
  );
}
