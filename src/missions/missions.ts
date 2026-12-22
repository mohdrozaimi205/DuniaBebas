import type { PowerId } from '../characters/roles';
import { groundHeight, JETTY } from '../world/layout';
import { SEA_LEVEL } from '../world/water';

/**
 * Tugas setiap watak (data). Langkah:
 *  - reach: sampai ke penanda (boleh syaratkan kenderaan / berjalan kaki / ketinggian untuk terbang)
 *  - hold:  berdiri dalam penanda & tahan E beberapa saat (cth padam api, rawat pesakit)
 *  - power: guna kuasa superhero di dalam penanda
 *  - shield: kekal dalam penanda dengan kuasa aktif beberapa saat
 */
export type StepKind = 'reach' | 'hold' | 'power' | 'shield';
export type StepFx = 'fire' | 'injured' | 'crate' | 'smoke' | 'spark';

export interface Step {
  kind: StepKind;
  x: number;
  z: number;
  /** ketinggian penanda (gelang udara untuk terbang); lalai = permukaan tanah */
  y?: number;
  r: number;
  text: string;
  hold?: number;
  power?: PowerId;
  /** syarat: 'car' | 'boat' (sedang memandu jenis ini) atau 'foot' (berjalan kaki) */
  need?: 'car' | 'boat' | 'foot';
  fx?: StepFx;
  /** kedudukan ditentukan semasa mula: kereta diletak terdekat */
  dyn?: 'parkedCar';
}

export interface MissionDef { id: string; title: string; intro: string; steps: Step[]; timeLimit?: number; reward: number }

// tempat-tempat di Seri Bayu (atas jalan / kaki lima, bukan dalam bangunan)
const P = {
  mamak: [-64, 94.5], klinik: [-28, 94.5], dataran: [45, 64], masjid: [-45, -4], menara: [-45, -92], pejabat: [135, -3],
  kondo: [135, 94.5], kedai: [45, -4], jeti: [0, 186], pantai: [-80, 135], pinggir: [-180, -45], persiaran: [60, 113],
} as const;
type K = keyof typeof P;
const at = (k: K) => ({ x: P[k][0], z: P[k][1] });

