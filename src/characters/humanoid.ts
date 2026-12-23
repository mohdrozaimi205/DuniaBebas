import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Watak manusia licin: semua bahagian badan digabung jadi SATU SkinnedMesh dengan rangka tulang.
 * Satu watak = satu draw call, jadi boleh letak ramai NPC (FASA 3) tanpa beratkan laptop.
 */

export interface Look {
  skin: string;
  shirt: string;
  pants: string;
  shoes: string;
  hair: string;
  hairStyle: 'pendek' | 'panjang' | 'botak' | 'tudung';
  body: 'lelaki' | 'perempuan';
  height?: number; // skala, 1 = 1.78m
  /** aksesori & pakaian khas (watak pilihan pemain sahaja; orang ramai tiada) */
  outfit?: Outfit;
}

/** Pakaian/aksesori tambahan. Semua pilihan; warna dalam hex. */
export interface Outfit {
  sleeves?: 'pendek' | 'panjang';
  shorts?: boolean;
  collar?: string;
  tie?: string;
  hat?: 'cap' | 'peak' | 'helmet' | 'beret' | 'caping' | 'sunhat';
  hatColor?: string;
  stripes?: string;
  belt?: string;
  badge?: string;
  backpack?: 'beg' | 'kotak';
  packColor?: string;
  apron?: string;
  cape?: string;
  mask?: string;
  /** [luar, dalam] simbol di dada */
  emblem?: [string, string];
  gloves?: string;
  boots?: string;
  glasses?: string;
  camera?: boolean;
}

export const DEFAULT_LOOK: Look = {
  skin: '#b98260', shirt: '#2d6e9e', pants: '#2a2c33', shoes: '#e9e9e9', hair: '#16110d', hairStyle: 'pendek', body: 'lelaki',
};

export const HIP_Y = 0.93;

/** Tulang yang digerakkan oleh animasi */
export interface Rig {
  hips: THREE.Bone;
  spine: THREE.Bone;
  head: THREE.Bone;
  armL: THREE.Bone; foreL: THREE.Bone;
  armR: THREE.Bone; foreR: THREE.Bone;
  legL: THREE.Bone; shinL: THREE.Bone;
  legR: THREE.Bone; shinR: THREE.Bone;
}

const enum B { hips, spine, head, armL, foreL, armR, foreR, legL, shinL, legR, shinR }

export interface Humanoid {
  mesh: THREE.SkinnedMesh;
  rig: Rig;
}

/** Peranan warna setiap bahagian: NPC ramai tukar warna ikut instance, pemain guna warna tetap. */
export type PartRole = 'skin' | 'shirt' | 'pants' | 'shoes' | 'hair' | 'fixed';
export const ROLE_INDEX: Record<PartRole, number> = { skin: 0, shirt: 1, pants: 2, shoes: 3, hair: 4, fixed: 5 };
export interface BodyPart { geo: THREE.BufferGeometry; bone: number; role: PartRole; color: string }

/** Kedudukan sendi (ruang model, rehat) - sama dengan rangka tulang di bawah. */
export function jointPivots(body: Look['body']) {
  const sh = body === 'perempuan' ? 0.175 : 0.2;
  return { sh, hips: HIP_Y, spine: HIP_Y + 0.05, head: HIP_Y + 0.62, shoulder: HIP_Y + 0.52, elbow: HIP_Y + 0.23, hipJoint: HIP_Y - 0.04, knee: HIP_Y - 0.47 };
}

/**
 * Bahagian badan. detail 0 = versi ringan untuk NPC jauh (kurang segi tiga, tiada mata/telinga/jari).
 */
