import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { VehicleSpec } from './types';

/**
 * Model kenderaan dijana dengan kod. Rangka tempatan: hadapan = +x, lebar = z, y=0 = bawah badan.
 * Warna cat diwakili warna bucu PUTIH supaya instanceColor boleh tukar warna setiap kenderaan.
 */
export interface VehicleGeo {
  body: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  lights: THREE.BufferGeometry;
  /** kedudukan duduk pemandu (tempatan) */
  seat: THREE.Vector3;
  /** pintu pemandu (tempatan) - tempat pemain berdiri sebelum masuk */
  door: THREE.Vector3;
  /** lampu kecemasan (siren): kedudukan tempatan & warna 0 merah, 1 biru, 2 kuning */
  beacons: Beacon[];
}

export interface Beacon { p: THREE.Vector3; c: 0 | 1 | 2 }

const WHITE = new THREE.Color('#f4f4f4');
/** Corak cat kenderaan perkhidmatan (rekaan sendiri). PAINT = warna instance. */
function liveryColor(livery: string | undefined, y: number): THREE.Color {
  switch (livery) {
    case 'taxi': return y > 0.5 ? WHITE : PAINT;
    case 'polis': return y > 0.36 && y < 0.62 ? PAINT : WHITE;
    case 'ambulans': return y > 0.55 && y < 0.72 ? new THREE.Color('#d32f2f') : PAINT;
    case 'bomba': return y > 0.52 && y < 0.62 ? WHITE : PAINT;
    case 'kastam': return y > 0.48 && y < 0.6 ? WHITE : PAINT;
    case 'khas': return y > 0.5 && y < 0.58 ? new THREE.Color('#f2c230') : PAINT;
    default: return PAINT;
  }
}

export const BODY_BOTTOM = 0.05;
const PAINT = new THREE.Color(1, 1, 1);
const TRIM = new THREE.Color('#1c1d20');
const CHROME = new THREE.Color('#b9bec4');

function colorize(g: THREE.BufferGeometry, c: THREE.Color | ((y: number, x: number) => THREE.Color)): THREE.BufferGeometry {
  let geo = g.index ? g.toNonIndexed() : g;
  geo.deleteAttribute('uv');
  if (geo.getAttribute('uv2')) geo.deleteAttribute('uv2');
  const pos = geo.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const cc = typeof c === 'function' ? c(pos.getY(i), pos.getX(i)) : c;
    col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

function at(g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
  return g;
}

/** Extrude profil sisi (x,y) sepanjang lebar z, berpusat di z=0, dengan bucu bulat. */
function extrudeSide(shape: THREE.Shape, width: number, bevel = 0.07, curveSegs = 10): THREE.BufferGeometry {
  const depth = Math.max(0.02, width - bevel * 2);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.85, bevelSegments: 3, curveSegments: curveSegs,
  });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
}

function poly(pts: [number, number][]): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  return s;
}

interface CarProfile {
  noseTop: number; // tinggi hujung bonet
  belt: number; // garis pinggang (bawah tingkap)
  hoodLen: number; // panjang bonet dari hadapan
  rearTop: number; // tinggi bonet belakang
  rearLen: number; // panjang but belakang
  cabin: [number, number][]; // poligon tingkap (x,y)
  roofY: number;
}

