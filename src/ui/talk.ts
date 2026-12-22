// Speaking Round: talk about a topic against the clock, then see a short report.
import { TOPICS } from '../data/sentences';
import type { Recognizer, RecognizerError, RecognizerResult } from '../speech/recognizer';
import { analyseTalk, joinPieces } from '../speech/talk';
import { $, el } from './dom';

const TALK_SECONDS = 45;

export class TalkRound {
  onFinish: (words: number) => void = () => {};
  private topic = Math.floor(Math.random() * TOPICS.length);
  private pieces = new Map<string, string>();
  private startedAt = 0;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly recognizer: Recognizer) {
    $('#btn-talk-start').addEventListener('click', () => (this.isTalking ? this.finish() : this.start()));
    $('#btn-talk-new').addEventListener('click', () => {
      this.topic = (this.topic + 1) % TOPICS.length;
      this.open();
    });
  }

  get isTalking(): boolean {
    return this.timer !== undefined;
  }

  open(): void {
    this.cancel();
    $('#talk-topic').textContent = TOPICS[this.topic];
    $('#talk-help').textContent = `Take a few seconds to think, then talk for ${TALK_SECONDS} seconds. Full sentences, no stopping.`;
    for (const id of ['#talk-live', '#talk-text', '#talk-error', '#talk-report']) $(id).hidden = true;
    $('#btn-talk-start').textContent = 'Start talking';
    $('#btn-talk-new').hidden = false;
  }

  /** Stop without a report. */
  cancel(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    this.recognizer.stop();
  }

  result(r: RecognizerResult): void {
    if (!this.isTalking) return;
    this.pieces.set(r.key, r.alternatives[0]);
    $('#talk-text').textContent = joinPieces([...this.pieces.values()]);
  }

  status(status: string): void {
    $('#talk-mic').dataset.status = status;
  }

  error(e: RecognizerError, message: string): void {
    if (!e.fatal) return;
    this.open();
    $('#talk-error').textContent = message;
    $('#talk-error').hidden = false;
  }

  private start(): void {
    this.open();
    this.pieces.clear();
    this.recognizer.resetError();
    this.recognizer.start();
    this.startedAt = performance.now();
    this.timer = setInterval(() => this.tick(), 200);
    $('#talk-live').hidden = false;
    $('#talk-text').hidden = false;
    $('#talk-text').textContent = 'Listening…';
    $('#btn-talk-start').textContent = 'Finish now';
    $('#btn-talk-new').hidden = true;
    this.tick();
  }

  private tick(): void {
    const left = TALK_SECONDS - (performance.now() - this.startedAt) / 1000;
    $('#talk-time').textContent = String(Math.max(0, Math.ceil(left)));
    $('#talk-fill').style.width = `${Math.max(0, Math.min(1, left / TALK_SECONDS)) * 100}%`;
    if (left <= 0) this.finish();
  }

  private finish(): void {
    const seconds = Math.min(TALK_SECONDS, (performance.now() - this.startedAt) / 1000);
    this.cancel();
    const text = joinPieces([...this.pieces.values()]);
    const report = analyseTalk(text, seconds);
    $('#talk-live').hidden = true;
    $('#talk-text').hidden = text === '';
    $('#talk-text').textContent = text;
    $('#talk-wpm').textContent = String(report.wordsPerMinute);
    $('#talk-words').textContent = String(report.words);
    $('#talk-different').textContent = String(report.differentWords);
    $('#talk-fillers').textContent = report.fillers.map((f) => `${f.word} ×${f.count}`).join(', ') || '0';
    $('#talk-advice').replaceChildren(...report.advice.map((a) => el('li', { text: a })));
    $('#talk-report').hidden = false;
    $('#talk-help').textContent = '';
    $('#btn-talk-start').textContent = 'Try again';
    $('#btn-talk-new').hidden = false;
    this.onFinish(report.words);
  }
}
