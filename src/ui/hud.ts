// HTML heads-up display shown above and below the canvas.
import type { MicStatus } from '../speech/recognizer';
import { MAX_LIVES } from '../game/rules';
import { $ } from './dom';

export type HudMicStatus = MicStatus | 'typing' | 'muted';

const MIC_LABEL: Record<HudMicStatus, string> = {
  off: 'mic off',
  starting: 'mic starting',
  listening: 'listening',
  error: 'mic error',
  typing: 'typing',
  muted: 'playing word',
};

export class Hud {
  private lives = $('#hud-lives');
  private score = $('#hud-score');
  private combo = $('#hud-combo');
  private wave = $('#hud-wave');
  private mic = $('#hud-mic');
  private micLabel = $('#hud-mic-label');
  private heard = $('#hud-heard');
  private toastEl = $('#hud-toast');
  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.lives.replaceChildren(
      ...Array.from({ length: MAX_LIVES }, () => {
        const el = document.createElement('span');
        el.className = 'life-icon';
        return el;
      }),
    );
  }

  setStats(lives: number, score: number, multiplier: number, wave: number): void {
    this.lives.setAttribute('aria-label', `${lives} of ${MAX_LIVES} lives left`);
    Array.from(this.lives.children).forEach((el, i) => el.classList.toggle('lost', i >= lives));
    this.score.textContent = String(score);
    this.combo.textContent = `x${multiplier}`;
    this.combo.classList.toggle('hot', multiplier > 1);
    this.wave.textContent = String(wave);
  }

  setMic(status: HudMicStatus): void {
    this.mic.dataset.status = status;
    this.micLabel.textContent = MIC_LABEL[status];
  }

  setHeard(text: string): void {
    this.heard.textContent = text ? `heard: ${text}` : 'heard: …';
  }

  toast(message: string, kind: 'info' | 'bad' | 'good' | 'coach' = 'info', ms = 2200): void {
    this.toastEl.textContent = message;
    this.toastEl.dataset.kind = kind;
    this.toastEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastEl.classList.remove('show'), ms);
  }

  /** What was heard, and how to fix it. */
  coach(note: { heard: string; tip: string }, hit: boolean, ms = 3400): void {
    this.toast('', 'coach', ms);
    const top = document.createElement('small');
    top.textContent = hit ? `Hit! But I heard “${note.heard}”` : `I heard “${note.heard}”`;
    this.toastEl.replaceChildren(top, note.tip);
  }

  clearToast(): void {
    clearTimeout(this.toastTimer);
    this.toastEl.classList.remove('show');
  }
}