export function humanoidParts(look: Look, detail = 1): BodyPart[] {
  if (STYLE === 'blok') return blokParts(look, detail);
  const fem = look.body === 'perempuan';
  const sh = fem ? 0.175 : 0.2; // separuh lebar bahu
  // 1 = pemain (penuh), 0.5 = NPC dekat, 0 = NPC jauh
  const full = detail >= 1;
  const fine = detail >= 0.5;
  const radial = full ? 12 : fine ? 8 : 5;
  const small = full ? 8 : 5;
  const parts: BodyPart[] = [];
  const o: Outfit = look.outfit ?? {};
  const roleOf = (c: string): PartRole =>
    c === look.skin ? 'skin' : c === look.shirt ? 'shirt' : c === look.pants ? 'pants' : c === look.shoes ? 'shoes' : c === look.hair ? 'hair' : 'fixed';

  function add(g: THREE.BufferGeometry, bone: B, color: string, m?: THREE.Matrix4): void {
    const geo = g.index ? g.toNonIndexed() : g;
    if (m) geo.applyMatrix4(m);
    geo.deleteAttribute('uv');
    parts.push({ geo, bone, role: roleOf(color), color });
  }
  const M = (x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) =>
    new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(sx, sy, sz),
    );
  const sphere = (seg = radial) => new THREE.SphereGeometry(1, seg, Math.max(full ? 6 : 4, seg * 0.75 | 0));
  const capsule = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, full ? 4 : fine ? 2 : 1, radial);

  // ---- Badan (torso) dengan profil pinggang-dada ----
  const prof = fem
    ? [[0.135, 0], [0.13, 0.1], [0.12, 0.2], [0.15, 0.32], [0.16, 0.42], [0.15, 0.5], [0.1, 0.56], [0.05, 0.58]]
    : [[0.145, 0], [0.145, 0.1], [0.155, 0.22], [0.185, 0.36], [0.195, 0.46], [0.17, 0.53], [0.1, 0.57], [0.05, 0.59]];
  const torso = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), radial + 4);
  add(torso, B.spine, look.shirt, M(0, 0.95, 0, 1, 1, 0.62));
  // pinggul / punggung
  add(sphere(), B.hips, look.pants, M(0, 0.93, -0.005, fem ? 0.175 : 0.16, 0.12, 0.11));
  // leher & kepala
  add(new THREE.CylinderGeometry(0.048, 0.055, 0.12, radial), B.head, look.skin, M(0, 1.57, 0));
  add(sphere(full ? 16 : fine ? 10 : 7), B.head, look.skin, M(0, 1.7, 0.005, 0.098, 0.118, 0.11));
  add(sphere(), B.head, look.skin, M(0, 1.635, 0.025, 0.075, 0.07, 0.08)); // rahang
  if (fine) {
    add(new THREE.ConeGeometry(0.017, 0.045, 6), B.head, look.skin, M(0, 1.69, 0.115, 1, 1, 1, Math.PI / 2));
    for (const s of [-1, 1]) {
      add(sphere(small), B.head, '#1a1410', M(s * 0.036, 1.715, 0.098, 0.013, 0.011, 0.008)); // mata
      add(sphere(small), B.head, look.hair, M(s * 0.038, 1.738, 0.1, 0.022, 0.006, 0.008)); // kening
      add(sphere(small), B.head, look.skin, M(s * 0.1, 1.7, -0.005, 0.014, 0.03, 0.022)); // telinga
    }
    add(sphere(small), B.head, '#8a4a3c', M(0, 1.645, 0.098, 0.022, 0.006, 0.006)); // bibir
  }
  // rambut
  if (look.hairStyle === 'tudung') {
    add(sphere(full ? 16 : fine ? 10 : 7), B.head, look.hair, M(0, 1.7, -0.005, 0.112, 0.13, 0.122));
    add(new THREE.ConeGeometry(0.2, 0.32, radial, 1, true), B.spine, look.hair, M(0, 1.5, -0.01, 1, 1, 0.75));
    // muka terbuka: lukis semula muka sedikit ke hadapan
    add(sphere(full ? 12 : fine ? 8 : 5), B.head, look.skin, M(0, 1.685, 0.04, 0.075, 0.095, 0.075));
    if (fine) for (const s of [-1, 1]) add(sphere(small), B.head, '#1a1410', M(s * 0.032, 1.705, 0.112, 0.012, 0.01, 0.006));
  } else if (look.hairStyle !== 'botak') {
    const cap = new THREE.SphereGeometry(1, full ? 16 : fine ? 10 : 7, full ? 10 : fine ? 6 : 4, 0, Math.PI * 2, 0, Math.PI * 0.58);
    add(cap, B.head, look.hair, M(0, 1.705, -0.012, 0.106, 0.125, 0.12, -0.25));
    if (look.hairStyle === 'panjang') {
      add(capsule(0.09, 0.22), B.head, look.hair, M(0, 1.56, -0.07, 1.15, 1, 0.55));
    }
  }

  // ---- Lengan ----
  for (const s of [-1, 1] as const) {
    const L = s < 0;
    const arm = L ? B.armL : B.armR, fore = L ? B.foreL : B.foreR;
    add(sphere(), arm, look.shirt, M(s * (sh - 0.01), 1.44, 0, 0.072, 0.07, 0.075)); // bahu
    add(capsule(0.06, 0.12), arm, look.shirt, M(s * sh, 1.37, 0)); // lengan baju
    const longSl = o.sleeves === 'panjang';
    const hand = o.gloves ?? look.skin;
    add(capsule(longSl ? 0.052 : 0.047, 0.2), arm, longSl ? look.shirt : look.skin, M(s * sh, 1.3, 0));
    add(capsule(longSl ? 0.047 : 0.042, 0.2), fore, longSl ? look.shirt : look.skin, M(s * sh, 1.02, 0));
    if (o.gloves) add(capsule(0.05, 0.05), fore, o.gloves, M(s * sh, 0.9, 0)); // manset sarung tangan
    if (o.stripes && longSl) add(new THREE.TorusGeometry(0.05, 0.012, 4, radial), fore, o.stripes, M(s * sh, 1.0, 0, 1, 1, 1, Math.PI / 2));
    add(sphere(), fore, hand, M(s * sh, 0.84, 0.01, 0.03, 0.07, 0.048)); // tapak tangan
    if (fine) add(capsule(0.012, 0.03), fore, hand, M(s * (sh - 0.035), 0.87, 0.03, 1, 1, 1, 0.3, 0, s * 0.4)); // ibu jari
  }

  // ---- Kaki ----
  for (const s of [-1, 1] as const) {
    const L = s < 0;
    const leg = L ? B.legL : B.legR, shin = L ? B.shinL : B.shinR;
    const x = s * 0.09;
    add(capsule(fem ? 0.078 : 0.075, 0.3), leg, look.pants, M(x, 0.67, 0));
    add(capsule(o.shorts ? 0.05 : 0.058, 0.32), shin, o.shorts ? look.skin : look.pants, M(x, 0.26, 0));
    if (o.shorts) add(capsule(0.08, 0.06), leg, look.pants, M(x, 0.5, 0)); // hujung seluar pendek
    if (o.boots) add(capsule(0.066, 0.18), shin, o.boots, M(x, 0.17, 0));
    if (o.stripes) add(new THREE.TorusGeometry(o.boots ? 0.068 : 0.062, 0.013, 4, radial), shin, o.stripes, M(x, o.boots ? 0.34 : 0.3, 0, 1, 1, 1, Math.PI / 2));
    add(capsule(0.046, 0.15), shin, o.boots ?? look.shoes, M(x, 0.05, 0.045, 1, 0.85, 1, Math.PI / 2));
    if (fine) add(new THREE.BoxGeometry(0.095, 0.02, 0.25), shin, '#3a3a3a', M(x, 0.012, 0.045));
  }
  if (look.outfit) addOutfit(look, o, add, M, sphere, capsule, radial, fem);
  return parts;
}

type AddFn = (g: THREE.BufferGeometry, bone: B, color: string, m?: THREE.Matrix4) => void;
type MFn = (x: number, y: number, z: number, sx?: number, sy?: number, sz?: number, rx?: number, ry?: number, rz?: number) => THREE.Matrix4;

