import type { Look, Outfit } from './humanoid';

/**
 * Senarai watak yang boleh dipilih: orang awam, badan beruniform dan superhero ASLI.
 * Semua nama, lencana dan kostum ialah rekaan sendiri (tiada logo/agensi/superhero sebenar).
 * Tambah watak baru di sini sahaja.
 */

export type RoleCategory = 'awam' | 'uniform' | 'hero';
export type PowerId = 'terbang' | 'laju' | 'kuat' | 'petir' | 'telekinesis' | 'perisai';

export interface RoleDef {
  id: string;
  name: string;
  category: RoleCategory;
  desc: string;
  /** pakaian asas */
  shirt: string;
  pants: string;
  shoes: string;
  outfit: Outfit;
  /** orang awam boleh pilih warna baju & seluar sendiri */
  custom: boolean;
  /** kenderaan sendiri (id dalam vehicles.json) - diletak berhampiran bila watak dipilih */
  vehicle?: string;
  /** id tugas (src/missions/missions.ts) */
  mission: string;
  power?: PowerId;
  /** skala tinggi tambahan (cth wira kuat lebih besar) */
  heightMul?: number;
}

export const CATEGORY_LABEL: Record<RoleCategory, string> = { awam: 'Orang Awam', uniform: 'Beruniform', hero: 'Superhero' };

