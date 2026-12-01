import type { ChapterId, VaultCategory } from '../data/cvVault';

// Procedural Web Audio API sound synthesizer (zero external audio files)
class CubeSoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private lastClickAt = 0;
  private lastThrumAt = 0;
  private lastSignatureAt = 0;

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {
        // Ignore until user gesture unlocks audio
      });
    }
    return this.ctx;
  }

  public unlock() {
    this.ensureContext();
  }

  public setEnabled(next: boolean) {
    this.enabled = next;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  // Category-aware tactile feedback when clicking cubetti or subsections
  public playCubettoClick(category?: VaultCategory | ChapterId) {
    const nowMs = performance.now();
    if (nowMs - this.lastClickAt < 110) return;
    this.lastClickAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    const t = ctx.currentTime;

    if (category === 'credentials' || category === 'certifications') {
      // Crystalline high chime ping
      this.triggerCrystalPartial(ctx, t, 1760, 0.032, 0.22);
      this.triggerCrystalPartial(ctx, t + 0.025, 2637, 0.022, 0.2);
      return;
    }

    if (category === 'experience') {
      // Crisp metallic detent double-click
      this.triggerMetallicClick(ctx, t, 1520, 0.048);
      this.triggerMetallicClick(ctx, t + 0.026, 2180, 0.028);
      return;
    }

    if (category === 'projects' || category === 'cinema') {
      // Digital AI micro-impulse
      this.triggerDigitalPulse(ctx, t, 660, 1180, 0.042, 0.055);
      return;
    }

    if (category === 'research' || category === 'publications') {
      // Holographic airy blip
      this.triggerHoloBlip(ctx, t, 880, 0.038, 0.16);
      return;
    }

    // Default main-cube futuristic synthetic detent
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1180, t);
    osc.frequency.exponentialRampToValueAtTime(220, t + 0.038);

    oscGain.gain.setValueAtTime(0.001, t);
    oscGain.gain.linearRampToValueAtTime(0.052, t + 0.003);
    oscGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.055);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.06);

    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = 'sine';
    bodyOsc.frequency.setValueAtTime(165, t);
    bodyOsc.frequency.exponentialRampToValueAtTime(74, t + 0.065);

    bodyGain.gain.setValueAtTime(0.001, t);
    bodyGain.gain.linearRampToValueAtTime(0.042, t + 0.004);
    bodyGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.075);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(ctx.destination);
    bodyOsc.start(t);
    bodyOsc.stop(t + 0.08);
  }

  // Contextual sonic signature when entering each 3D room / portfolio category
  public playChapterSignature(chapterId: ChapterId) {
    const nowMs = performance.now();
    if (nowMs - this.lastSignatureAt < 240) return;
    this.lastSignatureAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    const t = ctx.currentTime;

    switch (chapterId) {
      case 'certifications': {
        // Crystalline harmonic arpeggio (ice/quartz bell shimmer)
        this.triggerCrystalPartial(ctx, t, 1046.5, 0.036, 0.45);
        this.triggerCrystalPartial(ctx, t + 0.055, 1567.98, 0.03, 0.42);
        this.triggerCrystalPartial(ctx, t + 0.11, 2093.0, 0.025, 0.48);
        this.triggerCrystalPartial(ctx, t + 0.15, 3135.96, 0.012, 0.38);
        break;
      }

      case 'experience': {
        // Precision metallic mechanical relay sequence
        this.triggerMetallicClick(ctx, t, 1340, 0.055);
        this.triggerMetallicClick(ctx, t + 0.045, 1890, 0.04);
        this.triggerMetallicClick(ctx, t + 0.095, 2420, 0.03);
        break;
      }

      case 'projects':
      case 'cinema': {
        // Digital AI telemetry pulses
        this.triggerDigitalPulse(ctx, t, 520, 980, 0.042, 0.065);
        this.triggerDigitalPulse(ctx, t + 0.07, 780, 1460, 0.036, 0.065);
        this.triggerDigitalPulse(ctx, t + 0.14, 1040, 1760, 0.03, 0.09);
        break;
      }

      case 'publications': {
        // Holographic shimmer chord with sweeping resonant bandpass filter
        this.triggerHoloChord(ctx, t);
        break;
      }

      default: {
        // Main cube / core chambers: warm futuristic synthetic fifth swell
        this.triggerFuturisticSynth(ctx, t, chapterId === 'home');
        break;
      }
    }
  }

  private triggerCrystalPartial(
    ctx: AudioContext,
    startTime: number,
    freq: number,
    peak: number,
    duration: number
  ) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.003, startTime + duration);

    gain.gain.setValueAtTime(0.0005, startTime);
    gain.gain.linearRampToValueAtTime(peak, startTime + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0004, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private triggerMetallicClick(
    ctx: AudioContext,
    startTime: number,
    centerFreq: number,
    peak: number
  ) {
    const osc = ctx.createOscillator();
    const ring = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'square';
    osc.frequency.setValueAtTime(centerFreq, startTime);
    osc.frequency.exponentialRampToValueAtTime(centerFreq * 0.42, startTime + 0.04);

    ring.type = 'triangle';
    ring.frequency.setValueAtTime(centerFreq * 1.414, startTime);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(centerFreq * 1.2, startTime);
    filter.Q.value = 6.5;

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(peak, startTime + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0006, startTime + 0.065);

    osc.connect(filter);
    ring.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(startTime);
    ring.start(startTime);
    osc.stop(startTime + 0.075);
    ring.stop(startTime + 0.075);
  }

  private triggerDigitalPulse(
    ctx: AudioContext,
    startTime: number,
    freqStart: number,
    freqEnd: number,
    peak: number,
    duration: number
  ) {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freqStart, startTime);
    osc.frequency.exponentialRampToValueAtTime(freqEnd, startTime + duration * 0.75);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freqEnd * 1.15, startTime);
    filter.Q.value = 3.5;

    gain.gain.setValueAtTime(0.0008, startTime);
    gain.gain.linearRampToValueAtTime(peak, startTime + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0006, startTime + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.015);
  }

  private triggerHoloBlip(
    ctx: AudioContext,
    startTime: number,
    freq: number,
    peak: number,
    duration: number
  ) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.25, startTime + duration);

    gain.gain.setValueAtTime(0.0005, startTime);
    gain.gain.linearRampToValueAtTime(peak, startTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0004, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private triggerHoloChord(ctx: AudioContext, startTime: number) {
    const freqs = [392.0, 587.33, 739.99, 1174.66];
    const filter = ctx.createBiquadFilter();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const masterGain = ctx.createGain();

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(640, startTime);
    filter.frequency.exponentialRampToValueAtTime(1680, startTime + 0.36);
    filter.Q.value = 2.4;

    lfo.type = 'sine';
    lfo.frequency.value = 7.5;
    lfoGain.gain.value = 220;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    masterGain.gain.setValueAtTime(0.0006, startTime);
    masterGain.gain.linearRampToValueAtTime(0.048, startTime + 0.06);
    masterGain.gain.exponentialRampToValueAtTime(0.0005, startTime + 0.56);

    filter.connect(masterGain);
    masterGain.connect(ctx.destination);

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, startTime);
      osc.detune.value = (idx - 1.5) * 6;
      osc.connect(filter);
      osc.start(startTime);
      osc.stop(startTime + 0.58);
    });

    lfo.start(startTime);
    lfo.stop(startTime + 0.58);
  }

  private triggerFuturisticSynth(ctx: AudioContext, startTime: number, isHome: boolean) {
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    oscA.type = 'triangle';
    oscB.type = 'sine';

    const root = isHome ? 146.83 : 196.0;
    oscA.frequency.setValueAtTime(root, startTime);
    oscA.frequency.exponentialRampToValueAtTime(root * 1.12, startTime + 0.28);

    oscB.frequency.setValueAtTime(root * 1.5, startTime);
    oscB.frequency.exponentialRampToValueAtTime(root * 2.0, startTime + 0.32);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(280, startTime);
    filter.frequency.exponentialRampToValueAtTime(1120, startTime + 0.16);
    filter.frequency.exponentialRampToValueAtTime(420, startTime + 0.38);
    filter.Q.value = 2.6;

    gain.gain.setValueAtTime(0.0006, startTime);
    gain.gain.linearRampToValueAtTime(0.045, startTime + 0.045);
    gain.gain.exponentialRampToValueAtTime(0.0005, startTime + 0.4);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    oscA.start(startTime);
    oscB.start(startTime);
    oscA.stop(startTime + 0.42);
    oscB.stop(startTime + 0.42);
  }

  // Deep mystical sub-bass thrum & harmonic swell during cube explosion/reassembly
  public playExplosionThrum(isExploding: boolean) {
    const nowMs = performance.now();
    if (nowMs - this.lastThrumAt < 450) return;
    this.lastThrumAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    const t = ctx.currentTime;

    const subOsc = ctx.createOscillator();
    const shimmerOsc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const masterGain = ctx.createGain();

    filter.type = 'lowpass';
    filter.Q.value = 3.2;

    if (isExploding) {
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(52, t);
      subOsc.frequency.exponentialRampToValueAtTime(108, t + 0.22);
      subOsc.frequency.exponentialRampToValueAtTime(46, t + 0.65);

      shimmerOsc.type = 'triangle';
      shimmerOsc.frequency.setValueAtTime(196, t);
      shimmerOsc.frequency.exponentialRampToValueAtTime(392, t + 0.45);

      filter.frequency.setValueAtTime(180, t);
      filter.frequency.exponentialRampToValueAtTime(780, t + 0.24);
      filter.frequency.exponentialRampToValueAtTime(220, t + 0.7);
    } else {
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(98, t);
      subOsc.frequency.exponentialRampToValueAtTime(48, t + 0.5);

      shimmerOsc.type = 'triangle';
      shimmerOsc.frequency.setValueAtTime(330, t);
      shimmerOsc.frequency.exponentialRampToValueAtTime(140, t + 0.48);

      filter.frequency.setValueAtTime(620, t);
      filter.frequency.exponentialRampToValueAtTime(150, t + 0.55);
    }

    masterGain.gain.setValueAtTime(0.0008, t);
    masterGain.gain.linearRampToValueAtTime(0.075, t + 0.08);
    masterGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.72);

    const shimmerGain = ctx.createGain();
    shimmerGain.gain.value = 0.28;

    subOsc.connect(filter);
    shimmerOsc.connect(shimmerGain);
    shimmerGain.connect(filter);
    filter.connect(masterGain);
    masterGain.connect(ctx.destination);

    subOsc.start(t);
    shimmerOsc.start(t);
    subOsc.stop(t + 0.75);
    shimmerOsc.stop(t + 0.75);
  }
}

export const soundEngine = new CubeSoundEngine();