/** Jejari badan (sebelum skala z 0.62) pada ketinggian y, untuk letak aksesori rapat ke badan. */
function torsoRadius(fem: boolean, y: number): number {
  const prof = fem
    ? [[0.135, 0], [0.13, 0.1], [0.12, 0.2], [0.15, 0.32], [0.16, 0.42], [0.15, 0.5], [0.1, 0.56]]
    : [[0.145, 0], [0.145, 0.1], [0.155, 0.22], [0.185, 0.36], [0.195, 0.46], [0.17, 0.53], [0.1, 0.57]];
  const t = y - 0.95;
  for (let i = 1; i < prof.length; i++) {
    if (t <= prof[i][1]) {
      const [r0, y0] = prof[i - 1], [r1, y1] = prof[i];
      return r0 + ((r1 - r0) * (t - y0)) / (y1 - y0);
    }
  }
  return prof[prof.length - 1][0];
}

/** Topi, jalur reflektif, lencana, beg, apron, jubah, topeng, simbol dada dan lain-lain. */
function addOutfit(
  look: Look, o: Outfit, add: AddFn, M: MFn,
  sphere: (seg?: number) => THREE.BufferGeometry, capsule: (r: number, len: number) => THREE.BufferGeometry,
  radial: number, fem: boolean,
): void {
  const ZS = 0.62;
  const front = (y: number) => torsoRadius(fem, y) * ZS;
  const tud = look.hairStyle === 'tudung';
  const hk = tud ? 1.1 : look.hairStyle === 'panjang' ? 1.04 : 1; // topi lebih besar di atas tudung
  const hc = o.hatColor ?? '#222222';
  // ---- topi ----
  if (o.hat === 'cap') {
    add(new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), B.head, hc, M(0, 1.735, -0.005, 0.112 * hk, 0.09 * hk, 0.124 * hk));
    add(new THREE.CylinderGeometry(0.085, 0.085, 0.012, 14), B.head, hc, M(0, 1.742, 0.11 * hk, 1, 1, 0.75, 0.12));
  } else if (o.hat === 'peak') {
    add(new THREE.CylinderGeometry(0.128 * hk, 0.112 * hk, 0.075, 16), B.head, hc, M(0, 1.8, -0.005));
    add(new THREE.CylinderGeometry(0.114 * hk, 0.114 * hk, 0.03, 16), B.head, '#111111', M(0, 1.765, -0.005));
    add(new THREE.CylinderGeometry(0.085, 0.085, 0.01, 14, 1, false, -Math.PI / 2, Math.PI), B.head, '#111111', M(0, 1.752, 0.06 * hk, 1, 1, 1.1, 0.25));
    if (look.outfit?.badge) add(sphere(8), B.head, look.outfit.badge, M(0, 1.795, 0.118 * hk, 0.02, 0.022, 0.008));
  } else if (o.hat === 'helmet') {
    add(new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), B.head, hc, M(0, 1.72, -0.01, 0.135 * hk, 0.14 * hk, 0.145 * hk));
    add(new THREE.CylinderGeometry(0.17 * hk, 0.18 * hk, 0.02, 18), B.head, hc, M(0, 1.71, -0.03, 1, 1, 1.12));
    add(new THREE.BoxGeometry(0.06, 0.05, 0.01), B.head, '#f6e05e', M(0, 1.8, 0.14 * hk, 1, 1, 1, -0.4));
  } else if (o.hat === 'beret') {
    add(sphere(14), B.head, hc, M(-0.015, 1.8, -0.005, 0.125 * hk, 0.04, 0.13 * hk, 0, 0, 0.18));
    add(sphere(8), B.head, '#e0b84a', M(0.06, 1.79, 0.1 * hk, 0.016, 0.018, 0.008));
  } else if (o.hat === 'caping') {
    add(new THREE.ConeGeometry(0.3, 0.15, radial + 6), B.head, hc, M(0, 1.86, 0));
  } else if (o.hat === 'sunhat') {
    add(new THREE.CylinderGeometry(0.1 * hk, 0.115 * hk, 0.09, 16), B.head, hc, M(0, 1.8, -0.005));
    add(new THREE.CylinderGeometry(0.21, 0.21, 0.012, 20), B.head, hc, M(0, 1.762, -0.005));
    add(new THREE.CylinderGeometry(0.116 * hk, 0.116 * hk, 0.025, 16), B.head, '#7a5c3a', M(0, 1.77, -0.005));
  }
  // ---- muka ----
  if (o.mask) {
    add(sphere(16), B.head, o.mask, M(0, 1.718, 0.006, 0.104, 0.034, 0.117));
    for (const s of [-1, 1]) add(sphere(8), B.head, '#f5f9ff', M(s * 0.036, 1.716, 0.112, 0.017, 0.011, 0.008, 0, 0, s * 0.25));
  }
  if (o.glasses) {
    for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.022, 0.022, 0.006, 12), B.head, o.glasses, M(s * 0.036, 1.716, 0.113, 1, 1, 1, Math.PI / 2));
    add(new THREE.BoxGeometry(0.03, 0.006, 0.006), B.head, o.glasses, M(0, 1.72, 0.115));
  }
  // ---- badan ----
  if (o.collar) add(new THREE.TorusGeometry(0.062, 0.016, 5, radial), B.spine, o.collar, M(0, 1.525, 0.004, 1, 1, 0.9, Math.PI / 2));
  if (o.tie) {
    add(new THREE.BoxGeometry(0.036, 0.2, 0.012), B.spine, o.tie, M(0, 1.37, front(1.37) + 0.006, 1, 1, 1, -0.12));
    add(new THREE.BoxGeometry(0.03, 0.03, 0.016), B.spine, o.tie, M(0, 1.49, front(1.49) + 0.008));
  }
  if (o.stripes) {
    for (const y of [1.17, 1.3]) {
      const r = torsoRadius(fem, y) + 0.004;
      add(new THREE.TorusGeometry(r, 0.014, 4, radial + 6), B.spine, o.stripes, M(0, y, 0, 1, 1, ZS, Math.PI / 2));
    }
  }
  if (o.belt) {
    const r = torsoRadius(fem, 0.98) + 0.008;
    add(new THREE.TorusGeometry(r, 0.02, 4, radial + 6), B.hips, o.belt, M(0, 0.98, 0, 1, 1, 0.78, Math.PI / 2));
    add(new THREE.BoxGeometry(0.05, 0.036, 0.012), B.hips, '#c9c2b8', M(0, 0.98, r * 0.78 + 0.01));
  }
  if (o.badge) add(new THREE.CylinderGeometry(0.022, 0.022, 0.008, 5), B.spine, o.badge, M(0.075, 1.38, front(1.38) + 0.01, 1, 1, 1, Math.PI / 2));
  if (o.emblem) {
    const z = front(1.35);
    add(new THREE.CylinderGeometry(0.07, 0.07, 0.01, radial + 6), B.spine, o.emblem[0], M(0, 1.35, z + 0.008, 1, 1, 1, Math.PI / 2));
    add(new THREE.OctahedronGeometry(0.045, 0), B.spine, o.emblem[1], M(0, 1.35, z + 0.014, 0.75, 1, 0.12));
  }
  if (o.apron) {
    add(new THREE.BoxGeometry(0.27, 0.36, 0.012), B.spine, o.apron, M(0, 1.22, front(1.22) + 0.012, 1, 1, 1, -0.05));
    add(new THREE.BoxGeometry(0.3, 0.28, 0.012), B.hips, o.apron, M(0, 0.84, 0.13));
  }
  if (o.camera) {
    add(new THREE.BoxGeometry(0.12, 0.075, 0.055), B.spine, '#1c1c1c', M(0, 1.13, front(1.13) + 0.04));
    add(new THREE.CylinderGeometry(0.024, 0.024, 0.04, 10), B.spine, '#3a3a3a', M(0, 1.13, front(1.13) + 0.085, 1, 1, 1, Math.PI / 2));
  }
  if (o.backpack === 'beg') {
    add(capsule(0.12, 0.16), B.spine, o.packColor ?? '#c0392b', M(0, 1.28, -front(1.28) - 0.07, 1.1, 1, 0.6));
  } else if (o.backpack === 'kotak') {
    add(new THREE.BoxGeometry(0.42, 0.4, 0.36), B.spine, o.packColor ?? '#ff4d6d', M(0, 1.3, -front(1.3) - 0.2));
    add(new THREE.BoxGeometry(0.43, 0.05, 0.37), B.spine, '#ffffff', M(0, 1.36, -front(1.3) - 0.2));
  }
  if (o.cape) {
    // jubah melengkung dari bahu, dua lapis (depan/belakang) supaya nampak dari kedua-dua sisi
    const g = new THREE.PlaneGeometry(1, 1, 6, 8);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i), v = pos.getY(i) + 0.5; // v: 0 bawah .. 1 atas
      const w = 0.4 + (1 - v) * 0.22;
      const x = u * w;
      const y = 0.55 + v * 0.92;
      const z = -0.13 - (1 - v) * 0.13 - (1 - Math.pow(u * 2, 2)) * 0.04;
      pos.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
    const back = g.clone();
    const idx = back.index!;
    for (let i = 0; i < idx.count; i += 3) { const t = idx.getX(i); idx.setX(i, idx.getX(i + 2)); idx.setX(i + 2, t); }
    back.computeVertexNormals();
    back.translate(0, 0, 0.004);
    add(g, B.spine, o.cape);
    add(back, B.spine, o.cape);
    for (const s of [-1, 1]) add(sphere(8), B.spine, o.emblem?.[0] ?? '#f4c430', M(s * 0.14, 1.47, 0.03, 0.022, 0.022, 0.012));
  }
}
// =====================================================================================
// GAYA BLOK (voxel): semua watak dibina daripada kotak. Reka bentuk & perkadaran sendiri
// (kepala kiub besar, badan & anggota segi empat), warna rata. Bukan salinan mana-mana game.
// =====================================================================================