export const ROLES: RoleDef[] = [
  // ---------------- Orang awam ----------------
  { id: 'pelajar', name: 'Pelajar', category: 'awam', desc: 'Pelajar kolej yang suka merayau bandar. Ada motosikal kapcai sendiri.',
    shirt: '#f4f4f4', pants: '#1f2f5a', shoes: '#e9e9e9', outfit: { backpack: 'beg', packColor: '#c0392b' }, custom: true, vehicle: 'kapcai', mission: 'pelajar' },
  { id: 'pejabat', name: 'Pekerja Pejabat', category: 'awam', desc: 'Bekerja di menara Pusat Kewangan. Kemeja lengan panjang dan tali leher.',
    shirt: '#cfe0f2', pants: '#2b2d33', shoes: '#1b1b1b', outfit: { sleeves: 'panjang', collar: '#cfe0f2', tie: '#7a1f2b', belt: '#141414' }, custom: true, vehicle: 'hatch', mission: 'pejabat' },
  { id: 'peniaga', name: 'Peniaga', category: 'awam', desc: 'Berniaga di Jalan Bendahara. Ada van untuk angkut stok.',
    shirt: '#e67e22', pants: '#3a3a3a', shoes: '#5a4632', outfit: { apron: '#2e7d5b' }, custom: true, vehicle: 'van', mission: 'peniaga' },
  { id: 'penghantar', name: 'Penghantar Makanan', category: 'awam', desc: 'Rider "BayuMakan" (rekaan) dengan kotak makanan di belakang.',
    shirt: '#ff4d6d', pants: '#22252c', shoes: '#1b1b1b', outfit: { hat: 'cap', hatColor: '#ff4d6d', backpack: 'kotak', packColor: '#ff4d6d', sleeves: 'panjang' }, custom: false, vehicle: 'kapcai', mission: 'penghantar' },
  { id: 'pelancong', name: 'Pelancong', category: 'awam', desc: 'Datang bercuti ke Seri Bayu. Topi, kaca mata hitam dan kamera.',
    shirt: '#4fc3f7', pants: '#c8b28a', shoes: '#e9e9e9', outfit: { hat: 'sunhat', hatColor: '#e8d49a', shorts: true, glasses: '#111111', camera: true }, custom: true, mission: 'pelancong' },
  { id: 'mekanik', name: 'Mekanik', category: 'awam', desc: 'Mekanik bengkel dengan baju kerja sepasang dan sarung tangan.',
    shirt: '#2f4b7c', pants: '#2f4b7c', shoes: '#2b2b2b', outfit: { sleeves: 'panjang', gloves: '#2b2b2b', belt: '#141414', hat: 'cap', hatColor: '#2f4b7c' }, custom: true, vehicle: 'pickup', mission: 'mekanik' },
  { id: 'petani', name: 'Petani', category: 'awam', desc: 'Petani dari pinggir bandar. Bertopi caping dan berbut getah.',
    shirt: '#8a9a5b', pants: '#4b3b2a', shoes: '#2b2b2b', outfit: { sleeves: 'panjang', hat: 'caping', hatColor: '#d9c38a', boots: '#2b2b2b' }, custom: true, vehicle: 'pickup', mission: 'petani' },

  // ---------------- Beruniform (lencana rekaan) ----------------
  { id: 'polis', name: 'Polis', category: 'uniform', desc: 'Polis Seri Bayu (rekaan). Kereta peronda dengan siren (G).',
    shirt: '#1e2f55', pants: '#1e2f55', shoes: '#111111', outfit: { hat: 'peak', hatColor: '#1e2f55', badge: '#e0b84a', belt: '#111111' }, custom: false, vehicle: 'polis', mission: 'polis' },
  { id: 'bomba', name: 'Bomba', category: 'uniform', desc: 'Pasukan bomba Seri Bayu. Topi keledar merah dan jentera bomba.',
    shirt: '#232a35', pants: '#232a35', shoes: '#111111', outfit: { sleeves: 'panjang', hat: 'helmet', hatColor: '#c62828', stripes: '#f6e05e', gloves: '#3a3a3a', boots: '#111111' }, custom: false, vehicle: 'bomba', mission: 'bomba' },
  { id: 'paramedik', name: 'Paramedik', category: 'uniform', desc: 'Pasukan perubatan kecemasan dengan ambulans.',
    shirt: '#1b7f5b', pants: '#14523c', shoes: '#111111', outfit: { stripes: '#e8f5e9', badge: '#ffffff', gloves: '#9fd3ff' }, custom: false, vehicle: 'ambulans', mission: 'paramedik' },
  { id: 'tentera', name: 'Tentera', category: 'uniform', desc: 'Askar latihan dengan beret dan trak peronda.',
    shirt: '#4b5320', pants: '#4b5320', shoes: '#111111', outfit: { sleeves: 'panjang', hat: 'beret', hatColor: '#6b1f2a', boots: '#111111', belt: '#2b2b1b' }, custom: false, vehicle: 'tentera', mission: 'tentera' },
  { id: 'pantai', name: 'Pengawal Pantai', category: 'uniform', desc: 'Menjaga laut Seri Bayu dengan bot peronda.',
    shirt: '#ff7a00', pants: '#1c2541', shoes: '#111111', outfit: { hat: 'cap', hatColor: '#1c2541', badge: '#ffffff' }, custom: false, vehicle: 'botPantai', mission: 'pantai' },
  { id: 'kastam', name: 'Kastam', category: 'uniform', desc: 'Pegawai pemeriksa barang di jeti. SUV kastam dengan siren.',
    shirt: '#f1f1f1', pants: '#1c2541', shoes: '#111111', outfit: { hat: 'peak', hatColor: '#1c2541', badge: '#e0b84a', belt: '#111111' }, custom: false, vehicle: 'kastam', mission: 'kastam' },
  { id: 'keselamatan', name: 'Pengawal Keselamatan', category: 'uniform', desc: 'Menjaga menara Pusat Kewangan. Motosikal dengan lampu amaran.',
    shirt: '#e8e8e8', pants: '#1e2f55', shoes: '#111111', outfit: { hat: 'peak', hatColor: '#1e2f55', badge: '#c0c7d0', belt: '#111111' }, custom: false, vehicle: 'keselamatan', mission: 'keselamatan' },

  // ---------------- Superhero asli ----------------
  { id: 'helang', name: 'Helang Merah', category: 'hero', desc: 'Terbang tinggi di langit Seri Bayu. Q: terbang / mendarat. Space naik, Ctrl turun, Shift laju.',
    shirt: '#c62828', pants: '#8e1b1b', shoes: '#f4c430', outfit: { sleeves: 'panjang', cape: '#8e0000', mask: '#8e0000', emblem: ['#f4c430', '#8e0000'], gloves: '#f4c430', boots: '#f4c430' }, custom: false, mission: 'helang', power: 'terbang' },
  { id: 'kilat', name: 'Kilat Bayu', category: 'hero', desc: 'Lari sepantas kilat. Q: hidup/matikan larian kilat.',
    shirt: '#f9c80e', pants: '#1b263b', shoes: '#f9c80e', outfit: { sleeves: 'panjang', mask: '#1b263b', emblem: ['#1b263b', '#f9c80e'], gloves: '#1b263b', boots: '#f9c80e' }, custom: false, mission: 'kilat', power: 'laju' },
  { id: 'gagah', name: 'Gagah Besi', category: 'hero', desc: 'Kuat luar biasa. Q: hentakan bumi yang menolak kereta. Lompatan tinggi.',
    shirt: '#455a64', pants: '#263238', shoes: '#ff8f00', outfit: { sleeves: 'panjang', emblem: ['#ff8f00', '#263238'], gloves: '#ff8f00', boots: '#ff8f00', belt: '#ff8f00' }, custom: false, mission: 'gagah', power: 'kuat', heightMul: 1.08 },
  { id: 'petir', name: 'Petir Senja', category: 'hero', desc: 'Mengawal petir. Q: panah petir ke arah sasaran tengah skrin.',
    shirt: '#3949ab', pants: '#1a237e', shoes: '#00e5ff', outfit: { sleeves: 'panjang', cape: '#1a237e', mask: '#1a237e', emblem: ['#00e5ff', '#1a237e'], gloves: '#00e5ff', boots: '#1a237e' }, custom: false, mission: 'petir', power: 'petir' },
  { id: 'minda', name: 'Puteri Minda', category: 'hero', desc: 'Telekinesis. Tahan Q pada kereta untuk angkat, lepas Q untuk lontar.',
    shirt: '#6a1b9a', pants: '#4a148c', shoes: '#f48fb1', outfit: { sleeves: 'panjang', mask: '#f48fb1', emblem: ['#f48fb1', '#4a148c'], gloves: '#f48fb1', boots: '#4a148c' }, custom: false, mission: 'minda', power: 'telekinesis' },
  { id: 'perisai', name: 'Perisai Nur', category: 'hero', desc: 'Perisai tenaga yang menolak kenderaan dan melindungi diri. Q: hidup/matikan perisai.',
    shirt: '#00897b', pants: '#004d40', shoes: '#e0f7fa', outfit: { sleeves: 'panjang', cape: '#004d40', emblem: ['#e0f7fa', '#00897b'], gloves: '#e0f7fa', boots: '#e0f7fa' }, custom: false, mission: 'perisai', power: 'perisai' },
];