function carProfile(s: VehicleSpec): CarProfile {
  const L = s.length, h = L / 2;
  switch (s.body) {
    case 'hatch':
      return { noseTop: 0.62, belt: 0.84, hoodLen: 0.95, rearTop: 0.84, rearLen: 0.12, roofY: 1.4,
        cabin: [[-h + 0.14, 0.84], [-h + 0.3, 1.38], [h - 1.65, 1.4], [h - 0.98, 0.84]] };
    case 'suv':
      return { noseTop: 0.78, belt: 1.0, hoodLen: 1.0, rearTop: 1.0, rearLen: 0.1, roofY: 1.66,
        cabin: [[-h + 0.12, 1.0], [-h + 0.22, 1.64], [h - 1.55, 1.66], [h - 1.0, 1.0]] };
    case 'pickup':
      return { noseTop: 0.8, belt: 0.98, hoodLen: 1.15, rearTop: 0.98, rearLen: 2.0, roofY: 1.6,
        cabin: [[-0.45, 0.98], [-0.4, 1.58], [h - 1.75, 1.6], [h - 1.12, 0.98]] };
    case 'van':
      return { noseTop: 0.85, belt: 1.0, hoodLen: 0.45, rearTop: 1.0, rearLen: 0.05, roofY: 1.92,
        cabin: [[-h + 0.12, 1.0], [-h + 0.12, 1.9], [h - 0.95, 1.92], [h - 0.42, 1.0]] };
    default: // sedan
      return { noseTop: 0.66, belt: 0.82, hoodLen: 1.15, rearTop: 0.8, rearLen: 0.9, roofY: 1.33,
        cabin: [[-h + 0.92, 0.82], [-h + 1.55, 1.3], [h - 1.95, 1.33], [h - 1.15, 0.82]] };
  }
}

/**
 * Lengkungkan badan supaya tak nampak kotak: sisi atas menyempit ke dalam (tumblehome),
 * sisi bawah membulat ke dalam, dan hujung depan/belakang lebih sempit dari tengah (bentuk titisan air).
 */
function shapeCarBody(g: THREE.BufferGeometry, s: VehicleSpec, p: CarProfile): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const h = s.length / 2;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    let k = 1;
    if (y > p.belt - 0.12) k *= 1 - Math.min(0.2, (y - (p.belt - 0.12)) * 0.22); // tumblehome
    if (y < 0.3) k *= 1 - (0.3 - y) * 0.18; // bawah membulat
    const e = Math.abs(x) / h; // 0 tengah .. 1 hujung
    k *= 1 - Math.pow(Math.max(0, e - 0.55) / 0.45, 2) * 0.1; // hujung menyempit
    pos.setZ(i, z * k);
    // bumbung sedikit melengkung (tengah lebih tinggi)
    if (y > p.roofY - 0.1) pos.setY(i, y + (1 - Math.pow((z * 2) / s.width, 2)) * 0.035);
  }
  g.computeVertexNormals();
}

