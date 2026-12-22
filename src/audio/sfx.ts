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
