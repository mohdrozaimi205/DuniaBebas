/**
 * Bunyi dijana terus dengan Web Audio (tiada fail audio, tiada lesen diperlukan):
 * enjin, hon, penggera, kaca pecah, pintu, hentaman.
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private engine: { o1: OscillatorNode; o2: OscillatorNode; filt: BiquadFilterNode; gain: GainNode } | null = null;
  private horn: { gain: GainNode; oscs: OscillatorNode[] } | null = null;
  private alarm: { osc: OscillatorNode; gain: GainNode } | null = null;
  private noiseBuf: AudioBuffer | null = null;
  volume = 0.6;
  muted = false;

  /** Mesti dipanggil selepas klik pengguna (dasar autoplay browser). */
  resume(): void {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  get ready(): boolean { return !!this.ctx; }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.05);
  }

  /** Enjin berterusan. rpm 0..1, load 0..1 (pendikit). boat = bunyi enjin sangkut. */
  setEngine(on: boolean, rpm = 0, load = 0, boat = false): void {
    const c = this.ctx;
    if (!c) return;
    if (on && !this.engine) {
      const o1 = c.createOscillator(); o1.type = 'sawtooth';
      const o2 = c.createOscillator(); o2.type = 'square';
      const filt = c.createBiquadFilter(); filt.type = 'lowpass'; filt.Q.value = 2;
      const gain = c.createGain(); gain.gain.value = 0;
      const g2 = c.createGain(); g2.gain.value = 0.35;
      o1.connect(filt); o2.connect(g2).connect(filt); filt.connect(gain).connect(this.master);
      o1.start(); o2.start();
      this.engine = { o1, o2, filt, gain };
    }
    const e = this.engine;
    if (!e) return;
    const t = c.currentTime;
    if (!on) {
      e.gain.gain.setTargetAtTime(0, t, 0.08);
      const eng = e;
      this.engine = null;
      setTimeout(() => { eng.o1.stop(); eng.o2.stop(); eng.gain.disconnect(); }, 400);
      return;
    }
    const base = boat ? 42 : 38;
    const f = base + rpm * (boat ? 120 : 150);
    e.o1.frequency.setTargetAtTime(f, t, 0.05);
    e.o2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
    e.filt.frequency.setTargetAtTime(300 + rpm * 900 + load * 900, t, 0.05);
    e.gain.gain.setTargetAtTime(0.06 + load * 0.08 + rpm * 0.04, t, 0.05);
  }

  setHorn(on: boolean): void {
    const c = this.ctx;
    if (!c) return;
    if (on && !this.horn) {
      const gain = c.createGain(); gain.gain.value = 0;
      const filt = c.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 2200;
      const oscs = [392, 494].map((f) => {
        const o = c.createOscillator(); o.type = 'square'; o.frequency.value = f;
        o.connect(filt); o.start();
        return o;
      });
      filt.connect(gain).connect(this.master);
      gain.gain.setTargetAtTime(0.12, c.currentTime, 0.01);
      this.horn = { gain, oscs };
    } else if (!on && this.horn) {
      const h = this.horn;
      this.horn = null;
      h.gain.gain.setTargetAtTime(0, c.currentTime, 0.02);
      setTimeout(() => {
        for (const o of h.oscs) o.stop();
        h.gain.disconnect();
      }, 200);
    }
  }

  /** Hon pendek dari kenderaan lain (perlahan ikut jarak). */
  beep(distance: number): void {
    const c = this.ctx;
    if (!c || distance > 60) return;
    const vol = 0.09 * (1 - distance / 60);
    const g = c.createGain();
    g.gain.value = 0;
    g.connect(this.master);
    const t = c.currentTime;
    for (const f of [370, 466]) {
      const o = c.createOscillator(); o.type = 'square'; o.frequency.value = f;
      o.connect(g); o.start(t); o.stop(t + 0.5);
    }
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.setValueAtTime(vol, t + 0.4);
    g.gain.linearRampToValueAtTime(0, t + 0.5);
  }

  /** Penggera kereta: volume ikut jarak (null = tiada). */
  setAlarm(distance: number | null): void {
    const c = this.ctx;
    if (!c) return;
    if (distance !== null && distance < 80) {
      if (!this.alarm) {
        const osc = c.createOscillator(); osc.type = 'square';
        const lfo = c.createOscillator(); lfo.frequency.value = 2.2;
        const lfoGain = c.createGain(); lfoGain.gain.value = 260;
        lfo.connect(lfoGain).connect(osc.frequency);
        osc.frequency.value = 900;
        const gain = c.createGain(); gain.gain.value = 0;
        const filt = c.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 2500;
        osc.connect(filt).connect(gain).connect(this.master);
        osc.start(); lfo.start();
        (osc as unknown as { _lfo: OscillatorNode })._lfo = lfo;
        this.alarm = { osc, gain };
      }
      this.alarm.gain.gain.setTargetAtTime(0.07 * (1 - distance / 80), c.currentTime, 0.05);
    } else if (this.alarm) {
      const a = this.alarm;
      this.alarm = null;
      a.gain.gain.setTargetAtTime(0, c.currentTime, 0.05);
      setTimeout(() => { a.osc.stop(); (a.osc as unknown as { _lfo: OscillatorNode })._lfo.stop(); a.gain.disconnect(); }, 300);
    }
  }

  private noise(dur: number, type: BiquadFilterType, freq: number, vol: number): void {
    const c = this.ctx;
    if (!c || !this.noiseBuf) return;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = c.createGain();
    const t = c.currentTime;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  // ---------------- Bunyi suasana (FASA 3) ----------------
  private amb: Record<string, GainNode> | null = null;
  private brownBuf: AudioBuffer | null = null;
  private birdTimer = 0;

  private loopNoise(buf: AudioBuffer, type: BiquadFilterType, freq: number, q = 0.7): GainNode {
    const c = this.ctx!;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.value = 0;
    src.connect(f).connect(g).connect(this.master);
    src.start(0, Math.random() * 2);
    return g;
  }

  private initAmbience(): void {
    const c = this.ctx!;
    const len = c.sampleRate * 3;
    const white = c.createBuffer(1, len, c.sampleRate);
    const brown = c.createBuffer(1, len, c.sampleRate);
    const wd = white.getChannelData(0), bd = brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      wd[i] = w;
      last = (last + 0.02 * w) / 1.02;
      bd[i] = last * 3.5;
    }
    this.brownBuf = brown;
    const amb: Record<string, GainNode> = {
      city: this.loopNoise(brown, 'lowpass', 380),
      waves: this.loopNoise(brown, 'lowpass', 900),
      rain: this.loopNoise(white, 'bandpass', 2600, 0.4),
      rainLow: this.loopNoise(brown, 'lowpass', 500),
      crowd: this.loopNoise(white, 'bandpass', 700, 1.6),
      wind: this.loopNoise(brown, 'bandpass', 420, 0.5),
    };
    // cengkerik: nada tinggi berdenyut
    const osc = c.createOscillator(); osc.type = 'sine'; osc.frequency.value = 4400;
    const am = c.createGain(); am.gain.value = 0;
    const lfo = c.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 28;
    const lfoG = c.createGain(); lfoG.gain.value = 0.5;
    const cr = c.createGain(); cr.gain.value = 0;
    lfo.connect(lfoG).connect(am.gain);
    osc.connect(am).connect(cr).connect(this.master);
    osc.start(); lfo.start();
    amb.crickets = cr;
    this.amb = amb;
  }

  /**
   * Tahap bunyi suasana 0..1 (dipanggil ~10 kali sesaat).
   * waves berdenyut perlahan seperti ombak memukul pantai.
   */
  setAmbience(a: { city: number; waves: number; birds: number; crickets: number; rain: number; crowd: number; wind: number }, dt: number): void {
    const c = this.ctx;
    if (!c) return;
    if (!this.amb) this.initAmbience();
    const t = c.currentTime;
    const A = this.amb!;
    const set = (k: string, v: number) => A[k].gain.setTargetAtTime(v, t, 0.4);
    set('city', a.city * 0.22);
    const swell = 0.55 + 0.45 * Math.sin(t * 0.85) * Math.sin(t * 0.31 + 1);
    set('waves', a.waves * 0.35 * swell);
    set('rain', a.rain * 0.16);
    set('rainLow', a.rain * 0.2);
    set('crowd', a.crowd * 0.05 * (0.7 + 0.3 * Math.sin(t * 1.7)));
    set('wind', a.wind * 0.12 * (0.6 + 0.4 * Math.sin(t * 0.5)));
    // cengkerik berhenti sekejap-sekejap
    set('crickets', a.crickets * 0.012 * (Math.sin(t * 0.9) > -0.3 ? 1 : 0.15));
    this.birdTimer -= dt;
    if (a.birds > 0.05 && this.birdTimer <= 0) {
      this.chirp(a.birds);
      this.birdTimer = 0.4 + Math.random() * 2.5 / a.birds;
    }
  }

  private chirp(vol: number): void {
    const c = this.ctx!;
    const t = c.currentTime;
    const n = 1 + Math.floor(Math.random() * 4);
    const base = 2600 + Math.random() * 2200;
    const g = c.createGain();
    g.gain.value = 0;
    g.connect(this.master);
    const o = c.createOscillator();
    o.type = 'sine';
    o.connect(g);
    for (let i = 0; i < n; i++) {
      const s = t + i * 0.13;
      o.frequency.setValueAtTime(base, s);
      o.frequency.exponentialRampToValueAtTime(base * (1.3 + Math.random() * 0.4), s + 0.07);
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(0.025 * vol, s + 0.01);
      g.gain.linearRampToValueAtTime(0, s + 0.09);
    }
    o.start(t);
    o.stop(t + n * 0.13 + 0.1);
  }

  /** Guruh selepas kilat (bunyi sampai lewat ikut jarak). */
  thunder(delay: number, strength: number): void {
    const c = this.ctx;
    if (!c || !this.brownBuf) return;
    const t = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = this.brownBuf;
    src.playbackRate.value = 0.5;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 160 + strength * 120;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.9 * strength, t + 0.08);
    g.gain.setValueAtTime(0.6 * strength, t + 0.5);
    g.gain.exponentialRampToValueAtTime(0.001, t + 4.5);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + 4.6);
  }

  glass(): void {
    this.noise(0.45, 'highpass', 3000, 0.5);
    this.noise(0.15, 'bandpass', 6000, 0.3);
  }

  door(): void {
    this.noise(0.18, 'lowpass', 300, 0.6);
  }

  crash(intensity: number): void {
    const k = Math.min(1, intensity / 40);
    this.noise(0.3 + k * 0.4, 'lowpass', 600 + k * 1500, 0.25 + k * 0.6);
  }
}
