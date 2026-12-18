import type { AudioSettings, SurfaceType } from './types';

export class ProceduralAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private roarGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private globalFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private waterfallGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private settings: AudioSettings;
  private initialized = false;
  private musicTimer = 0;
  private musicStep = 0;
  private birdTimer = 2.5;
  private currentAltitude = 300;
  private bulletTimeActive = false;
  private lastTeeterSound = 0;

  constructor(initial: AudioSettings) {
    this.settings = { ...initial };
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      this.globalFilter = this.ctx.createBiquadFilter();
      this.globalFilter.type = 'lowpass';
      this.globalFilter.frequency.value = 18000;
      this.globalFilter.Q.value = 0.7;

      this.masterGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.roarGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();

      this.sfxGain.connect(this.globalFilter);
      this.roarGain.connect(this.globalFilter);
      this.musicGain.connect(this.globalFilter);
      this.globalFilter.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(3.0);
      this.startAmbience();
      this.applySettings();
      this.initialized = true;
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public updateSettings(next: AudioSettings): void {
    this.settings = { ...next };
    this.applySettings();
  }

  private applySettings(): void {
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.roarGain || !this.musicGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.settings.master, now, 0.04);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfx, now, 0.04);
    this.roarGain.gain.setTargetAtTime(this.settings.roar, now, 0.04);
    this.musicGain.gain.setTargetAtTime(this.settings.music, now, 0.04);
  }

  private createNoiseBuffer(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.05) * 2.2;
    }
    return buffer;
  }

  private startAmbience(): void {
    if (!this.ctx || !this.noiseBuffer || !this.musicGain) return;

    // Gentle rainforest wind loop
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = this.noiseBuffer;
    windSrc.loop = true;

    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 340;
    windFilter.Q.value = 0.85;

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.09;

    windSrc.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.musicGain);
    windSrc.start();

    // Roaring waterfall loop (rises in Chapter V: 110m -> 45m)
    const wfSrc = this.ctx.createBufferSource();
    wfSrc.buffer = this.noiseBuffer;
    wfSrc.loop = true;

    const wfFilter = this.ctx.createBiquadFilter();
    wfFilter.type = 'lowpass';
    wfFilter.frequency.value = 950;

    this.waterfallGain = this.ctx.createGain();
    this.waterfallGain.gain.value = 0.0;

    wfSrc.connect(wfFilter);
    wfFilter.connect(this.waterfallGain);
    this.waterfallGain.connect(this.sfxGain!);
    wfSrc.start();
  }

  public tick(dt: number, altitude: number, isBulletTime: boolean): void {
    if (!this.initialized || !this.ctx || this.ctx.state !== 'running') return;
    this.currentAltitude = altitude;

    // Smooth bullet-time audio low-pass filter sweep
    if (this.bulletTimeActive !== isBulletTime && this.globalFilter) {
      this.bulletTimeActive = isBulletTime;
      const now = this.ctx.currentTime;
      this.globalFilter.frequency.setTargetAtTime(isBulletTime ? 520 : 18000, now, 0.08);
    }

    // Waterfall roar proximity around Chapter V (altitude 45m..110m, peak at 75m)
    if (this.waterfallGain) {
      const dist = Math.abs(altitude - 75);
      const wfLevel = Math.max(0, 1 - dist / 42) * 0.24;
      this.waterfallGain.gain.setTargetAtTime(wfLevel, this.ctx.currentTime, 0.15);
    }

    // Wind is slightly stronger in high canopy
    if (this.windGain) {
      const windLevel = 0.055 + (altitude / 300) * 0.075;
      this.windGain.gain.setTargetAtTime(windLevel, this.ctx.currentTime, 0.2);
    }

    // Melodic generative piano & marimba soundtrack
    this.musicTimer -= dt;
    if (this.musicTimer <= 0) {
      this.playGenerativeNote();
      this.musicTimer = 0.58 + Math.random() * 0.42;
    }

    // Occasional distant rainforest bird call in upper canopy
    if (altitude > 140) {
      this.birdTimer -= dt;
      if (this.birdTimer <= 0) {
        this.playBirdCall();
        this.birdTimer = 5.5 + Math.random() * 7.5;
      }
    }
  }

  private playGenerativeNote(): void {
    if (!this.ctx || !this.musicGain || this.settings.music <= 0.01) return;
    const now = this.ctx.currentTime;

    // Shift harmonic scale by altitude (Lydian sunlit -> Pentatonic -> Deep Dorian)
    const highScale = [261.63, 293.66, 329.63, 369.99, 392.0, 440.0, 493.88, 523.25, 587.33, 659.25];
    const midScale = [220.0, 261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33];
    const deepScale = [174.61, 207.65, 220.0, 261.63, 293.66, 329.63, 392.0, 440.0];

    const scale =
      this.currentAltitude > 200
        ? highScale
        : this.currentAltitude > 90
          ? midScale
          : deepScale;

    const idx = (this.musicStep * 3 + Math.floor(Math.random() * 3)) % scale.length;
    const freq = scale[idx];
    this.musicStep++;

    const isMarimba = this.musicStep % 3 !== 0;

    const osc = this.ctx.createOscillator();
    const harm = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    if (isMarimba) {
      // Warm wooden marimba strike
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      harm.type = 'triangle';
      harm.frequency.setValueAtTime(freq * 4, now);

      const harmGain = this.ctx.createGain();
      harmGain.gain.setValueAtTime(0.14, now);
      harmGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.095, now + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0008, now + 0.72);

      filter.type = 'lowpass';
      filter.frequency.value = 1900;

      osc.connect(filter);
      harm.connect(harmGain);
      harmGain.connect(filter);
      filter.connect(env);
      env.connect(this.musicGain);

      osc.start(now);
      harm.start(now);
      osc.stop(now + 0.78);
      harm.stop(now + 0.14);
    } else {
      // Felt piano chord tone
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq * 0.5, now);
      harm.type = 'sine';
      harm.frequency.setValueAtTime(freq, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, now);
      filter.frequency.exponentialRampToValueAtTime(380, now + 2.4);

      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.085, now + 0.045);
      env.gain.exponentialRampToValueAtTime(0.0008, now + 2.6);

      osc.connect(filter);
      harm.connect(filter);
      filter.connect(env);
      env.connect(this.musicGain);

      osc.start(now);
      harm.start(now);
      osc.stop(now + 2.7);
      harm.stop(now + 2.7);
    }
  }

  private playBirdCall(): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const base = 1800 + Math.random() * 900;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.35, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(base * 0.92, now + 0.24);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.022, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playUiHover(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.028);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.032);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.036);
  }

  public playUiSelect(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    // Heavy stone/metallic console thud
    const sub = this.ctx.createOscillator();
    const click = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(165, now);
    sub.frequency.exponentialRampToValueAtTime(52, now + 0.14);
    click.type = 'triangle';
    click.frequency.setValueAtTime(540, now);
    click.frequency.exponentialRampToValueAtTime(220, now + 0.05);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    sub.connect(gain);
    click.connect(gain);
    gain.connect(this.sfxGain);
    sub.start(now);
    click.start(now);
    sub.stop(now + 0.17);
    click.stop(now + 0.06);
  }

  public playUiBack(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.1);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playSnore(): void {
    if (!this.ctx || !this.roarGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(56, now);
    osc.frequency.linearRampToValueAtTime(44, now + 0.9);

    lfo.frequency.value = 19;
    lfoGain.gain.value = 14;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    filter.type = 'lowpass';
    filter.frequency.value = 210;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.35);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.roarGain);

    osc.start(now);
    lfo.start(now);
    osc.stop(now + 1.1);
    lfo.stop(now + 1.1);
  }

  public playBranchCrack(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // 3 staggered splintering wood snaps + low seismic rumble
    const offsets = [0, 0.18, 0.42];
    offsets.forEach((off, i) => {
      const src = this.ctx!.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx!.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 720 + i * 280;
      bp.Q.value = 2.2;
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.001, now + off);
      g.gain.linearRampToValueAtTime(0.38, now + off + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + off + 0.22);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.sfxGain!);
      src.start(now + off);
      src.stop(now + off + 0.25);
    });

    const rumble = this.ctx.createOscillator();
    const rg = this.ctx.createGain();
    rumble.type = 'sine';
    rumble.frequency.setValueAtTime(75, now);
    rumble.frequency.exponentialRampToValueAtTime(28, now + 0.85);
    rg.gain.setValueAtTime(0.32, now);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    rumble.connect(rg);
    rg.connect(this.sfxGain);
    rumble.start(now);
    rumble.stop(now + 0.95);
  }

  public playFootstep(surface: SurfaceType, stalking: boolean): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const vol = stalking ? 0.085 : 0.18;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';

    if (surface === 'stone' || surface === 'shrine') {
      osc.frequency.setValueAtTime(140 + Math.random() * 35, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.075);
    } else if (surface === 'wet_stone') {
      osc.frequency.setValueAtTime(185 + Math.random() * 40, now);
      osc.frequency.exponentialRampToValueAtTime(65, now + 0.08);
      // Splash burst
      const splash = this.ctx.createBufferSource();
      splash.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1800;
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(vol * 0.7, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      splash.connect(hp);
      hp.connect(sg);
      sg.connect(this.sfxGain);
      splash.start(now);
      splash.stop(now + 0.12);
    } else {
      // Heavy hollow wood / root thud
      osc.frequency.setValueAtTime(112 + Math.random() * 22, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.095);
    }

    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playJump(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(95, now);
    osc.frequency.exponentialRampToValueAtTime(215, now + 0.14);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playLand(impactSpeed: number, surface: SurfaceType): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const power = Math.min(1, Math.max(0.2, impactSpeed / 26));

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(surface === 'wood' ? 92 : 120, now);
    osc.frequency.exponentialRampToValueAtTime(30, now + 0.18);
    g.gain.setValueAtTime(0.32 * power, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playTeeterCreak(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastTeeterSound < 0.28) return;
    this.lastTeeterSound = now;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.linearRampToValueAtTime(145, now + 0.16);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 540;
    bp.Q.value = 3.5;

    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    osc.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playRoar(pitchScale = 1.0): void {
    if (!this.ctx || !this.roarGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Multi-oscillator apex dinosaur bellow + breath noise
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const mod = this.ctx.createOscillator();
    const modGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(138 * pitchScale, now);
    osc1.frequency.exponentialRampToValueAtTime(195 * pitchScale, now + 0.18);
    osc1.frequency.exponentialRampToValueAtTime(76 * pitchScale, now + 1.15);

    osc2.type = 'square';
    osc2.frequency.setValueAtTime(69 * pitchScale, now);
    osc2.frequency.exponentialRampToValueAtTime(92 * pitchScale, now + 0.22);
    osc2.frequency.exponentialRampToValueAtTime(42 * pitchScale, now + 1.2);

    mod.type = 'sine';
    mod.frequency.setValueAtTime(34, now);
    modGain.gain.setValueAtTime(24 * pitchScale, now);
    mod.connect(modGain);
    modGain.connect(osc1.frequency);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520 * pitchScale, now);
    filter.frequency.exponentialRampToValueAtTime(240 * pitchScale, now + 1.15);
    filter.Q.value = 1.6;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.36, now + 0.12);
    gain.gain.setValueAtTime(0.32, now + 0.45);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.28);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.roarGain);

    // Guttural breath noise layer
    const breath = this.ctx.createBufferSource();
    breath.buffer = this.noiseBuffer;
    const bFilter = this.ctx.createBiquadFilter();
    bFilter.type = 'bandpass';
    bFilter.frequency.value = 780 * pitchScale;
    const bGain = this.ctx.createGain();
    bGain.gain.setValueAtTime(0.001, now);
    bGain.gain.linearRampToValueAtTime(0.24, now + 0.16);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
    breath.connect(bFilter);
    bFilter.connect(bGain);
    bGain.connect(this.roarGain);

    osc1.start(now);
    osc2.start(now);
    mod.start(now);
    breath.start(now);
    osc1.stop(now + 1.32);
    osc2.stop(now + 1.32);
    mod.stop(now + 1.32);
    breath.stop(now + 1.2);
  }

  public playBulletTime(entering: boolean): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    if (entering) {
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.45);
    } else {
      osc.frequency.setValueAtTime(42, now);
      osc.frequency.exponentialRampToValueAtTime(150, now + 0.28);
    }
    g.gain.setValueAtTime(0.34, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  public playDinoSense(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + i * 0.055);
      g.gain.setValueAtTime(0.001, now + i * 0.055);
      g.gain.linearRampToValueAtTime(0.11, now + i * 0.055 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.055 + 0.65);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(now + i * 0.055);
      osc.stop(now + i * 0.055 + 0.7);
    });
  }

  public playStoneRumble(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 280;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.8);
  }

  public playRagdollHit(intensity: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const v = Math.min(1, Math.max(0.15, intensity));
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.15);
    g.gain.setValueAtTime(0.32 * v, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playCheckpoint(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const chord = [293.66, 440.0, 554.37, 659.25, 880.0];
    chord.forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.07);
      g.gain.setValueAtTime(0.001, now + idx * 0.07);
      g.gain.linearRampToValueAtTime(0.13, now + idx * 0.07 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.07 + 1.35);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(now + idx * 0.07);
      osc.stop(now + idx * 0.07 + 1.4);
    });
  }

  public playVictory(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const fanfare = [261.63, 329.63, 392.0, 523.25, 659.25, 783.99, 1046.5];
    fanfare.forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.11);
      g.gain.setValueAtTime(0.001, now + idx * 0.11);
      g.gain.linearRampToValueAtTime(0.16, now + idx * 0.11 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.11 + 2.2);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 2.3);
    });
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