export const MISSIONS: Record<string, MissionDef> = {
  pelajar: { id: 'pelajar', title: 'Ulang kaji di Dataran', intro: 'Beli buku latihan, kemudian ulang kaji dengan kawan di Dataran.', reward: 35, steps: [
    { kind: 'hold', ...at('kedai'), r: 4, hold: 2, text: 'Beli buku latihan di Jalan Bendahara' },
    { kind: 'hold', ...at('dataran'), r: 5, hold: 3, text: 'Ulang kaji dengan kawan di Dataran' },
  ] },
  pejabat: { id: 'pejabat', title: 'Fail Penting', intro: 'Ambil fail di Pusat Kewangan dan hantar ke pejabat cawangan sebelum mesyuarat.', reward: 60, timeLimit: 110, steps: [
    { kind: 'hold', ...at('menara'), r: 4, hold: 2, text: 'Ambil fail di Pusat Kewangan' },
    { kind: 'hold', ...at('pejabat'), r: 4, hold: 2, text: 'Hantar fail ke pejabat cawangan' },
  ] },
  peniaga: { id: 'peniaga', title: 'Stok Segar', intro: 'Ambil stok ikan di jeti dan hantar ke Restoran Mamak.', reward: 55, timeLimit: 160, steps: [
    { kind: 'hold', ...at('jeti'), y: JETTY.deck, r: 3, hold: 3, text: 'Angkat kotak ikan di jeti', fx: 'crate' },
    { kind: 'hold', ...at('mamak'), r: 4, hold: 3, text: 'Hantar stok ke Restoran Mamak' },
  ] },
  penghantar: { id: 'penghantar', title: 'Pesanan BayuMakan', intro: 'Ambil pesanan di Restoran Mamak dan hantar ke Taman Teluk Indah. Cepat, makanan masih panas!', reward: 45, timeLimit: 95, steps: [
    { kind: 'hold', ...at('mamak'), r: 4, hold: 2, text: 'Ambil pesanan di Restoran Mamak' },
    { kind: 'hold', ...at('kondo'), r: 4, hold: 2, text: 'Hantar makanan ke Taman Teluk Indah' },
  ] },
  pelancong: { id: 'pelancong', title: 'Bergambar di Seri Bayu', intro: 'Ambil gambar di tiga mercu tanda Seri Bayu.', reward: 40, steps: [
    { kind: 'hold', ...at('dataran'), r: 5, hold: 2, text: 'Ambil gambar air pancut Dataran' },
    { kind: 'hold', ...at('masjid'), r: 5, hold: 2, text: 'Ambil gambar Masjid Seri Bayu' },
    { kind: 'hold', ...at('jeti'), y: JETTY.deck, r: 3, hold: 2, text: 'Ambil gambar laut dari jeti' },
  ] },
  mekanik: { id: 'mekanik', title: 'Kereta Rosak', intro: 'Seorang pemandu minta tolong: keretanya berasap. Pergi baiki.', reward: 75, steps: [
    { kind: 'hold', x: 0, z: 0, dyn: 'parkedCar', r: 4, hold: 5, text: 'Baiki enjin kereta yang berasap', fx: 'smoke' },
  ] },
  petani: { id: 'petani', title: 'Jual Hasil Tani', intro: 'Muat sayur di pinggir bandar dan jual di Jalan Bendahara.', reward: 60, timeLimit: 170, steps: [
    { kind: 'hold', ...at('pinggir'), r: 4, hold: 2, text: 'Muat sayur di pinggir bandar', fx: 'crate' },
    { kind: 'hold', ...at('kedai'), r: 4, hold: 3, text: 'Jual sayur di Jalan Bendahara' },
  ] },
  polis: { id: 'polis', title: 'Rondaan Bandar', intro: 'Ronda tiga simpang dengan kereta, kemudian periksa kenderaan mencurigakan.', reward: 80, steps: [
    { kind: 'reach', x: 0, z: 0, r: 7, need: 'car', text: 'Ronda simpang Pusat Bandar (memandu)' },
    { kind: 'reach', x: 90, z: -90, r: 7, need: 'car', text: 'Ronda simpang utara (memandu)' },
    { kind: 'reach', x: -90, z: 0, r: 7, need: 'car', text: 'Ronda simpang Masjid (memandu)' },
    { kind: 'hold', x: -90, z: 100, r: 5, hold: 3, need: 'foot', text: 'Periksa kenderaan mencurigakan (berjalan kaki)' },
  ] },
  bomba: { id: 'bomba', title: 'Kebakaran!', intro: 'Ada kebakaran kecil di Jalan Bendahara. Pergi dan padamkan.', reward: 100, steps: [
    { kind: 'hold', x: 45, z: -3, r: 7, hold: 6, need: 'foot', text: 'Padamkan api (tahan E untuk sembur air)', fx: 'fire' },
  ] },
  paramedik: { id: 'paramedik', title: 'Kecemasan di Persiaran', intro: 'Seorang pejalan kaki pengsan di persiaran. Rawat dan hantar ke klinik.', reward: 90, timeLimit: 140, steps: [
    { kind: 'hold', ...at('persiaran'), r: 4, hold: 4, need: 'foot', text: 'Rawat pesakit yang pengsan', fx: 'injured' },
    { kind: 'hold', ...at('klinik'), r: 4, hold: 2, text: 'Hantar pesakit ke Klinik Sejahtera' },
  ] },
  tentera: { id: 'tentera', title: 'Latihan Kecergasan', intro: 'Larian latihan: pantai, persiaran, Dataran dan Masjid. Berjalan kaki sahaja.', reward: 70, timeLimit: 80, steps: [
    { kind: 'reach', ...at('pantai'), r: 5, need: 'foot', text: 'Lari ke pantai' },
    { kind: 'reach', x: 0, z: 113, r: 5, need: 'foot', text: 'Lari ke persiaran' },
    { kind: 'reach', ...at('dataran'), r: 5, need: 'foot', text: 'Lari ke Dataran' },
    { kind: 'reach', ...at('masjid'), r: 5, need: 'foot', text: 'Lari ke depan Masjid' },
  ] },
  pantai: { id: 'pantai', title: 'Ronda Laut', intro: 'Bawa bot peronda ke tiga boya, kemudian kembali ke jeti.', reward: 90, steps: [
    { kind: 'reach', x: 60, z: 260, y: SEA_LEVEL, r: 9, need: 'boat', text: 'Ronda boya pertama (bot)' },
    { kind: 'reach', x: -110, z: 330, y: SEA_LEVEL, r: 9, need: 'boat', text: 'Ronda boya kedua (bot)' },
    { kind: 'reach', x: 40, z: 420, y: SEA_LEVEL, r: 9, need: 'boat', text: 'Ronda boya ketiga (bot)' },
    { kind: 'reach', x: -9, z: 182, y: SEA_LEVEL, r: 9, need: 'boat', text: 'Kembali ke jeti (bot)' },
  ] },
  kastam: { id: 'kastam', title: 'Pemeriksaan Kargo', intro: 'Periksa kargo di jeti dan laporkan di pejabat.', reward: 80, steps: [
    { kind: 'hold', ...at('jeti'), y: JETTY.deck, r: 3, hold: 4, text: 'Periksa kotak kargo di jeti', fx: 'crate' },
    { kind: 'hold', ...at('pejabat'), r: 4, hold: 2, text: 'Laporkan di pejabat' },
  ] },
  keselamatan: { id: 'keselamatan', title: 'Ronda Pusat Kewangan', intro: 'Imbas empat pusat semak di sekeliling menara.', reward: 60, steps: [
    { kind: 'hold', x: -45, z: -92, r: 4, hold: 2, text: 'Imbas pusat semak selatan' },
    { kind: 'hold', x: 0, z: -135, r: 4, hold: 2, text: 'Imbas pusat semak timur' },
    { kind: 'hold', x: -45, z: -180, r: 4, hold: 2, text: 'Imbas pusat semak utara' },
    { kind: 'hold', x: -90, z: -135, r: 4, hold: 2, text: 'Imbas pusat semak barat' },
  ] },
  helang: { id: 'helang', title: 'Ronda Udara', intro: 'Terbang melalui tiga gelang di langit Seri Bayu.', reward: 80, steps: [
    { kind: 'reach', x: 0, z: -90, y: 55, r: 6, text: 'Terbang melalui gelang pertama' },
    { kind: 'reach', x: 90, z: 0, y: 42, r: 6, text: 'Terbang melalui gelang kedua' },
    { kind: 'reach', x: -90, z: 100, y: 30, r: 6, text: 'Terbang melalui gelang ketiga' },
  ] },
  kilat: { id: 'kilat', title: 'Larian Kilat', intro: 'Pusing satu blok bandar dalam masa 30 saat.', reward: 80, timeLimit: 30, steps: [
    { kind: 'reach', x: 90, z: 100, r: 6, need: 'foot', text: 'Lari ke simpang Jalan Pantai timur' },
    { kind: 'reach', x: 90, z: 0, r: 6, need: 'foot', text: 'Lari ke simpang utara' },
    { kind: 'reach', x: -90, z: 0, r: 6, need: 'foot', text: 'Lari ke simpang Masjid' },
    { kind: 'reach', x: -90, z: 100, r: 6, need: 'foot', text: 'Lari ke simpang Jalan Pantai barat' },
  ] },
  gagah: { id: 'gagah', title: 'Simpang Sesak', intro: 'Hentak bumi di dua simpang untuk alihkan kenderaan yang menghalang.', reward: 80, steps: [
    { kind: 'power', x: 0, z: 0, r: 12, power: 'kuat', text: 'Guna Hentakan Bumi (Q) di simpang Pusat Bandar' },
    { kind: 'power', x: 90, z: 100, r: 12, power: 'kuat', text: 'Guna Hentakan Bumi (Q) di simpang Jalan Pantai' },
  ] },
  petir: { id: 'petir', title: 'Hidupkan Pencawang', intro: 'Tiga pencawang elektrik padam. Panah petir pada setiap satu.', reward: 80, steps: [
    { kind: 'power', x: 45, z: -4, r: 7, power: 'petir', text: 'Panah petir (Q) pada pencawang Jalan Bendahara', fx: 'spark' },
    { kind: 'power', x: -45, z: 95, r: 7, power: 'petir', text: 'Panah petir (Q) pada pencawang Jalan Pantai', fx: 'spark' },
    { kind: 'power', x: 135, z: -3, r: 7, power: 'petir', text: 'Panah petir (Q) pada pencawang timur', fx: 'spark' },
  ] },
  minda: { id: 'minda', title: 'Angkat Kereta', intro: 'Angkat kereta yang diletak salah dengan telekinesis.', reward: 80, steps: [
    { kind: 'power', x: -40, z: 106, r: 16, power: 'telekinesis', text: 'Angkat kereta di Jalan Pantai (tahan Q)' },
    { kind: 'power', x: 0, z: 0, dyn: 'parkedCar', r: 10, power: 'telekinesis', text: 'Angkat kereta yang diletak salah (tahan Q)' },
  ] },
  perisai: { id: 'perisai', title: 'Lindungi Orang Ramai', intro: 'Berdiri dengan perisai aktif di dua tempat ramai orang.', reward: 80, steps: [
    { kind: 'shield', x: -10, z: 113, r: 6, hold: 6, power: 'perisai', text: 'Aktifkan perisai (Q) di persiaran selama 6 saat' },
    { kind: 'shield', ...at('dataran'), r: 6, hold: 6, power: 'perisai', text: 'Aktifkan perisai (Q) di Dataran selama 6 saat' },
  ] },
};