export const ROLE_BY_ID: Record<string, RoleDef> = Object.fromEntries(ROLES.map((r) => [r.id, r]));

export const SKIN_TONES = ['#f3cfb0', '#e6b48f', '#d19a72', '#b57d55', '#94603d', '#74462b', '#5a3420'];
export const HAIR_COLORS = ['#120d0a', '#2b1d14', '#5a4632', '#8a6a4a', '#c9c2b8'];
export const TUDUNG_COLORS = ['#f4acb7', '#ffd6a5', '#cdb4db', '#a2d2ff', '#ffffff', '#222222', '#b5838d', '#264653'];
export const SHIRT_COLORS = ['#f4f4f4', '#222222', '#e63946', '#457b9d', '#1d3557', '#ffb703', '#2a9d8f', '#8338ec', '#ff006e', '#6a994e', '#f4acb7', '#e67e22'];
export const PANTS_COLORS = ['#22252c', '#1f2f5a', '#4a4036', '#6b6b6b', '#c8b28a', '#5e503f', '#3d405b'];

/** Pilihan pemain sendiri (disimpan dalam localStorage). */
export interface Custom {
  body: 'lelaki' | 'perempuan';
  skin: string;
  hairStyle: Look['hairStyle'];
  hair: string;
  shirt?: string;
  pants?: string;
  height: number;
}

export interface CharacterChoice { role: string; custom: Custom }

export const DEFAULT_CHOICE: CharacterChoice = {
  role: 'pelajar',
  custom: { body: 'lelaki', skin: '#b57d55', hairStyle: 'pendek', hair: '#120d0a', height: 1 },
};

/** Sahkan pilihan yang dibaca dari storan (data lama/rosak jadi lalai). */
export function sanitizeChoice(c: unknown): CharacterChoice {
  const d = DEFAULT_CHOICE;
  if (!c || typeof c !== 'object') return structuredClone(d);
  const o = c as Partial<CharacterChoice>;
  const role = typeof o.role === 'string' && ROLE_BY_ID[o.role] ? o.role : d.role;
  const cu = (o.custom ?? {}) as Partial<Custom>;
  const hex = (v: unknown, def: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : def);
  const body = cu.body === 'perempuan' ? 'perempuan' : 'lelaki';
  let hairStyle: Look['hairStyle'] = (['pendek', 'panjang', 'botak', 'tudung'] as const).includes(cu.hairStyle as Look['hairStyle']) ? cu.hairStyle! : 'pendek';
  if (hairStyle === 'tudung' && body !== 'perempuan') hairStyle = 'pendek';
  const height = typeof cu.height === 'number' && isFinite(cu.height) ? Math.min(1.08, Math.max(0.9, cu.height)) : 1;
  return {
    role,
    custom: {
      body, hairStyle, height,
      skin: hex(cu.skin, d.custom.skin),
      hair: hex(cu.hair, d.custom.hair),
      shirt: cu.shirt === undefined ? undefined : hex(cu.shirt, ROLE_BY_ID[role].shirt),
      pants: cu.pants === undefined ? undefined : hex(cu.pants, ROLE_BY_ID[role].pants),
    },
  };
}

/** Gabung watak + pilihan pemain jadi rupa lengkap untuk buildHumanoid. */
export function lookFor(choice: CharacterChoice): Look {
  const r = ROLE_BY_ID[choice.role] ?? ROLE_BY_ID[DEFAULT_CHOICE.role];
  const c = choice.custom;
  const shirt = r.custom && c.shirt ? c.shirt : r.shirt;
  let pants = r.custom && c.pants ? c.pants : r.pants;
  // baju kerja sepasang: seluar ikut warna baju
  if (r.id === 'mekanik' && c.shirt) pants = c.shirt;
  const outfit: Outfit = { ...r.outfit };
  if (outfit.collar) outfit.collar = shirt;
  return {
    skin: c.skin, shirt, pants, shoes: r.shoes, hair: c.hair,
    hairStyle: c.hairStyle === 'tudung' && c.body !== 'perempuan' ? 'pendek' : c.hairStyle,
    body: c.body,
    height: c.height * (r.heightMul ?? 1),
    outfit,
  };
}
