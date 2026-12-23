import * as THREE from 'three';
import type { Physics } from '../core/physics';
import type { Input } from '../core/input';
import { Rng } from '../core/rng';
import type { EventBus } from '../core/events';
import type { Sfx } from '../audio/sfx';
import type { Preset } from '../core/quality';
import { CENTER_Y, type Player } from '../player/player';
import { SPECS, type VehicleSpec } from './types';
import { Vehicle, NO_CONTROLS, type Controls } from './vehicle';
import { VehicleRenderer, motoLean } from './render';
import { buildRoadGraph, lanePoint, TrafficDriver, type RoadNode, type RayFn } from './traffic';
import { ROADS_X, ROADS_Z, COAST_ROAD_Z, ROAD_W, COAST_ROAD_W, JETTY } from '../world/layout';
import { SEA_LEVEL } from '../world/water';
import { buildHumanoid, HumanAnimator, type Look } from '../characters/humanoid';

export const TRAFFIC_COUNT: Record<string, number> = { rendah: 8, sederhana: 14, tinggi: 20, ultra: 28 };
const PARKED_COUNT: Record<string, number> = { rendah: 10, sederhana: 14, tinggi: 18, ultra: 22 };
const TRAFFIC_TYPES: [string, number][] = [['sedan', 3], ['hatch', 3], ['suv', 2], ['taxi', 2], ['pickup', 1], ['van', 1], ['kapcai', 1]];
const PARKED_TYPES: [string, number][] = [['sedan', 3], ['hatch', 3], ['suv', 2], ['pickup', 1], ['van', 1], ['kapcai', 2]];

type Role = 'traffic' | 'parked' | 'boat' | 'owned' | 'police';
/** Pemandu luaran (cth polis mengejar) */
export type ExternalDriver = (v: Vehicle, dt: number, time: number) => Controls;
type EnterMode = 'open' | 'smash' | 'hotwire' | 'pull';

const ENTER_DUR: Record<EnterMode, number> = { open: 0.6, smash: 1.5, hotwire: 1.7, pull: 1.4 };
const OWNER_LINES = ['Hoi! Kereta aku!', 'Tolong! Kenderaan saya dirampas!', 'Jangan apa-apakan saya!', 'Ambil la, ambil la!'];

interface Runner { model: THREE.Group; anim: HumanAnimator; pos: THREE.Vector3; dir: number; life: number }

const yawOf = (dx: number, dz: number) => Math.atan2(-dz, dx);
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const X_AXIS = new THREE.Vector3(1, 0, 0);

function pickWeighted(rng: Rng, list: [string, number][]): string {
  const total = list.reduce((s, [, w]) => s + w, 0);
  let r = rng.next() * total;
  for (const [id, w] of list) if ((r -= w) <= 0) return id;
  return list[0][0];
}

const SKINS = ['#f1c9a5', '#d9a77f', '#b98260', '#8d5a3b', '#5e3b26'];
const SHIRTS = ['#c0392b', '#2980b9', '#27ae60', '#f39c12', '#8e44ad', '#ecf0f1', '#34495e', '#16a085', '#d35400'];
const PANTS = ['#2a2c33', '#3b4a6b', '#5b4a3a', '#1d1d1d', '#6d6d6d'];
export function randomLook(rng: Rng): Look {
  const fem = rng.chance(0.45);
  return {
    skin: rng.pick(SKINS),
    shirt: rng.pick(SHIRTS),
    pants: rng.pick(PANTS),
    shoes: rng.pick(['#e9e9e9', '#1b1b1b', '#6b4a2e']),
    hair: rng.pick(['#16110d', '#2b1d12', '#4a3020']),
    hairStyle: fem ? (rng.chance(0.6) ? 'tudung' : 'panjang') : rng.chance(0.15) ? 'botak' : 'pendek',
    body: fem ? 'perempuan' : 'lelaki',
    height: rng.range(0.93, 1.04),
  };
}