function buildCar(s: VehicleSpec): VehicleGeo {
  const L = s.length, W = s.width, h = L / 2;
  const p = carProfile(s);
  const ra = s.wheelRadius + 0.06;
  const xf = s.wheelbase / 2, xr = -s.wheelbase / 2;
  const b = BODY_BOTTOM;

  // --- badan bawah: hidung bulat, bonet, pinggang, but, lubang tayar ---
  const sh = new THREE.Shape();
  sh.moveTo(h - 0.3, b);
  sh.quadraticCurveTo(h, b, h, 0.32);
  sh.lineTo(h, p.noseTop - 0.14);
  sh.quadraticCurveTo(h - 0.02, p.noseTop, h - 0.3, p.noseTop + 0.02);
  sh.lineTo(h - p.hoodLen, p.belt);
  sh.lineTo(-h + p.rearLen + 0.05, p.belt + 0.01);
  sh.lineTo(-h + 0.18, p.rearTop);
  sh.quadraticCurveTo(-h, p.rearTop - 0.02, -h, p.rearTop - 0.25);
  sh.lineTo(-h, 0.3);
  sh.quadraticCurveTo(-h, b, -h + 0.3, b);
  sh.lineTo(xr - ra, b);
  sh.absarc(xr, b, ra, Math.PI, 0, true);
  sh.lineTo(xf - ra, b);
  sh.absarc(xf, b, ra, Math.PI, 0, true);
  sh.closePath();

  const taxi = s.livery === 'taxi';
  const lower = colorize(extrudeSide(sh, W, 0.08), (y) => liveryColor(s.livery, y));
  // --- tingkap (kabin kaca) + bumbung ---
  const glass = colorize(extrudeSide(poly(p.cabin), W * 0.84, 0.05, 4), new THREE.Color(1, 1, 1));
  const [c0, c1, c2] = p.cabin;
  const roof = colorize(
    extrudeSide(poly([[c1[0] - 0.02, c1[1] - 0.02], [c2[0] + 0.02, c2[1] - 0.02], [c2[0] - 0.04, p.roofY + 0.06], [c1[0] + 0.04, p.roofY + 0.05]]), W * 0.86, 0.04, 2),
    taxi || s.livery === 'polis' ? WHITE : PAINT,
  );
  // tiang A/C (cat)
  const parts: THREE.BufferGeometry[] = [lower, roof];
  const pillar = (x0: number, y0: number, x1: number, y1: number) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const g = colorize(new THREE.BoxGeometry(len, 0.07, W * 0.86), PAINT);
    parts.push(at(g, (x0 + x1) / 2, (y0 + y1) / 2, 0, 0, 0, Math.atan2(y1 - y0, x1 - x0)));
  };
  pillar(c0[0], c0[1], c1[0], c1[1]);
  pillar(p.cabin[3][0], p.cabin[3][1], c2[0], c2[1]);
  // bampar, gril, cermin sisi, plat
  parts.push(at(colorize(new THREE.BoxGeometry(0.16, 0.22, W * 0.96), TRIM), h - 0.02, 0.24, 0));
  parts.push(at(colorize(new THREE.BoxGeometry(0.16, 0.22, W * 0.96), TRIM), -h + 0.02, 0.24, 0));
  parts.push(at(colorize(new THREE.BoxGeometry(0.05, 0.14, W * 0.42), TRIM), h + 0.01, p.noseTop - 0.2, 0));
  for (const zz of [-1, 1]) {
    parts.push(at(colorize(new THREE.BoxGeometry(0.16, 0.1, 0.16), PAINT), h - p.hoodLen - 0.05, p.belt + 0.08, zz * (W / 2 + 0.03)));
  }
  parts.push(at(colorize(new THREE.BoxGeometry(0.02, 0.11, 0.5), new THREE.Color('#f2f2e8')), h + 0.1, 0.24, 0));
  parts.push(at(colorize(new THREE.BoxGeometry(0.02, 0.11, 0.5), new THREE.Color('#f2f2e8')), -h - 0.1, 0.36, 0));
  if (taxi) {
    parts.push(at(colorize(new THREE.BoxGeometry(0.5, 0.16, 0.22), new THREE.Color('#ffd23f')), (c1[0] + c2[0]) / 2, p.roofY + 0.16, 0));
  }
  const beacons: Beacon[] = [];
  const roofMid = (c1[0] + c2[0]) / 2;
  const bar = (x: number, len: number) => parts.push(at(colorize(new THREE.BoxGeometry(0.28, 0.08, len), TRIM), x, p.roofY + 0.09, 0));
  if (s.livery === 'polis' || s.livery === 'khas') {
    bar(roofMid, W * 0.7);
    beacons.push({ p: new THREE.Vector3(roofMid, p.roofY + 0.17, -W * 0.2), c: 0 }, { p: new THREE.Vector3(roofMid, p.roofY + 0.17, W * 0.2), c: 1 });
  } else if (s.livery === 'kastam') {
    bar(roofMid, W * 0.6);
    beacons.push({ p: new THREE.Vector3(roofMid, p.roofY + 0.17, -W * 0.18), c: 1 }, { p: new THREE.Vector3(roofMid, p.roofY + 0.17, W * 0.18), c: 2 });
  } else if (s.livery === 'ambulans' || s.livery === 'bomba') {
    const xf2 = c2[0] - 0.15, xr2 = c1[0] + 0.15;
    for (const zz of [-1, 1]) {
      beacons.push({ p: new THREE.Vector3(xf2, p.roofY + 0.12, zz * W * 0.36), c: s.livery === 'bomba' ? 0 : zz < 0 ? 0 : 1 });
      beacons.push({ p: new THREE.Vector3(xr2, p.roofY + 0.12, zz * W * 0.36), c: 2 });
    }
    if (s.livery === 'bomba') {
      // tangga di atas bumbung
      for (const zz of [-0.32, 0.32]) parts.push(at(colorize(new THREE.BoxGeometry(L * 0.62, 0.06, 0.06), CHROME), -0.3, p.roofY + 0.16, zz));
      for (let k = 0; k < 9; k++) parts.push(at(colorize(new THREE.BoxGeometry(0.04, 0.04, 0.64), CHROME), -0.3 - L * 0.31 + (k / 8) * L * 0.62, p.roofY + 0.16, 0));
      // gulungan hos di sisi
      for (const zz of [-1, 1]) parts.push(at(colorize(new THREE.BoxGeometry(L * 0.45, 0.32, 0.05), new THREE.Color('#8f1d1d')), -0.6, 0.75, zz * (W / 2 + 0.01)));
    }
  }
  if (s.body === 'pickup') {
    // lubang bak belakang (gelap)
    parts.push(at(colorize(new THREE.BoxGeometry(1.85, 0.05, W * 0.84), TRIM), -h + 1.0, p.belt + 0.02, 0));
  }
  let body = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)), false)!;
  shapeCarBody(body, s, p);
  shapeCarBody(glass, s, p);
  // normal licin (kecuali bucu tajam > 55°) supaya pantulan cat mengalir, bukan bersegi
  body = toCreasedNormals(body, (55 * Math.PI) / 180);
  const glassSmooth = toCreasedNormals(glass, (55 * Math.PI) / 180);

  // lampu: hadapan putih kekuningan, belakang merah
  const lp: THREE.BufferGeometry[] = [];
  for (const zz of [-1, 1]) {
    lp.push(at(colorize(new THREE.BoxGeometry(0.12, 0.13, 0.4), new THREE.Color(1, 0.95, 0.82)), h - 0.04, p.noseTop - 0.12, zz * (W / 2 - 0.3)));
    lp.push(at(colorize(new THREE.BoxGeometry(0.1, 0.14, 0.34), new THREE.Color(1, 0.08, 0.05)), -h + 0.03, p.rearTop - 0.14, zz * (W / 2 - 0.25)));
  }
  const lights = mergeGeometries(lp.map((g) => g.toNonIndexed ? (g.index ? g.toNonIndexed() : g) : g), false)!;
  return {
    body, glass: glassSmooth, lights,
    // pandu kanan (Malaysia): pemandu di sebelah kanan = +z tempatan
    seat: new THREE.Vector3(0.15, p.belt - 0.45, W * 0.22),
    door: new THREE.Vector3(0.1, 0, W / 2 + 0.85),
    beacons,
  };
}

