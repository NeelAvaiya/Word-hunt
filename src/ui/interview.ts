// Interview Mission: the alien captain asks, the player answers aloud, and each answer
// gets a short report on speed, filler words and the key points it covered.
import { QUESTIONS, type Question, type Track } from '../data/interview';
import type { Alien } from '../game/entities';
import { drawAlien } from '../game/render';
import { pickQuestions, scoreAnswer, verdict } from '../speech/interview';
import type { Recognizer, RecognizerError, RecognizerResult } from '../speech/recognizer';
import type { Speaker } from '../speech/speaker';
import { joinPieces } from '../speech/talk';
import { $, el } from './dom';

const ANSWER_SECONDS = 60;
const MISSION_LENGTH = 3;

type Step = 'intro' | 'ask' | 'answer' | 'report' | 'done';

export class InterviewMission {
  onFinish: (words: number) => void = () => {};
  private step: Step = 'intro';
  private track: Track = 'general';
  private questions: Question[] = [];
  private index = 0;
  /** Best score so far for each question of this mission. */
  private scores: number[] = [];
  private pieces = new Map<string, string>();
  private startedAt = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  private frame = 0;

  constructor(
    private readonly recognizer: Recognizer,
    private readonly speaker: Speaker,
    private readonly still: boolean,
  ) {
    for (const input of document.querySelectorAll<HTMLInputElement>('input[name="track"]')) {
      input.addEventListener('change', () => (this.track = input.value === 'frontend' ? 'frontend' : 'general'));
    }
    $('#btn-iv-main').addEventListener('click', () => this.next());
    $('#btn-iv-retry').addEventListener('click', () => this.ask());
    $('#btn-iv-hear').addEventListener('click', () => this.speakQuestion());
    $('#btn-iv-hints').addEventListener('click', () => {
      this.showHints($('#iv-hints').hidden !== false);
    });
    $('#btn-iv-hear').hidden = !speaker.supported;
  }

  get isTalking(): boolean {
    return this.step === 'answer';
  }

  open(): void {
    this.stopListening();
    this.speaker.cancel();
    this.show('intro');
    this.setCaptain('Welcome, candidate. I ask three questions. Answer each one aloud, in full sentences.');
    this.animate();
  }

