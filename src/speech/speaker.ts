// Wrapper around speechSynthesis for playing a word aloud.

/** Echo tail after speech ends. Short, because the mic session is restarted as well. */
const MUTE_TAIL_MS = 150;
/** Safety net: some browsers never fire onend. */
const MAX_UTTERANCE_MS = 4000;
const MS_PER_CHARACTER = 130;

export class Speaker {
  readonly supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  onChange: (speaking: boolean) => void = () => {};

  private speaking = false;
  private mutedUntil = 0;
  private voice: SpeechSynthesisVoice | null = null;
  private safetyTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    if (!this.supported) return;
    const pick = () => {
      const voices = speechSynthesis.getVoices();
      this.voice =
        voices.find((v) => v.lang === 'en-US' && v.localService) ??
        voices.find((v) => v.lang === 'en-US') ??
        voices.find((v) => v.lang.startsWith('en')) ??
        null;
    };
    pick();
    speechSynthesis.addEventListener?.('voiceschanged', pick);
  }

  /** iOS only allows speech after a user gesture; call this from a click handler. */
  unlock(): void {
    if (!this.supported) return;
    try {
      const u = new SpeechSynthesisUtterance('');
      u.volume = 0;
      speechSynthesis.speak(u);
    } catch {
      /* ignore */
    }
  }

  speak(text: string): void {
    if (!this.supported) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    u.rate = 0.85;
    if (this.voice) u.voice = this.voice;
    const done = () => {
      clearTimeout(this.safetyTimer);
      this.mutedUntil = performance.now() + MUTE_TAIL_MS;
      if (this.speaking) {
        this.speaking = false;
        this.onChange(false);
      }
    };
    u.onend = done;
    u.onerror = done;
    // Mark as speaking immediately so the recogniser is muted before audio starts.
    if (!this.speaking) {
      this.speaking = true;
      this.onChange(true);
    }
    clearTimeout(this.safetyTimer);
    this.safetyTimer = setTimeout(done, Math.max(MAX_UTTERANCE_MS, text.length * MS_PER_CHARACTER));
    speechSynthesis.speak(u);
  }

  cancel(): void {
    if (!this.supported) return;
    speechSynthesis.cancel();
    clearTimeout(this.safetyTimer);
    if (this.speaking) {
      this.speaking = false;
      this.mutedUntil = performance.now() + MUTE_TAIL_MS;
      this.onChange(false);
    }
  }

  /** True while speaking or just after, so the game does not hear itself. */
  isMuting(): boolean {
    return this.speaking || performance.now() < this.mutedUntil;
  }
}
