/**
 * Fixed timestep: fizik sentiasa 60Hz, render ikut refresh rate skrin.
 * Jadi kelajuan game sama di skrin 60Hz, 144Hz atau 165Hz.
 */
export class FixedLoop {
  readonly step: number;
  private acc = 0;
  private static readonly MAX_FRAME = 0.25;
  private static readonly MAX_STEPS = 8;

  constructor(hz = 60) {
    this.step = 1 / hz;
  }

  advance(dtSeconds: number): { steps: number; alpha: number } {
    let dt = Math.min(Math.max(dtSeconds, 0), FixedLoop.MAX_FRAME);
    this.acc += dt;
    let steps = 0;
    while (this.acc >= this.step && steps < FixedLoop.MAX_STEPS) {
      this.acc -= this.step;
      steps++;
    }
    // Jika terlalu ketinggalan, buang baki supaya tak "spiral of death"
    if (steps === FixedLoop.MAX_STEPS && this.acc > this.step) this.acc = 0;
    return { steps, alpha: this.acc / this.step };
  }
}

/** Had FPS pilihan pemain. cap = 0 bermaksud ikut skrin (tiada had). */
export class FrameLimiter {
  private last = -Infinity;
  cap = 0;

  shouldRender(nowMs: number): boolean {
    if (this.cap <= 0) {
      this.last = nowMs;
      return true;
    }
    const interval = 1000 / this.cap;
    // toleransi 1ms supaya cap 60 pada skrin 120Hz tak jadi 40
    if (nowMs - this.last < interval - 1) return false;
    this.last = nowMs - this.last > interval * 2 ? nowMs : this.last + interval;
    return true;
  }
}
