/**
 * Pure Web Audio API Generative Cosmic Soundscape & UI Harmonic Synthesizer.
 * Zero external audio assets required; runs cleanly in all modern browsers.
 */
export class CosmicAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private isEnabled = false;
  private droneStarted = false;

  public isActive(): boolean {
    return this.isEnabled;
  }

  public toggle(): boolean {
    if (!this.isEnabled) {
      this.enable();
    } else {
      this.disable();
    }
    return this.isEnabled;
  }

  public enable(): void {
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.0001;
        this.masterGain.connect(this.ctx.destination);
      }

      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }

      if (!this.droneStarted && this.ctx && this.masterGain) {
        this.startAmbientDrone(this.ctx, this.masterGain);
        this.droneStarted = true;
      }

      if (this.ctx && this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(0.22, now, 0.6);
      }
      this.isEnabled = true;
      this.playHarmonicInterval(220, 329.63);
    } catch {
      this.isEnabled = false;
    }
  }

  public disable(): void {
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.35);
    }
    this.isEnabled = false;
  }

  private startAmbientDrone(ctx: AudioContext, destination: GainNode): void {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;
    filter.Q.value = 1.6;
    filter.connect(destination);

    // Slow breathing LFO on cosmic filter cutoff
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = 0.07;
    lfoGain.gain.value = 95;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    // Warm fifth + octave harmonic pad (D2, A2, D3, F#3 subtle)
    const freqs = [73.42, 110.0, 146.83, 185.0];
    const types: OscillatorType[] = ['sine', 'triangle', 'sine', 'sine'];
    const levels = [0.34, 0.20, 0.16, 0.07];

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = types[idx];
      osc.frequency.value = f;
      osc.detune.value = (idx - 1.5) * 3.5;
      g.gain.value = levels[idx];
      osc.connect(g);
      g.connect(filter);
      osc.start();
    });
  }

  public playSelectTone(index: number): void {
    if (!this.isEnabled || !this.ctx || !this.masterGain) return;
    // Lydian celestial scale intervals
    const scale = [293.66, 329.63, 369.99, 415.30, 440.0, 493.88, 554.37];
    const base = scale[index % scale.length];
    this.playHarmonicInterval(base, base * 1.5);
  }

  public playDiscoveryChord(): void {
    if (!this.isEnabled || !this.ctx || !this.masterGain) return;
    const notes = [293.66, 440.0, 554.37, 659.25];
    notes.forEach((freq, i) => {
      window.setTimeout(() => {
        this.playSingleBell(freq, 1.9, 0.12);
      }, i * 95);
    });
  }

  private playHarmonicInterval(f1: number, f2: number): void {
    this.playSingleBell(f1, 1.1, 0.10);
    this.playSingleBell(f2, 1.35, 0.06);
  }

  private playSingleBell(freq: number, duration: number, peak: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(peak, now + 0.035);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(env);
    env.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  }
}
