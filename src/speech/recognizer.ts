// Wrapper around the Web Speech API SpeechRecognition interface.
// Handles auto-restart after the browser's silence timeout, double-start
// guarding, and maps browser error codes to a small set of kinds.

// Minimal typings: SpeechRecognition is not part of TypeScript's DOM lib.
interface SpeechAlternativeLike {
  transcript: string;
  confidence: number;
}
interface SpeechResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechAlternativeLike;
}
interface SpeechResultEventLike {
  readonly resultIndex: number;
  readonly results: { readonly length: number; [index: number]: SpeechResultLike };
}
interface SpeechErrorEventLike {
  readonly error: string;
  readonly message?: string;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((e: SpeechResultEventLike) => void) | null;
  onerror: ((e: SpeechErrorEventLike) => void) | null;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export type MicStatus = 'off' | 'starting' | 'listening' | 'error';

export type RecognizerErrorKind =
  | 'permission-denied'
  | 'no-microphone'
  | 'no-speech'
  | 'network'
  | 'other';

export interface RecognizerError {
  kind: RecognizerErrorKind;
  /** Fatal errors stop recognition; the player must act (e.g. switch to typing). */
  fatal: boolean;
  message: string;
}

export interface RecognizerResult {
  /** Unique per recognition session and result index; stable while a result grows. */
  key: string;
  alternatives: string[];
  isFinal: boolean;
}

const MAX_NETWORK_RETRIES = 3;
/** Every millisecond between sessions is speech the player loses, so restart at once. */
const RESTART_MS = 20;
/** Back off only when sessions keep ending immediately, to avoid a tight loop. */
const SHORT_SESSION_MS = 400;
/** Speech was detected but no text came back for this long: the session is stuck. */
const STALL_MS = 6000;

function getCtor(): SpeechRecognitionCtor | undefined {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export class Recognizer {
  static isSupported(): boolean {
    return getCtor() !== undefined;
  }

  onResult: (r: RecognizerResult) => void = () => {};
  onStatus: (s: MicStatus) => void = () => {};
  onError: (e: RecognizerError) => void = () => {};
  /** The browser started or stopped detecting a voice. */
  onVoice: (speaking: boolean) => void = () => {};

  /** Accent to listen for, e.g. "en-IN". Applied when the next session starts. */
  lang = 'en-US';

  private rec: SpeechRecognitionLike | null = null;
  /** The game wants recognition running. */
  private wanted = false;
  /** Between a successful start() call and onend. */
  private active = false;
  private session = 0;
  private restartTimer: ReturnType<typeof setTimeout> | undefined;
  private stallTimer: ReturnType<typeof setTimeout> | undefined;
  private startedAt = 0;
  private shortSessions = 0;
  private networkFailures = 0;
  private _status: MicStatus = 'off';

  get status(): MicStatus {
    return this._status;
  }

  get isWanted(): boolean {
    return this.wanted;
  }

  start(): void {
    const Ctor = getCtor();
    if (!Ctor) {
      this.setStatus('error');
      this.onError({ kind: 'other', fatal: true, message: 'Speech recognition is not supported in this browser.' });
      return;
    }
    if (!this.rec) this.rec = this.create(Ctor);
    this.wanted = true;
    this.networkFailures = 0;
    this.tryStart();
  }

  stop(): void {
    this.wanted = false;
    clearTimeout(this.restartTimer);
    if (this.rec && this.active) {
      try {
        // abort() discards pending audio, so nothing is matched after a pause.
        this.rec.abort();
      } catch {
        /* already stopped */
      }
    }
    if (this._status !== 'error') this.setStatus('off');
  }

  private create(Ctor: SpeechRecognitionCtor): SpeechRecognitionLike {
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 10;

    rec.onstart = () => {
      this.active = true;
      this.setStatus('listening');
    };

    rec.onspeechstart = () => {
      this.onVoice(true);
      clearTimeout(this.stallTimer);
      this.stallTimer = setTimeout(() => {
        // onend follows the abort and starts a fresh session.
        if (this.active && this.wanted) rec.abort();
      }, STALL_MS);
    };
    rec.onspeechend = () => this.onVoice(false);

    rec.onresult = (e) => {
      clearTimeout(this.stallTimer);
      this.networkFailures = 0;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const result = e.results[i];
        const alternatives: string[] = [];
        for (let a = 0; a < result.length; a++) {
          const t = result[a]?.transcript;
          if (t) alternatives.push(t);
        }
        if (alternatives.length === 0) continue;
        this.onResult({ key: `${this.session}:${i}`, alternatives, isFinal: result.isFinal });
      }
    };

    rec.onerror = (e) => this.handleError(e.error);

    rec.onend = () => {
      this.active = false;
      clearTimeout(this.stallTimer);
      this.onVoice(false);
      this.shortSessions = performance.now() - this.startedAt < SHORT_SESSION_MS ? this.shortSessions + 1 : 0;
      if (this.wanted) {
        // The browser ends recognition after silence; restart while the game wants it.
        const delay =
          this.networkFailures > 0
            ? 1000 * this.networkFailures
            : this.shortSessions > 2
              ? Math.min(2000, 200 * this.shortSessions)
              : RESTART_MS;
        clearTimeout(this.restartTimer);
        this.restartTimer = setTimeout(() => this.tryStart(), delay);
        if (this._status !== 'error') this.setStatus('starting');
      } else if (this._status !== 'error') {
        this.setStatus('off');
      }
    };
    return rec;
  }

  private tryStart(): void {
    if (!this.rec || !this.wanted || this.active) return;
    try {
      this.rec.lang = this.lang;
      this.rec.start();
      this.startedAt = performance.now();
      this.session += 1;
      this.active = true;
      this.setStatus('starting');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'InvalidStateError') {
        // Already started: the double-start guard. Keep the current session.
        this.active = true;
        return;
      }
      this.wanted = false;
      this.setStatus('error');
      this.onError({ kind: 'other', fatal: true, message: `Could not start the microphone (${String(err)}).` });
    }
  }

