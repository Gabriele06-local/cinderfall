/**
 * Fully procedural audio for CINDERFALL: a synthwave action loop, combat SFX and spatial cues.
 * No external audio files are downloaded, keeping the initial load tiny.
 */

const CHORDS: number[][] = [
  [50, 53, 57], // Dm
  [46, 50, 53], // Bb
  [53, 57, 60], // F
  [48, 52, 55], // C
];
const BASS_ROOTS = [38, 34, 41, 36];
const BASS_PATTERN: Record<number, number> = { 0: 0, 2: 0, 3: 0, 5: 12, 6: 0, 8: 0, 10: 0, 11: 7, 13: 12, 14: 10 };
const ARP_PATTERN = [0, 1, 2, 1, 0, 2, 1, 2, 0, 1, 2, 1, 2, 0, 1, -1];

function midiToFreq(m: number): number {
  return 440 * Math.pow(2, (m - 69) / 12);
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private padGain!: GainNode;
  private bassGain!: GainNode;
  private drumsGain!: GainNode;
  private arpGain!: GainNode;
  private reverb!: ConvolverNode;
  private noiseBuffer!: AudioBuffer;
  private nextStepTime = 0;
  private step = 0;
  private stepDur = 0.144;
  private muted = false;
  private paused = false;
  private combat = 0;
  private combatTarget = 0;
  private listenerX = 0;
  private listenerZ = 0;
  private listenerYaw = 0;
  private stepFlip = false;
  private unlocked = false;
  private masterVol = 1;
  private musicVol = 1;
  private sfxVol = 1;

  get available(): boolean {
    return typeof window !== 'undefined' && !!(window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
  }

  unlock(): void {
    if (!this.available) return;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctor();
      this.ctx = ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -15;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.004;
      comp.release.value = 0.22;
      comp.connect(ctx.destination);

      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.82;
      this.master.connect(comp);

      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = 0.62;
      this.musicBus.connect(this.master);
      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = 0.9;
      this.sfxBus.connect(this.master);

      // noise buffer
      const len = Math.floor(ctx.sampleRate * 1.2);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;

      // reverb impulse
      const irLen = Math.floor(ctx.sampleRate * 2.4);
      const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < irLen; i++) {
          const t = i / irLen;
          d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 2.8) * (i < 400 ? i / 400 : 1);
        }
      }
      this.reverb = ctx.createConvolver();
      this.reverb.buffer = ir;
      const revGain = ctx.createGain();
      revGain.gain.value = 0.28;
      this.reverb.connect(revGain).connect(this.musicBus);

      // layer gains
      this.padGain = ctx.createGain();
      this.padGain.gain.value = 0.6;
      this.padGain.connect(this.musicBus);
      const padSend = ctx.createGain();
      padSend.gain.value = 0.42;
      this.padGain.connect(padSend).connect(this.reverb);

      this.bassGain = ctx.createGain();
      this.bassGain.gain.value = 0.32;
      this.bassGain.connect(this.musicBus);

      this.drumsGain = ctx.createGain();
      this.drumsGain.gain.value = 0.3;
      this.drumsGain.connect(this.musicBus);
      const drumSend = ctx.createGain();
      drumSend.gain.value = 0.14;
      this.drumsGain.connect(drumSend).connect(this.reverb);

      this.arpGain = ctx.createGain();
      this.arpGain.gain.value = 0.001;
      this.arpGain.connect(this.musicBus);
      const delay = ctx.createDelay(0.8);
      delay.delayTime.value = 0.31;
      const fb = ctx.createGain();
      fb.gain.value = 0.3;
      const damp = ctx.createBiquadFilter();
      damp.type = 'lowpass';
      damp.frequency.value = 2200;
      this.arpGain.connect(delay);
      delay.connect(damp).connect(fb).connect(delay);
      damp.connect(this.reverb);

      this.nextStepTime = ctx.currentTime + 0.12;
      this.step = 0;
      this.unlocked = true;
      window.setInterval(() => this.schedule(), 45);
      this.applyLayerGains(0.05);
      this.applyMaster(0.05);
      void ctx.resume();
    } catch {
      this.ctx = null;
      this.unlocked = false;
    }
  }

  private applyMaster(ramp = 0.2): void {
    if (!this.ctx) return;
    const base = this.paused ? 0.26 : 0.82;
    const target = this.muted ? 0 : base * this.masterVol;
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, ramp);
    this.musicBus.gain.setTargetAtTime(0.62 * this.musicVol, this.ctx.currentTime, ramp);
    this.sfxBus.gain.setTargetAtTime(0.9 * this.sfxVol, this.ctx.currentTime, ramp);
  }

  /** Relative mix volumes (0..1). */
  setVolumes(master: number, music: number, sfx: number): void {
    const c = (v: number) => Math.max(0, Math.min(1, v));
    this.masterVol = c(master);
    this.musicVol = c(music);
    this.sfxVol = c(sfx);
    this.applyMaster(0.05);
  }

  private applyLayerGains(ramp = 0.4): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const c = this.combatTarget;
    this.padGain.gain.setTargetAtTime(0.55 - 0.12 * c, t, ramp);
    this.bassGain.gain.setTargetAtTime(0.32 + 0.42 * c, t, ramp);
    this.drumsGain.gain.setTargetAtTime(0.28 + 0.5 * c, t, ramp);
    this.arpGain.gain.setTargetAtTime(0.001 + 0.55 * Math.max(0, c - 0.15), t, ramp);
  }

  setMuted(m: boolean): void {
    this.muted = m;
    this.applyMaster(0.08);
  }

  setPaused(p: boolean): void {
    this.paused = p;
    this.applyMaster(0.12);
  }

  /** 0 = menu mood, 1 = full combat intensity. */
  setCombat(v: number): void {
    this.combatTarget = Math.max(0, Math.min(1, v));
    this.applyLayerGains(0.45);
  }

  setListener(x: number, z: number, yaw: number): void {
    this.listenerX = x;
    this.listenerZ = z;
    this.listenerYaw = yaw;
  }

  suspend(): void {
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend();
  }

  resume(): void {
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  // ============================================================ music scheduler
  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    if (this.nextStepTime < ctx.currentTime - 0.25) this.nextStepTime = ctx.currentTime + 0.06;
    while (this.nextStepTime < ctx.currentTime + 0.14) {
      this.scheduleStep(this.step, this.nextStepTime);
      this.nextStepTime += this.stepDur;
      this.step = (this.step + 1) % 64;
      this.combat += (this.combatTarget - this.combat) * 0.12;
    }
  }

  private scheduleStep(step: number, t: number): void {
    const ctx = this.ctx!;
    const beat = step % 16;
    const bar = Math.floor(step / 16) % 4;
    const chord = CHORDS[bar];
    const root = BASS_ROOTS[bar];

    // drums
    if (beat === 0 || beat === 4 || beat === 8 || beat === 12 || (beat === 14 && bar % 2 === 1)) {
      this.musicKick(t, beat === 0 ? 1.0 : 0.86);
    }
    if (beat === 4 || beat === 12) this.musicSnare(t, 0.7);
    if (beat === 15 && bar === 3) this.musicSnare(t, 0.38);
    if (beat % 2 === 0) this.musicHat(t, beat % 4 === 2, beat % 4 === 2 ? 0.085 : 0.05);

    // bass
    if (BASS_PATTERN[beat] !== undefined) {
      const f = midiToFreq(root + BASS_PATTERN[beat]);
      this.musicBass(t, f, this.stepDur * (beat === 0 || beat === 8 ? 1.85 : 1.55));
    }

    // pad chord once per bar
    if (beat === 0) {
      this.musicPad(t, chord, this.stepDur * 16, bar);
    }

    // arpeggio in the upper register
    if (this.combatTarget > 0.35) {
      const pat = ARP_PATTERN[beat];
      if (pat >= 0) {
        const notes = [chord[0] + 24, chord[1] + 24, chord[2] + 24, chord[0] + 36];
        const freq = midiToFreq(notes[pat]);
        this.musicArp(t, freq, 1 - (this.step % 4) * 0.08);
      }
    }
    void ctx;
  }

  private musicKick(t: number, vel: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.11);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.72 * vel, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    o.connect(g).connect(this.drumsGain);
    o.start(t);
    o.stop(t + 0.3);
  }

  private musicSnare(t: number, vel: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = 1900;
    hp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.34 * vel, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    src.connect(hp).connect(g).connect(this.drumsGain);
    src.start(t, Math.random() * 0.4, 0.2);
    const o = ctx.createOscillator();
    const og = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(190, t);
    o.frequency.exponentialRampToValueAtTime(110, t + 0.1);
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.24 * vel, t + 0.003);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(og).connect(this.drumsGain);
    o.start(t);
    o.stop(t + 0.14);
  }

  private musicHat(t: number, open: boolean, vel: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7200;
    const g = ctx.createGain();
    const dur = open ? 0.13 : 0.035;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel * 1.5, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(hp).connect(g).connect(this.drumsGain);
    src.start(t, Math.random() * 0.5, dur + 0.02);
  }

  private musicBass(t: number, freq: number, dur: number): void {
    const ctx = this.ctx!;
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'square';
    o1.frequency.value = freq;
    o2.frequency.value = freq * 0.5;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 5.5;
    lp.frequency.setValueAtTime(640, t);
    lp.frequency.exponentialRampToValueAtTime(190, t + Math.min(0.24, dur));
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.34, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.14, t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const g2 = ctx.createGain();
    g2.gain.value = 0.38;
    o1.connect(lp);
    o2.connect(g2).connect(lp);
    lp.connect(g).connect(this.bassGain);
    o1.start(t); o2.start(t);
    o1.stop(t + dur + 0.03); o2.stop(t + dur + 0.03);
  }

  private musicPad(t: number, chord: number[], dur: number, bar: number): void {
    const ctx = this.ctx!;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 1.2;
    lp.frequency.setValueAtTime(520 + bar * 70, t);
    lp.frequency.linearRampToValueAtTime(920 + bar * 80, t + dur * 0.62);
    lp.frequency.linearRampToValueAtTime(560, t + dur + 0.85);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.075, t + 0.55);
    g.gain.setValueAtTime(0.075, t + dur - 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.9);
    lp.connect(g).connect(this.padGain);
    for (let i = 0; i < chord.length; i++) {
      const f = midiToFreq(chord[i]);
      for (const det of [-7, 7]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = f;
        o.detune.value = det + (i - 1) * 2;
        const og = ctx.createGain();
        og.gain.value = i === 0 ? 0.38 : 0.25;
        o.connect(og).connect(lp);
        o.start(t + i * 0.012);
        o.stop(t + dur + 1.0);
      }
    }
  }

  private musicArp(t: number, freq: number, vel: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o.type = 'triangle';
    o2.type = 'sawtooth';
    o.frequency.value = freq;
    o2.frequency.value = freq * 2.005;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3200, t);
    lp.frequency.exponentialRampToValueAtTime(900, t + 0.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.115 * vel, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    const g2 = ctx.createGain();
    g2.gain.value = 0.32;
    o.connect(lp);
    o2.connect(g2).connect(lp);
    lp.connect(g).connect(this.arpGain);
    o.start(t); o2.start(t);
    o.stop(t + 0.3); o2.stop(t + 0.3);
  }

  // ============================================================ sfx helpers
  private pan(x?: number, z?: number): StereoPannerNode | null {
    const ctx = this.ctx;
    if (!ctx || x === undefined || z === undefined) return null;
    const p = ctx.createStereoPanner();
    const dx = x - this.listenerX;
    const dz = z - this.listenerZ;
    const rx = Math.cos(this.listenerYaw);
    const rz = -Math.sin(this.listenerYaw);
    const len = Math.hypot(dx, dz) || 1;
    p.pan.value = Math.max(-0.85, Math.min(0.85, ((dx * rx + dz * rz) / len) * 0.8));
    return p;
  }

  private spatialOut(x?: number, z?: number, maxDist = 60): { out: AudioNode; atten: number } {
    const p = this.pan(x, z);
    if (!p) return { out: this.sfxBus, atten: 1 };
    p.connect(this.sfxBus);
    const dist = x !== undefined && z !== undefined ? Math.hypot(x - this.listenerX, z - this.listenerZ) : 0;
    return { out: p, atten: Math.max(0.25, 1 - dist / maxDist) };
  }

  private tone(
    type: OscillatorType, f0: number, f1: number, t: number, dur: number,
    peak: number, out: AudioNode, filterType?: BiquadFilterType, cutoff?: number, q = 1,
  ): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(20, f0), t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0003, peak), t + Math.min(0.012, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (filterType && cutoff) {
      const fl = ctx.createBiquadFilter();
      fl.type = filterType;
      fl.frequency.value = cutoff;
      fl.Q.value = q;
      o.connect(fl).connect(g).connect(out);
    } else {
      o.connect(g).connect(out);
    }
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  private noise(
    t: number, dur: number, peak: number, out: AudioNode,
    type: BiquadFilterType = 'lowpass', f0 = 1000, f1 = f0, q = 0.8,
  ): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const fl = ctx.createBiquadFilter();
    fl.type = type;
    fl.Q.value = q;
    fl.frequency.setValueAtTime(Math.max(30, f0), t);
    fl.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0003, peak), t + Math.min(0.012, dur * 0.18));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(fl).connect(g).connect(out);
    src.start(t, Math.random() * 0.8, dur + 0.04);
  }

  private now(): number {
    return this.ctx ? this.ctx.currentTime + 0.004 : 0;
  }

  private ready(): boolean {
    return !!this.ctx && this.unlocked;
  }

  // ============================================================ weapon / player sfx
  /** AR-9 Assault Rifle: tight, punchy automatic pulse with a fast transient. */
  shootAssault(): void {
    if (!this.ready()) return;
    const t = this.now();
    const pitch = 0.95 + Math.random() * 0.1;
    this.noise(t, 0.055, 0.1, this.sfxBus, 'highpass', 1400, 2600, 0.7);
    this.tone('sawtooth', 760 * pitch, 135 * pitch, t, 0.085, 0.115, this.sfxBus, 'lowpass', 2400, 2);
    this.tone('square', 230 * pitch, 90, t, 0.06, 0.045, this.sfxBus);
  }

  /** SG-12 Shotgun: wide low boom with rattling pellet crack. */
  shootShotgun(): void {
    if (!this.ready()) return;
    const t = this.now();
    this.tone('sine', 155, 38, t, 0.24, 0.34, this.sfxBus);
    this.tone('sawtooth', 420, 70, t, 0.16, 0.11, this.sfxBus, 'lowpass', 1200, 1);
    this.noise(t, 0.28, 0.32, this.sfxBus, 'lowpass', 1700, 130, 0.7);
    this.noise(t, 0.06, 0.12, this.sfxBus, 'highpass', 2800, 4200, 0.7);
  }

  /** SR-7 Sniper Rifle: supersonic crack, sub-bass thump and delayed bolt cycle. */
  shootSniper(): void {
    if (!this.ready()) return;
    const t = this.now();
    this.noise(t, 0.07, 0.34, this.sfxBus, 'highpass', 2000, 5600, 0.7);
    this.tone('sawtooth', 1150, 110, t, 0.12, 0.24, this.sfxBus, 'lowpass', 3600, 1.6);
    this.tone('sine', 175, 34, t, 0.38, 0.52, this.sfxBus);
    this.noise(t, 0.65, 0.3, this.sfxBus, 'lowpass', 2600, 130, 0.8);
    this.noise(t + 0.03, 0.38, 0.11, this.sfxBus, 'bandpass', 760, 280, 1.1);
    // Bolt-action mechanical cycle.
    this.noise(t + 0.36, 0.05, 0.1, this.sfxBus, 'bandpass', 1900, 1100, 5);
    this.tone('square', 240, 310, t + 0.38, 0.055, 0.045, this.sfxBus, 'lowpass', 1500, 1);
    this.noise(t + 0.56, 0.06, 0.12, this.sfxBus, 'bandpass', 1400, 2600, 4);
    this.tone('triangle', 420, 620, t + 0.57, 0.07, 0.05, this.sfxBus);
    this.noise(t + 0.74, 0.045, 0.09, this.sfxBus, 'bandpass', 2400, 1500, 5);
  }

  empty(): void {
    if (!this.ready()) return;
    const t = this.now();
    this.noise(t, 0.035, 0.09, this.sfxBus, 'bandpass', 2100, 1600, 5);
    this.tone('square', 160, 120, t, 0.04, 0.035, this.sfxBus);
  }

  /** Magazine reload with distinct mechanical timing for assault rifle and sniper rifle. */
  reload(kind: 'assault' | 'sniper' = 'assault', duration = 1.05): void {
    if (!this.ready()) return;
    const t = this.now();
    if (kind === 'sniper') {
      const s = duration / 1.6;
      this.noise(t, 0.05, 0.1, this.sfxBus, 'bandpass', 1700, 900, 4);
      this.tone('square', 190, 260, t + 0.02, 0.06, 0.04, this.sfxBus);
      this.noise(t + 0.2 * s, 0.06, 0.11, this.sfxBus, 'bandpass', 2100, 1200, 5);
      this.tone('sine', 250, 180, t + 0.42 * s, 0.16, 0.05, this.sfxBus);
      this.noise(t + 0.84 * s, 0.075, 0.13, this.sfxBus, 'bandpass', 2600, 1400, 5);
      this.tone('square', 230, 340, t + 0.88 * s, 0.06, 0.05, this.sfxBus);
      this.noise(t + 1.2 * s, 0.05, 0.11, this.sfxBus, 'bandpass', 1900, 1100, 5);
      this.tone('square', 250, 310, t + 1.24 * s, 0.055, 0.045, this.sfxBus, 'lowpass', 1600, 1);
      this.tone('triangle', 420, 780, t + 1.38 * s, 0.15, 0.065, this.sfxBus);
      return;
    }
    const s = duration / 1.05;
    this.noise(t, 0.05, 0.1, this.sfxBus, 'bandpass', 1700, 900, 4);
    this.tone('square', 190, 260, t + 0.02, 0.06, 0.04, this.sfxBus);
    this.tone('sine', 300, 620, t + 0.3 * s, 0.32 * s, 0.055, this.sfxBus);
    this.noise(t + 0.52 * s, 0.07, 0.12, this.sfxBus, 'bandpass', 2600, 1500, 5);
    this.tone('square', 240, 330, t + 0.56 * s, 0.05, 0.045, this.sfxBus);
    this.tone('triangle', 520, 880, t + 0.86 * s, 0.16 * s, 0.07, this.sfxBus);
    this.noise(t + 0.96 * s, 0.05, 0.09, this.sfxBus, 'bandpass', 2800, 3600, 4);
  }

  switchWeapon(): void {
    if (!this.ready()) return;
    const t = this.now();
    this.noise(t, 0.06, 0.07, this.sfxBus, 'bandpass', 1400, 800, 3);
    this.tone('square', 230, 310, t + 0.04, 0.07, 0.04, this.sfxBus, 'lowpass', 1600, 1);
  }

  hit(crit: boolean): void {
    if (!this.ready()) return;
    const t = this.now();
    this.tone('sine', crit ? 1650 : 1180, crit ? 1850 : 1320, t, 0.045, crit ? 0.11 : 0.075, this.sfxBus);
    if (crit) {
      this.tone('triangle', 2400, 2700, t + 0.015, 0.055, 0.065, this.sfxBus);
      this.noise(t, 0.035, 0.05, this.sfxBus, 'highpass', 4200, 5000, 0.7);
    }
  }

  kill(combo: number): void {
    if (!this.ready()) return;
    const t = this.now();
    const base = 520 + Math.min(8, combo) * 36;
    this.tone('triangle', base, base * 1.01, t, 0.09, 0.085, this.sfxBus);
    this.tone('sine', base * 1.5, base * 1.52, t + 0.055, 0.15, 0.075, this.sfxBus);
  }

  heal(): void {
    if (!this.ready()) return;
    const t = this.now();
    this.tone('sine', 620, 660, t, 0.11, 0.09, this.sfxBus);
    this.tone('sine', 860, 940, t + 0.08, 0.13, 0.085, this.sfxBus);
    this.tone('sine', 1240, 1320, t + 0.16, 0.18, 0.06, this.sfxBus);
  }

  hurt(): void {
    if (!this.ready()) return;
    const t = this.now();
    this.tone('sawtooth', 170, 62, t, 0.22, 0.25, this.sfxBus, 'lowpass', 700, 2);
    this.noise(t, 0.2, 0.18, this.sfxBus, 'lowpass', 900, 180, 1);
    this.tone('sine', 80, 45, t, 0.25, 0.22, this.sfxBus);
  }

  heartbeat(): void {
    if (!this.ready()) return;
    const t = this.now();
    this.tone('sine', 58, 42, t, 0.14, 0.16, this.sfxBus);
    this.tone('sine', 52, 38, t + 0.17, 0.12, 0.11, this.sfxBus);
  }

  dash(): void {
    if (!this.ready()) return;
    const t = this.now();
    this.noise(t, 0.22, 0.22, this.sfxBus, 'bandpass', 420, 2600, 1.3);
    this.tone('sine', 240, 620, t, 0.16, 0.07, this.sfxBus);
  }

  jump(): void {
    if (!this.ready()) return;
    const t = this.now();
    this.tone('sine', 280, 440, t, 0.09, 0.055, this.sfxBus);
    this.noise(t, 0.05, 0.035, this.sfxBus, 'highpass', 1600, 2400, 0.7);
  }

  land(strength: number): void {
    if (!this.ready()) return;
    const t = this.now();
    this.noise(t, 0.09, 0.11 * (0.5 + strength * 0.5), this.sfxBus, 'lowpass', 420, 140, 1);
    this.tone('sine', 95, 52, t, 0.1, 0.12 * strength + 0.03, this.sfxBus);
  }

  footstep(): void {
    if (!this.ready()) return;
    this.stepFlip = !this.stepFlip;
    const t = this.now();
    const f = this.stepFlip ? 190 : 165;
    this.noise(t, 0.055, 0.042, this.sfxBus, 'lowpass', f, f * 0.55, 1.2);
    this.tone('sine', f * 0.55, f * 0.4, t, 0.06, 0.035, this.sfxBus);
  }

  // ============================================================ enemy / world sfx
  wardenCharge(x: number, z: number): void {
    if (!this.ready()) return;
    const t = this.now();
    const { out, atten } = this.spatialOut(x, z, 45);
    this.tone('sawtooth', 190, 620, t, 0.7, 0.06 * atten, out, 'lowpass', 1300, 2);
    this.tone('sine', 380, 1240, t, 0.7, 0.035 * atten, out);
  }

  enemyShoot(x: number, z: number): void {
    if (!this.ready()) return;
    const t = this.now();
    const { out, atten } = this.spatialOut(x, z, 55);
    this.tone('sawtooth', 360, 105, t, 0.24, 0.11 * atten, out, 'lowpass', 1100, 2);
    this.noise(t, 0.14, 0.07 * atten, out, 'bandpass', 900, 300, 1.2);
  }

  enemyHit(x: number, z: number, crit: boolean): void {
    if (!this.ready()) return;
    const t = this.now();
    const { out, atten } = this.spatialOut(x, z, 50);
    this.noise(t, 0.07, (crit ? 0.12 : 0.075) * atten, out, 'bandpass', crit ? 1700 : 950, 420, 1.6);
    if (crit) this.tone('triangle', 1400, 1700, t, 0.06, 0.045 * atten, out);
  }

  explosion(x: number, z: number, power = 1, kind: 'enemy' | 'large' | 'cyan' = 'enemy'): void {
    if (!this.ready()) return;
    const t = this.now();
    const { out, atten } = this.spatialOut(x, z, 65);
    const p = power * atten;
    const low = kind === 'cyan' ? 520 : kind === 'large' ? 1100 : 800;
    this.noise(t, 0.42 + 0.28 * power, 0.36 * p, out, 'lowpass', low, 55, 0.8);
    this.tone('sine', kind === 'cyan' ? 140 : 105, 30, t, 0.42 + 0.25 * power, 0.42 * p, out);
    if (kind !== 'cyan') {
      this.noise(t + 0.02, 0.12, 0.13 * p, out, 'bandpass', 2400, 1200, 1.2);
      this.tone('sawtooth', 190, 45, t, 0.24, 0.12 * p, out, 'lowpass', 900, 1.5);
    } else {
      this.tone('triangle', 900, 220, t, 0.3, 0.09 * p, out);
    }
  }

  slamCharge(x: number, z: number): void {
    if (!this.ready()) return;
    const t = this.now();
    const { out, atten } = this.spatialOut(x, z, 55);
    this.tone('sawtooth', 55, 130, t, 0.7, 0.22 * atten, out, 'lowpass', 600, 3);
    this.noise(t, 0.7, 0.14 * atten, out, 'lowpass', 160, 620, 2.5);
  }

  slam(x: number, z: number): void {
    if (!this.ready()) return;
    const t = this.now();
    const { out, atten } = this.spatialOut(x, z, 70);
    this.tone('sine', 115, 24, t, 0.85, 0.62 * atten, out);
    this.noise(t, 0.95, 0.46 * atten, out, 'lowpass', 1100, 45, 0.8);
    this.tone('sawtooth', 150, 34, t, 0.35, 0.18 * atten, out, 'lowpass', 520, 1.2);
  }

  orbImpact(x: number, z: number): void {
    if (!this.ready()) return;
    const t = this.now();
    const { out, atten } = this.spatialOut(x, z, 50);
    this.noise(t, 0.16, 0.12 * atten, out, 'bandpass', 850, 220, 1.2);
    this.tone('sine', 130, 55, t, 0.16, 0.1 * atten, out);
  }

  spawn(x: number, z: number): void {
    if (!this.ready()) return;
    const t = this.now();
    const { out, atten } = this.spatialOut(x, z, 50);
    this.noise(t, 0.4, 0.075 * atten, out, 'bandpass', 320, 1500, 1.8);
    this.tone('sine', 130, 260, t, 0.32, 0.045 * atten, out);
  }

  waveStart(boss = false): void {
    if (!this.ready()) return;
    const t = this.now();
    this.noise(t, 0.6, boss ? 0.2 : 0.12, this.sfxBus, 'bandpass', 160, 1300, 1.3);
    this.tone('sine', boss ? 78 : 92, 38, t + 0.08, 0.75, boss ? 0.34 : 0.22, this.sfxBus);
    if (boss) {
      this.tone('sawtooth', 55, 41, t + 0.15, 1.1, 0.13, this.sfxBus, 'lowpass', 380, 2);
    }
    this.tone('triangle', boss ? 293.66 : 392, boss ? 293.66 : 392, t + 0.25, 0.24, 0.055, this.sfxBus);
    this.tone('triangle', boss ? 440 : 587.33, boss ? 440 : 587.33, t + 0.36, 0.3, 0.055, this.sfxBus);
  }

  waveClear(): void {
    if (!this.ready()) return;
    const t = this.now();
    const notes = [587.33, 880.0, 1174.66, 1567.98];
    notes.forEach((f, i) => {
      this.tone('triangle', f, f, t + i * 0.085, 0.35, 0.085, this.sfxBus);
      this.tone('sine', f * 2, f * 2, t + i * 0.085, 0.25, 0.035, this.sfxBus);
    });
    this.noise(t, 0.5, 0.06, this.sfxBus, 'highpass', 1800, 6000, 0.7);
  }

  gameOver(): void {
    if (!this.ready()) return;
    const t = this.now();
    const notes = [220, 174.61, 146.83, 110];
    notes.forEach((f, i) => {
      this.tone('sawtooth', f, f * 0.985, t + i * 0.24, 0.7, 0.11, this.sfxBus, 'lowpass', 700, 1.4);
      this.tone('sine', f * 0.5, f * 0.5, t + i * 0.24, 0.65, 0.1, this.sfxBus);
    });
    this.noise(t, 1.2, 0.14, this.sfxBus, 'lowpass', 900, 80, 0.8);
    this.tone('sine', 90, 32, t, 1.2, 0.3, this.sfxBus);
  }

  uiClick(): void {
    if (!this.ready()) return;
    const t = this.now();
    this.tone('sine', 720, 520, t, 0.055, 0.07, this.sfxBus);
    this.noise(t, 0.025, 0.04, this.sfxBus, 'highpass', 2600, 3200, 0.7);
  }

  uiStart(): void {
    if (!this.ready()) return;
    const t = this.now();
    this.tone('sawtooth', 160, 520, t, 0.32, 0.12, this.sfxBus, 'lowpass', 2000, 1.5);
    this.tone('sine', 520, 800, t + 0.2, 0.35, 0.1, this.sfxBus);
    this.noise(t, 0.5, 0.12, this.sfxBus, 'bandpass', 400, 2600, 1.2);
  }

  /** Short positive confirmation blip used by settings, HUD editor and tutorial steps. */
  uiToggle(on = true): void {
    if (!this.ready()) return;
    const t = this.now();
    this.tone('triangle', on ? 560 : 420, on ? 820 : 300, t, 0.07, 0.06, this.sfxBus);
  }

  /** Level-complete fanfare with a warm final chord. */
  levelComplete(): void {
    if (!this.ready()) return;
    const t = this.now();
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => {
      this.tone('triangle', f, f, t + i * 0.09, 0.42, 0.085, this.sfxBus);
      this.tone('sine', f * 0.5, f * 0.5, t + i * 0.09, 0.5, 0.05, this.sfxBus);
    });
    this.tone('sawtooth', 261.63, 261.63, t + 0.46, 1.1, 0.07, this.sfxBus, 'lowpass', 1400, 1.2);
    this.tone('sine', 392, 392, t + 0.46, 1.0, 0.07, this.sfxBus);
    this.noise(t + 0.42, 0.7, 0.05, this.sfxBus, 'highpass', 2200, 7000, 0.8);
  }

  /** Soft reload-complete / shell-ready click. */
  reloadDone(): void {
    if (!this.ready()) return;
    const t = this.now();
    this.tone('square', 300, 520, t, 0.045, 0.045, this.sfxBus, 'bandpass', 900, 2);
    this.noise(t, 0.04, 0.05, this.sfxBus, 'highpass', 1800, 2600, 0.7);
  }
}