function buildMoto(s: VehicleSpec): VehicleGeo {
  const parts: THREE.BufferGeometry[] = [];
  const r = s.wheelRadius;
  const wy = 0.08; // pusat roda (ikut suspensi fizik dalam keadaan rehat)
  // tangki & penutup (cat)
  parts.push(at(colorize(new THREE.CapsuleGeometry(0.15, 0.4, 4, 10), PAINT), 0.2, wy + 0.52, 0, 0, 0, Math.PI / 2 + 0.25));
  parts.push(at(colorize(new THREE.CapsuleGeometry(0.13, 0.55, 4, 10), PAINT), -0.35, wy + 0.42, 0, 0, 0, Math.PI / 2 - 0.1));
  // tempat duduk
  parts.push(at(colorize(new THREE.CapsuleGeometry(0.11, 0.45, 4, 10), new THREE.Color('#151515')), -0.25, wy + 0.6, 0, 0, 0, Math.PI / 2));
  // enjin & ekzos
  parts.push(at(colorize(new THREE.BoxGeometry(0.38, 0.28, 0.26), new THREE.Color('#5a5e63')), 0.02, wy + 0.22, 0));
  parts.push(at(colorize(new THREE.CylinderGeometry(0.045, 0.06, 0.8, 8), CHROME), -0.35, wy + 0.12, 0.17, 0, 0, Math.PI / 2 + 0.1));
  // fork hadapan & handle
  for (const z of [-0.08, 0.08]) parts.push(at(colorize(new THREE.CylinderGeometry(0.025, 0.025, 0.75, 8), CHROME), s.wheelbase / 2 - 0.12, wy + 0.38, z, 0, 0, -0.38));
  parts.push(at(colorize(new THREE.CylinderGeometry(0.02, 0.02, 0.62, 8), new THREE.Color('#222')), s.wheelbase / 2 - 0.27, wy + 0.78, 0, Math.PI / 2));
  // penghadang lumpur
  parts.push(at(colorize(new THREE.TorusGeometry(r + 0.04, 0.03, 4, 12, Math.PI * 0.6), PAINT), s.wheelbase / 2, wy, 0, 0, 0, Math.PI * 0.2));
  parts.push(at(colorize(new THREE.TorusGeometry(r + 0.04, 0.03, 4, 12, Math.PI * 0.6), PAINT), -s.wheelbase / 2, wy, 0, 0, 0, Math.PI * 0.2));
  const body = toCreasedNormals(mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)), false)!, (50 * Math.PI) / 180);
  const glass = colorize(at(new THREE.BoxGeometry(0.02, 0.16, 0.26), s.wheelbase / 2 - 0.22, wy + 0.88, 0, 0, 0, -0.3), new THREE.Color(1, 1, 1));
  const lights = mergeGeometries([
    colorize(at(new THREE.SphereGeometry(0.08, 10, 8), s.wheelbase / 2 - 0.16, wy + 0.7, 0), new THREE.Color(1, 0.95, 0.82)),
    colorize(at(new THREE.BoxGeometry(0.05, 0.06, 0.14), -0.72, wy + 0.5, 0), new THREE.Color(1, 0.08, 0.05)),
  ].map((g) => (g.index ? g.toNonIndexed() : g)), false)!;
  const beacons: Beacon[] = s.livery === 'keselamatan' ? [{ p: new THREE.Vector3(-0.68, wy + 0.95, 0), c: 2 }] : [];
  if (beacons.length) body.copy(mergeGeometries([body, colorize(at(new THREE.CylinderGeometry(0.012, 0.012, 0.4, 6), -0.68, wy + 0.72, 0), CHROME)].map((g) => (g.index ? g.toNonIndexed() : g)), false)!);
  return { body, glass, lights, seat: new THREE.Vector3(-0.2, wy + 0.66, 0), door: new THREE.Vector3(0, 0, -0.9), beacons };
}

