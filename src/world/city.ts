import * as THREE from 'three';
import { Rng } from '../core/rng';
import type { Physics } from '../core/physics';
import type { Preset } from '../core/quality';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildingBox, painted, GeoBatch, placeMatrix, roundedPrism } from './geom';
import { makeFacade, makeSignAtlas, makeGroundTex, SIGN_ROWS, SIGN_ID, type FacadeStyle, type FacadeTex } from './textures';
import type { Landmark, LandmarkId } from './layout';
import {
  getBlocks, ROADS_X, ROADS_Z, ROAD_W, COAST_ROAD_Z, COAST_ROAD_W, PROMENADE, BEACH, BOUNDS, CURB_H, SEABED, SEA_BOUND, JETTY, type Block,
} from './layout';

const C = (hex: string) => new THREE.Color(hex);
const WHITE = C('#ffffff');

/** Tempat duduk NPC (bangku dataran, kerusi kedai mamak). yaw: arah menghadap (model +z). */
export interface Seat { x: number; y: number; z: number; yaw: number }
/** Halangan kecil tanpa pelanggar fizik (meja, bangku, payung) - untuk laluan NPC */
export interface Prop { x: number; z: number; r: number }
export interface StreetLamp { x: number; z: number; hx: number; hz: number; hy: number }

export interface City {
  group: THREE.Group;
  update(time: number): void;
  setAnisotropy(a: number): void;
  /** night 0..1, wet 0..1 (jalan basah), dark 0..1 (awan tebal) */
  setAmbient(night: number, wet: number, dark: number): void;
  spawn: THREE.Vector3;
  stats: { meshes: number; colliders: number };
  seats: Seat[];
  props: Prop[];
  lamps: StreetLamp[];
  landmarks: Landmark[];
}

