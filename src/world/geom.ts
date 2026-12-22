import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Kotak bangunan dengan UV ikut saiz sebenar supaya tingkap tak terherot.
 * Tapak di y=0. Bumbung diwarnakan lebih gelap melalui vertex color.
 */
export function buildingBox(w: number, h: number, d: number, tileW: number, tileH: number, color: THREE.Color): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const n = uv.count;
  const colors = new Float32Array(n * 3);
  // BoxGeometry: 6 muka x 4 bucu, susunan +x,-x,+y,-y,+z,-z
  for (let face = 0; face < 6; face++) {
    for (let v = 0; v < 4; v++) {
      const i = face * 4 + v;
      let shade = 1;
      if (face === 2 || face === 3) {
        uv.setXY(i, 0.01, 0.01);
        shade = 0.55;
      } else {
        const faceW = face < 2 ? d : w;
        uv.setXY(i, uv.getX(i) * (faceW / tileW), uv.getY(i) * (h / tileH));
      }
      colors[i * 3] = color.r * shade;
      colors[i * 3 + 1] = color.g * shade;
      colors[i * 3 + 2] = color.b * shade;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.translate(0, h / 2, 0);
  return g;
}

export interface PrismOpts {
  /** jejari bucu bulat (m) */
  radius: number;
  tileW: number;
  tileH: number;
  color: THREE.Color;
  cornerSegs?: number;
  /** gelapkan kaki bangunan (bayang lembut / AO palsu) */
  ao?: boolean;
  top?: boolean;
  bottom?: boolean;
  /** warna penutup atas (darab) */
  capShade?: number;
}

/**
 * Prisma segi empat dengan bucu bulat - asas menara moden (bukan kotak tajam).
 * UV dinding ikut perimeter sebenar dalam meter, jadi tingkap tak terherot di bucu.
 */
export function roundedPrism(w: number, d: number, h: number, o: PrismOpts): THREE.BufferGeometry {
  const r = Math.max(0.15, Math.min(o.radius, w / 2 - 0.05, d / 2 - 0.05));
  const seg = Math.max(2, o.cornerSegs ?? 4);
  const hw = w / 2 - r, hd = d / 2 - r;
  const centers: [number, number, number][] = [[hw, hd, 0], [-hw, hd, Math.PI / 2], [-hw, -hd, Math.PI], [hw, -hd, Math.PI * 1.5]];
  const pts: { x: number; z: number; nx: number; nz: number }[] = [];
  for (const [cx, cz, a0] of centers) {
    for (let i = 0; i <= seg; i++) {
      const a = a0 + (i / seg) * (Math.PI / 2);
      pts.push({ x: cx + r * Math.cos(a), z: cz + r * Math.sin(a), nx: Math.cos(a), nz: Math.sin(a) });
    }
  }
  pts.push(pts[0]);
  const lens = [0];
  for (let i = 1; i < pts.length; i++) lens.push(lens[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));

  const ringY = o.ao ? [0, Math.min(4, h * 0.35), h] : [0, h];
  const shade = o.ao ? [0.55, 1, 1] : [1, 1];
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], colr: number[] = [], idx: number[] = [];
  const n = pts.length;
  ringY.forEach((y, j) => {
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      pos.push(p.x, y, p.z);
      nor.push(p.nx, 0, p.nz);
      uv.push(lens[i] / o.tileW, y / o.tileH);
      colr.push(o.color.r * shade[j], o.color.g * shade[j], o.color.b * shade[j]);
    }
  });
  for (let j = 0; j < ringY.length - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i, b = a + 1, c = a + n, dd = c + 1;
      // titik bergerak +x -> +z (ikut jam dari atas): susunan ini menghadap ke luar
      idx.push(a, c, b, b, c, dd);
    }
  }
  const capShade = o.capShade ?? 0.55;
  const addCap = (y: number, up: boolean) => {
    const base = pos.length / 3;
    pos.push(0, y, 0);
    nor.push(0, up ? 1 : -1, 0);
    uv.push(0.01, 0.01);
    colr.push(o.color.r * capShade, o.color.g * capShade, o.color.b * capShade);
    for (let i = 0; i < n; i++) {
      pos.push(pts[i].x, y, pts[i].z);
      nor.push(0, up ? 1 : -1, 0);
      uv.push(0.01, 0.01);
      colr.push(o.color.r * capShade, o.color.g * capShade, o.color.b * capShade);
    }
    for (let i = 0; i < n - 1; i++) {
      if (up) idx.push(base, base + 2 + i, base + 1 + i);
      else idx.push(base, base + 1 + i, base + 2 + i);
    }
  };
  if (o.top !== false) addCap(h, true);
  if (o.bottom) addCap(0, false);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.setIndex(idx);
  return g;
}

/** Geometri biasa dengan warna seragam (untuk digabung). */
export function painted(g: THREE.BufferGeometry, color: THREE.Color): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  if (!geo.getAttribute('uv')) {
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 2), 2));
  }
  const n = geo.getAttribute('position').count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/** Kumpul geometri ikut bahan, kemudian gabung jadi satu draw call setiap bahan. */
export class GeoBatch {
  private parts: THREE.BufferGeometry[] = [];

  add(g: THREE.BufferGeometry, m?: THREE.Matrix4): void {
    const geo = g.index ? g.toNonIndexed() : g;
    if (m) geo.applyMatrix4(m);
    this.parts.push(geo);
  }

  get size(): number {
    return this.parts.length;
  }

  build(material: THREE.Material, castShadow = true, receiveShadow = true): THREE.Mesh | null {
    if (this.parts.length === 0) return null;
    const merged = mergeGeometries(this.parts, false);
    if (!merged) throw new Error('Gagal gabung geometri');
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    mesh.matrixAutoUpdate = false;
    this.parts = [];
    return mesh;
  }
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3(1, 1, 1);
const _p = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

export function placeMatrix(x: number, y: number, z: number, rotY = 0, sx = 1, sy = 1, sz = 1): THREE.Matrix4 {
  _q.setFromAxisAngle(_up, rotY);
  _s.set(sx, sy, sz);
  _p.set(x, y, z);
  return _m.clone().compose(_p, _q, _s);
}