  private handleError(code: string): void {
    switch (code) {
      case 'not-allowed':
      case 'service-not-allowed':
        this.fail({
          kind: 'permission-denied',
          fatal: true,
          message:
            'Microphone permission was denied. Allow microphone access for this site in your browser settings, or play in typing mode.',
        });
        break;
      case 'audio-capture':
        this.fail({
          kind: 'no-microphone',
          fatal: true,
          message: 'No microphone was found. Connect a microphone, or play in typing mode.',
        });
        break;
      case 'network':
        this.networkFailures += 1;
        if (this.networkFailures >= MAX_NETWORK_RETRIES) {
          this.fail({
            kind: 'network',
            fatal: true,
            message:
              'Network error: this browser sends speech to an online service and it could not be reached. Check your connection, or play in typing mode.',
          });
        } else {
          this.onError({ kind: 'network', fatal: false, message: 'Network error in speech recognition. Retrying…' });
        }
        break;
      case 'no-speech':
        // Not fatal: onend follows and we restart.
        this.onError({ kind: 'no-speech', fatal: false, message: 'No speech detected. Still listening…' });
        break;
      case 'aborted':
        // Caused by our own abort() or by another tab taking the mic; onend handles restart.
        break;
      default:
        this.onError({ kind: 'other', fatal: false, message: `Speech recognition error: ${code}` });
    }
  }

  private fail(e: RecognizerError): void {
    this.wanted = false;
    clearTimeout(this.restartTimer);
    this.setStatus('error');
    this.onError(e);
  }

  /** Clear a previous fatal error so start() can be tried again. */
  resetError(): void {
    if (this._status === 'error') this.setStatus('off');
  }

  private setStatus(s: MicStatus): void {
    if (s === this._status) return;
    this._status = s;
    this.onStatus(s);
  }
}