/** Asap ringkas dari enjin kenderaan pemain bila rosak. */
class Smoke {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private life: Float32Array;
  private vel: Float32Array;
  private next = 0;
  private acc = 0;
  constructor(n = 28) {
    this.pos = new Float32Array(n * 3).fill(-9999);
    this.life = new Float32Array(n);
    this.vel = new Float32Array(n * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d')!;
    const grd = x.createRadialGradient(32, 32, 2, 32, 32, 30);
    grd.addColorStop(0, 'rgba(90,90,90,0.55)');
    grd.addColorStop(1, 'rgba(90,90,90,0)');
    x.fillStyle = grd;
    x.fillRect(0, 0, 64, 64);
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.6, map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, color: '#9a9a9a' }));
    this.points.frustumCulled = false;
  }
  update(dt: number, emitAt: THREE.Vector3 | null, rate: number): void {
    const n = this.life.length;
    if (emitAt) {
      this.acc += dt * rate;
      while (this.acc > 1) {
        this.acc -= 1;
        const i = this.next++ % n;
        this.pos[i * 3] = emitAt.x; this.pos[i * 3 + 1] = emitAt.y; this.pos[i * 3 + 2] = emitAt.z;
        this.vel[i * 3] = (Math.random() - 0.5) * 0.6; this.vel[i * 3 + 1] = 1.2 + Math.random(); this.vel[i * 3 + 2] = (Math.random() - 0.5) * 0.6;
        this.life[i] = 1.6;
      }
    }
    for (let i = 0; i < n; i++) {
      if (this.life[i] <= 0) { this.pos[i * 3 + 1] = -9999; continue; }
      this.life[i] -= dt;
      for (let k = 0; k < 3; k++) this.pos[i * 3 + k] += this.vel[i * 3 + k] * dt;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}

export interface VehicleHud {
  driving: boolean;
  name: string;
  kmh: number;
  health: number;
  prompt: string;
  lights: boolean;
}

/**
 * Sistem kenderaan: kenderaan diletak, trafik AI, bot di jeti; curi/rampas/masuk/keluar;
 * bunyi; asap kerosakan. Peristiwa jenayah dihantar ke EventBus untuk FASA 5 (polis).
 */
export class VehicleSystem {
  readonly vehicles: Vehicle[] = [];
  readonly renderer: VehicleRenderer;
  readonly roles = new Map<Vehicle, Role>();
  readonly traffic = new Map<Vehicle, TrafficDriver>();
  private halted = new Set<Vehicle>();
  private colliderSet = new Set<number>();
  private nodes: RoadNode[];
  private rng = new Rng(4412);
  current: Vehicle | null = null;
  state: 'foot' | 'entering' | 'driving' = 'foot';
  private enter: { v: Vehicle; mode: EnterMode; t: number; door: THREE.Vector3; facing: number; fired: boolean } | null = null;
  private runners: Runner[] = [];
  private freeRunners: Runner[] = [];
  private smoke = new Smoke();
  private target = 0;
  private nearest: Vehicle | null = null;
  private brokenNotified = new WeakSet<Vehicle>();
  private hornDown = false;
  readonly ray: RayFn;
  simTime = 0;
  /** Diisi oleh NpcSystem: jarak pejalan kaki di hadapan sinar */
  pedProbe: ((o: THREE.Vector3, d: THREE.Vector3, max: number) => number | null) | null = null;
  /** kenderaan milik watak pemain (ikut jenis) */
  private owned = new Map<string, Vehicle>();
  /** trafik yang beri laluan kepada siren sehingga masa ini */
  private yieldUntil = new Map<Vehicle, number>();
  /** Dipanggil bila pemain membunyikan hon */
  onHorn: ((v: Vehicle) => void) | null = null;
  /** pemandu luaran (polis) - diutamakan sebelum trafik */
  readonly external = new Map<Vehicle, ExternalDriver>();
  /** jarak penggera tambahan (cth bank dirompak) */
  extraAlarm: (() => number | null) | null = null;
  /** dipanggil bila pemain mula masuk kenderaan (untuk polis: tukar kenderaan) */
  onEnter: ((v: Vehicle) => void) | null = null;

  constructor(private physics: Physics, scene: THREE.Scene, preset: Preset, private player: Player, private sfx: Sfx, private events: EventBus) {
    this.renderer = new VehicleRenderer(40, preset.id === 'tinggi' || preset.id === 'ultra');
    scene.add(this.renderer.group);
    scene.add(this.smoke.points);
    this.nodes = buildRoadGraph();
    const R = physics.R;
    this.ray = (o, d, max, self) => {
      const hit = physics.world.castRay(new R.Ray(o, d), max, true, undefined, undefined, undefined, self.body,
        (c) => this.colliderSet.has(c.handle) || c.handle === player.collider.handle);
      let t: number | null = hit ? ((hit as unknown as { timeOfImpact?: number; toi?: number }).timeOfImpact ?? (hit as unknown as { toi: number }).toi) : null;
      // pejalan kaki (tiada badan fizik) - trafik berhenti untuk mereka
      const ped = this.pedProbe?.(o, d, max) ?? null;
      if (ped !== null && (t === null || ped < t)) t = ped;
      return t;
    };
    for (let i = 0; i < 3; i++) {
      const h = buildHumanoid(randomLook(this.rng));
      const model = new THREE.Group();
      model.add(h.mesh);
      model.visible = false;
      scene.add(model);
      this.freeRunners.push({ model, anim: new HumanAnimator(h.rig), pos: new THREE.Vector3(), dir: 0, life: 0 });
    }
    this.spawnAll(preset);
  }

  private add(spec: VehicleSpec, pos: THREE.Vector3, yaw: number, role: Role, locked: boolean): Vehicle {
    const color = new THREE.Color(this.rng.pick(spec.colors));
    const v = new Vehicle(this.physics, spec, this.renderer.geos[spec.id], pos, yaw, color, locked);
    this.vehicles.push(v);
    this.roles.set(v, role);
    this.colliderSet.add(v.collider.handle);
    this.renderer.add(v);
    return v;
  }

  private parkingSpots(): { x: number; z: number; yaw: number }[] {
    const out: { x: number; z: number; yaw: number }[] = [];
    const zs = [...ROADS_Z, COAST_ROAD_Z];
    for (const z of zs) {
      const half = (z === COAST_ROAD_Z ? COAST_ROAD_W : ROAD_W) / 2 - 1.3;
      for (let i = 0; i < ROADS_X.length - 1; i++) {
        for (let x = ROADS_X[i] + 18; x < ROADS_X[i + 1] - 14; x += 9) {
          out.push({ x, z: z + half, yaw: yawOf(-1, 0) });
          out.push({ x, z: z - half, yaw: yawOf(1, 0) });
        }
      }
    }
    for (const x of ROADS_X) {
      const half = ROAD_W / 2 - 1.3;
      for (let i = 0; i < zs.length - 1; i++) {
        for (let z = zs[i] + 18; z < zs[i + 1] - 14; z += 9) {
          out.push({ x: x - half, z, yaw: yawOf(0, -1) });
          out.push({ x: x + half, z, yaw: yawOf(0, 1) });
        }
      }
    }
    return out;
  }

  private spawnAll(preset: Preset): void {
    const west = yawOf(-1, 0);
    const cz = COAST_ROAD_Z + COAST_ROAD_W / 2 - 1.3;
    // berhampiran tempat mula (Persiaran Pantai): supaya senang dicuba
    const fixed: [string, number][] = [['sedan', -50], ['kapcai', -38], ['taxi', -62], ['suv', -26]];
    for (const [id, x] of fixed) this.add(SPECS[id], new THREE.Vector3(x, 0, cz), west, 'parked', true);
    const spots = this.parkingSpots().filter((s) => !(Math.abs(s.z - cz) < 2 && s.x > -75 && s.x < -15));
    for (let i = spots.length - 1; i > 0; i--) {
      const j = this.rng.int(0, i);
      [spots[i], spots[j]] = [spots[j], spots[i]];
    }
    const n = PARKED_COUNT[preset.id] ?? 14;
    for (let i = 0; i < n && i < spots.length; i++) {
      const s = spots[i];
      this.add(SPECS[pickWeighted(this.rng, PARKED_TYPES)], new THREE.Vector3(s.x, 0, s.z), s.yaw, 'parked', true);
    }
    // bot di jeti (sebelah timur), buritan ke jeti, haluan ke laut
    for (const z of [172, 184, 196]) {
      const p = new THREE.Vector3(JETTY.x + JETTY.w / 2 + SPECS.botLaju.length / 2 + 0.6, SEA_LEVEL + 0.15, z);
      const b = this.add(SPECS.botLaju, p, yawOf(1, 0), 'boat', false);
      b.mooring = p.clone();
    }
    this.target = TRAFFIC_COUNT[preset.id] ?? 14;
    for (let i = 0; i < this.target; i++) {
      const spec = SPECS[pickWeighted(this.rng, TRAFFIC_TYPES)];
      const v = this.add(spec, new THREE.Vector3(0, -50 - i * 10, 0), 0, 'traffic', false);
      this.placeTraffic(v, true);
    }
  }

  /** Letak kenderaan trafik di lorong rawak, jauh dari pemain & kenderaan lain. */
  private placeTraffic(v: Vehicle, initial: boolean): boolean {
    const pp = this.player.renderPos;
    for (let tries = 0; tries < 40; tries++) {
      const from = this.rng.int(0, this.nodes.length - 1);
      const A = this.nodes[from];
      const to = this.rng.pick(A.nb);
      const B = this.nodes[to];
      const len = Math.hypot(B.x - A.x, B.z - A.z);
      const t = this.rng.range(16, len - 22);
      const p = lanePoint(A, B, t, new THREE.Vector3());
      const dp = Math.hypot(p.x - pp.x, p.z - pp.z);
      if (dp < (initial ? 20 : 70)) continue;
      if (this.vehicles.some((o) => o !== v && o.currPos.distanceToSquared(p) < 14 * 14)) continue;
      v.place(p, yawOf(B.x - A.x, B.z - A.z));
      v.driver = 'ai';
      v.lightsOn = true;
      v.locked = false;
      v.flooded = false;
      this.roles.set(v, this.roles.get(v) === 'police' ? 'police' : 'traffic');
      this.traffic.set(v, new TrafficDriver(from, to, this.rng));
      return true;
    }
    return false;
  }

  /**
   * Kenderaan watak (cth kereta peronda polis). Diletak tidak berkunci berhampiran pemain.
   * Jenis yang sama diguna semula; bot diletak di jeti.
   */
  spawnOwned(specId: string): Vehicle | null {
    const spec = SPECS[specId];
    if (!spec) return null;
    let v = this.owned.get(specId) ?? null;
    if (v && v === this.current) return v;
    const pp = this.player.renderPos;
    let pos: THREE.Vector3, yaw: number;
    if (spec.kind === 'boat') {
      pos = new THREE.Vector3(JETTY.x - JETTY.w / 2 - spec.length / 2 - 0.6, SEA_LEVEL + 0.15, 178);
      yaw = yawOf(-1, 0);
    } else {
      const free = this.parkingSpots().filter((s) => !this.vehicles.some((o) => o !== v && Math.hypot(o.currPos.x - s.x, o.currPos.z - s.z) < 6.5));
      let best = free[0], bd = 1e9;
      for (const s of free) {
        const d = Math.hypot(s.x - pp.x, s.z - pp.z);
        const score = Math.abs(d - 9);
        if (score < bd) { bd = score; best = s; }
      }
      pos = new THREE.Vector3(best.x, 0, best.z);
      yaw = best.yaw;
    }
    if (!v) {
      v = this.add(spec, pos, yaw, 'owned', false);
      this.owned.set(specId, v);
    } else {
      v.place(pos, yaw);
      v.health = 100;
      v.flooded = false;
    }
    if (spec.kind === 'boat') v.mooring = pos.clone();
    v.driver = 'none';
    v.locked = false;
    v.siren = false;
    this.roles.set(v, 'owned');
    this.traffic.delete(v);
    return v;
  }

  /** Untuk kuasa telekinesis: keluarkan kenderaan daripada trafik AI (akan dipulihkan bila jauh). */
  releaseFromTraffic(v: Vehicle): void {
    if (this.traffic.delete(v)) {
      v.driver = 'none';
      this.halted.delete(v);
    }
  }

  isOwned(v: Vehicle): boolean { return this.roles.get(v) === 'owned'; }

  // ---------------- API untuk polis (FASA 5) ----------------
  get roadNodes(): RoadNode[] { return this.nodes; }

  /** Tambah kenderaan perkhidmatan (polis/unit khas) di luar peta; letak dengan placeOnRoad. */
  addService(specId: string): Vehicle {
    const v = this.add(SPECS[specId], new THREE.Vector3(0, -60 - this.vehicles.length * 6, 0), 0, 'police', false);
    v.driver = 'ai';
    return v;
  }

  /**
   * Letak kenderaan di lorong jalan antara minD..maxD dari (cx,cz). accept: penapis tambahan
   * (cth jauh dari pandangan kamera). Pulangkan sisi jalan (from,to) atau null.
   */
  placeOnRoad(v: Vehicle, cx: number, cz: number, minD: number, maxD: number, accept?: (p: THREE.Vector3) => boolean): { from: number; to: number } | null {
    const p = new THREE.Vector3();
    for (let tries = 0; tries < 60; tries++) {
      const from = this.rng.int(0, this.nodes.length - 1);
      const A = this.nodes[from];
      if (Math.hypot(A.x - cx, A.z - cz) > maxD + 95) continue;
      const to = this.rng.pick(A.nb);
      const B = this.nodes[to];
      const len = Math.hypot(B.x - A.x, B.z - A.z);
      lanePoint(A, B, this.rng.range(14, len - 18), p);
      const d = Math.hypot(p.x - cx, p.z - cz);
      if (d < minD || d > maxD) continue;
      if (accept && !accept(p)) continue;
      if (this.vehicles.some((o) => o !== v && o.currPos.distanceToSquared(p) < 9 * 9)) continue;
      v.place(p, yawOf(B.x - A.x, B.z - A.z));
      v.flooded = false;
      v.body.wakeUp();
      return { from, to };
    }
    return null;
  }

  /** Sisi jalan terdekat dengan kedudukan & arah kenderaan (untuk sambung meronda tanpa dialih). */
  nearestEdge(v: Vehicle): { from: number; to: number } {
    const P = v.currPos;
    const f = v.forward(_v2);
    let best = { from: 0, to: this.nodes[0].nb[0] }, bd = 1e9;
    this.nodes.forEach((A, i) => {
      for (const j of A.nb) {
        const B = this.nodes[j];
        const len = Math.hypot(B.x - A.x, B.z - A.z);
        const dx = (B.x - A.x) / len, dz = (B.z - A.z) / len;
        if (dx * f.x + dz * f.z < 0.3) continue;
        const t = (P.x - A.x) * dx + (P.z - A.z) * dz;
        if (t < -4 || t > len + 4) continue;
        const lat = Math.abs((P.x - A.x) * dz - (P.z - A.z) * dx);
        if (lat < bd) { bd = lat; best = { from: i, to: j }; }
      }
    });
    return best;
  }

  /** Sambung meronda sebagai trafik biasa (siren mati). */
  toPatrol(v: Vehicle): void {
    this.external.delete(v);
    v.siren = false;
    v.driver = 'ai';
    const e = this.nearestEdge(v);
    this.traffic.set(v, new TrafficDriver(e.from, e.to, this.rng));
  }

  /** Tetapkan pemandu luaran (null = tiada pemandu, kenderaan berhenti). */
  setExternal(v: Vehicle, d: ExternalDriver | null): void {
    this.traffic.delete(v);
    if (d) { this.external.set(v, d); v.driver = 'ai'; } else { this.external.delete(v); v.driver = 'none'; }
  }

  /** Paksa pemain keluar (ditangkap / dibawa ke klinik). */
  forceExit(): void {
    if (this.enter) { this.halted.delete(this.enter.v); this.enter = null; this.state = 'foot'; }
    const v = this.current;
    if (!v) { this.state = 'foot'; return; }
    v.driver = 'none';
    v.engineOn = false;
    v.siren = false;
    this.current = null;
    this.state = 'foot';
    this.player.setSeated(false);
  }
  // ---------------- Kemas kini fizik (60Hz) ----------------
  fixedUpdate(dt: number, input: Input | null): void {
    this.simTime += dt;
    const time = this.simTime;
    for (const v of this.vehicles) {
      let c: Controls = NO_CONTROLS;
      if (v === this.current && this.state === 'driving' && input) {
        c = {
          throttle: input.down('KeyW') || input.down('ArrowUp') ? 1 : 0,
          brake: input.down('KeyS') || input.down('ArrowDown') ? 1 : 0,
          steer: (input.down('KeyA') || input.down('ArrowLeft') ? 1 : 0) - (input.down('KeyD') || input.down('ArrowRight') ? 1 : 0),
          handbrake: input.down('Space'),
        };
      } else if (this.halted.has(v)) {
        c = { throttle: 0, brake: 0, steer: 0, handbrake: false, hold: true };
      } else if (this.external.has(v)) {
        c = this.external.get(v)!(v, dt, time);
      } else if ((this.yieldUntil.get(v) ?? 0) > time) {
        c = { throttle: 0, brake: 0, steer: 0, handbrake: false, hold: true };
      } else {
        const d = this.traffic.get(v);
        if (d) c = d.drive(v, this.nodes, dt, time, this.ray);
      }
      v.applyControls(c, dt);
      v.fixedUpdate(dt, time);
    }
  }

  postPhysics(): void {
    const pp = this.player.renderPos;
    for (const v of this.vehicles) {
      const dmg = v.postPhysics();
      if (dmg > 0 && v.currPos.distanceTo(pp) < 50) this.sfx.crash(dmg);
      // pemandu cedera sedikit dalam pelanggaran kuat (tiada darah)
      if (v === this.current && dmg > 15 && v.kind !== 'boat') this.player.hurt((dmg - 15) * 0.4);
      if (v === this.current && dmg > 6) {
        // langgar kenderaan trafik berdekatan: pemandu marah (hon) + rekod untuk FASA 5
        for (const [o, d] of this.traffic) {
          if (o.currPos.distanceTo(v.currPos) < v.spec.length + 1.5) {
            d.wantsHorn = true;
            this.events.emit('jenayah', { type: 'langgar_kenderaan', x: v.currPos.x, z: v.currPos.z, time: this.simTime });
            break;
          }
        }
      }
    }
  }

  // ---------------- Kemas kini setiap frame ----------------
  update(dt: number, input: Input, playing: boolean): void {
    const time = this.simTime;
    const pp = this.player.renderPos;
    this.nearest = null;
    if (playing && this.state === 'foot') {
      this.nearest = this.findNearby();
      if (this.nearest && input.wasPressed('KeyF')) this.beginEnter(this.nearest);
    } else if (playing && this.state === 'driving' && this.current) {
      const v = this.current;
      if (input.wasPressed('KeyF')) this.tryExit();
      if (input.wasPressed('KeyL')) v.lightsOn = !v.lightsOn;
      if (input.wasPressed('KeyG') && v.geo.beacons.length) {
        v.siren = !v.siren;
        this.say(v.siren ? 'Siren dihidupkan - trafik di hadapan memberi laluan.' : 'Siren dimatikan.');
      }
      const horn = input.down('KeyH');
      if (horn !== this.hornDown) {
        this.hornDown = horn;
        this.sfx.setHorn(horn);
        if (horn) this.onHorn?.(v);
      }
    }
    if (this.state !== 'driving' && this.hornDown) { this.hornDown = false; this.sfx.setHorn(false); }
    // siren: bunyi bila memandu; trafik di hadapan berhenti ke tepi sebentar
    const sv = this.state === 'driving' && playing ? this.current : null;
    this.sfx.setSiren(!!sv?.siren, sv?.spec.livery === 'ambulans' || sv?.spec.livery === 'bomba' ? 1 : 0);
    if (sv?.siren) {
      const f = sv.forward(_v2);
      for (const [o] of this.traffic) {
        const dx = o.currPos.x - sv.currPos.x, dz = o.currPos.z - sv.currPos.z;
        const lon = dx * f.x + dz * f.z;
        if (lon > 2 && lon < 40 && Math.abs(dx * f.z - dz * f.x) < 8) this.yieldUntil.set(o, time + 2.5);
      }
    }

    if (this.enter) this.updateEnter(dt);

    // trafik: hon bila tersekat, pulihkan yang rosak/tersangkut jauh dari pemain
    for (const [v, d] of this.traffic) {
      if (d.wantsHorn) { d.wantsHorn = false; this.sfx.beep(v.currPos.distanceTo(pp)); }
      const far = v.currPos.distanceTo(pp) > 70;
      if (far && (d.reversals >= 3 || d.stuckFor > 5 || v.health <= 0 || v.flooded || v.currPos.y < -3 || v.up(_v).y < 0.3)) this.placeTraffic(v, false);
    }
    // kenderaan trafik yang ditinggalkan pemain: kembali jadi trafik bila jauh
    for (const v of this.vehicles) {
      if (this.roles.get(v) === 'traffic' && v.driver === 'none' && v !== this.current && this.traffic.size < this.target
        && v.currPos.distanceTo(pp) > 90) this.placeTraffic(v, false);
    }

    // penggera terdekat
    let alarmDist: number | null = null;
    for (const v of this.vehicles) {
      if (v.alarmUntil > time) {
        const d = v.currPos.distanceTo(pp);
        if (alarmDist === null || d < alarmDist) alarmDist = d;
      }
    }
    const ex = this.extraAlarm?.() ?? null;
    if (ex !== null && (alarmDist === null || ex < alarmDist)) alarmDist = ex;
    this.sfx.setAlarm(playing ? alarmDist : null);

    // bunyi enjin kenderaan pemain
    const cur = this.current;
    if (playing && this.state === 'driving' && cur && cur.engineOn) {
      const ratio = Math.min(1, Math.abs(cur.speed) / cur.spec.maxSpeed);
      let rpm = ratio;
      if (cur.kind !== 'boat') {
        const g = Math.min(4, Math.floor(ratio * 5));
        rpm = 0.25 + (ratio * 5 - g) * 0.6;
      }
      const load = input.down('KeyW') || input.down('ArrowUp') ? 1 : 0;
      this.sfx.setEngine(true, rpm, load, cur.kind === 'boat');
    } else this.sfx.setEngine(false);

    if (cur && this.state === 'driving' && (cur.health <= 0 || cur.flooded) && !this.brokenNotified.has(cur)) {
      this.brokenNotified.add(cur);
      this.say(cur.flooded ? 'Enjin mati - kenderaan masuk air.' : 'Enjin rosak teruk! Cari kenderaan lain.');
    }
    this.updateRunners(dt);
  }

  /** Lukis: interpolasi kedudukan & letak pemain di tempat duduk. */
  render(alpha: number, dt: number): void {
    for (const v of this.vehicles) v.render(alpha);
    this.renderer.update(this.simTime);
    const v = this.current;
    if (this.state === 'driving' && v) {
      _q.copy(v.renderQuat);
      if (v.kind === 'moto') _q.multiply(new THREE.Quaternion().setFromAxisAngle(X_AXIS, motoLean(v)));
      const seat = _v.copy(v.geo.seat).applyQuaternion(_q).add(v.renderPos);
      this.player.renderSeated(dt, seat, _q, v.kind === 'moto' ? 'ride' : 'sit', v.kind !== 'car');
    }
    const smokeAt = v && this.state === 'driving' && v.health < 45 && v.kind !== 'boat'
      ? v.localToWorld(v.spec.length / 2 - 0.7, 1.0, 0, _v2) : null;
    this.smoke.update(dt, smokeAt, smokeAt ? (v!.health < 20 ? 14 : 6) : 0);
  }

  // ---------------- Masuk / curi ----------------
  private findNearby(): Vehicle | null {
    const pp = this.player.renderPos;
    const feet = pp.y - CENTER_Y;
    let best: Vehicle | null = null;
    let bestD = 2.4;
    for (const v of this.vehicles) {
      if (v.currPos.distanceToSquared(pp) > 100) continue;
      const door = v.doorWorld(_v);
      const dDoor = Math.hypot(door.x - pp.x, door.z - pp.z);
      const dBody = Math.hypot(v.currPos.x - pp.x, v.currPos.z - pp.z) - v.spec.length / 2 + 0.6;
      const d = Math.min(dDoor, dBody);
      if (d < bestD && Math.abs(v.currPos.y - feet) < 2.5 && Math.abs(v.speed) < 4) {
        best = v;
        bestD = d;
      }
    }
    return best;
  }

  private beginEnter(v: Vehicle): void {
    let mode: EnterMode = 'open';
    if (v.driver === 'ai') mode = 'pull';
    else if (v.locked) mode = v.kind === 'car' ? 'smash' : 'hotwire';
    if (mode === 'pull') this.halted.add(v);
    const door = v.doorWorld(new THREE.Vector3());
    door.y = this.player.feetY;
    const facing = Math.atan2(v.currPos.x - door.x, v.currPos.z - door.z);
    this.enter = { v, mode, t: 0, door, facing, fired: false };
    this.state = 'entering';
    this.onEnter?.(v);
  }

  private updateEnter(dt: number): void {
    const e = this.enter!;
    const v = e.v;
    e.t += dt;
    const dur = ENTER_DUR[e.mode];
    if (e.t < 0.35) this.player.slideTo(e.door, Math.min(1, dt * 9), e.facing);
    if (e.mode === 'smash' || e.mode === 'hotwire') {
      if (e.t > 0.35) this.player.renderPose(dt, 'smash', e.facing);
      else this.player.render(1, dt);
    } else this.player.render(1, dt);

    if (!e.fired && e.t > (e.mode === 'pull' ? 0.8 : 0.4)) {
      e.fired = true;
      const pos = v.currPos;
      if (e.mode === 'smash') {
        this.sfx.glass();
        v.alarmUntil = this.simTime + 25;
        v.locked = false;
        this.events.emit('jenayah', { type: 'curi_kenderaan', x: pos.x, z: pos.z, time: this.simTime });
      } else if (e.mode === 'hotwire') {
        v.locked = false;
        this.events.emit('jenayah', { type: 'curi_kenderaan', x: pos.x, z: pos.z, time: this.simTime });
      } else if (e.mode === 'pull') {
        this.sfx.door();
        this.traffic.delete(v);
        this.external.delete(v);
        this.halted.delete(v);
        this.spawnRunner(v);
        this.say(this.rng.pick(OWNER_LINES));
        this.events.emit('jenayah', { type: 'rampas_kenderaan', x: pos.x, z: pos.z, time: this.simTime });
      } else this.sfx.door();
    }
    if (e.t >= dur) {
      this.enter = null;
      this.halted.delete(v);
      this.traffic.delete(v);
      this.external.delete(v);
      v.driver = 'player';
      v.locked = false;
      v.lightsOn = true;
      v.body.wakeUp();
      this.current = v;
      this.state = 'driving';
      this.player.setSeated(true);
      if (e.mode !== 'pull') this.sfx.door();
    }
  }

  private tryExit(): void {
    const v = this.current!;
    if (Math.abs(v.speed) > 6) {
      this.say('Perlahankan dulu untuk keluar.');
      return;
    }
    const spot = this.findExitSpot(v);
    v.driver = 'none';
    v.engineOn = false;
    this.current = null;
    this.state = 'foot';
    this.player.setSeated(false);
    this.player.teleport(spot);
    this.player.facing = v.cameraYaw();
    this.sfx.door();
  }

  private findExitSpot(v: Vehicle): THREE.Vector3 {
    const R = this.physics.R;
    const world = this.physics.world;
    const capsule = new R.Capsule(0.55, 0.35);
    const rot = { x: 0, y: 0, z: 0, w: 1 };
    const cands: THREE.Vector3[] = [];
    if (v.kind === 'boat' && Math.abs(v.currPos.x - JETTY.x) < 12 && v.currPos.z < JETTY.z1 + 4) {
      cands.push(new THREE.Vector3(JETTY.x + 0.5, JETTY.deck, THREE.MathUtils.clamp(v.currPos.z, 125, JETTY.z1 - 1)));
    }
    const W = v.spec.width, L = v.spec.length;
    for (const [lx, lz] of [[0.1, W / 2 + 0.75], [0.1, -(W / 2 + 0.75)], [-(L / 2 + 1), 0], [L / 2 + 1, 0]]) {
      const p = v.localToWorld(lx, 0, lz, new THREE.Vector3());
      p.y = v.currPos.y;
      cands.push(p);
    }
    for (const c of cands) {
      const hit = world.castRay(new R.Ray({ x: c.x, y: c.y + 2.5, z: c.z }, { x: 0, y: -1, z: 0 }), 6, true, undefined, undefined, undefined, v.body);
      const toi = hit ? ((hit as unknown as { timeOfImpact?: number; toi?: number }).timeOfImpact ?? (hit as unknown as { toi: number }).toi) : null;
      const ground = toi !== null ? c.y + 2.5 - toi : c.y;
      const center = { x: c.x, y: ground + CENTER_Y + 0.05, z: c.z };
      if (!world.intersectionWithShape(center, rot, capsule, undefined, undefined, undefined, v.body)) {
        return new THREE.Vector3(c.x, ground + 0.02, c.z);
      }
    }
    // semua sisi terhalang: keluar di atas bumbung
    return new THREE.Vector3(v.currPos.x, v.currPos.y + 2.2, v.currPos.z);
  }

  // ---------------- Pemandu yang lari ----------------
  private spawnRunner(v: Vehicle): void {
    const r = this.freeRunners.pop() ?? this.runners.shift();
    if (!r) return;
    // pemandu ditarik keluar dari pintu kanan, terus lari menjauhi pemain
    const door = v.localToWorld(1.4, 0, v.spec.width / 2 + 0.9, _v);
    r.pos.set(door.x, this.player.feetY, door.z);
    const away = Math.atan2(r.pos.x - this.player.renderPos.x, r.pos.z - this.player.renderPos.z);
    r.dir = away + this.rng.range(-0.5, 0.5);
    r.life = 7;
    r.model.visible = true;
    this.runners.push(r);
  }

  private updateRunners(dt: number): void {
    const R = this.physics.R;
    for (let i = this.runners.length - 1; i >= 0; i--) {
      const r = this.runners[i];
      r.life -= dt;
      if (r.life <= 0) {
        r.model.visible = false;
        this.runners.splice(i, 1);
        this.freeRunners.push(r);
        continue;
      }
      const sp = 5.2;
      const dx = Math.sin(r.dir), dz = Math.cos(r.dir);
      const hit = this.physics.world.castRay(new R.Ray({ x: r.pos.x, y: r.pos.y + 0.9, z: r.pos.z }, { x: dx, y: 0, z: dz }), 1.2, true,
        undefined, undefined, this.player.collider);
      if (hit) r.dir += Math.PI / 2 * (this.rng.chance(0.5) ? 1 : -1);
      else {
        r.pos.x += dx * sp * dt;
        r.pos.z += dz * sp * dt;
      }
      const g = this.physics.world.castRay(new R.Ray({ x: r.pos.x, y: r.pos.y + 1.2, z: r.pos.z }, { x: 0, y: -1, z: 0 }), 3, true,
        undefined, undefined, this.player.collider);
      if (g) {
        const toi = (g as unknown as { timeOfImpact?: number; toi?: number }).timeOfImpact ?? (g as unknown as { toi: number }).toi;
        r.pos.y = r.pos.y + 1.2 - toi;
      }
      r.model.position.copy(r.pos);
      r.model.rotation.y = r.dir;
      r.anim.update(dt, sp, 7.6, true);
    }
  }

  // ---------------- HUD ----------------
  say(text: string): void {
    this.events.emit('subtitle', { text, seconds: 3 });
  }

  hud(): VehicleHud {
    const v = this.current;
    let prompt = '';
    if (this.state === 'foot' && this.nearest) {
      const n = this.nearest;
      const what = n.kind === 'boat' ? 'bot' : n.kind === 'moto' ? 'motosikal' : 'kereta';
      prompt = n.driver === 'ai' ? `F — Rampas ${what}` : n.locked ? (n.kind === 'car' ? `F — Pecah tingkap & curi ${what}` : `F — Curi ${what}`) : `F — Naik ${what}`;
    } else if (this.state === 'driving' && v) {
      prompt = Math.abs(v.speed) > 6 ? '' : 'F — Keluar';
    }
    return {
      driving: this.state === 'driving' && !!v,
      name: v ? v.spec.label : '',
      kmh: v ? Math.round(Math.abs(v.speed) * 3.6) : 0,
      health: v ? v.health : 0,
      prompt,
      lights: v ? v.lightsOn : false,
    };
  }

  /** Untuk kamera: sasaran & tetapan bila memandu */
  cameraFor(): { target: THREE.Vector3; distance: number; height: number; yaw: number; speed: number } | null {
    const v = this.current;
    if (this.state !== 'driving' || !v) return null;
    const k = v.kind;
    return {
      target: v.renderPos,
      distance: k === 'moto' ? 4.6 : k === 'boat' ? 9.5 : v.spec.length * 1.15 + 2.6,
      height: k === 'moto' ? 1.5 : k === 'boat' ? 2.4 : v.spec.body === 'van' || v.spec.body === 'suv' ? 2.3 : 1.95,
      yaw: v.cameraYaw(),
      speed: Math.abs(v.speed),
    };
  }

  get crimeCount(): number {
    return this.events.crimeLog.length;
  }
}
