/**
 * Tahap dikehendaki (1–5 bintang). Logik tulen tanpa grafik supaya mudah diuji.
 * Mata jenayah -> bintang. Bila polis tidak nampak pemain, mula "mencari";
 * jika tidak dijumpai cukup lama, tahap hilang.
 */
export type CrimeKind =
  | 'curi_kenderaan' | 'rampas_kenderaan' | 'langgar_kenderaan' | 'langgar_pejalan' | 'serangan_kuasa'
  | 'serang_orang' | 'serang_polis' | 'rompak_bank' | 'rempuh_polis' | 'curi_polis';

/** Mata bagi setiap jenayah */
export const CRIME_POINTS: Record<CrimeKind, number> = {
  curi_kenderaan: 20,
  rampas_kenderaan: 30,
  langgar_kenderaan: 8,
  langgar_pejalan: 35,
  serangan_kuasa: 30,
  serang_orang: 25,
  serang_polis: 55,
  rompak_bank: 115, // terus 3 bintang
  rempuh_polis: 22,
  curi_polis: 60,
};

/** Jenayah kecil: dikira hanya jika polis sendiri nampak */
export const MINOR: ReadonlySet<CrimeKind> = new Set(['langgar_kenderaan']);

export const CRIME_LABEL: Record<CrimeKind, string> = {
  curi_kenderaan: 'Curi kenderaan',
  rampas_kenderaan: 'Rampas kenderaan',
  langgar_kenderaan: 'Langgar kenderaan',
  langgar_pejalan: 'Langgar pejalan kaki',
  serangan_kuasa: 'Serangan kuasa',
  serang_orang: 'Serang orang awam',
  serang_polis: 'Serang polis',
  rompak_bank: 'Rompak bank',
  rempuh_polis: 'Rempuh kereta polis',
  curi_polis: 'Curi kereta polis',
};

/** Ambang mata bagi 1..5 bintang */
export const THRESHOLDS = [15, 50, 110, 200, 320] as const;
export const MAX_POINTS = 420;

export function levelFor(points: number): number {
  let l = 0;
  for (let i = 0; i < THRESHOLDS.length; i++) if (points >= THRESHOLDS[i]) l = i + 1;
  return l;
}

/** Masa (saat) tidak dilihat sebelum polis berhenti mencari */
export function escapeTime(level: number): number {
  return level <= 0 ? 0 : 10 + level * 5;
}

export class Wanted {
  points = 0;
  /** polis tidak nampak pemain - sedang mencari */
  searching = false;
  /** saat sejak kali terakhir dilihat */
  unseenFor = 0;
  /** kedudukan terakhir dilihat polis */
  lastSeen = { x: 0, z: 0 };
  /** laporan orang awam yang belum sampai */
  private pending: { kind: CrimeKind; x: number; z: number; t: number }[] = [];
  /** identiti sudah ditukar sekali dalam kejaran ini (topeng/baju) */
  private disguised = new Set<'baju' | 'topeng' | 'kenderaan'>();
  /** tempoh kejaran semasa (saat) */
  chaseTime = 0;
  /** dipanggil bila tahap berubah */
  onChange: ((level: number, prev: number) => void) | null = null;
  /** dipanggil bila laporan orang awam sampai ke polis */
  onReport: ((kind: CrimeKind) => void) | null = null;

  get level(): number { return levelFor(this.points); }
  get active(): boolean { return this.points >= THRESHOLDS[0]; }

  /**
   * Rekod jenayah. witness: 'polis' (terus), 'awam' (laporan selepas `delay` saat), 'tiada' (diabaikan).
   * Pulangkan true jika jenayah akan dikira.
   */
  crime(kind: CrimeKind, x: number, z: number, witness: 'polis' | 'awam' | 'tiada', delay = 3): boolean {
    if (witness === 'tiada') return false;
    if (MINOR.has(kind) && witness !== 'polis') return false;
    if (witness === 'awam') {
      this.pending.push({ kind, x, z, t: delay });
      return true;
    }
    this.add(CRIME_POINTS[kind], x, z, true);
    return true;
  }