export type CharStyle = 'blok' | 'licin';
let STYLE: CharStyle = 'blok';
/** Tukar gaya watak untuk binaan seterusnya (perlu bina semula watak sedia ada). */
export function setCharStyle(s: CharStyle): void { STYLE = s; }
export function getCharStyle(): CharStyle { return STYLE; }

function blokParts(look: Look, detail: number): BodyPart[] {
  const fem = look.body === 'perempuan';
  const sh = fem ? 0.175 : 0.2;
  const fine = detail >= 0.5;
  const full = detail >= 1;
  const parts: BodyPart[] = [];
  const o: Outfit = look.outfit ?? {};
  const roleOf = (c: string): PartRole =>
    c === look.skin ? 'skin' : c === look.shirt ? 'shirt' : c === look.pants ? 'pants' : c === look.shoes ? 'shoes' : c === look.hair ? 'hair' : 'fixed';
  /** kotak: lebar, tinggi, dalam, pusat x/y/z, tulang, warna, putaran z/x/y */
  const bx = (w: number, h: number, d: number, x: number, y: number, z: number, bone: B, color: string, rz = 0, rx = 0, ry = 0) => {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    if (rz || rx || ry) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
    g.translate(x, y, z);
    g.deleteAttribute('uv');
    parts.push({ geo: g, bone, role: roleOf(color), color });
  };
  // ---- ukuran asas ----
  const TW = fem ? 0.25 : 0.3; // lebar badan
  const TD = fem ? 0.2 : 0.22; // dalam badan
  const FZ = TD / 2; // muka depan badan
  const AW = fem ? 0.09 : 0.1; // lebar lengan
  const LW = fem ? 0.12 : 0.135; // lebar kaki
  const LX = fem ? 0.065 : 0.075;
  const HS = 0.28; // saiz kepala
  const HY = 1.55 + HS / 2; // pusat kepala
  const HZ = 0.01;
  const HF = HZ + HS / 2; // muka depan kepala

  // ---- badan ----
  bx(TW, 0.57, TD, 0, 1.235, 0, B.spine, look.shirt);
  bx(TW, 0.1, TD - 0.01, 0, 0.93, 0, B.hips, look.pants);
  bx(0.1, 0.05, 0.1, 0, 1.535, 0, B.head, look.skin); // leher
  // ---- kepala & muka ----
  bx(HS, HS, HS, 0, HY, HZ, B.head, look.skin);
  const eyeY = HY + 0.005;
  if (fine) {
    for (const s of [-1, 1]) {
      bx(0.06, 0.04, 0.012, s * 0.06, eyeY, HF + 0.004, B.head, '#f4f4f4'); // putih mata
      bx(0.03, 0.04, 0.014, s * 0.045, eyeY, HF + 0.006, B.head, '#1d1510'); // anak mata
      bx(0.065, 0.016, 0.012, s * 0.06, eyeY + 0.04, HF + 0.004, B.head, look.hairStyle === 'tudung' ? '#2a1d14' : look.hair); // kening
    }
    bx(0.08, 0.016, 0.012, 0, HY - 0.075, HF + 0.004, B.head, '#8a4a3c'); // mulut
    if (full) bx(0.04, 0.05, 0.03, 0, HY - 0.03, HF + 0.012, B.head, look.skin); // hidung
  } else {
    for (const s of [-1, 1]) bx(0.045, 0.04, 0.012, s * 0.055, eyeY, HF + 0.004, B.head, '#1d1510');
  }
  // ---- rambut / tudung ----
  const hairTop = (c: string) => bx(HS + 0.02, 0.08, HS + 0.02, 0, HY + HS / 2 - 0.02, HZ, B.head, c);
  if (look.hairStyle === 'pendek') {
    hairTop(look.hair);
    bx(HS + 0.02, 0.17, 0.04, 0, HY + 0.04, HZ - HS / 2 - 0.01, B.head, look.hair); // belakang
    for (const s of [-1, 1]) bx(0.025, 0.09, HS * 0.75, s * (HS / 2 + 0.008), HY + 0.06, HZ - 0.03, B.head, look.hair); // tepi
    if (fine) bx(HS + 0.02, 0.035, 0.03, 0, HY + HS / 2 - 0.05, HF + 0.008, B.head, look.hair); // jambul depan
  } else if (look.hairStyle === 'panjang') {
    hairTop(look.hair);
    bx(HS + 0.04, 0.46, 0.06, 0, HY - 0.08, HZ - HS / 2 - 0.02, B.head, look.hair); // panjang ke bahu
    for (const s of [-1, 1]) bx(0.03, 0.26, HS * 0.8, s * (HS / 2 + 0.01), HY - 0.01, HZ - 0.02, B.head, look.hair);
    if (fine) bx(HS + 0.02, 0.05, 0.03, 0, HY + HS / 2 - 0.055, HF + 0.008, B.head, look.hair);
  } else if (look.hairStyle === 'tudung') {
    const T = HS + 0.04;
    bx(T, 0.06, T, 0, HY + HS / 2 + 0.01, HZ, B.head, look.hair); // atas
    bx(T, T + 0.02, 0.04, 0, HY - 0.005, HZ - HS / 2 - 0.02, B.head, look.hair); // belakang
    for (const s of [-1, 1]) bx(0.03, T + 0.02, T, s * (HS / 2 + 0.015), HY - 0.005, HZ, B.head, look.hair); // tepi
    bx(T, 0.035, 0.03, 0, HY + HS / 2 - 0.02, HF + 0.01, B.head, look.hair); // bingkai dahi
    bx(T, 0.05, 0.04, 0, 1.56, HF - 0.005, B.head, look.hair); // bawah dagu
    bx(TW + 0.06, 0.16, TD + 0.06, 0, 1.47, 0, B.spine, look.hair); // labuh ke bahu
  }
  // ---- lengan ----
  const longSl = o.sleeves === 'panjang';
  const hand = o.gloves ?? look.skin;
  for (const s of [-1, 1] as const) {
    const L = s < 0;
    const arm = L ? B.armL : B.armR, fore = L ? B.foreL : B.foreR;
    const x = s * sh;
    if (longSl) bx(AW, 0.36, AW, x, 1.34, 0, arm, look.shirt);
    else {
      bx(AW + 0.012, 0.2, AW + 0.012, x, 1.42, 0, arm, look.shirt); // lengan baju pendek
      bx(AW, 0.17, AW, x, 1.245, 0, arm, look.skin);
    }
    bx(AW, 0.3, AW, x, 1.01, 0, fore, longSl ? look.shirt : look.skin);
    bx(AW - 0.005, 0.07, AW - 0.005, x, 0.825, 0, fore, hand);
    if (o.gloves) bx(AW + 0.014, 0.05, AW + 0.014, x, 0.885, 0, fore, o.gloves);
    if (o.stripes && longSl) bx(AW + 0.012, 0.025, AW + 0.012, x, 1.0, 0, fore, o.stripes);
  }
  // ---- kaki ----
  for (const s of [-1, 1] as const) {
    const L = s < 0;
    const leg = L ? B.legL : B.legR, shin = L ? B.shinL : B.shinR;
    const x = s * LX;
    if (o.shorts) {
      bx(LW + 0.01, 0.27, LW + 0.01, x, 0.755, 0, leg, look.pants);
      bx(LW, 0.15, LW, x, 0.545, 0, leg, look.skin);
    } else bx(LW, 0.42, LW, x, 0.68, 0, leg, look.pants);
    bx(LW - 0.005, 0.41, LW - 0.005, x, 0.265, 0, shin, o.shorts ? look.skin : look.pants);
    if (o.boots) bx(LW + 0.012, 0.26, LW + 0.012, x, 0.18, 0, shin, o.boots);
    if (o.stripes) bx(LW + 0.018, 0.03, LW + 0.018, x, o.boots ? 0.27 : 0.3, 0, shin, o.stripes);
    bx(LW + 0.01, 0.07, LW + 0.07, x, 0.035, 0.03, shin, o.boots ?? look.shoes);
  }
  if (look.outfit) blokOutfit(look, o, bx, { TW, TD, FZ, HS, HY, HZ, HF, fem });
  return parts;
}