/** Semakan data tugas (diuji). */
export function validateMission(m: MissionDef): string[] {
  const e: string[] = [];
  if (!m.steps.length) e.push(`${m.id}: tiada langkah`);
  if (!(m.reward > 0)) e.push(`${m.id}: ganjaran mesti positif`);
  for (const s of m.steps) {
    if (!(s.r > 0)) e.push(`${m.id}: radius`);
    if ((s.kind === 'hold' || s.kind === 'shield') && !(s.hold! > 0)) e.push(`${m.id}: tempoh tahan`);
    if ((s.kind === 'power' || s.kind === 'shield') && !s.power) e.push(`${m.id}: kuasa tiada`);
    if (Math.abs(s.x) > 700 || Math.abs(s.z) > 700) e.push(`${m.id}: luar peta`);
  }
  return e;
}

/** Keadaan tugas tulen - tiada grafik (diuji). */
export class MissionState {
  step = 0;
  holdT = 0;
  timeLeft = 0;
  done = false;
  failed = false;
  constructor(readonly def: MissionDef) {
    this.timeLeft = def.timeLimit ?? 0;
  }
  get current(): Step | null { return this.done || this.failed ? null : this.def.steps[this.step] ?? null; }
  /** syarat langkah semasa dipenuhi? */
  inside(s: Step, px: number, py: number, pz: number): boolean {
    const d = Math.hypot(px - s.x, pz - s.z);
    if (s.y !== undefined && s.kind === 'reach' && s.y > 5) return Math.hypot(d, py - s.y) < s.r;
    return d < s.r;
  }
  /** Maju langkah. Pulangkan 'step' bila satu langkah selesai, 'done' bila tamat, 'fail' bila masa tamat. */
  tick(dt: number, p: { x: number; y: number; z: number }, mode: 'foot' | 'car' | 'boat' | 'moto' | 'other', holding: boolean, powerActive: boolean): 'none' | 'step' | 'done' | 'fail' {
    const s = this.current;
    if (!s) return 'none';
    if (this.def.timeLimit) {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) { this.failed = true; return 'fail'; }
    }
    const modeOk = !s.need || s.need === mode || (s.need === 'car' && mode === 'moto');
    const inside = modeOk && this.inside(s, p.x, p.y, p.z);
    let complete = false;
    if (s.kind === 'reach') complete = inside;
    else if (s.kind === 'hold' || s.kind === 'shield') {
      const ok = inside && (s.kind === 'hold' ? holding : powerActive);
      this.holdT = ok ? this.holdT + dt : Math.max(0, this.holdT - dt * 2);
      complete = this.holdT >= s.hold!;
    }
    if (!complete) return 'none';
    return this.advance();
  }
  /** kuasa dipakai pada (x,z) */
  powerUsed(id: PowerId, x: number, z: number): 'none' | 'step' | 'done' {
    const s = this.current;
    if (!s || s.kind !== 'power' || s.power !== id) return 'none';
    if (Math.hypot(x - s.x, z - s.z) > s.r) return 'none';
    return this.advance();
  }
  private advance(): 'step' | 'done' {
    this.step++;
    this.holdT = 0;
    if (this.step >= this.def.steps.length) { this.done = true; return 'done'; }
    return 'step';
  }
  /** Ketinggian dasar penanda */
  static baseY(s: Step): number {
    if (s.y !== undefined && s.y <= 5) return s.y;
    return groundHeight(s.x, s.z);
  }
}