  /** Paksa tahap minimum (cth rompak bank terus 3 bintang) */
  atLeast(level: number, x: number, z: number): void {
    const need = THRESHOLDS[Math.min(5, Math.max(1, level)) - 1];
    if (this.points < need) this.add(need - this.points, x, z, true);
  }

  private add(p: number, x: number, z: number, seenHere: boolean): void {
    const prev = this.level;
    const wasActive = this.active;
    this.points = Math.min(MAX_POINTS, this.points + p);
    if (seenHere) {
      this.lastSeen.x = x;
      this.lastSeen.z = z;
      this.unseenFor = 0;
      this.searching = false;
    }
    if (!wasActive && this.active) {
      this.chaseTime = 0;
      this.disguised.clear();
    }
    if (this.level !== prev) this.onChange?.(this.level, prev);
  }

  /**
   * seen: ada unit polis nampak pemain sekarang. px/pz: kedudukan pemain.
   */
  update(dt: number, seen: boolean, px: number, pz: number): void {
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const r = this.pending[i];
      r.t -= dt;
      if (r.t <= 0) {
        this.pending.splice(i, 1);
        // laporan orang awam: polis tahu kawasan jenayah, bukan kedudukan pemain sekarang
        const fresh = !this.active;
        this.add(CRIME_POINTS[r.kind], r.x, r.z, fresh);
        if (fresh) { this.searching = true; this.unseenFor = 0; }
        this.onReport?.(r.kind);
      }
    }
    if (!this.active) {
      this.searching = false;
      this.unseenFor = 0;
      return;
    }
    this.chaseTime += dt;
    if (seen) {
      this.lastSeen.x = px;
      this.lastSeen.z = pz;
      this.unseenFor = 0;
      this.searching = false;
      // kejaran yang lama makin serius (perlahan): polis tambah unit
      if (this.level >= 2) this.add(dt * 1.2, px, pz, true);
    } else {
      this.searching = true;
      this.unseenFor += dt;
      if (this.unseenFor >= escapeTime(this.level)) this.clear();
    }
  }

  /** Bahagian masa mencari yang telah berlalu 0..1 (untuk HUD bintang berkelip) */
  get searchProgress(): number {
    return this.searching ? Math.min(1, this.unseenFor / Math.max(1, escapeTime(this.level))) : 0;
  }

  /**
   * Tukar identiti semasa polis tidak nampak. Baju: turun 2 bintang. Topeng dibuka: turun 1 bintang.
   * Kenderaan lain: masa mencari dipercepat. Setiap jenis hanya berkesan sekali bagi satu kejaran.
   * Pulangkan true jika berkesan.
   */
  disguise(kind: 'baju' | 'topeng' | 'kenderaan'): boolean {
    if (!this.active || !this.searching || this.disguised.has(kind)) return false;
    this.disguised.add(kind);
    const prev = this.level;
    if (kind === 'kenderaan') {
      this.unseenFor += escapeTime(prev) * 0.35;
    } else {
      const drop = kind === 'baju' ? 2 : 1;
      const target = prev - drop;
      this.points = target <= 0 ? 0 : THRESHOLDS[target - 1];
      if (this.level !== prev) this.onChange?.(this.level, prev);
      if (!this.active) { this.searching = false; this.unseenFor = 0; }
    }
    if (this.active && this.unseenFor >= escapeTime(this.level)) this.clear();
    return true;
  }

  get pendingReports(): number { return this.pending.length; }

  clear(): void {
    const prev = this.level;
    this.points = 0;
    this.pending.length = 0;
    this.searching = false;
    this.unseenFor = 0;
    this.chaseTime = 0;
    this.disguised.clear();
    if (prev !== 0) this.onChange?.(0, prev);
  }
}