type BxFn = (w: number, h: number, d: number, x: number, y: number, z: number, bone: B, color: string, rz?: number, rx?: number, ry?: number) => void;

/** Pakaian & aksesori versi kotak. */
function blokOutfit(look: Look, o: Outfit, bx: BxFn, k: { TW: number; TD: number; FZ: number; HS: number; HY: number; HZ: number; HF: number; fem: boolean }): void {
  const { TW, TD, FZ, HS, HY, HZ, HF } = k;
  const top = HY + HS / 2; // atas kepala
  const tud = look.hairStyle === 'tudung';
  const big = tud ? 0.05 : look.hairStyle === 'botak' ? 0 : 0.025; // topi lebih besar di atas rambut/tudung
  const W = HS + big;
  const hc = o.hatColor ?? '#222222';
  const T0 = top + (tud ? 0.03 : look.hairStyle === 'botak' ? 0 : 0.015);
  // ---- topi ----
  if (o.hat === 'cap') {
    bx(W + 0.01, 0.08, W + 0.01, 0, T0 + 0.03, HZ, B.head, hc);
    bx(W * 0.75, 0.02, 0.14, 0, T0 - 0.005, HF + 0.07, B.head, hc);
  } else if (o.hat === 'peak') {
    bx(W + 0.06, 0.08, W + 0.06, 0, T0 + 0.06, HZ, B.head, hc);
    bx(W + 0.015, 0.05, W + 0.015, 0, T0 + 0.005, HZ, B.head, '#111111');
    bx(W * 0.75, 0.018, 0.1, 0, T0 - 0.015, HF + 0.055, B.head, '#111111', 0, 0.2);
    if (o.badge) bx(0.05, 0.05, 0.012, 0, T0 + 0.06, HZ + (W + 0.06) / 2 + 0.006, B.head, o.badge);
  } else if (o.hat === 'helmet') {
    bx(W + 0.06, 0.13, W + 0.08, 0, T0 + 0.04, HZ - 0.01, B.head, hc);
    bx(W + 0.14, 0.025, W + 0.18, 0, T0 - 0.03, HZ - 0.04, B.head, hc);
    bx(0.09, 0.07, 0.014, 0, T0 + 0.04, HZ + (W + 0.08) / 2 - 0.004, B.head, '#f6e05e');
  } else if (o.hat === 'beret') {
    bx(W + 0.04, 0.05, W + 0.04, -0.015, T0 + 0.02, HZ, B.head, hc, 0.14);
    bx(0.035, 0.04, 0.012, 0.07, T0 + 0.01, HZ + (W + 0.04) / 2 + 0.004, B.head, '#e0b84a');
  } else if (o.hat === 'caping') {
    bx(0.6, 0.035, 0.6, 0, T0 + 0.02, HZ, B.head, hc);
    bx(0.4, 0.05, 0.4, 0, T0 + 0.06, HZ, B.head, hc);
    bx(0.2, 0.05, 0.2, 0, T0 + 0.11, HZ, B.head, hc);
  } else if (o.hat === 'sunhat') {
    bx(W + 0.02, 0.09, W + 0.02, 0, T0 + 0.05, HZ, B.head, hc);
    bx(W + 0.03, 0.03, W + 0.03, 0, T0 + 0.02, HZ, B.head, '#7a5c3a');
    bx(0.52, 0.018, 0.52, 0, T0, HZ, B.head, hc);
  }
  // ---- muka ----
  if (o.mask) {
    bx(HS + 0.012, 0.08, HS + 0.012, 0, HY + 0.008, HZ, B.head, o.mask);
    for (const s of [-1, 1]) bx(0.065, 0.032, 0.012, s * 0.058, HY + 0.008, HF + 0.012, B.head, '#f5f9ff');
  }
  if (o.glasses) {
    for (const s of [-1, 1]) bx(0.08, 0.055, 0.012, s * 0.06, HY + 0.005, HF + 0.014, B.head, o.glasses);
    bx(0.04, 0.012, 0.012, 0, HY + 0.02, HF + 0.014, B.head, o.glasses);
  }
  // ---- badan ----
  if (o.collar) bx(0.18, 0.04, 0.15, 0, 1.53, 0, B.spine, o.collar);
  if (o.tie) {
    bx(0.045, 0.24, 0.012, 0, 1.36, FZ + 0.006, B.spine, o.tie);
    bx(0.05, 0.04, 0.016, 0, 1.49, FZ + 0.008, B.spine, o.tie);
  }
  if (o.stripes) for (const y of [1.15, 1.3]) bx(TW + 0.012, 0.03, TD + 0.012, 0, y, 0, B.spine, o.stripes);
  if (o.belt) {
    bx(TW + 0.012, 0.045, TD + 0.012, 0, 0.975, 0, B.hips, o.belt);
    bx(0.06, 0.04, 0.012, 0, 0.975, TD / 2 + 0.01, B.hips, '#c9c2b8');
  }
  if (o.badge) bx(0.05, 0.05, 0.012, 0.075, 1.38, FZ + 0.006, B.spine, o.badge);
  if (o.emblem) {
    bx(0.14, 0.14, 0.012, 0, 1.33, FZ + 0.006, B.spine, o.emblem[0]);
    bx(0.07, 0.07, 0.016, 0, 1.33, FZ + 0.01, B.spine, o.emblem[1], Math.PI / 4);
  }
  if (o.apron) {
    bx(TW - 0.04, 0.38, 0.014, 0, 1.2, FZ + 0.008, B.spine, o.apron);
    bx(TW - 0.02, 0.3, 0.014, 0, 0.8, TD / 2 + 0.01, B.hips, o.apron);
  }
  if (o.camera) {
    bx(0.12, 0.08, 0.06, 0, 1.13, FZ + 0.035, B.spine, '#1c1c1c');
    bx(0.05, 0.05, 0.04, 0, 1.13, FZ + 0.08, B.spine, '#3a3a3a');
  }
  if (o.backpack === 'beg') bx(0.24, 0.32, 0.12, 0, 1.27, -FZ - 0.06, B.spine, o.packColor ?? '#c0392b');
  else if (o.backpack === 'kotak') {
    bx(0.42, 0.4, 0.36, 0, 1.3, -FZ - 0.18, B.spine, o.packColor ?? '#ff4d6d');
    bx(0.43, 0.05, 0.37, 0, 1.36, -FZ - 0.18, B.spine, '#ffffff');
  }
  if (o.cape) {
    // jubah: kepingan rata (dua muka) dari bahu, condong sedikit ke belakang
    bx(TW + 0.14, 0.92, 0.02, 0, 1.03, -FZ - 0.06, B.spine, o.cape, 0, -0.1);
    for (const s of [-1, 1]) bx(0.05, 0.05, 0.02, s * (TW / 2 - 0.02), 1.48, FZ + 0.008, B.spine, o.emblem?.[0] ?? '#f4c430');
  }
}