/** Bina bandar Seri Bayu. Semua geometri digabung ikut bahan supaya draw call sedikit. */
export function buildCity(physics: Physics, preset: Preset, seed = 20261222): City {
  const rng = new Rng(seed);
  const group = new THREE.Group();
  const textures: THREE.Texture[] = [];
  const timeUniform = { value: 0 };

  // ---------- Bahan ----------
  const styles: FacadeStyle[] = ['glass', 'office', 'condo', 'shopUpper', 'shopFront', 'mosque'];
  const facade = {} as Record<FacadeStyle, FacadeTex>;
  const facadeMat = {} as Record<FacadeStyle, THREE.MeshStandardMaterial>;
  const facadeBatch = {} as Record<FacadeStyle, GeoBatch>;
  styles.forEach((s, i) => {
    const f = makeFacade(s, seed + i * 17);
    facade[s] = f;
    textures.push(f.map, f.emissive);
    const glass = s === 'glass';
    facadeMat[s] = new THREE.MeshStandardMaterial({
      map: f.map,
      emissiveMap: f.emissive,
      emissive: WHITE,
      emissiveIntensity: 0.55,
      vertexColors: true,
      roughness: glass ? 0.18 : 0.75,
      metalness: glass ? 0.55 : 0.05,
      envMapIntensity: glass ? 1.4 : 0.6,
    });
    facadeBatch[s] = new GeoBatch();
  });
  const paintMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.02 });
  const metalMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.75, envMapIntensity: 1.3 });
  const paintBatch = new GeoBatch();
  const metalBatch = new GeoBatch();

  const signTex = makeSignAtlas();
  textures.push(signTex);
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex, emissiveMap: signTex, emissive: WHITE, emissiveIntensity: 0.22, roughness: 0.5,
  });
  const signBatch = new GeoBatch();

  const asphaltTex = makeGroundTex('#4d5157', 0.06, seed + 1);
  asphaltTex.repeat.set(60, 60);
  const sidewalkTex = makeGroundTex('#b8b2a6', 0.05, seed + 2, true);
  const grassTex = makeGroundTex('#5f8a3c', 0.08, seed + 3);
  const sandTex = makeGroundTex('#e3cf9f', 0.05, seed + 4);
  textures.push(asphaltTex, sidewalkTex, grassTex, sandTex);
  const sidewalkMat = new THREE.MeshStandardMaterial({ map: sidewalkTex, roughness: 0.9 });
  const grassMat = new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 });
  const sidewalkBatch = new GeoBatch();
  const grassBatch = new GeoBatch();

  // ---------- Pembantu ----------
  function addBuilding(style: FacadeStyle, cx: number, cz: number, w: number, d: number, h: number, color = WHITE, y0 = CURB_H, collide = true): void {
    const f = facade[style];
    facadeBatch[style].add(buildingBox(w, h, d, f.tileW, f.tileH, color), placeMatrix(cx, y0, cz));
    if (collide) physics.addBox(cx, y0 + h / 2, cz, w / 2, h / 2, d / 2);
    if (h > 18) {
      // bumbung: tembok parapet, unit penghawa dingin, tangki air
      paintBatch.add(painted(new THREE.BoxGeometry(w + 0.6, 1.2, d + 0.6), C('#8d8d88')), placeMatrix(cx, y0 + h + 0.6, cz));
      const n = rng.int(2, 5);
      for (let i = 0; i < n; i++) {
        const bw = rng.range(2, 5), bh = rng.range(1.5, 3.5);
        paintBatch.add(
          painted(new THREE.BoxGeometry(bw, bh, bw), C(rng.pick(['#9a9a96', '#7d8288', '#b0aea6']))),
          placeMatrix(cx + rng.range(-w / 3, w / 3), y0 + h + 1.2 + bh / 2, cz + rng.range(-d / 3, d / 3)),
        );
      }
    }
  }

  interface TowerOpts {
    tint?: THREE.Color;
    y0?: number;
    collide?: boolean;
    radius?: number;
    /** tebing lantai (m), 0 = tiada */
    ledgeEvery?: number;
    fins?: boolean;
    setback?: boolean;
    crown?: boolean;
    ao?: boolean;
    roofDetail?: boolean;
  }
  const ledgeColor = C('#ebe7df');
  const parapetColor = C('#a3a29c');

  /** Menara moden: bucu bulat, tingkat berundur, tebing lantai, sirip kaca, mahkota. */
  function addTower(style: FacadeStyle, cx: number, cz: number, w: number, d: number, h: number, o: TowerOpts = {}): void {
    const f = facade[style];
    const y0 = o.y0 ?? CURB_H;
    const tint = o.tint ?? WHITE;
    const tiers: [number, number][] = o.setback && h > 45 ? [[1, 0.6], [0.84, 0.85], [0.66, 1]] : [[1, 1]];
    let yb = 0;
    let topW = w, topD = d;
    tiers.forEach(([s, frac], ti) => {
      const tw = w * s, td = d * s, th = h * frac - yb;
      const rad = (o.radius ?? 1) * s;
      facadeBatch[style].add(
        roundedPrism(tw, td, th, { radius: rad, tileW: f.tileW, tileH: f.tileH, color: tint, ao: ti === 0 && o.ao !== false }),
        placeMatrix(cx, y0 + yb, cz),
      );
      if (o.collide !== false) physics.addBox(cx, y0 + yb + th / 2, cz, tw / 2, th / 2, td / 2);
      if (o.ledgeEvery) {
        for (let y = o.ledgeEvery; y < th - 0.6; y += o.ledgeEvery) {
          paintBatch.add(
            roundedPrism(tw + 0.5, td + 0.5, 0.22, { radius: rad + 0.25, tileW: 1, tileH: 1, color: ledgeColor, bottom: true, capShade: 0.95, cornerSegs: 3 }),
            placeMatrix(cx, y0 + yb + y, cz),
          );
        }
      }
      if (o.fins) {
        const sx = tw / 2 - rad, sz = td / 2 - rad;
        for (let x = -sx + 1.5; x <= sx - 1.5; x += 6) {
          for (const s2 of [-1, 1]) metalBatch.add(painted(new THREE.BoxGeometry(0.14, th, 0.5), C('#c9cfd6')), placeMatrix(cx + x, y0 + yb + th / 2, cz + s2 * (td / 2 + 0.22)));
        }
        for (let z = -sz + 1.5; z <= sz - 1.5; z += 6) {
          for (const s2 of [-1, 1]) metalBatch.add(painted(new THREE.BoxGeometry(0.5, th, 0.14), C('#c9cfd6')), placeMatrix(cx + s2 * (tw / 2 + 0.22), y0 + yb + th / 2, cz + z));
        }
      }
      // tembok parapet setiap aras bumbung
      paintBatch.add(
        roundedPrism(tw + 0.35, td + 0.35, 1.1, { radius: rad + 0.18, tileW: 1, tileH: 1, color: parapetColor, capShade: 0.75, cornerSegs: 3 }),
        placeMatrix(cx, y0 + yb + th, cz),
      );
      yb = h * frac;
      topW = tw;
      topD = td;
    });
    const roofY = y0 + h + 1.1;
    if (o.roofDetail !== false && h > 18) {
      const n = rng.int(2, 4);
      for (let i = 0; i < n; i++) {
        const bw = rng.range(2, 4.5), bh = rng.range(1.2, 2.8);
        paintBatch.add(
          painted(new THREE.BoxGeometry(bw, bh, bw * rng.range(0.8, 1.4)), C(rng.pick(['#9a9a96', '#7d8288', '#b0aea6']))),
          placeMatrix(cx + rng.range(-topW / 4, topW / 4), roofY + bh / 2, cz + rng.range(-topD / 4, topD / 4)),
        );
      }
    }
    if (o.crown) {
      metalBatch.add(painted(new THREE.CylinderGeometry(0.25, 0.7, 18, 8), C('#d4d8dc')), placeMatrix(cx, roofY + 9, cz));
      metalBatch.add(
        roundedPrism(topW * 0.5, topD * 0.5, 4, { radius: 1.5, tileW: 1, tileH: 1, color: C('#b8c0c8'), capShade: 0.9 }),
        placeMatrix(cx, roofY - 0.2, cz),
      );
    }
  }

  /** Slab rata (kaki lima / dataran) dengan UV ikut meter. */
  function slab(x0: number, z0: number, x1: number, z1: number, y: number, h: number, tile: number): THREE.BufferGeometry {
    const w = x1 - x0, d = z1 - z0;
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let face = 0; face < 6; face++) {
      const fw = face < 2 ? d : w;
      const fh = face === 2 || face === 3 ? d : h;
      for (let v = 0; v < 4; v++) {
        const i = face * 4 + v;
        uv.setXY(i, (uv.getX(i) * fw) / tile, (uv.getY(i) * fh) / tile);
      }
    }
    g.translate((x0 + x1) / 2, y - h / 2, (z0 + z1) / 2);
    return g;
  }

  // ---------- Tanah, jalan, kaki lima ----------
  // tanah hijau hanya di utara pantai (supaya tak menutup pasir & laut)
  const base = new THREE.Mesh(new THREE.PlaneGeometry(6000, 3000), new THREE.MeshStandardMaterial({ color: '#6f7d4f', roughness: 1 }));
  base.rotation.x = -Math.PI / 2;
  base.position.set(0, -0.05, BEACH.z0 - 1500);
  base.receiveShadow = true;
  group.add(base);

  const asphaltMat = new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.85 });
  const asphalt = new THREE.Mesh(
    new THREE.PlaneGeometry(BOUNDS.x1 - BOUNDS.x0 + 40, PROMENADE.z0 - BOUNDS.z0 + 20),
    asphaltMat,
  );
  asphalt.rotation.x = -Math.PI / 2;
  asphalt.position.set(0, 0, (PROMENADE.z0 + BOUNDS.z0 - 20) / 2);
  asphalt.receiveShadow = true;
  group.add(asphalt);
  // lantai fizik hanya sehingga pantai (pasir ada pelanggar condong sendiri)
  physics.addBox(0, -0.5, BEACH.z0 - 1500, 3000, 0.5, 1500);

  const blocks = getBlocks();
  for (const b of blocks) {
    const geo = slab(b.x0, b.z0, b.x1, b.z1, CURB_H, CURB_H, 4);
    (b.kind === 'dataran' ? grassBatch : sidewalkBatch).add(geo);
    physics.addBox((b.x0 + b.x1) / 2, CURB_H / 2, (b.z0 + b.z1) / 2, (b.x1 - b.x0) / 2, CURB_H / 2, (b.z1 - b.z0) / 2);
  }
  // persiaran pantai
  sidewalkBatch.add(slab(BOUNDS.x0 - 20, PROMENADE.z0, BOUNDS.x1 + 20, PROMENADE.z1, CURB_H, CURB_H, 3));
  physics.addBox(0, CURB_H / 2, (PROMENADE.z0 + PROMENADE.z1) / 2, 220, CURB_H / 2, (PROMENADE.z1 - PROMENADE.z0) / 2);
  // pagar rendah tepi persiaran (dengan bukaan setiap 40m ke pantai)
  for (let x = BOUNDS.x0; x < BOUNDS.x1; x += 40) {
    const len = 32;
    paintBatch.add(painted(new THREE.BoxGeometry(len, 0.08, 0.08), C('#e8e8e8')), placeMatrix(x + 4 + len / 2, CURB_H + 0.95, PROMENADE.z1 - 0.2));
    for (let px = 0; px <= len; px += 4) {
      paintBatch.add(painted(new THREE.BoxGeometry(0.08, 0.95, 0.08), C('#e8e8e8')), placeMatrix(x + 4 + px, CURB_H + 0.47, PROMENADE.z1 - 0.2));
    }
    physics.addBox(x + 4 + len / 2, 0.6, PROMENADE.z1 - 0.2, len / 2, 0.6, 0.1);
  }

  // pantai berpasir menurun ke laut
  const beachDepth = BEACH.z1 - BEACH.z0 + 30;
  const beachGeo = new THREE.PlaneGeometry(3000, beachDepth, 1, 12);
  beachGeo.rotateX(-Math.PI / 2);
  const bp = beachGeo.getAttribute('position') as THREE.BufferAttribute;
  const bu = beachGeo.getAttribute('uv') as THREE.BufferAttribute;
  const slope = 0.015; // garis pantai (pasir = paras air) kira-kira z=149
  for (let i = 0; i < bp.count; i++) {
    const z = bp.getZ(i) + BEACH.z0 + beachDepth / 2;
    bp.setZ(i, z);
    bp.setY(i, 0.12 - (z - BEACH.z0) * slope);
    bu.setXY(i, bu.getX(i) * 600, bu.getY(i) * 18);
  }
  beachGeo.computeVertexNormals();
  const beach = new THREE.Mesh(beachGeo, new THREE.MeshStandardMaterial({ map: sandTex, roughness: 1 }));
  beach.receiveShadow = true;
  group.add(beach);
  {
    // pasir landai sehingga z=160, kemudian dasar laut menjunam ke -5m (supaya bot boleh terapung)
    const half = (SEABED.zDrop - BEACH.z0) / 2;
    const a = Math.atan(slope);
    const cz = BEACH.z0 + half;
    const cy = 0.12 - half * slope - 0.5;
    physics.addBox(0, cy, cz, 230, 0.5, half + 0.5, 0, a);
    const y0 = 0.12 - (SEABED.zDrop - BEACH.z0) * slope;
    const s2 = (y0 - SEABED.y) / (SEABED.zFlat - SEABED.zDrop);
    const half2 = (SEABED.zFlat - SEABED.zDrop) / 2;
    physics.addBox(0, (y0 + SEABED.y) / 2 - 0.5, SEABED.zDrop + half2, 230, 0.5, half2 + 1, 0, Math.atan(s2));
    physics.addBox(0, SEABED.y - 0.5, (SEABED.zFlat + SEA_BOUND) / 2, 230, 0.5, (SEA_BOUND - SEABED.zFlat) / 2 + 1);
  }

  // ---------- Jeti kayu (untuk naik bot) ----------
  {
    const z0 = BEACH.z0 + 0.5, z1 = JETTY.z1, w = JETTY.w;
    const len = z1 - z0;
    paintBatch.add(painted(new THREE.BoxGeometry(w, 0.16, len), C('#8a6a4a')), placeMatrix(JETTY.x, JETTY.deck - 0.08, z0 + len / 2));
    for (let z = z0; z < z1; z += 1.2) {
      paintBatch.add(painted(new THREE.BoxGeometry(w + 0.04, 0.02, 0.06), C('#5e4631')), placeMatrix(JETTY.x, JETTY.deck + 0.005, z));
    }
    for (let z = z0 + 2; z <= z1; z += 6) {
      for (const sx of [-1, 1]) {
        paintBatch.add(painted(new THREE.CylinderGeometry(0.12, 0.12, 6, 8), C('#4b3a2a')), placeMatrix(JETTY.x + sx * (w / 2 - 0.1), JETTY.deck - 3, z));
        paintBatch.add(painted(new THREE.CylinderGeometry(0.07, 0.07, 0.9, 6), C('#4b3a2a')), placeMatrix(JETTY.x + sx * (w / 2 - 0.1), JETTY.deck + 0.45, z));
      }
    }
    paintBatch.add(painted(new THREE.BoxGeometry(0.08, 0.08, len - 2), C('#5e4631')), placeMatrix(JETTY.x - w / 2 + 0.1, JETTY.deck + 0.85, z0 + len / 2 + 1));
    physics.addBox(JETTY.x, JETTY.deck - 0.15, z0 + len / 2, w / 2, 0.15, len / 2);
    // pagar sebelah barat sahaja (sebelah timur terbuka untuk naik bot)
    physics.addBox(JETTY.x - w / 2 + 0.1, JETTY.deck + 0.5, z0 + len / 2 + 1, 0.05, 0.5, len / 2 - 1);
  }

  // dinding sempadan (halimunan). Laut dibuka sehingga SEA_BOUND untuk bot.
  physics.addBox(BOUNDS.x0, 15, (BOUNDS.z0 + SEA_BOUND) / 2, 0.5, 30, (SEA_BOUND - BOUNDS.z0) / 2);
  physics.addBox(BOUNDS.x1, 15, (BOUNDS.z0 + SEA_BOUND) / 2, 0.5, 30, (SEA_BOUND - BOUNDS.z0) / 2);
  physics.addBox(0, 15, BOUNDS.z0, 400, 30, 0.5);
  physics.addBox(0, 15, SEA_BOUND, 400, 30, 0.5);

  // ---------- Garisan jalan & lintasan pejalan kaki ----------
  const marks: { x: number; z: number; w: number; d: number; yellow: boolean }[] = [];
  const zMin = BOUNDS.z0, zMax = COAST_ROAD_Z;
  for (const x of ROADS_X) {
    for (let z = zMin + 4; z < zMax - 10; z += 9) {
      if (ROADS_Z.some((rz) => Math.abs(z - rz) < ROAD_W)) continue;
      marks.push({ x, z, w: 0.18, d: 3.2, yellow: false });
    }
  }
  for (const z of ROADS_Z) {
    for (let x = BOUNDS.x0 + 4; x < BOUNDS.x1 - 4; x += 9) {
      if (ROADS_X.some((rx) => Math.abs(x - rx) < ROAD_W)) continue;
      marks.push({ x, z, w: 3.2, d: 0.18, yellow: false });
    }
  }
  for (let x = BOUNDS.x0 - 10; x < BOUNDS.x1 + 10; x += 0.5) {
    if (ROADS_X.some((rx) => Math.abs(x - rx) < ROAD_W / 2 + 0.5)) continue;
    marks.push({ x, z: COAST_ROAD_Z - 0.2, w: 0.5, d: 0.15, yellow: true });
    marks.push({ x, z: COAST_ROAD_Z + 0.2, w: 0.5, d: 0.15, yellow: true });
  }
  // lintasan zebra di setiap simpang
  for (const rx of ROADS_X) {
    for (const rz of [...ROADS_Z, COAST_ROAD_Z]) {
      const halfZ = rz === COAST_ROAD_Z ? COAST_ROAD_W / 2 : ROAD_W / 2;
      for (let i = -3; i <= 3; i++) {
        // merentasi jalan menegak (utara & selatan simpang)
        marks.push({ x: rx + i * 1.6, z: rz - halfZ - 2.2, w: 0.8, d: 3, yellow: false });
        if (rz !== COAST_ROAD_Z) marks.push({ x: rx + i * 1.6, z: rz + halfZ + 2.2, w: 0.8, d: 3, yellow: false });
        const k = (i * (halfZ * 2 - 2)) / 7;
        marks.push({ x: rx - ROAD_W / 2 - 2.2, z: rz + k, w: 3, d: 0.8, yellow: false });
        marks.push({ x: rx + ROAD_W / 2 + 2.2, z: rz + k, w: 3, d: 0.8, yellow: false });
      }
    }
  }
  {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.MeshStandardMaterial({ color: '#f2f2ec', roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 });
    const im = new THREE.InstancedMesh(g, m, marks.length);
    const yellow = C('#e8b923');
    marks.forEach((mk, i) => {
      im.setMatrixAt(i, placeMatrix(mk.x, 0.015, mk.z, 0, mk.w, 1, mk.d));
      im.setColorAt(i, mk.yellow ? yellow : WHITE);
    });
    im.receiveShadow = true;
    group.add(im);
  }

  // ---------- Blok bandar ----------
  const lamps: { x: number; z: number; rot: number }[] = [];
  const seats: Seat[] = [];
  const props: Prop[] = [];
  const palms: { x: number; z: number; s: number }[] = [];
  const pastel = ['#f2c6a0', '#bfe3d0', '#f6e3a1', '#c9d8f0', '#f3b7b7', '#e7d1f0', '#fff4e0', '#cde7b0', '#f7d7b5', '#b9dcd9'];
  let signIndex = 1;
  const landmarks: Landmark[] = [];

  function addSign(m: THREE.Matrix4, idx: number): void {
    const g = new THREE.PlaneGeometry(4.4, 1.0);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    const u0 = (idx % 2) * 0.5;
    const row = Math.floor(idx / 2);
    const v0 = 1 - (row + 1) / SIGN_ROWS;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * 0.5, v0 + uv.getY(i) / SIGN_ROWS);
    signBatch.add(g, m);
  }

  /** Satu deretan rumah kedai. Asal tempatan: hujung kiri hadapan, jalan di +z tempatan. */
  function shopRow(ox: number, oz: number, rot: number, units: number, mamakAt = -1, special: Record<number, LandmarkId> = {}): void {
    const M = placeMatrix(ox, CURB_H, oz, rot);
    const floors = rng.int(1, 2);
    const upperH = floors * 3.6;
    const depth = 16;
    const len = units * 5;
    const local = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(M);
    for (let i = 0; i < units; i++) {
      const color = C(rng.pick(pastel));
      const ux = i * 5 + 2.5;
      // tingkat atas (menjulur ke atas kaki lima "five-foot way")
      const up = buildingBox(5, upperH, depth, facade.shopUpper.tileW, facade.shopUpper.tileH, color);
      up.translate(ux, 3.6, -depth / 2);
      facadeBatch.shopUpper.add(up, M);
      // bumbung genting
      // bumbung genting condong (bukan papak rata)
      const tri = new THREE.Shape();
      tri.moveTo(-depth / 2 - 0.4, 0);
      tri.lineTo(depth / 2 + 0.4, 0);
      tri.lineTo(0, 2.4);
      tri.closePath();
      const roof = painted(new THREE.ExtrudeGeometry(tri, { depth: 5.02, bevelEnabled: false }), C(rng.pick(['#9c4a32', '#8a3e2a', '#a85a3c', '#7a3626'])));
      roof.rotateY(Math.PI / 2);
      roof.translate(i * 5 - 0.01, 3.6 + upperH, -depth / 2);
      paintBatch.add(roof, M);
      // tembok hadapan berhias (parapet) + cornice
      const trim = color.clone().multiplyScalar(0.92);
      const par = painted(new THREE.BoxGeometry(5, 1.3, 0.3), color);
      par.translate(ux, 3.6 + upperH + 0.65, 0.0);
      paintBatch.add(par, M);
      const parTop = painted(new THREE.BoxGeometry(5.04, 0.16, 0.5), C('#f2efe8'));
      parTop.translate(ux, 3.6 + upperH + 1.38, 0.05);
      paintBatch.add(parTop, M);
      const ped = painted(new THREE.CylinderGeometry(0.01, 1.1, 0.55, 3, 1), trim);
      ped.rotateY(Math.PI / 2);
      ped.scale(1, 1, 0.25);
      ped.translate(ux, 3.6 + upperH + 1.72, 0.02);
      paintBatch.add(ped, M);
      for (let fl = 0; fl <= floors; fl++) {
        const band = painted(new THREE.BoxGeometry(5.02, 0.18, 0.36), C('#f2efe8'));
        band.translate(ux, 3.6 + fl * 3.6, 0.1);
        paintBatch.add(band, M);
      }
      // tingkat bawah, ke belakang 2.6m
      const gf = buildingBox(5, 3.6, depth - 2.6, facade.shopFront.tileW, facade.shopFront.tileH, WHITE);
      gf.translate(ux, 0, -2.6 - (depth - 2.6) / 2);
      facadeBatch.shopFront.add(gf, M);
      // tiang
      const col = painted(new THREE.BoxGeometry(0.45, 3.6, 0.45), color.clone().multiplyScalar(0.9));
      col.translate(i * 5 + 0.25, 1.8, -0.3);
      paintBatch.add(col, M);
      const cp = local(i * 5 + 0.25, 1.8, -0.3);
      physics.addBox(cp.x, CURB_H + 1.8, cp.z, 0.23, 1.8, 0.23, rot);
      // papan tanda
      const isMamak = i === mamakAt;
      const sp = special[i];
      if (sp) {
        addSign(M.clone().multiply(placeMatrix(ux, 4.15, 0.06)), SIGN_ID[sp]);
        const door = local(ux, 0, -1.4);
        const front = local(ux, 0, 2.2);
        landmarks.push({ id: sp, x: door.x, z: door.z, fx: front.x, fz: front.z, yaw: rot });
      } else if (isMamak || rng.chance(0.75)) {
        let idx = isMamak ? 0 : signIndex++ % 15 + 1;
        if (!isMamak && (idx === SIGN_ID.klinik)) idx = signIndex++ % 15 + 1; // klinik sebenar hanya satu
        const sm = M.clone().multiply(placeMatrix(ux, 4.15, 0.06));
        addSign(sm, idx);
      }
      if (isMamak) {
        // meja & kerusi plastik di kaki lima
        for (let t = 0; t < 4; t++) {
          const tx = ux - 6 + t * 3.8, tz = 1.6;
          const top = painted(new THREE.CylinderGeometry(0.55, 0.55, 0.05, 12), C('#e9e4d8'));
          top.translate(tx, 0.75, tz);
          paintBatch.add(top, M);
          const leg = painted(new THREE.CylinderGeometry(0.06, 0.06, 0.75, 6), C('#777'));
          leg.translate(tx, 0.37, tz);
          paintBatch.add(leg, M);
          const tw = local(tx, 0, tz);
          props.push({ x: tw.x, z: tw.z, r: 1.3 });
          for (const [sx, sz] of [[-0.8, 0], [0.8, 0], [0, 0.8], [0, -0.8]]) {
            const st = painted(new THREE.CylinderGeometry(0.2, 0.17, 0.45, 8), C(rng.pick(['#d62828', '#1d4ed8', '#16a34a'])));
            st.translate(tx + sx, 0.22, tz + sz);
            paintBatch.add(st, M);
            // kerusi menghadap meja
            const sw = local(tx + sx, 0, tz + sz);
            seats.push({ x: sw.x, y: CURB_H + 0.45, z: sw.z, yaw: Math.atan2(tw.x - sw.x, tw.z - sw.z) });
          }
        }
      }
    }
    // pelanggar tingkat bawah + tingkat atas (untuk kamera)
    const g = local(len / 2, 0, -2.6 - (depth - 2.6) / 2);
    physics.addBox(g.x, CURB_H + 1.8, g.z, len / 2, 1.8, (depth - 2.6) / 2, rot);
    const u = local(len / 2, 0, -depth / 2);
    physics.addBox(u.x, CURB_H + 3.6 + upperH / 2, u.z, len / 2, upperH / 2, depth / 2, rot);
  }

  function shophouseBlock(b: Block, mamak: boolean): void {
    const inset = 2.2;
    const w = b.x1 - b.x0;
    const units = Math.floor((w - 2 * inset) / 5);
    const startX = b.x0 + (w - units * 5) / 2;
    // selatan (jalan di +z)
    shopRow(startX, b.z1 - inset, 0, units, mamak ? 3 : -1, mamak ? { 2: 'butik', 7: 'bank', 12: 'klinik' } : { 6: 'balai' });
    // utara (jalan di -z): putar 180
    shopRow(startX + units * 5, b.z0 + inset, Math.PI, units);
    // timur & barat
    const side = Math.floor((b.z1 - b.z0 - 2 * (16 + inset) - 2) / 5);
    const sideStart = b.z0 + (b.z1 - b.z0 - side * 5) / 2;
    shopRow(b.x1 - inset, sideStart + side * 5, Math.PI / 2, side);
    shopRow(b.x0 + inset, sideStart, -Math.PI / 2, side);
  }

  function towersBlock(b: Block, styleSet: FacadeStyle[], hMin: number, hMax: number, count: number): void {
    const w = b.x1 - b.x0, d = b.z1 - b.z0;
    const cols = count > 2 ? 2 : count;
    const rows = Math.ceil(count / cols);
    for (let i = 0; i < count; i++) {
      const cx = b.x0 + (w / cols) * ((i % cols) + 0.5) + rng.range(-3, 3);
      const cz = b.z0 + (d / rows) * (Math.floor(i / cols) + 0.5) + rng.range(-3, 3);
      const bw = rng.range(18, Math.min(30, w / cols - 6));
      const bd = rng.range(18, Math.min(30, d / rows - 6));
      const h = rng.range(hMin, hMax);
      const style = rng.pick(styleSet);
      const tint = style === 'glass' ? C(rng.pick(['#ffffff', '#d8f0ff', '#e0ffe8', '#fff1d8'])) : WHITE;
      // podium
      addTower('office', cx, cz, bw + 6, bd + 6, 7, { tint: C('#efe8dc'), radius: 3, roofDetail: false });
      const glass = style === 'glass';
      addTower(style, cx, cz, bw, bd, h, {
        tint, y0: CURB_H + 7,
        radius: glass ? rng.range(2, 6) : rng.range(0.6, 2),
        ledgeEvery: style === 'office' ? 3.5 : style === 'condo' ? 3 : 0,
        fins: glass && rng.chance(0.6),
        setback: glass ? rng.chance(0.7) : rng.chance(0.3),
        crown: glass && rng.chance(0.5),
      });
    }
  }

  function mosqueBlock(b: Block): void {
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    const hall = 30, hh = 10;
    addBuilding('mosque', cx, cz, hall, hall, hh);
    const drum = painted(new THREE.CylinderGeometry(9, 9, 3, 24), C('#f2ede2'));
    paintBatch.add(drum, placeMatrix(cx, CURB_H + hh + 1.5, cz));
    const domeGeo = new THREE.SphereGeometry(9.2, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2);
    domeGeo.scale(1, 1.25, 1);
    metalBatch.add(painted(domeGeo, C('#1f7a74')), placeMatrix(cx, CURB_H + hh + 3, cz));
    metalBatch.add(painted(new THREE.CylinderGeometry(0.15, 0.35, 4, 8), C('#d4af37')), placeMatrix(cx, CURB_H + hh + 3 + 11.5 + 2, cz));
    metalBatch.add(painted(new THREE.SphereGeometry(0.6, 12, 8), C('#d4af37')), placeMatrix(cx, CURB_H + hh + 3 + 11.5 + 1, cz));
    for (const [dx, dz] of [[-12, -12], [12, -12], [-12, 12], [12, 12]]) {
      paintBatch.add(painted(new THREE.BoxGeometry(5, 2, 5), C('#f2ede2')), placeMatrix(cx + dx, CURB_H + hh + 1, cz + dz));
      metalBatch.add(painted(new THREE.SphereGeometry(2.4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), C('#1f7a74')), placeMatrix(cx + dx, CURB_H + hh + 2, cz + dz));
    }
    // menara azan
    const mx = cx + 24, mz = cz + 22, mh = 38;
    paintBatch.add(painted(new THREE.CylinderGeometry(1.4, 1.8, mh, 12), C('#f2ede2')), placeMatrix(mx, CURB_H + mh / 2, mz));
    paintBatch.add(painted(new THREE.CylinderGeometry(2.5, 2.2, 0.8, 12), C('#e0d6c0')), placeMatrix(mx, CURB_H + 30, mz));
    paintBatch.add(painted(new THREE.CylinderGeometry(2.5, 2.5, 1, 12), C('#e0d6c0')), placeMatrix(mx, CURB_H + mh, mz));
    metalBatch.add(painted(new THREE.ConeGeometry(1.8, 5, 12), C('#1f7a74')), placeMatrix(mx, CURB_H + mh + 3, mz));
    physics.addCylinder(mx, CURB_H + mh / 2, mz, mh / 2, 1.8);
    // dataran depan bertaman
    grassBatch.add(slab(cx - 30, cz + 18, cx + 18, cz + 34, CURB_H + 0.02, 0.02, 4));
    for (let i = 0; i < 5; i++) palms.push({ x: cx - 28 + i * 11, z: cz + 30, s: rng.range(0.9, 1.1) });
  }

  function dataranBlock(b: Block): void {
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    // laluan bersilang
    sidewalkBatch.add(slab(b.x0, cz - 3, b.x1, cz + 3, CURB_H + 0.02, 0.02, 3));
    sidewalkBatch.add(slab(cx - 3, b.z0, cx + 3, b.z1, CURB_H + 0.02, 0.02, 3));
    // air pancut
    paintBatch.add(painted(new THREE.CylinderGeometry(7, 7.3, 0.7, 32), C('#d9d2c2')), placeMatrix(cx, CURB_H + 0.35, cz));
    paintBatch.add(painted(new THREE.CylinderGeometry(1.2, 1.6, 2.6, 16), C('#d9d2c2')), placeMatrix(cx, CURB_H + 1.3, cz));
    paintBatch.add(painted(new THREE.CylinderGeometry(2.6, 2.0, 0.4, 16), C('#d9d2c2')), placeMatrix(cx, CURB_H + 2.6, cz));
    const pool = new THREE.Mesh(
      new THREE.CircleGeometry(6.6, 32),
      new THREE.MeshStandardMaterial({ color: '#2a8fa0', roughness: 0.05, metalness: 0.2, envMapIntensity: 1.5 }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(cx, CURB_H + 0.6, cz);
    group.add(pool);
    physics.addCylinder(cx, CURB_H + 0.35, cz, 0.35, 7.3);
    // tiang bendera & bendera rekaan Seri Bayu
    metalBatch.add(painted(new THREE.CylinderGeometry(0.12, 0.18, 22, 8), C('#d0d4d8')), placeMatrix(cx + 20, CURB_H + 11, cz - 20));
    const flag = painted(new THREE.BoxGeometry(5, 3, 0.05), C('#1e5fa8'));
    paintBatch.add(flag, placeMatrix(cx + 22.5, CURB_H + 20.3, cz - 20));
    const stripe = painted(new THREE.BoxGeometry(5, 0.8, 0.07), C('#f2c230'));
    paintBatch.add(stripe, placeMatrix(cx + 22.5, CURB_H + 20.3, cz - 20));
    // bangku
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const bx = cx + Math.cos(a) * 11, bz = cz + Math.sin(a) * 11;
      paintBatch.add(painted(new THREE.BoxGeometry(2.2, 0.12, 0.6), C('#8a5a35')), placeMatrix(bx, CURB_H + 0.5, bz, -a + Math.PI / 2));
      paintBatch.add(painted(new THREE.BoxGeometry(2.0, 0.45, 0.4), C('#555')), placeMatrix(bx, CURB_H + 0.22, bz, -a + Math.PI / 2));
      props.push({ x: bx, z: bz, r: 1.2 });
      // dua tempat duduk, menghadap air pancut
      const tx = -Math.sin(a), tz = Math.cos(a);
      for (const s of [-0.55, 0.55]) {
        seats.push({ x: bx + tx * s, y: CURB_H + 0.56, z: bz + tz * s, yaw: Math.atan2(-Math.cos(a), -Math.sin(a)) });
      }
    }
    // pokok kelapa sawit sekeliling
    for (let x = b.x0 + 5; x <= b.x1 - 5; x += 10) {
      palms.push({ x, z: b.z0 + 5, s: rng.range(0.85, 1.15) });
      palms.push({ x, z: b.z1 - 5, s: rng.range(0.85, 1.15) });
    }
    for (let z = b.z0 + 15; z <= b.z1 - 15; z += 10) {
      palms.push({ x: b.x0 + 5, z, s: rng.range(0.85, 1.15) });
      palms.push({ x: b.x1 - 5, z, s: rng.range(0.85, 1.15) });
    }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      palms.push({ x: cx + Math.cos(a) * 20, z: cz + Math.sin(a) * 20, s: rng.range(0.8, 1.1) });
    }
  }

  function hotelBlock(b: Block): void {
    const cx = (b.x0 + b.x1) / 2;
    addTower('office', cx, b.z0 + 24, 60, 40, 9, { tint: C('#f3efe6'), radius: 6, roofDetail: false });
    addTower('glass', cx - 6, b.z0 + 24, 34, 22, 96, { tint: C('#e6f4ff'), y0: CURB_H + 9, radius: 10, setback: true, fins: true, crown: true });
    addTower('glass', cx + 18, b.z0 + 26, 16, 16, 60, { y0: CURB_H + 9, radius: 7.5 });
    // kolam renang
    const poolW = 30, poolD = 12;
    const pz = b.z1 - 16;
    paintBatch.add(painted(new THREE.BoxGeometry(poolW + 2, 0.3, poolD + 2), C('#efe8da')), placeMatrix(cx, CURB_H + 0.15, pz));
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(poolW, poolD),
      new THREE.MeshStandardMaterial({ color: '#35c4d8', roughness: 0.05, metalness: 0.1, envMapIntensity: 1.5, emissive: '#0b4a55', emissiveIntensity: 0.5 }),
    );
    water.rotation.x = -Math.PI / 2;
    water.position.set(cx, CURB_H + 0.31, pz);
    group.add(water);
    physics.addBox(cx, CURB_H + 0.15, pz, poolW / 2 + 1, 0.15, poolD / 2 + 1);
    for (let x = b.x0 + 4; x < b.x1; x += 9) palms.push({ x, z: b.z1 - 4, s: rng.range(0.9, 1.2) });
    for (let i = 0; i < 4; i++) palms.push({ x: cx - poolW / 2 - 5, z: pz - 6 + i * 4, s: rng.range(0.8, 1) });
  }

  function condoBlock(b: Block): void {
    const xs = [b.x0 + 16, (b.x0 + b.x1) / 2, b.x1 - 16];
    xs.forEach((x, i) => {
      const z = i === 1 ? b.z0 + 18 : b.z0 + 30;
      addTower('condo', x, z, 20, 18, rng.range(45, 75), { radius: 4, ledgeEvery: 3, setback: rng.chance(0.4) });
    });
    for (let x = b.x0 + 4; x < b.x1; x += 8) palms.push({ x, z: b.z1 - 4, s: rng.range(0.9, 1.2) });
    grassBatch.add(slab(b.x0 + 2, b.z1 - 22, b.x1 - 2, b.z1 - 2, CURB_H + 0.02, 0.02, 4));
  }

  for (const b of blocks) {
    switch (b.kind) {
      case 'shophouse': shophouseBlock(b, b.bz === 2); break;
      case 'towers': towersBlock(b, ['glass', 'glass', 'office'], 60, 140, 4); break;
      case 'office': towersBlock(b, ['office', 'glass', 'condo'], 25, 60, 3); break;
      case 'mosque': mosqueBlock(b); break;
      case 'dataran': dataranBlock(b); break;
      case 'hotel': hotelBlock(b); break;
      case 'condo': condoBlock(b); break;
    }
    // lampu jalan di tepi blok, menghadap jalan
    for (let x = b.x0 + 6; x < b.x1 - 3; x += 24) {
      lamps.push({ x, z: b.z0 + 0.8, rot: Math.PI });
      lamps.push({ x, z: b.z1 - 0.8, rot: 0 });
    }
    for (let z = b.z0 + 18; z < b.z1 - 3; z += 24) {
      lamps.push({ x: b.x0 + 0.8, z, rot: -Math.PI / 2 });
      lamps.push({ x: b.x1 - 0.8, z, rot: Math.PI / 2 });
    }
  }

  // persiaran: pokok kelapa & lampu
  const promSpacing = 12 / preset.treeDensity;
  for (let x = BOUNDS.x0 + 4; x < BOUNDS.x1; x += promSpacing) palms.push({ x, z: PROMENADE.z1 - 2, s: rng.range(0.9, 1.25) });
  for (let x = BOUNDS.x0 + 10; x < BOUNDS.x1; x += 24) lamps.push({ x, z: PROMENADE.z0 + 0.8, rot: Math.PI });
  // pantai: payung & kerusi rehat
  for (let i = 0; i < 24; i++) {
    const x = rng.range(BOUNDS.x0 + 10, BOUNDS.x1 - 10);
    const z = rng.range(BEACH.z0 + 6, BEACH.z0 + 26);
    const y = 0.12 - (z - BEACH.z0) * slope;
    if (rng.chance(0.4 * preset.treeDensity)) {
      palms.push({ x, z, s: rng.range(0.8, 1.3) });
      continue;
    }
    paintBatch.add(painted(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6), C('#ddd')), placeMatrix(x, y + 1.2, z));
    paintBatch.add(painted(new THREE.ConeGeometry(1.6, 0.6, 10), C(rng.pick(['#e63946', '#f4a261', '#2a9d8f', '#457b9d', '#ffd166']))), placeMatrix(x, y + 2.5, z));
    paintBatch.add(painted(new THREE.BoxGeometry(0.7, 0.15, 1.9), C('#f1f1f1')), placeMatrix(x + 1.2, y + 0.3, z + 0.5, rng.range(-0.3, 0.3)));
    props.push({ x, z, r: 0.5 }, { x: x + 1.2, z: z + 0.5, r: 1.1 });
  }
  // air pancut dataran sebagai halangan
  for (const b of blocks) if (b.kind === 'dataran') props.push({ x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, r: 7.6 });

  // ---------- Bangunan latar jauh (tiada pelanggar) ----------
  for (let i = 0; i < preset.farBuildings; i++) {
    let x: number, z: number;
    const side = rng.int(0, 2);
    if (side === 0) { x = rng.range(-650, 650); z = rng.range(-700, -230); }
    else if (side === 1) { x = rng.range(-650, -230); z = rng.range(-500, 90); }
    else { x = rng.range(230, 650); z = rng.range(-500, 90); }
    const h = rng.range(15, 110) * (z < -400 ? 1.2 : 1);
    const style = rng.pick<FacadeStyle>(['glass', 'office', 'condo', 'condo']);
    addTower(style, x, z, rng.range(18, 35), rng.range(18, 35), h, {
      y0: 0, collide: false, radius: rng.range(1, 6), setback: style === 'glass' && rng.chance(0.5), ao: false, roofDetail: false,
    });
  }

  // ---------- Menara Kembar Seri Bayu (mercu tanda rekaan) ----------
  const towerGroup = new THREE.Group();
  {
    const glass = facade.glass;
    const tb = new GeoBatch();
    for (const tx of [38, 82]) {
      const segs = [
        [15, 70], [14, 50], [13, 35], [12, 25], [10.5, 18], [9, 14], [7, 10], [5, 8],
      ];
      let y = 0;
      for (const [r, h] of segs) {
        const g = new THREE.CylinderGeometry(r * 0.94, r, h, 8, 1, false);
        const uv = g.getAttribute('uv') as THREE.BufferAttribute;
        const circ = 2 * Math.PI * r;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * circ) / glass.tileW, (uv.getY(i) * h) / glass.tileH);
        const pg = painted(g, C('#f4f8ff'));
        tb.add(pg, placeMatrix(tx, y + h / 2, -560));
        y += h;
      }
      metalBatch.add(painted(new THREE.ConeGeometry(1.2, 45, 8), C('#d9dde2')), placeMatrix(tx, y + 22, -560));
    }
    const bridge = buildingBox(30, 5, 4, glass.tileW, glass.tileH, C('#cfd8e0'));
    tb.add(bridge, placeMatrix(60, 170, -560));
    const tm = tb.build(facadeMat.glass, false, false);
    if (tm) towerGroup.add(tm);
  }
  group.add(towerGroup);

  // ---------- Bukit & gunung jauh ----------
  {
    const mb = new GeoBatch();
    for (let i = 0; i < 22; i++) {
      const a = rng.range(-1.2, 1.2);
      const dist = rng.range(1000, 1250);
      const x = Math.sin(a) * dist * 1.3, z = -Math.cos(a) * dist;
      // bukit bulat beralun (bukan kon tajam)
      const r = rng.range(260, 480), h = rng.range(120, 300);
      const g = new THREE.SphereGeometry(1, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2);
      const pos = g.getAttribute('position') as THREE.BufferAttribute;
      const ph = rng.range(0, 10);
      for (let k = 0; k < pos.count; k++) {
        const vx = pos.getX(k), vy = pos.getY(k), vz = pos.getZ(k);
        const ang = Math.atan2(vz, vx);
        const bump = 1 + 0.18 * Math.sin(ang * 3 + ph) * vy + 0.1 * Math.sin(ang * 7 + ph * 2) * vy;
        pos.setXYZ(k, vx * r * bump, Math.pow(vy, 1.3) * h * bump, vz * r * bump);
      }
      g.computeVertexNormals();
      mb.add(painted(g, C(rng.pick(['#4f6b45', '#5b7a4c', '#46604a']))), placeMatrix(x, -5, z));
    }
    const mm = mb.build(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), false, false);
    if (mm) group.add(mm);
  }

  // ---------- Lampu jalan (InstancedMesh) ----------
  const lampList: StreetLamp[] = lamps.map((l) => ({
    x: l.x, z: l.z, hx: l.x + Math.sin(l.rot) * 1.6, hz: l.z + Math.cos(l.rot) * 1.6, hy: CURB_H + 6.7,
  }));
  const headMat = new THREE.MeshStandardMaterial({ color: '#fff3d6', emissive: '#ffd59a', emissiveIntensity: 2.2 });
  // cahaya lampu di jalan (palsu, murah): bulatan bercahaya, hanya waktu malam
  const poolMat = new THREE.MeshBasicMaterial({
    map: (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const x = c.getContext('2d')!;
      const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(255,214,150,1)');
      g.addColorStop(0.45, 'rgba(255,190,120,0.45)');
      g.addColorStop(1, 'rgba(255,170,100,0)');
      x.fillStyle = g;
      x.fillRect(0, 0, 64, 64);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })(),
    transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    polygonOffset: true, polygonOffsetFactor: -4, fog: true,
  });
  {
    const pg = new THREE.PlaneGeometry(1, 1);
    pg.rotateX(-Math.PI / 2);
    const pools = new THREE.InstancedMesh(pg, poolMat, lampList.length);
    lampList.forEach((l, i) => pools.setMatrixAt(i, placeMatrix(l.hx, CURB_H + 0.02, l.hz, 0, 15, 1, 15)));
    pools.renderOrder = 1;
    group.add(pools);
  }
  {
    const pole = new THREE.CylinderGeometry(0.07, 0.13, 7, 10);
    pole.translate(0, 3.5, 0);
    const arm = new THREE.BoxGeometry(0.1, 0.1, 1.8);
    arm.translate(0, 6.9, 0.9);
    const head = new THREE.BoxGeometry(0.35, 0.12, 0.7);
    head.translate(0, 6.82, 1.6);
    const poleMat = new THREE.MeshStandardMaterial({ color: '#5b6066', metalness: 0.6, roughness: 0.4 });
    const parts = [new THREE.InstancedMesh(pole, poleMat, lamps.length), new THREE.InstancedMesh(arm, poleMat, lamps.length), new THREE.InstancedMesh(head, headMat, lamps.length)];
    lamps.forEach((l, i) => {
      const m = placeMatrix(l.x, CURB_H, l.z, l.rot);
      parts.forEach((p) => p.setMatrixAt(i, m));
      physics.addCylinder(l.x, CURB_H + 3.5, l.z, 3.5, 0.12);
    });
    parts[0].castShadow = parts[1].castShadow = true;
    parts.forEach((p) => group.add(p));
  }

  // ---------- Pokok kelapa (InstancedMesh + goyangan angin di shader) ----------
  const keepPalms = palms.filter(() => rng.next() < Math.min(1, preset.treeDensity + 0.2));
  {
    const trunk = new THREE.CylinderGeometry(0.17, 0.3, 8, 10, 10);
    const tp = trunk.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < tp.count; i++) {
      const y = tp.getY(i) + 4;
      tp.setY(i, y);
      tp.setX(i, tp.getX(i) + 0.03 * y * y * 0.12);
    }
    trunk.computeVertexNormals();
    const fronds: THREE.BufferGeometry[] = [];
    const N = 9;
    for (let k = 0; k < N; k++) {
      const leaf = new THREE.PlaneGeometry(1.0, 4.4, 2, 8);
      const lp = leaf.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < lp.count; i++) {
        const t = (lp.getY(i) + 2.2) / 4.4; // 0 pangkal - 1 hujung
        lp.setX(i, lp.getX(i) * (1 - t * 0.85) * (0.6 + Math.sin(t * Math.PI) * 0.6));
        lp.setY(i, 0);
        lp.setZ(i, t * 4.2);
        lp.setY(i, Math.sin(t * Math.PI * 0.8) * 1.0 - t * t * 2.2);
      }
      leaf.rotateY((k / N) * Math.PI * 2 + (k % 2) * 0.2);
      leaf.translate(0.03 * 64 * 0.12, 8, 0);
      fronds.push(leaf.toNonIndexed());
    }
    const frondGeometry = mergeGeometries(fronds, false)!;
    frondGeometry.computeVertexNormals();

    const trunkMat = new THREE.MeshStandardMaterial({ color: '#7a5f44', roughness: 1 });
    const frondMat = new THREE.MeshStandardMaterial({ color: '#4f8a2e', roughness: 0.8, side: THREE.DoubleSide });
    for (const mat of [trunkMat, frondMat]) {
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = timeUniform;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uTime;')
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            #ifdef USE_INSTANCING
              float ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.21;
            #else
              float ph = 0.0;
            #endif
            float hgt = max(position.y - 2.0, 0.0);
            float sway = sin(uTime * 1.3 + ph) * 0.5 + sin(uTime * 2.7 + ph * 1.7) * 0.2;
            transformed.x += sway * 0.012 * hgt * hgt;
            transformed.z += cos(uTime * 1.1 + ph) * 0.006 * hgt * hgt;`,
          );
      };
    }
    const trunks = new THREE.InstancedMesh(trunk, trunkMat, keepPalms.length);
    const crowns = new THREE.InstancedMesh(frondGeometry, frondMat, keepPalms.length);
    keepPalms.forEach((p, i) => {
      const m = placeMatrix(p.x, p.z >= BEACH.z0 ? 0.12 - (p.z - BEACH.z0) * slope : CURB_H, p.z, rng.range(0, Math.PI * 2), p.s, p.s, p.s);
      trunks.setMatrixAt(i, m);
      crowns.setMatrixAt(i, m);
      physics.addCylinder(p.x, 2, p.z, 2, 0.3 * p.s);
    });
    trunks.castShadow = crowns.castShadow = true;
    group.add(trunks, crowns);
  }

  // ---------- Gabung semua batch ----------
  const meshes: (THREE.Mesh | null)[] = [];
  for (const s of styles) meshes.push(facadeBatch[s].build(facadeMat[s]));
  meshes.push(paintBatch.build(paintMat));
  meshes.push(metalBatch.build(metalMat));
  meshes.push(signBatch.build(signMat, false, true));
  meshes.push(sidewalkBatch.build(sidewalkMat, false, true));
  meshes.push(grassBatch.build(grassMat, false, true));
  let meshCount = 0;
  for (const m of meshes) {
    if (m) {
      group.add(m);
      meshCount++;
    }
  }

  return {
    group,
    spawn: new THREE.Vector3(-40, CURB_H + 1.2, PROMENADE.z0 + 4),
    stats: { meshes: meshCount, colliders: physics.colliderCount },
    seats,
    props,
    lamps: lampList,
    landmarks,
    update(time: number) {
      timeUniform.value = time;
    },
    setAmbient(night: number, wet: number, dark: number) {
      // tingkap menyala waktu malam / hari gelap
      const win = 0.1 + Math.max(night, dark * 0.35) * 0.95;
      for (const s of styles) facadeMat[s].emissiveIntensity = win;
      signMat.emissiveIntensity = 0.22 + night * 1.1;
      headMat.emissiveIntensity = 0.35 + night * 2.6;
      poolMat.opacity = night * 0.55;
      // jalan basah: lebih licin & gelap, memantulkan langit
      asphaltMat.roughness = 0.85 - wet * 0.55;
      asphaltMat.color.setScalar(1 - wet * 0.35);
      asphaltMat.envMapIntensity = 1 + wet * 1.5;
      sidewalkMat.roughness = 0.9 - wet * 0.45;
      sidewalkMat.color.setScalar(1 - wet * 0.25);
    },
    setAnisotropy(a: number) {
      for (const t of textures) {
        t.anisotropy = a;
        t.needsUpdate = true;
      }
    },
  };
}
