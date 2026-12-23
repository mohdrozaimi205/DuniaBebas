/**
 * Rompak bank (logik tulen): kumpul wang di pintu bank, kemudian lepaskan diri daripada polis.
 * Wang hanya menjadi milik pemain selepas tahap dikehendaki hilang. Ditangkap/pengsan = beg hilang.
 */
export const HEIST_TIME = 12; // saat untuk penuhkan beg
export const HEIST_COOLDOWN = 360; // saat sebelum bank boleh dirompak lagi
export const HEIST_ZONE = 5.5; // jarak maksimum dari pintu semasa mengumpul
export const MIN_SHARE = 0.2; // kurang daripada ini = beg kosong

export type HeistState = 'sedia' | 'rompak' | 'lari' | 'tutup';
export type HeistEvent = 'penuh' | 'tinggal' | 'kosong' | 'berjaya' | 'buka' | null;

export class Heist {
  state: HeistState = 'sedia';
  progress = 0;
  /** nilai beg wang semasa lari */
  bag = 0;
  cooldown = 0;
  private full: number;
  /** wang yang dikreditkan pada peristiwa berjaya terakhir */
  payout = 0;
  /** jumlah wang yang berjaya dibawa lari sepanjang permainan */
  total = 0;

  constructor(private rand: () => number = Math.random) {
    this.full = this.roll();
  }

  private roll(): number { return Math.round((3000 + this.rand() * 3000) / 50) * 50; }

  /** Nilai penuh peti besi sekarang (untuk paparan) */
  get vault(): number { return this.full; }

  canStart(): boolean { return this.state === 'sedia'; }

  start(): boolean {
    if (!this.canStart()) return false;
    this.state = 'rompak';
    this.progress = 0;
    return true;
  }

  /**
   * inZone: pemain berjalan kaki dalam zon pintu bank. wantedActive: masih dikehendaki.
   * Pulangkan peristiwa (jika ada) untuk dipaparkan.
   */
  update(dt: number, inZone: boolean, wantedActive: boolean): HeistEvent {
    if (this.state === 'tutup') {
      this.cooldown -= dt;
      if (this.cooldown <= 0) { this.state = 'sedia'; this.full = this.roll(); return 'buka'; }
      return null;
    }
    if (this.state === 'rompak') {
      if (inZone) {
        this.progress = Math.min(1, this.progress + dt / HEIST_TIME);
        if (this.progress >= 1) { this.bag = this.full; this.state = 'lari'; return 'penuh'; }
        return null;
      }
      // keluar zon sebelum penuh: bawa apa yang ada
      if (this.progress < MIN_SHARE) { this.close(); return 'kosong'; }
      this.bag = Math.round((this.full * this.progress) / 50) * 50;
      this.state = 'lari';
      return 'tinggal';
    }
    if (this.state === 'lari' && !wantedActive) {
      this.payout = this.bag;
      this.total += this.bag;
      this.close();
      return 'berjaya';
    }
    return null;
  }

  /** Ditangkap / pengsan: beg dirampas */
  fail(): number {
    if (this.state !== 'rompak' && this.state !== 'lari') return 0;
    const lost = this.state === 'lari' ? this.bag : 0;
    this.close();
    return lost;
  }

  private close(): void {
    this.state = 'tutup';
    this.cooldown = HEIST_COOLDOWN;
    this.progress = 0;
    this.bag = 0;
  }

}

/** Denda bila ditangkap: 10% wang (min RM 50), separuh jika menyerah. Tidak melebihi wang yang ada. */
export function arrestFine(money: number, surrendered: boolean): number {
  const base = Math.max(50, Math.round(money * 0.1));
  const f = surrendered ? Math.round(base / 2) : base;
  return Math.max(0, Math.min(money, f));
}

/** Bayaran rawatan klinik bila pengsan */
export function clinicFee(money: number): number {
  return Math.max(0, Math.min(money, 150));
}
