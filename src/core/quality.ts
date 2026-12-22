export type PresetId = 'rendah' | 'sederhana' | 'tinggi' | 'ultra';

export interface Preset {
  id: PresetId;
  label: string;
  /** Tinggi render maksimum (piksel). Rendah = 720p, Tinggi = 1080p. */
  maxHeight: number;
  /** Skala terendah yang dibenarkan oleh resolusi dinamik. */
  minScale: number;
  shadowMap: 0 | 1024 | 2048 | 4096;
  shadowRange: number;
  bloom: boolean;
  msaa: 0 | 4;
  fogDensity: number;
  cameraFar: number;
  treeDensity: number;
  waterSegments: number;
  anisotropy: number;
  /** Bangunan latar jauh di luar kawasan main */
  farBuildings: number;
}

export const PRESETS: Record<PresetId, Preset> = {
  rendah: {
    id: 'rendah', label: 'Rendah', maxHeight: 720, minScale: 0.7,
    shadowMap: 0, shadowRange: 0, bloom: false, msaa: 0,
    fogDensity: 0.0026, cameraFar: 1400, treeDensity: 0.5,
    waterSegments: 48, anisotropy: 1, farBuildings: 30,
  },
  sederhana: {
    id: 'sederhana', label: 'Sederhana', maxHeight: 900, minScale: 0.65,
    shadowMap: 1024, shadowRange: 45, bloom: false, msaa: 4,
    fogDensity: 0.0019, cameraFar: 2200, treeDensity: 0.75,
    waterSegments: 96, anisotropy: 4, farBuildings: 60,
  },
  tinggi: {
    id: 'tinggi', label: 'Tinggi', maxHeight: 1080, minScale: 0.6,
    shadowMap: 2048, shadowRange: 70, bloom: true, msaa: 4,
    fogDensity: 0.0015, cameraFar: 3000, treeDensity: 1,
    waterSegments: 160, anisotropy: 8, farBuildings: 90,
  },
  ultra: {
    id: 'ultra', label: 'Ultra', maxHeight: 2160, minScale: 0.6,
    shadowMap: 4096, shadowRange: 90, bloom: true, msaa: 4,
    fogDensity: 0.0012, cameraFar: 3500, treeDensity: 1.25,
    waterSegments: 220, anisotropy: 16, farBuildings: 120,
  },
};

export const PRESET_ORDER: PresetId[] = ['rendah', 'sederhana', 'tinggi', 'ultra'];

/** Teka preset terbaik daripada nama GPU yang dilaporkan oleh WebGL. */
export function classifyGpu(renderer: string): PresetId {
  const r = renderer.toLowerCase();
  if (/swiftshader|llvmpipe|softpipe|software|microsoft basic/.test(r)) return 'rendah';
  if (/rtx\s*(40|50|30[7-9]0)|rx\s*(6[7-9]|7[7-9]|9[0-9])\d\d/.test(r)) return 'ultra';
  if (/rtx|gtx\s*1[06-9]|radeon\s*rx|arc\s*a[5-7]/.test(r)) return 'tinggi';
  if (/gtx|mx\s*\d|iris\s*xe|radeon\(tm\)\s*graphics|radeon graphics|vega|780m|680m|apple m/.test(r)) return 'sederhana';
  if (/intel.*(hd|uhd)|mesa intel|haswell|ivybridge|broadwell|\bhd graphics/.test(r)) return 'rendah';
  return 'sederhana';
}

/** GPU terbina (bukan NVIDIA/AMD diskret) - untuk peringatan guna GPU NVIDIA. */
export function isIntegratedGpu(renderer: string): boolean {
  const r = renderer.toLowerCase();
  return /intel|radeon\(tm\)\s*graphics|radeon graphics|vega \d+ graphics/.test(r) && !/nvidia|geforce|rtx|gtx/.test(r);
}

const COMMON_RATES = [30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 170, 175, 180, 200, 240, 280, 360];

/** Anggar refresh rate skrin daripada sela masa requestAnimationFrame (ms). */
export function estimateRefreshRate(intervalsMs: number[]): number {
  const valid = intervalsMs.filter((v) => v > 1 && v < 100).sort((a, b) => a - b);
  if (valid.length === 0) return 60;
  const median = valid[Math.floor(valid.length / 2)];
  const hz = 1000 / median;
  let best = COMMON_RATES[0];
  for (const r of COMMON_RATES) if (Math.abs(r - hz) < Math.abs(best - hz)) best = r;
  return Math.abs(best - hz) / best < 0.05 ? best : Math.round(hz);
}

/**
 * Resolusi dinamik: turun cepat bila FPS jatuh, naik perlahan bila stabil.
 * Setiap kali turun, tempoh menunggu sebelum cuba naik semula digandakan.
 */
export class DynamicResolution {
  scale = 1;
  enabled = true;
  private sum = 0;
  private n = 0;
  private windowMs = 0;
  private goodMs = 0;
  private cooldownMs = 0;
  private backoffMs = 2000;
  private static readonly WINDOW = 500;
  private static readonly STEP = 0.08;

  constructor(public minScale: number, public maxScale = 1) {
    this.scale = maxScale;
  }

  setRange(min: number, max = 1): void {
    this.minScale = min;
    this.maxScale = max;
    this.scale = Math.min(Math.max(this.scale, min), max);
  }

  /** Pulangkan true jika skala berubah (perlu resize renderer). */
  update(frameMs: number, targetMs: number): boolean {
    if (!this.enabled) {
      if (this.scale !== this.maxScale) {
        this.scale = this.maxScale;
        return true;
      }
      return false;
    }
    this.sum += frameMs;
    this.n++;
    this.windowMs += frameMs;
    this.cooldownMs = Math.max(0, this.cooldownMs - frameMs);
    if (this.windowMs < DynamicResolution.WINDOW) return false;

    const avg = this.sum / this.n;
    this.sum = 0;
    this.n = 0;
    this.windowMs = 0;

    if (avg > targetMs * 1.15) {
      this.goodMs = 0;
      if (this.scale > this.minScale) {
        this.scale = Math.max(this.minScale, this.scale - DynamicResolution.STEP);
        this.cooldownMs = this.backoffMs;
        this.backoffMs = Math.min(this.backoffMs * 2, 16000);
        return true;
      }
      return false;
    }
    if (avg < targetMs * 1.05) {
      this.goodMs += DynamicResolution.WINDOW;
      if (this.goodMs > 20000) this.backoffMs = 2000;
      if (this.cooldownMs <= 0 && this.goodMs >= 2000 && this.scale < this.maxScale) {
        this.scale = Math.min(this.maxScale, this.scale + DynamicResolution.STEP / 2);
        this.goodMs = 0;
        return true;
      }
    } else {
      this.goodMs = 0;
    }
    return false;
  }
}