export function buildHumanoid(look: Look = DEFAULT_LOOK, detail = 1): Humanoid {
  const sh = jointPivots(look.body).sh;
  const parts = humanoidParts(look, detail).map(({ geo, bone, color }) => {
    const n = geo.getAttribute('position').count;
    const c = new THREE.Color(color);
    const colors = new Float32Array(n * 3);
    const si = new Uint16Array(n * 4);
    const sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
      si[i * 4] = bone;
      sw[i * 4] = 1;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    return geo;
  });

  const geo = mergeGeometries(parts, false)!;
  geo.computeBoundingSphere();

  // ---- Rangka ----
  const bone = (x: number, y: number, z: number, parent?: THREE.Bone) => {
    const b = new THREE.Bone();
    b.position.set(x, y, z);
    parent?.add(b);
    return b;
  };
  const hips = bone(0, HIP_Y, 0);
  const spine = bone(0, 0.05, 0, hips);
  const head = bone(0, 0.57, 0, spine);
  const armL = bone(-sh, 0.47, 0, spine);
  const foreL = bone(0, -0.29, 0, armL);
  const armR = bone(sh, 0.47, 0, spine);
  const foreR = bone(0, -0.29, 0, armR);
  const legL = bone(-0.09, -0.04, 0, hips);
  const shinL = bone(0, -0.43, 0, legL);
  const legR = bone(0.09, -0.04, 0, hips);
  const shinR = bone(0, -0.43, 0, legR);
  const bones = [hips, spine, head, armL, foreL, armR, foreR, legL, shinL, legR, shinR];

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 });
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.add(hips);
  hips.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const k = look.height ?? 1;
  mesh.scale.setScalar(k);

  return { mesh, rig: { hips, spine, head, armL, foreL, armR, foreR, legL, shinL, legR, shinR } };
}

