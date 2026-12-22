// Sound effects generated with the Web Audio API (no sound files).

export class Sfx {
  enabled = true;
  private volume = 0.35;
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  private master: GainNode | null = null;

  /** Must be called from a user gesture so the AudioContext may start. */
  unlock(): void {
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 0.6);
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private ready(): AudioContext | null {
    if (!this.enabled || !this.ctx || !this.master || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  private tone(
    type: OscillatorType,
    from: number,
    to: number,
    duration: number,
    volume: number,
    delay = 0,
  ): void {
    const ctx = this.ready();
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + duration);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  private burst(duration: number, volume: number, cutoff: number): void {
    const ctx = this.ready();
    if (!ctx || !this.master || !this.noise) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, t);
    filter.frequency.exponentialRampToValueAtTime(80, t + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t);
    src.stop(t + duration);
  }

  /** Lower the volume in voice mode so the microphone hears the player, not the game. */
  setQuiet(quiet: boolean): void {
    this.volume = quiet ? 0.2 : 0.35;
    if (this.master) this.master.gain.value = this.volume;
  }

  /** Pitch climbs with the combo multiplier. */
  laser(multiplier = 1): void {
    const k = 1 + (multiplier - 1) * 0.12;
    this.tone('sawtooth', 1500 * k, 240, 0.16, 0.16);
    this.tone('sine', 900 * k, 1800 * k, 0.1, 0.22);
  }

  explosion(): void {
    this.burst(0.5, 0.8, 3200);
    this.tone('sine', 190, 36, 0.4, 0.7);
    [0, 0.05, 0.1].forEach((d, i) => this.tone('triangle', 1300 + i * 420, 900 + i * 300, 0.09, 0.08, d));
  }

  blast(): void {
    this.burst(0.6, 0.7, 5000);
    this.tone('sawtooth', 120, 900, 0.45, 0.2);
    this.tone('sine', 220, 40, 0.6, 0.6);
  }

  hit(): void {
    this.burst(0.6, 1, 1100);
    this.tone('sawtooth', 240, 45, 0.5, 0.4);
    this.tone('sine', 90, 30, 0.6, 0.8);
  }

  wrong(): void {
    this.tone('triangle', 200, 140, 0.18, 0.25);
  }

  wave(): void {
    this.tone('sawtooth', 70, 620, 0.7, 0.1);
    [440, 554, 659, 880].forEach((f, i) => this.tone('square', f, f, 0.14, 0.12, 0.1 + i * 0.09));
  }

  gameOver(): void {
    this.burst(0.6, 1, 700);
    [392, 330, 262, 196].forEach((f, i) => this.tone('triangle', f, f * 0.98, 0.34, 0.3, 0.3 + i * 0.22));
  }

  confirm(): void {
    this.tone('sine', 660, 990, 0.15, 0.25);
  }
}
