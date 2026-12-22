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
  const fem = look.body === 'perempuan';
  const sh = fem ? 0.175 : 0.2; // separuh lebar bahu
  // 1 = pemain (penuh), 0.5 = NPC dekat, 0 = NPC jauh
  const full = detail >= 1;
  const fine = detail >= 0.5;
  const radial = full ? 12 : fine ? 8 : 5;
  const small = full ? 8 : 5;
  const parts: BodyPart[] = [];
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
    add(capsule(0.047, 0.2), arm, look.skin, M(s * sh, 1.3, 0));
    add(capsule(0.042, 0.2), fore, look.skin, M(s * sh, 1.02, 0));
    add(sphere(), fore, look.skin, M(s * sh, 0.84, 0.01, 0.03, 0.07, 0.048)); // tapak tangan
    if (fine) add(capsule(0.012, 0.03), fore, look.skin, M(s * (sh - 0.035), 0.87, 0.03, 1, 1, 1, 0.3, 0, s * 0.4)); // ibu jari
  }

  // ---- Kaki ----
  for (const s of [-1, 1] as const) {
    const L = s < 0;
    const leg = L ? B.legL : B.legR, shin = L ? B.shinL : B.shinR;
    const x = s * 0.09;
    add(capsule(fem ? 0.078 : 0.075, 0.3), leg, look.pants, M(x, 0.67, 0));
    add(capsule(0.058, 0.32), shin, look.pants, M(x, 0.26, 0));
    add(capsule(0.046, 0.15), shin, look.shoes, M(x, 0.05, 0.045, 1, 0.85, 1, Math.PI / 2));
    if (fine) add(new THREE.BoxGeometry(0.095, 0.02, 0.25), shin, '#3a3a3a', M(x, 0.012, 0.045));
  }
  return parts;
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
  pose(dt: number, kind: 'sit' | 'ride' | 'smash'): void {
    const r = this.rig;
    this.phase += dt;
    const a = Math.min(1, dt * 12);
    const to = (b: THREE.Bone, axis: 'x' | 'y' | 'z', v: number) => {
      b.rotation[axis] += (v - b.rotation[axis]) * a;
    };
    if (kind === 'smash') {
      const hit = Math.max(0, Math.sin(this.phase * 9));
      to(r.armR, 'x', -1.2 - hit * 0.5); to(r.foreR, 'x', -1.4 + hit * 1.2);
      to(r.armL, 'x', -0.3); to(r.foreL, 'x', -0.9);
      to(r.legL, 'x', -0.2); to(r.legR, 'x', 0.2);
      to(r.shinL, 'x', 0.15); to(r.shinR, 'x', 0.15);
      to(r.spine, 'y', -0.35); to(r.spine, 'x', 0.15);
      r.hips.position.y = HIP_Y - 0.03;
      return;
    }
    const ride = kind === 'ride';
    to(r.legL, 'x', ride ? -1.2 : -1.45); to(r.legR, 'x', ride ? -1.2 : -1.45);
    to(r.legL, 'z', ride ? 0.25 : 0.06); to(r.legR, 'z', ride ? -0.25 : -0.06);
    to(r.shinL, 'x', ride ? 1.6 : 1.35); to(r.shinR, 'x', ride ? 1.6 : 1.35);
    to(r.armL, 'x', ride ? -1.05 : -0.85); to(r.armR, 'x', ride ? -1.05 : -0.85);
    to(r.armL, 'z', ride ? -0.25 : -0.15); to(r.armR, 'z', ride ? 0.25 : 0.15);
    to(r.foreL, 'x', -0.45); to(r.foreR, 'x', -0.45);
    to(r.spine, 'x', ride ? 0.28 : 0.02); to(r.spine, 'y', 0); to(r.hips, 'y', 0); to(r.head, 'x', ride ? -0.2 : 0);
    r.hips.position.y = HIP_Y;
  }
}