function buildBoat(s: VehicleSpec): VehicleGeo {
  const L = s.length, W = s.width, h = L / 2;
  // pandangan atas: buritan rata, haluan tajam
  const top = new THREE.Shape();
  top.moveTo(-h, -W / 2);
  top.lineTo(h - 1.8, -W / 2);
  top.quadraticCurveTo(h - 0.4, -W / 2 + 0.1, h, 0);
  top.quadraticCurveTo(h - 0.4, W / 2 - 0.1, h - 1.8, W / 2);
  top.lineTo(-h, W / 2);
  top.closePath();
  const hull = new THREE.ExtrudeGeometry(top, { depth: 0.95, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 2, curveSegments: 10 });
  hull.rotateX(-Math.PI / 2); // extrude jadi menegak (y)
  // bentuk V di bawah
  const pos = hull.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    // rotateX(-90) memetakan z shape -> y; bawah = y kecil
    if (y < 0.35) {
      const k = 0.35 + (y / 0.35) * 0.65;
      pos.setZ(i, pos.getZ(i) * k);
    }
  }
  hull.computeVertexNormals();
  hull.translate(0, -0.45, 0);
  const hullC = colorize(hull, (y) => (y > 0.25 ? new THREE.Color('#f4f4f4') : PAINT));
  const parts: THREE.BufferGeometry[] = [hullC];
  // dek kayu & tempat duduk (di atas penutup badan bot)
  parts.push(at(colorize(new THREE.BoxGeometry(L * 0.62, 0.05, W * 0.8), new THREE.Color('#b08a5e')), -0.4, 0.6, 0));
  for (const z of [-0.45, 0.45]) {
    parts.push(at(colorize(new THREE.BoxGeometry(0.55, 0.36, 0.62), new THREE.Color('#e9e9e9')), -0.3, 0.8, z));
    parts.push(at(colorize(new THREE.BoxGeometry(0.12, 0.45, 0.62), new THREE.Color('#e9e9e9')), -0.6, 1.0, z));
  }
  parts.push(at(colorize(new THREE.BoxGeometry(0.4, 0.75, 1.6), new THREE.Color('#d0d0d0')), 0.6, 0.95, 0));
  // enjin sangkut
  parts.push(at(colorize(new THREE.BoxGeometry(0.45, 0.8, 0.4), new THREE.Color('#202225')), -h - 0.15, 0.35, 0));
  const body = toCreasedNormals(mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)), false)!, (45 * Math.PI) / 180);
  const glass = colorize(at(new THREE.BoxGeometry(0.05, 0.45, 1.6), 0.78, 1.6, 0, 0, 0, -0.45), new THREE.Color(1, 1, 1));
  const lights = mergeGeometries([
    colorize(at(new THREE.SphereGeometry(0.07, 8, 6), h - 0.5, 0.65, 0), new THREE.Color(1, 0.95, 0.82)),
    colorize(at(new THREE.SphereGeometry(0.06, 8, 6), -h + 0.1, 1.0, 0), new THREE.Color(1, 0.08, 0.05)),
  ].map((g) => (g.index ? g.toNonIndexed() : g)), false)!;
  // naik bot dari buritan (jeti di belakang bot)
  const beacons: Beacon[] = s.livery === 'pantai' ? [{ p: new THREE.Vector3(0.62, 1.95, -0.3), c: 1 }, { p: new THREE.Vector3(0.62, 1.95, 0.3), c: 1 }] : [];
  return { body, glass, lights, seat: new THREE.Vector3(-0.28, 1.0, 0.45), door: new THREE.Vector3(-(h + 0.7), 0, 0), beacons };
}

