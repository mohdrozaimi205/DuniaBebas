/**
 * Jam permainan. Kitaran biasa: 1 minit sebenar = 1 jam dalam permainan (sehari = 24 minit).
 * Matahari Malaysia (hampir khatulistiwa): terbit ~7:10, terbenam ~19:20, hampir tegak waktu tengah hari.
 */
export const SUNRISE = 7.17;
export const SUNSET = 19.33;

export type TimeMode = 'kitaran' | 'pagi' | 'tengahari' | 'senja' | 'malam';
export const FIXED_HOURS: Record<Exclude<TimeMode, 'kitaran'>, number> = { pagi: 8.5, tengahari: 13, senja: 18.9, malam: 22.5 };

export class GameClock {
  /** Jam 0..24 */
  hour: number;
  /** jam permainan per saat sebenar */
  rate = 1 / 60;
  mode: TimeMode = 'kitaran';

  constructor(startHour = 17.5) {
    this.hour = startHour;
  }

  update(dt: number): void {
    if (this.mode === 'kitaran') {
      this.hour = (this.hour + dt * this.rate) % 24;
    } else {
      // peralihan lembut ke waktu tetap
      const target = FIXED_HOURS[this.mode];
      let d = target - this.hour;
      if (d > 12) d -= 24;
      if (d < -12) d += 24;
      const step = Math.sign(d) * Math.min(Math.abs(d), dt * 3);
      this.hour = (this.hour + step + 24) % 24;
    }
  }

  setMode(m: TimeMode): void {
    this.mode = m;
  }

  get label(): string {
    return formatHour(this.hour);
  }
}

export function formatHour(h: number): string {
  const hh = Math.floor(h) % 24;
  const mm = Math.floor((h - Math.floor(h)) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/** Ketinggian (darjah) & azimut matahari. Negatif = di bawah ufuk. */
export function sunAngles(hour: number): { elevation: number; azimuth: number } {
  const day = SUNSET - SUNRISE;
  const t = (hour - SUNRISE) / day; // 0 terbit, 1 terbenam
  if (t >= 0 && t <= 1) {
    // timur (90) -> utara (180, hampir tegak) -> barat (270)
    return { elevation: Math.sin(t * Math.PI) * 78, azimuth: 90 + t * 180 };
  }
  // malam: di bawah ufuk, turun ke -40 pada tengah malam
  const tn = nightProgress(hour);
  return { elevation: -Math.sin(tn * Math.PI) * 40, azimuth: 270 + tn * 180 };
}

/** 0 = senja (matahari terbenam), 1 = subuh */
function nightProgress(hour: number): number {
  return ((hour - SUNSET + 24) % 24) / (24 - (SUNSET - SUNRISE));
}

/** Bulan: terbit di timur selepas senja, terbenam di barat waktu subuh. */
export function moonAngles(hour: number): { elevation: number; azimuth: number } {
  const tn = nightProgress(hour);
  if (tn > 1) return { elevation: -10, azimuth: 270 };
  return { elevation: 8 + Math.sin(tn * Math.PI) * 52, azimuth: 100 + tn * 160 };
}

/** 0 = siang penuh, 1 = malam penuh (peralihan ikut ketinggian matahari). */
export function nightFactor(hour: number): number {
  const e = sunAngles(hour).elevation;
  return Math.min(1, Math.max(0, (4 - e) / 12));
}

/** Kepadatan orang di jalan ikut waktu (0..1). */
export function crowdDensity(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  if (h < 5) return 0.25;
  if (h < 7) return 0.25 + (h - 5) * 0.2;
  if (h < 22) return 1;
  return 1 - (h - 22) * 0.375;
}
