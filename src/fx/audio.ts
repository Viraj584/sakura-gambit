/**
 * Synthesized SFX via WebAudio — no audio files, fully offline.
 * The AudioContext is created lazily on first play (after a user gesture).
 */
export type Sfx =
  | 'move' | 'whoosh' | 'slash' | 'impact' | 'sparkle' | 'check' | 'mate'
  | 'castle' | 'promotion' | 'draw' | 'illegal' | 'rewind' | 'start' | 'foxfire' | 'boom'
  | 'clash' | 'taiko' | 'heartbeat' | 'draw-sword' | 'arrow' | 'thud' | 'kiai';

export class SfxSynth {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  enabled = true;
  volume = 0.7;

  setEnabled(on: boolean, volume?: number): void {
    this.enabled = on;
    if (volume !== undefined) this.volume = Math.max(0, Math.min(1, volume));
    if (this.master) this.master.gain.value = this.volume;
  }

  private ensure(): AudioContext | null {
    if (!this.enabled) return null;
    const Ctor = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
    if (!Ctor) return null;
    if (!this.ctx) {
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp).connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private tone(
    freq: number, dur: number, opts: { type?: OscillatorType; gain?: number; to?: number; at?: number; attack?: number } = {},
  ): void {
    const ctx = this.ctx!;
    const t0 = ctx.currentTime + (opts.at ?? 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, t0 + dur);
    const peak = opts.gain ?? 0.3;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + (opts.attack ?? 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master!);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  private hiss(
    dur: number, opts: { freq?: number; to?: number; q?: number; gain?: number; at?: number; type?: BiquadFilterType } = {},
  ): void {
    const ctx = this.ctx!;
    const t0 = ctx.currentTime + (opts.at ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = opts.type ?? 'bandpass';
    f.Q.value = opts.q ?? 1;
    f.frequency.setValueAtTime(opts.freq ?? 1000, t0);
    if (opts.to) f.frequency.exponentialRampToValueAtTime(opts.to, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(opts.gain ?? 0.3, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.master!);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.05);
  }

  play(s: Sfx): void {
    if (!this.ensure()) return;
    switch (s) {
      case 'move':
        this.tone(210, 0.12, { gain: 0.35, to: 120 });
        this.hiss(0.05, { freq: 2500, q: 2, gain: 0.15 });
        break;
      case 'whoosh':
        this.hiss(0.35, { freq: 400, to: 3000, q: 1.5, gain: 0.25 });
        break;
      case 'slash':
        this.hiss(0.22, { freq: 6000, to: 1500, q: 4, gain: 0.35 });
        this.tone(1800, 0.4, { type: 'triangle', gain: 0.08, at: 0.02 });
        this.tone(2710, 0.3, { type: 'sine', gain: 0.05, at: 0.02 });
        break;
      case 'impact':
        this.tone(140, 0.35, { gain: 0.6, to: 38 });
        this.hiss(0.18, { freq: 800, q: 0.7, gain: 0.4, type: 'lowpass' });
        break;
      case 'boom':
        this.tone(90, 0.8, { gain: 0.7, to: 28 });
        this.hiss(0.6, { freq: 300, q: 0.5, gain: 0.5, type: 'lowpass' });
        break;
      case 'sparkle':
        [2093, 2637, 3136, 4186].forEach((f, i) => this.tone(f, 0.35, { gain: 0.07, at: i * 0.06, type: 'triangle' }));
        break;
      case 'foxfire':
        this.hiss(0.5, { freq: 700, to: 2400, q: 6, gain: 0.2 });
        this.tone(660, 0.5, { type: 'sine', gain: 0.08, to: 990 });
        break;
      case 'check':
        [0, 0.18].forEach((at) => {
          this.tone(880, 0.14, { type: 'square', gain: 0.12, at });
          this.tone(660, 0.14, { type: 'square', gain: 0.1, at: at + 0.09 });
        });
        this.tone(110, 0.4, { gain: 0.4, to: 60 });
        break;
      case 'mate':
        // Temple gong: inharmonic partials with long decay + low boom
        [1, 1.48, 2.09, 2.76, 3.4].forEach((r, i) => this.tone(98 * r, 3.2 - i * 0.4, { gain: 0.22 / (i + 1), attack: 0.01 }));
        this.tone(55, 1.6, { gain: 0.6, to: 30 });
        break;
      case 'castle':
        [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.4, { gain: 0.12, at: i * 0.08, type: 'triangle' }));
        this.tone(130, 0.3, { gain: 0.35, to: 70, at: 0.35 });
        break;
      case 'promotion':
        this.tone(220, 1.1, { type: 'sawtooth', gain: 0.06, to: 880 });
        [523, 659, 784, 1047, 1319].forEach((f) => this.tone(f, 1.4, { gain: 0.06, at: 1.0, type: 'triangle' }));
        this.hiss(1.0, { freq: 500, to: 8000, q: 2, gain: 0.12 });
        break;
      case 'draw':
        [659, 523, 440].forEach((f, i) => this.tone(f, 0.6, { gain: 0.1, at: i * 0.22, type: 'triangle' }));
        break;
      case 'illegal':
        this.tone(110, 0.18, { type: 'square', gain: 0.12 });
        this.tone(104, 0.18, { type: 'square', gain: 0.12 });
        break;
      case 'rewind':
        this.tone(900, 0.5, { type: 'sawtooth', gain: 0.06, to: 120 });
        this.hiss(0.5, { freq: 3000, to: 400, q: 3, gain: 0.12 });
        break;
      case 'clash':
        // Steel on steel: inharmonic metallic partials + bright noise burst
        [2350, 3170, 4420, 5830].forEach((f, i) => this.tone(f * (0.97 + Math.random() * 0.06), 0.5 - i * 0.08, { type: 'triangle', gain: 0.09 / (i + 1) }));
        this.hiss(0.09, { freq: 5000, q: 0.8, gain: 0.45, type: 'highpass' });
        this.tone(180, 0.12, { gain: 0.25, to: 90 });
        break;
      case 'taiko':
        this.tone(78, 0.55, { gain: 0.75, to: 44 });
        this.hiss(0.08, { freq: 400, q: 0.7, gain: 0.35, type: 'lowpass' });
        break;
      case 'heartbeat':
        this.tone(58, 0.22, { gain: 0.7, to: 40 });
        this.tone(52, 0.22, { gain: 0.5, to: 38, at: 0.2 });
        break;
      case 'draw-sword':
        this.hiss(0.4, { freq: 1200, to: 7000, q: 5, gain: 0.18 });
        this.tone(3520, 0.9, { type: 'sine', gain: 0.05, at: 0.3 });
        break;
      case 'arrow':
        this.tone(2400, 0.35, { type: 'sine', gain: 0.05, to: 1500 });
        this.hiss(0.3, { freq: 3000, to: 1800, q: 8, gain: 0.1 });
        break;
      case 'thud':
        this.tone(95, 0.3, { gain: 0.55, to: 45 });
        this.hiss(0.2, { freq: 250, q: 0.6, gain: 0.3, type: 'lowpass' });
        break;
      case 'kiai':
        // Short shouted "Hah!": voiced formant burst
        this.tone(190, 0.18, { type: 'sawtooth', gain: 0.12, to: 140 });
        this.hiss(0.16, { freq: 900, q: 3, gain: 0.18 });
        break;
      case 'start':
        // Taiko war-drum roll
        [0, 0.22, 0.44, 0.58, 0.72].forEach((at, i) => this.tone(i === 4 ? 62 : 84, 0.5, { gain: 0.65, to: 42, at }));
        [784, 1047, 1568].forEach((f, i) => this.tone(f, 1.2, { gain: 0.06, at: 0.7 + i * 0.1, type: 'triangle' }));
        break;
    }
  }

  dispose(): void {
    void this.ctx?.close();
    this.ctx = null;
  }
}
