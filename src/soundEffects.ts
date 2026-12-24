export type FixedSoundEffect =
  | 'keyboard'
  | 'mouse'
  | 'pet'
  | 'dizzy'
  | 'angry'
  | 'grab'
  | 'sleep'
  | 'waking'
  | 'micOn'
  | 'micOff'
  | 'chickCaw'
  | 'crowCaw'
  | 'chickSong'
  | 'crowSong';

/**
 * Synthesizes lightweight, zero-asset fixed sound effects via the Web Audio API.
 * Gracefully no-ops in environments without AudioContext (e.g. Node tests).
 */
export class SoundEffectsSynth {
  private ctx: AudioContext | null = null;
  private output: GainNode | null = null;
  private volume = 1;
  private voiceVolumes = { song: 1, caw: 1 };
  private voiceOutputs: Partial<Record<'song' | 'caw', GainNode>> = {};
  private noiseBuffer: AudioBuffer | null = null;
  private unlockBound = false;
  private deviceWatcherBound = false;
  private rebuildTimer: number | null = null;
  private idleCloseTimer: number | null = null;
  private lastHealthRealMs = 0;
  private lastHealthCtxTime = 0;
  private lastForcedRebuildMs = 0;

  public bindUnlock(): void {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    const unlock = () => {
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume().catch(() => { /* Ignore autoplay restrictions until next gesture. */ });
      }
      if (ctx && ctx.state === 'running') {
        window.removeEventListener('pointerdown', unlock, true);
        window.removeEventListener('keydown', unlock, true);
      }
    };
    window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', unlock, { capture: true, passive: true });
  }

  public play(effect: FixedSoundEffect): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => { /* Audio unlocks on next user gesture. */ });
      return;
    }
    const t = ctx.currentTime;
    switch (effect) {
      case 'keyboard':
        this.playKeyboard(ctx, t);
        break;
      case 'mouse':
        this.playMouse(ctx, t);
        break;
      case 'pet':
        this.playPet(ctx, t);
        break;
      case 'dizzy':
        this.playDizzy(ctx, t);
        break;
      case 'angry':
        this.playAngry(ctx, t);
        break;
      case 'grab':
        this.playGrab(ctx, t);
        break;
      case 'sleep':
        this.playSleep(ctx, t);
        break;
      case 'waking':
        this.playWaking(ctx, t);
        break;
      case 'micOn':
        this.playMicOn(ctx, t);
        break;
      case 'micOff':
        this.playMicOff(ctx, t);
        break;
      case 'chickCaw':
        this.playChickCaw(ctx, t);
        break;
      case 'crowCaw':
        this.playCrowCaw(ctx, t);
        break;
      case 'chickSong':
        this.playChickSong(ctx, t);
        break;
      case 'crowSong':
        this.playCrowSong(ctx, t);
        break;
    }
  }

  public getContext(): AudioContext | null {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => { /* Ignore autoplay restrictions until next gesture. */ });
    }
    return ctx;
  }

  public setVoiceVolume(channel: 'song' | 'caw', value: number): void {
    this.voiceVolumes[channel] = value;
    const node = this.voiceOutputs[channel];
    if (node) node.gain.setTargetAtTime(value, node.context.currentTime, .015);
  }

  public getVoiceOutput(channel: 'song' | 'caw') {
    return this.voiceOutputs[channel];
  }

  public touchActivity(): void {
    if (typeof window === 'undefined') return;
    if (this.idleCloseTimer !== null) window.clearTimeout(this.idleCloseTimer);
    this.idleCloseTimer = window.setTimeout(() => {
      this.idleCloseTimer = null;
      this.teardown();
    }, 30_000);
  }

  public teardown(): void {
    if (this.idleCloseTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.idleCloseTimer);
      this.idleCloseTimer = null;
    }
    const ctx = this.ctx;
    this.ctx = null;
    this.output = null;
    this.voiceOutputs = {};
    this.noiseBuffer = null;
    this.lastHealthRealMs = 0;
    this.lastHealthCtxTime = 0;
    if (ctx) {
      try {
        ctx.onstatechange = null;
        void ctx.close().catch(() => {});
      } catch {
        // Ignore already closed context.
      }
    }
  }

  private scheduleRebuild(): void {
    if (typeof window === 'undefined') return;
    if (this.rebuildTimer !== null) return;
    this.rebuildTimer = window.setTimeout(() => {
      this.rebuildTimer = null;
      this.teardown();
    }, 280);
  }

  private attachDeviceWatcher(): void {
    if (this.deviceWatcherBound || typeof navigator === 'undefined') return;
    try {
      const media = navigator.mediaDevices;
      if (media && typeof media.addEventListener === 'function') {
        media.addEventListener('devicechange', () => this.scheduleRebuild());
        this.deviceWatcherBound = true;
      }
    } catch {
      // Restricted WebView environments may deny navigator.mediaDevices.
    }
  }

  private checkContextHealth(ctx: AudioContext): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const state = ctx.state as string;
    if (state === 'closed' || state === 'interrupted') {
      if (now - this.lastForcedRebuildMs >= 1500) {
        this.lastForcedRebuildMs = now;
        this.teardown();
      }
      return;
    }
    const ctxTime = ctx.currentTime;
    if (!Number.isFinite(ctxTime)) {
      if (now - this.lastForcedRebuildMs >= 1500) {
        this.lastForcedRebuildMs = now;
        this.teardown();
      }
      return;
    }
    if (this.lastHealthRealMs === 0) {
      this.lastHealthRealMs = now;
      this.lastHealthCtxTime = ctxTime;
      return;
    }
    const realDelta = now - this.lastHealthRealMs;
    const ctxDelta = ctxTime - this.lastHealthCtxTime;
    if (realDelta >= 700) {
      if (ctxDelta < 0.005 && now - this.lastForcedRebuildMs >= 2000) {
        this.lastForcedRebuildMs = now;
        this.teardown();
        return;
      }
      this.lastHealthRealMs = now;
      this.lastHealthCtxTime = ctxTime;
    }
  }

  public setMasterVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.ctx && this.output) {
      this.output.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.015);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      this.checkContextHealth(this.ctx);
    }
    if (this.ctx) {
      this.touchActivity();
      return this.ctx;
    }
    if (typeof window === 'undefined') return null;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      const ctx = new Ctor();
      const output = ctx.createGain();
      output.gain.value = this.volume;
      output.connect(ctx.destination);
      for (const channel of ['song', 'caw'] as const) {
        const node = ctx.createGain();
        node.gain.value = this.voiceVolumes[channel];
        node.connect(output);
        this.voiceOutputs[channel] = node;
      }
      ctx.onstatechange = () => {
        if (this.ctx !== ctx) return;
        const state = ctx.state as string;
        if (state === 'closed' || state === 'interrupted') {
          this.scheduleRebuild();
        }
      };
      this.attachDeviceWatcher();
      this.ctx = ctx;
      this.output = output;
      this.touchActivity();
      return ctx;
    } catch {
      return null;
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 0.8);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Soften white noise slightly toward pink-like warmth for natural rustling/feather textures
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.96300 * b1 + white * 0.2965164;
      b2 = 0.57000 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.22;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private playTone(
    ctx: AudioContext,
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    startTime: number,
    duration: number,
    peakGain: number,
    attack = 0.008,
    destination = this.output!
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqStart), startTime);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startTime + duration);
    }
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(attack, duration * 0.4));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(gain);
    gain.connect(destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  private playNoiseBurst(
    ctx: AudioContext,
    startTime: number,
    duration: number,
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    peakGain: number
  ): void {
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, startTime);
    filter.Q.setValueAtTime(q, startTime);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peakGain, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.output!);
    src.start(startTime);
    src.stop(startTime + duration + 0.01);
  }

  private playKeyboard(ctx: AudioContext, t: number): void {
    const jitter = 0.94 + Math.random() * 0.12;
    this.playNoiseBurst(ctx, t, 0.022, 'bandpass', 2400 * jitter, 2.2, 0.09);
    this.playTone(ctx, 'triangle', 230 * jitter, 85 * jitter, t, 0.032, 0.14, 0.003);
  }

  private playMouse(ctx: AudioContext, t: number): void {
    const jitter = 0.95 + Math.random() * 0.1;
    this.playNoiseBurst(ctx, t, 0.014, 'bandpass', 3600 * jitter, 3.0, 0.095);
    this.playTone(ctx, 'sine', 540 * jitter, 180 * jitter, t, 0.022, 0.1, 0.002);
  }

  private playPet(ctx: AudioContext, t: number): void {
    // Gentle, warm happy coo (clean pure sine, soft envelope)
    const jitter = 0.96 + Math.random() * 0.08;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(440 * jitter, t);
    osc.frequency.exponentialRampToValueAtTime(587 * jitter, t + 0.14);
    osc.frequency.exponentialRampToValueAtTime(523 * jitter, t + 0.34);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.065, t + 0.045);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);

    osc.connect(gain);
    gain.connect(this.output!);
    osc.start(t);
    osc.stop(t + 0.38);
  }


  private playDizzy(ctx: AudioContext, t: number): void {
    // Pure cartoon spiral dizzy warble (no marimba chimes)
    const duration = 0.85;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const masterGain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, t);
    osc.frequency.exponentialRampToValueAtTime(320, t + duration);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(9.0, t);
    lfoGain.gain.setValueAtTime(115, t);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    masterGain.gain.setValueAtTime(0.0001, t);
    masterGain.gain.linearRampToValueAtTime(0.11, t + 0.04);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    osc.connect(masterGain);
    masterGain.connect(this.output!);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + duration + 0.02);
    lfo.stop(t + duration + 0.02);
  }

  private playAngry(ctx: AudioContext, t: number): void {
    // Short grumpy "hmph!" double chirp
    const notes: [number, number, number][] = [
      [0, 320, 175],
      [0.11, 290, 150],
    ];
    for (const [offset, f0, f1] of notes) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f0, t + offset);
      osc.frequency.exponentialRampToValueAtTime(f1, t + offset + 0.09);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(950, t + offset);
      gain.gain.setValueAtTime(0.0001, t + offset);
      gain.gain.linearRampToValueAtTime(0.085, t + offset + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + offset + 0.095);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.output!);
      osc.start(t + offset);
      osc.stop(t + offset + 0.11);
    }
  }

  private playGrab(ctx: AudioContext, t: number): void {
    this.playTone(ctx, 'sine', 270, 510, t, 0.11, 0.085, 0.01);
  }

  private playSleep(ctx: AudioContext, t: number): void {
    this.playTone(ctx, 'sine', 410, 240, t, 0.36, 0.06, 0.05);
  }

  private playWaking(ctx: AudioContext, t: number): void {
    this.playTone(ctx, 'triangle', 310, 480, t, 0.09, 0.07, 0.01);
    this.playTone(ctx, 'triangle', 480, 390, t + 0.09, 0.12, 0.06, 0.01);
  }

  private playMicOn(ctx: AudioContext, t: number): void {
    // 1. Vintage mic stand pop + switch click
    this.playTone(ctx, 'sine', 190, 340, t, 0.09, 0.075, 0.008);
    this.playNoiseBurst(ctx, t + 0.05, 0.018, 'bandpass', 2600, 2.5, 0.08);
    // 2. Classic "tap-tap" mic check on grille
    for (const offset of [0.14, 0.27]) {
      this.playTone(ctx, 'sine', 155, 72, t + offset, 0.065, 0.11, 0.003);
      this.playNoiseBurst(ctx, t + offset, 0.02, 'bandpass', 1650, 2.0, 0.055);
    }
  }

  private playMicOff(ctx: AudioContext, t: number): void {
    // Switch-off click + smooth downward stand retract
    this.playNoiseBurst(ctx, t, 0.016, 'bandpass', 2100, 2.4, 0.07);
    this.playTone(ctx, 'sine', 340, 140, t + 0.02, 0.14, 0.07, 0.006);
  }

  private playChickCaw(ctx: AudioContext, t: number): void {
    // Cute double "peep-peep!" chick chirp
    const jitter = 0.96 + Math.random() * 0.08;
    for (const offset of [0, 0.13]) {
      this.playTone(ctx, 'sine', 1650 * jitter, 2450 * jitter, t + offset, 0.075, 0.085, 0.006, this.voiceOutputs.caw);
      this.playTone(ctx, 'sine', 2450 * jitter, 1950 * jitter, t + offset + 0.045, 0.05, 0.055, 0.004, this.voiceOutputs.caw);
    }
  }

  private playCrowCaw(ctx: AudioContext, t: number): void {
    // Crisp, stylized crow "caw!"
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(340, t + 0.24);
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100, t);
    filter.Q.setValueAtTime(1.8, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.09, t + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.voiceOutputs.caw!);
    osc.start(t);
    osc.stop(t + 0.28);
  }

  private playChickSong(ctx: AudioContext, t: number): void {
    // Cheerful 3.2s little bird melody
    const melody: [number, number, number][] = [
      [0.08, 1046.5, 0.18],
      [0.30, 1174.7, 0.18],
      [0.52, 1318.5, 0.24],
      [0.82, 1568.0, 0.26],
      [1.16, 1318.5, 0.18],
      [1.38, 1174.7, 0.18],
      [1.62, 1046.5, 0.30],
      [2.02, 1318.5, 0.18],
      [2.24, 1568.0, 0.22],
      [2.52, 1760.0, 0.24],
      [2.82, 1568.0, 0.38],
    ];
    for (const [offset, freq, dur] of melody) {
      this.playTone(ctx, 'sine', freq * 0.96, freq, t + offset, dur, 0.068, 0.014, this.voiceOutputs.song);
      this.playTone(ctx, 'sine', freq * 2, freq * 2, t + offset, dur * 0.65, 0.018, 0.01, this.voiceOutputs.song);
    }
  }

  private playCrowSong(ctx: AudioContext, t: number): void {
    // Richer, slightly deeper Mephisto melody (3.2s)
    const melody: [number, number, number][] = [
      [0.08, 440.0, 0.24],
      [0.36, 523.25, 0.22],
      [0.62, 587.33, 0.26],
      [0.94, 659.25, 0.30],
      [1.30, 587.33, 0.22],
      [1.56, 523.25, 0.22],
      [1.84, 493.88, 0.30],
      [2.22, 523.25, 0.22],
      [2.48, 659.25, 0.26],
      [2.80, 587.33, 0.38],
    ];
    for (const [offset, freq, dur] of melody) {
      this.playTone(ctx, 'triangle', freq * 0.97, freq, t + offset, dur, 0.062, 0.016, this.voiceOutputs.song);
      this.playTone(ctx, 'sine', freq * 2, freq * 2, t + offset, dur * 0.6, 0.014, 0.012, this.voiceOutputs.song);
    }
  }
}