/** Animasi prosedural jalan/lari/lompat/rehat. Dikongsi oleh pemain & NPC. */
export class HumanAnimator {
  private phase = Math.random() * 10;
  constructor(private rig: Rig) {}

  update(dt: number, speed: number, maxSpeed: number, grounded: boolean): void {
    const r = this.rig;
    const k = Math.min(speed, maxSpeed) / maxSpeed;
    this.phase += dt * (3 + speed * 1.35);
    const sw = Math.sin(this.phase);
    const a = Math.min(1, dt * 14);
    const to = (b: THREE.Bone, axis: 'x' | 'y' | 'z', v: number) => {
      b.rotation[axis] += (v - b.rotation[axis]) * a;
    };
    // kembalikan kaki ke arah lurus (pose motosikal/kereta/terbang ada putaran sisi)
    to(r.legL, 'z', 0); to(r.legR, 'z', 0);
    if (!grounded) {
      to(r.legL, 'x', -0.7); to(r.shinL, 'x', 1.0);
      to(r.legR, 'x', 0.25); to(r.shinR, 'x', 0.35);
      to(r.armL, 'x', -2.1); to(r.armR, 'x', -2.1);
      to(r.armL, 'z', -0.35); to(r.armR, 'z', 0.35);
      to(r.foreL, 'x', -0.4); to(r.foreR, 'x', -0.4);
      return;
    }
    if (speed > 0.3) {
      const amp = 0.38 + k * 0.62;
      to(r.legL, 'x', sw * amp); to(r.legR, 'x', -sw * amp);
      to(r.shinL, 'x', Math.max(0, -sw) * (0.6 + k * 1.1) + 0.08);
      to(r.shinR, 'x', Math.max(0, sw) * (0.6 + k * 1.1) + 0.08);
      to(r.armL, 'x', -sw * amp * 0.8); to(r.armR, 'x', sw * amp * 0.8);
      to(r.foreL, 'x', -0.25 - k * 1.0); to(r.foreR, 'x', -0.25 - k * 1.0);
      to(r.armL, 'z', -0.1); to(r.armR, 'z', 0.1);
      r.hips.position.y = HIP_Y - 0.015 + Math.abs(Math.cos(this.phase)) * 0.045 * (0.5 + k);
      to(r.spine, 'x', 0.04 + k * 0.2);
      to(r.spine, 'y', sw * 0.12 * (0.4 + k));
      to(r.hips, 'y', -sw * 0.08 * (0.4 + k));
      to(r.head, 'x', -k * 0.12);
    } else {
      const br = Math.sin(this.phase * 0.45) * 0.012;
      to(r.legL, 'x', 0); to(r.legR, 'x', 0);
      to(r.shinL, 'x', 0.02); to(r.shinR, 'x', 0.02);
      to(r.armL, 'x', br); to(r.armR, 'x', -br);
      to(r.foreL, 'x', -0.12); to(r.foreR, 'x', -0.12);
      to(r.armL, 'z', -0.07); to(r.armR, 'z', 0.07);
      to(r.spine, 'x', br); to(r.spine, 'y', 0); to(r.hips, 'y', 0); to(r.head, 'x', 0);
      r.hips.position.y = HIP_Y + br;
    }
  }

