/**
 * Susun atur bandar rekaan "Seri Bayu" (Malaysia) - FASA 1: satu kawasan pusat bandar tepi pantai.
 * Paksi: +x = timur, +z = selatan (arah laut).
 */
export const ROAD_W = 14;
export const COAST_ROAD_W = 16;
export const ROADS_X = [-180, -90, 0, 90, 180];
export const ROADS_Z = [-180, -90, 0];
export const COAST_ROAD_Z = 100;
export const PROMENADE = { z0: 108, z1: 118 };
export const BEACH = { z0: 118, z1: 175 };
export const BOUNDS = { x0: -200, x1: 200, z0: -200, z1: 172 };
export const CURB_H = 0.15;
/** Dasar laut: pasir landai sehingga zDrop, menjunam ke y sehingga zFlat */
export const SEABED = { zDrop: 160, zFlat: 200, y: -5 };
/** Had laut untuk bot */
export const SEA_BOUND = 620;
/** Pemain berjalan kaki tak boleh melepasi garis ini di dalam air (belum ada renang) */
export const WADE_LIMIT_Z = 162;
/** Jeti kayu dari pantai ke laut, sejajar bukaan pagar persiaran di x=0 */
export const JETTY = { x: 0, w: 3, z1: 205, deck: 0.5 };

export type BlockKind = 'hotel' | 'shophouse' | 'dataran' | 'condo' | 'office' | 'mosque' | 'towers';

export interface Block {
  bx: number;
  bz: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  kind: BlockKind;
}

const KINDS: BlockKind[][] = [
  // bz=0 (paling utara)
  ['towers', 'towers', 'office', 'towers'],
  // bz=1
  ['office', 'mosque', 'shophouse', 'office'],
  // bz=2 (tepi pantai)
  ['hotel', 'shophouse', 'dataran', 'condo'],
];

export function getBlocks(): Block[] {
  const zEdges = [...ROADS_Z, COAST_ROAD_Z];
  const blocks: Block[] = [];
  for (let bz = 0; bz < 3; bz++) {
    for (let bx = 0; bx < 4; bx++) {
      const z1Road = bz === 2 ? COAST_ROAD_W / 2 : ROAD_W / 2;
      blocks.push({
        bx, bz,
        x0: ROADS_X[bx] + ROAD_W / 2,
        x1: ROADS_X[bx + 1] - ROAD_W / 2,
        z0: zEdges[bz] + ROAD_W / 2,
        z1: zEdges[bz + 1] - z1Road,
        kind: KINDS[bz][bx],
      });
    }
  }
  return blocks;
}

export const ZONE_NAMES: Record<BlockKind, string> = {
  hotel: 'Persiaran Bayu',
  shophouse: 'Jalan Bendahara',
  dataran: 'Dataran Seri Bayu',
  condo: 'Taman Teluk Indah',
  office: 'Pusat Bandar Seri Bayu',
  mosque: 'Masjid Seri Bayu',
  towers: 'Pusat Kewangan Seri Bayu',
};

/** Kecerunan pasir pantai (sama dengan city.ts) */
export const BEACH_SLOPE = 0.015;

let blockCache: Block[] | null = null;
/** Ketinggian permukaan berjalan di (x,z): jalan 0, kaki lima/persiaran CURB_H, pasir menurun ke laut. */
export function groundHeight(x: number, z: number): number {
  if (z >= BEACH.z0) return 0.12 - (Math.min(z, SEABED.zDrop) - BEACH.z0) * BEACH_SLOPE;
  if (z >= PROMENADE.z0) return CURB_H;
  blockCache ??= getBlocks();
  for (const b of blockCache) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return CURB_H;
  return 0;
}

/** Nama lokasi untuk HUD berdasarkan kedudukan pemain. */
export function zoneName(x: number, z: number): string {
  if (z >= BEACH.z0) return 'Pantai Seri Bayu';
  if (z >= PROMENADE.z0) return 'Persiaran Pantai';
  if (z > COAST_ROAD_Z - COAST_ROAD_W / 2) return 'Jalan Pantai';
  if (x < BOUNDS.x0 + 13 || x > BOUNDS.x1 - 13 || z < BOUNDS.z0 + 13) return 'Pinggir Bandar';
  for (const b of getBlocks()) {
    if (x >= b.x0 - ROAD_W / 2 && x <= b.x1 + ROAD_W / 2 && z >= b.z0 - ROAD_W / 2 && z <= b.z1 + ROAD_W / 2) {
      return ZONE_NAMES[b.kind];
    }
  }
  return 'Seri Bayu';
}

/** Tempat khas di bandar (FASA 5). Kedudukan diisi oleh city.ts semasa membina rumah kedai. */
export type LandmarkId = 'bank' | 'balai' | 'klinik' | 'butik';
export interface Landmark {
  id: LandmarkId;
  /** depan pintu (di bawah kaki lima) */
  x: number; z: number;
  /** tepi jalan di hadapan kedai (tempat dilepaskan/keluar) */
  fx: number; fz: number;
  yaw: number;
}
export const LANDMARK_NAMES: Record<LandmarkId, string> = {
  bank: 'Bank Seri Bayu',
  balai: 'Balai Polis Seri Bayu',
  klinik: 'Klinik Sejahtera',
  butik: 'Butik Gaya',
};