export function buildVehicleGeo(s: VehicleSpec): VehicleGeo {
  if (s.kind === 'moto') return buildMoto(s);
  if (s.kind === 'boat') return buildBoat(s);
  return buildCar(s);
}

/** Roda umum: jejari 1, lebar 1, paksi z. Diskala ikut kenderaan. */
export function buildWheelGeo(): THREE.BufferGeometry {
  const tire = colorize(new THREE.CylinderGeometry(1, 1, 1, 18, 1).rotateX(Math.PI / 2), new THREE.Color('#161616'));
  const rim = colorize(new THREE.CylinderGeometry(0.62, 0.62, 1.04, 12, 1).rotateX(Math.PI / 2), CHROME);
  const hub = colorize(new THREE.CylinderGeometry(0.2, 0.2, 1.08, 8, 1).rotateX(Math.PI / 2), new THREE.Color('#555'));
  // jejari rim (supaya putaran nampak)
  const spokes: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const g = colorize(new THREE.BoxGeometry(0.12, 1.15, 1.06), new THREE.Color('#8d939a'));
    g.scale(1, 0.5, 1);
    g.translate(0, 0.3, 0);
    g.rotateZ((i / 5) * Math.PI * 2);
    spokes.push(g.toNonIndexed());
  }
  return toCreasedNormals(mergeGeometries([tire, rim, hub, ...spokes].map((g) => (g.index ? g.toNonIndexed() : g)), false)!, (40 * Math.PI) / 180);
}