  /** Pose khas: duduk memandu, tunggang motosikal, atau pecah tingkap. */
  pose(dt: number, kind: 'sit' | 'ride' | 'smash' | 'fly', fast = 0): void {
    const r = this.rig;
    this.phase += dt;
    const a = Math.min(1, dt * 12);
    const to = (b: THREE.Bone, axis: 'x' | 'y' | 'z', v: number) => {
      b.rotation[axis] += (v - b.rotation[axis]) * a;
    };
    if (kind === 'fly') {
      // terbang: badan dicondongkan oleh pemain; lengan ke hadapan bila laju, kaki rapat berayun perlahan
      const sw = Math.sin(this.phase * 2.2) * 0.08;
      to(r.armL, 'x', -0.5 - fast * 2.4); to(r.armR, 'x', -0.5 - fast * 0.4);
      to(r.armL, 'z', -0.25 + fast * 0.15); to(r.armR, 'z', 0.35 - fast * 0.2);
      to(r.foreL, 'x', -0.2 + fast * 0.15); to(r.foreR, 'x', -0.6 + fast * 0.3);
      to(r.legL, 'x', 0.1 + sw); to(r.legR, 'x', 0.05 - sw);
      to(r.legL, 'z', 0); to(r.legR, 'z', 0);
      to(r.shinL, 'x', 0.25 - fast * 0.15); to(r.shinR, 'x', 0.35 - fast * 0.15);
      to(r.spine, 'x', 0); to(r.spine, 'y', 0); to(r.hips, 'y', 0); to(r.head, 'x', -fast * 0.9);
      r.hips.position.y = HIP_Y;
      return;
    }
    if (kind === 'smash') {
      const hit = Math.max(0, Math.sin(this.phase * 9));
      to(r.armR, 'x', -1.2 - hit * 0.5); to(r.foreR, 'x', -1.4 + hit * 1.2);
      to(r.armL, 'x', -0.3); to(r.foreL, 'x', -0.9);
      to(r.legL, 'x', -0.2); to(r.legR, 'x', 0.2);
      to(r.legL, 'z', 0); to(r.legR, 'z', 0);
      to(r.shinL, 'x', 0.15); to(r.shinR, 'x', 0.15);
      to(r.spine, 'y', -0.35); to(r.spine, 'x', 0.15);
      r.hips.position.y = HIP_Y - 0.03;
      return;
    }
    const ride = kind === 'ride';
    to(r.legL, 'x', ride ? -1.2 : -1.45); to(r.legR, 'x', ride ? -1.2 : -1.45);
    to(r.legL, 'z', ride ? -0.25 : -0.06); to(r.legR, 'z', ride ? 0.25 : 0.06);
    to(r.shinL, 'x', ride ? 1.6 : 1.35); to(r.shinR, 'x', ride ? 1.6 : 1.35);
    to(r.armL, 'x', ride ? -1.05 : -0.85); to(r.armR, 'x', ride ? -1.05 : -0.85);
    to(r.armL, 'z', ride ? -0.25 : -0.15); to(r.armR, 'z', ride ? 0.25 : 0.15);
    to(r.foreL, 'x', -0.45); to(r.foreR, 'x', -0.45);
    to(r.spine, 'x', ride ? 0.28 : 0.02); to(r.spine, 'y', 0); to(r.hips, 'y', 0); to(r.head, 'x', ride ? -0.2 : 0);
    r.hips.position.y = HIP_Y;
  }
  /** Gaya lengan semasa guna kuasa (digabung dengan animasi kaki berjalan). */
  armPose(dt: number, kind: 'cast' | 'hold' | 'shield' | 'slam'): void {
    const r = this.rig;
    const a = Math.min(1, dt * 18);
    const to = (b: THREE.Bone, axis: 'x' | 'y' | 'z', v: number) => {
      b.rotation[axis] += (v - b.rotation[axis]) * a;
    };
    if (kind === 'cast') {
      to(r.armR, 'x', -1.55); to(r.armR, 'z', 0.05); to(r.foreR, 'x', -0.05);
      to(r.armL, 'x', -0.4); to(r.foreL, 'x', -0.9); to(r.spine, 'y', -0.25);
    } else if (kind === 'hold') {
      const w = Math.sin(this.phase * 1.7) * 0.06;
      to(r.armL, 'x', -1.45 + w); to(r.armR, 'x', -1.45 - w);
      to(r.armL, 'z', 0.25); to(r.armR, 'z', -0.25);
      to(r.foreL, 'x', -0.35); to(r.foreR, 'x', -0.35);
    } else if (kind === 'shield') {
      to(r.armL, 'x', -0.9); to(r.armR, 'x', -0.9);
      to(r.armL, 'z', -0.9); to(r.armR, 'z', 0.9);
      to(r.foreL, 'x', -0.7); to(r.foreR, 'x', -0.7);
    } else {
      to(r.armL, 'x', -2.6); to(r.armR, 'x', -2.6);
      to(r.armL, 'z', 0.2); to(r.armR, 'z', -0.2);
      to(r.foreL, 'x', -0.3); to(r.foreR, 'x', -0.3);
      to(r.spine, 'x', 0.35);
    }
  }
}