  /** Leave the screen. */
  close(): void {
    this.stopListening();
    this.step = 'intro';
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  /** The tab was hidden: drop the current take, keep the question. */
  interrupt(): void {
    if (this.isTalking) this.ask(false);
  }

  result(r: RecognizerResult): void {
    if (!this.isTalking) return;
    this.pieces.set(r.key, r.alternatives[0]);
    $('#iv-text').textContent = this.text();
  }

  status(status: string): void {
    $('#iv-mic').dataset.status = status;
  }

  error(e: RecognizerError, message: string): void {
    if (!e.fatal || !this.isTalking) return;
    this.ask(false);
    $('#iv-error').textContent = message;
    $('#iv-error').hidden = false;
  }

  private text(): string {
    return joinPieces([...this.pieces.values()]);
  }

  private next(): void {
    if (this.step === 'intro' || this.step === 'done') this.begin();
    else if (this.step === 'ask') this.answer();
    else if (this.step === 'answer') this.finishAnswer();
    else if (this.index + 1 < this.questions.length) {
      this.index += 1;
      this.ask();
    } else this.finishMission();
  }

  private begin(): void {
    this.questions = pickQuestions(QUESTIONS[this.track], MISSION_LENGTH);
    this.index = 0;
    this.scores = this.questions.map(() => 0);
    this.ask();
  }

  private ask(aloud = true): void {
    this.stopListening();
    const q = this.questions[this.index];
    this.show('ask');
    this.setCaptain(q.ask);
    $('#iv-hints').replaceChildren(...q.points.map((pt) => el('li', {}, [el('b', { text: pt.label }), ` ${pt.example}`])));
    this.showHints(false);
    if (aloud) this.speakQuestion();
  }

  private showHints(on: boolean): void {
    $('#iv-hints').hidden = !on;
    $('#btn-iv-hints').textContent = on ? 'Hide hints' : 'Show hints';
    $('#btn-iv-hints').setAttribute('aria-expanded', String(on));
  }

  private speakQuestion(): void {
    this.speaker.speak(this.questions[this.index].ask);
  }

  private answer(): void {
    // The captain stops talking first, so his voice never ends up in the answer.
    this.speaker.cancel();
    this.pieces.clear();
    this.show('answer');
    $('#iv-text').textContent = 'Listening…';
    this.recognizer.resetError();
    this.recognizer.start();
    this.startedAt = performance.now();
    this.timer = setInterval(() => this.tick(), 200);
    this.tick();
  }

  private tick(): void {
    const left = ANSWER_SECONDS - (performance.now() - this.startedAt) / 1000;
    $('#iv-time').textContent = String(Math.max(0, Math.ceil(left)));
    $('#iv-fill').style.width = `${Math.max(0, Math.min(1, left / ANSWER_SECONDS)) * 100}%`;
    if (left <= 0) this.finishAnswer();
  }

  private stopListening(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    this.recognizer.stop();
  }

  private finishAnswer(): void {
    const seconds = Math.min(ANSWER_SECONDS, (performance.now() - this.startedAt) / 1000);
    this.stopListening();
    const text = this.text();
    const r = scoreAnswer(this.questions[this.index], text, seconds);
    this.scores[this.index] = Math.max(this.scores[this.index], r.score);
    this.show('report');
    this.setCaptain(verdict(r));
    $('#iv-score').textContent = String(r.score);
    $('#iv-wpm').textContent = String(r.talk.wordsPerMinute);
    $('#iv-fillers').textContent = r.talk.fillers.map((f) => `${f.word} ×${f.count}`).join(', ') || '0';
    $('#iv-points').replaceChildren(
      ...r.covered.map((pt) => el('li', { className: 'got' }, [el('b', { text: pt.label })])),
      ...r.missed.map((pt) => el('li', { className: 'lost' }, [el('b', { text: pt.label }), el('span', { text: `Try: “${pt.example}”` })])),
    );
    $('#iv-advice').textContent = r.talk.advice.join(' ');
    $('#iv-text').textContent = text;
    $('#iv-text').hidden = text === '';
    $('#btn-iv-main').textContent = this.index + 1 < this.questions.length ? 'Next question' : 'Finish mission';
    this.onFinish(r.talk.words);
  }

  private finishMission(): void {
    const total = Math.round(this.scores.reduce((a, b) => a + b, 0) / this.scores.length);
    this.show('done');
    this.setCaptain(
      total >= 70 ? 'Mission complete. You are hired!' : total >= 40 ? 'Mission complete. Come back for a second interview.' : 'Mission complete. Practise and return, cadet.',
    );
    $('#iv-total').textContent = String(total);
    $('#iv-summary').replaceChildren(
      ...this.questions.map((q, i) => el('li', {}, [el('span', { text: q.ask }), el('b', { text: String(this.scores[i]) })])),
    );
  }

  private show(step: Step): void {
    this.step = step;
    const on = (id: string, ...steps: Step[]) => ($(id).hidden = !steps.includes(step));
    on('#iv-intro', 'intro');
    on('#iv-progress', 'ask', 'answer', 'report');
    on('#iv-ask', 'ask');
    on('#iv-live', 'answer');
    on('#iv-text', 'answer');
    on('#iv-report', 'report');
    on('#iv-done', 'done');
    on('#btn-iv-retry', 'report');
    $('#iv-error').hidden = true;
    $('#iv-progress').textContent = `Question ${this.index + 1} of ${this.questions.length}`;
    $('#btn-iv-main').textContent = { intro: 'Start mission', ask: 'Start answer', answer: 'Finish answer', report: 'Next question', done: 'New mission' }[step];
  }

  private setCaptain(line: string): void {
    $('#iv-line').textContent = line;
  }

  private animate(): void {
    cancelAnimationFrame(this.frame);
    const canvas = $<HTMLCanvasElement>('#iv-captain');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = 104;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = canvas.height = size * dpr;
    const draw = (now: number): void => {
      const t = this.still ? 0 : now / 1000;
      const talking = this.speaker.isMuting();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      const x = size / 2;
      const y = size * 0.58 + Math.sin(t * 1.6) * 2;
      const r = 30 * (talking && !this.still ? 1 + Math.sin(t * 18) * 0.03 : 1);
      if (talking || this.isTalking) {
        // Sound waves: amber while the captain speaks, green while he listens.
        ctx.strokeStyle = talking ? '#ffb648' : '#5cf2c8';
        ctx.lineWidth = 2;
        for (let i = 0; i < 2; i++) {
          const k = this.still ? 0.5 : (t * 1.2 + i / 2) % 1;
          ctx.globalAlpha = 1 - k;
          for (const side of [0, Math.PI]) {
            ctx.beginPath();
            ctx.arc(x, y, r * (1.25 + k * 0.45), side - 0.5, side + 0.5);
            ctx.stroke();
          }
        }
        ctx.globalAlpha = 1;
      }
      drawAlien(ctx, { variant: 2, gold: false, phase: t } as Alien, x, y, r, 0, this.still);
      drawCap(ctx, x, y - r * 0.6, r);
      this.frame = requestAnimationFrame(draw);
    };
    this.frame = requestAnimationFrame(draw);
  }
}

function drawCap(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(-r * 0.55, 0);
  ctx.quadraticCurveTo(-r * 0.95, -r * 0.5, -r * 0.5, -r * 0.62);
  ctx.quadraticCurveTo(0, -r * 0.85, r * 0.5, -r * 0.62);
  ctx.quadraticCurveTo(r * 0.95, -r * 0.5, r * 0.55, 0);
  ctx.closePath();
  ctx.fillStyle = '#e9f3f8';
  ctx.fill();
  ctx.fillStyle = '#1c3a52';
  ctx.fillRect(-r * 0.57, -r * 0.2, r * 1.14, r * 0.22);
  ctx.beginPath();
  ctx.ellipse(0, r * 0.04, r * 0.62, r * 0.13, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#0c1c2a';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -r * 0.36, r * 0.12, 0, Math.PI * 2);
  ctx.fillStyle = '#ffb648';
  ctx.fill();
  ctx.restore();
}
