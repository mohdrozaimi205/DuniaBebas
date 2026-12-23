import * as THREE from 'three';
import { Rng } from '../core/rng';
import type { Physics } from '../core/physics';
import type { Preset } from '../core/quality';
import type { EventBus } from '../core/events';
import type { Seat, Prop } from '../world/city';
import { groundHeight } from '../world/layout';
import { HIP_Y } from '../characters/humanoid';
import type { Vehicle } from '../vehicles/vehicle';
import { buildPathGraph, largestComponent, type PathNode } from './paths';
import { CrowdRenderer, VARIANTS, type CrowdLook } from './crowd';

/**
 * Orang ramai Seri Bayu: berjalan di kaki lima, menunggu & melintas di lintasan zebra,
 * duduk di bangku/kedai mamak, berpayung bila hujan, lari bila ada jenayah,
 * mengelak kenderaan, dan jatuh (tanpa darah) bila dilanggar - kemudian bangun & lari.
 * Ada kanak-kanak (~8%) yang TIDAK PERNAH jadi sasaran: kenderaan & kuasa tidak menjatuhkan mereka -
 * mereka sentiasa sempat mengelak / lari.
 */

export type ShoutKind = 'flee' | 'hit' | 'getup' | 'dodge' | 'honk';
export type State = 'walk' | 'wait' | 'idle' | 'sit' | 'flee' | 'down' | 'getup' | 'dodge';

export interface Npc {
  active: boolean;
  x: number; z: number; y: number;
  heading: number;
  speed: number;
  cruise: number;
  from: number; to: number;
  side: number;
  state: State;
  timer: number;
  look: CrowdLook;
  umbColor: THREE.Color;
  umbrella: boolean;
  phase: number;
  sit: number;
  seat: number;
  crossing: boolean;
  // jatuh
  vx: number; vy: number; vz: number; tilt: number; tiltV: number;
  fleeFrom: THREE.Vector2;
}

export const NPC_COUNT: Record<string, number> = { rendah: 60, sederhana: 130, tinggi: 200, ultra: 280 };
const DRAW_DIST: Record<string, number> = { rendah: 75, sederhana: 105, tinggi: 135, ultra: 165 };
const NEAR_DIST: Record<string, number> = { rendah: 16, sederhana: 22, tinggi: 30, ultra: 40 };
const SPAWN_MAX = 115;
const DESPAWN = 135;
const WALK_MAX = 6; // m/s (lari) untuk skala animasi

const SKIN = ['#f3cfb0', '#e6b48f', '#d19a72', '#b57d55', '#94603d', '#74462b', '#5a3420'];
const SHIRT = ['#e63946', '#f1faee', '#a8dadc', '#457b9d', '#1d3557', '#ffb703', '#fb8500', '#2a9d8f', '#e9c46a', '#264653', '#8338ec', '#ff006e', '#ffffff', '#222222', '#6a994e', '#bc4749', '#f4acb7', '#9d8189', '#3a86ff', '#c9ada7'];
const PANTS = ['#22252c', '#2f3a52', '#4a4036', '#6b6b6b', '#1d3557', '#3d405b', '#5e503f', '#d6ccc2', '#1b263b'];
const HAIR = ['#120d0a', '#1c1410', '#2b1d14', '#3b2a1e', '#5a4632'];
const TUDUNG = ['#f4acb7', '#ffd6a5', '#cdb4db', '#a2d2ff', '#ffffff', '#222222', '#b5838d', '#6d6875', '#e5989b', '#99c1b9', '#f2e8cf', '#264653'];
const UMB = ['#d62828', '#003049', '#f77f00', '#2a9d8f', '#222222', '#7b2cbf', '#fcbf49'];

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _um = new THREE.Matrix4();
const _sphere = new THREE.Sphere();
const _fr = new THREE.Frustum();
const _pm = new THREE.Matrix4();
const Y = new THREE.Vector3(0, 1, 0);
const X = new THREE.Vector3(1, 0, 0);

export class NpcSystem {
  readonly renderer: CrowdRenderer;
  readonly nodes: PathNode[];
  private spawnable: number[];
  readonly npcs: Npc[] = [];
  /** Reaksi untuk gelembung dialog (dibaca & dikosongkan oleh Speech). */
  readonly shouts: { a: Npc; kind: ShoutKind }[] = [];
  private rng = new Rng(9182);
  private maxCount: number;
  private drawDist: number;
  private nearDist: number;
  private seatTaken: Int32Array;
  private grid = new Map<number, number[]>();
  density = 1;
  rain = 0;
  /** kenderaan untuk elak/langgar */
  vehicles: Vehicle[] = [];
  playerVehicle: Vehicle | null = null;
  private time = 0;
  stats = { active: 0, near: 0, far: 0, knocked: 0, nodes: 0 };

  constructor(
    physics: Physics, scene: THREE.Scene, preset: Preset,
    private seats: Seat[], props: Prop[], private events: EventBus,
  ) {
    const R = physics.R;
    const ball = new R.Ball(0.32);
    const rot = { x: 0, y: 0, z: 0, w: 1 };
    const isClear = (x: number, z: number) => {
      for (const p of props) if ((p.x - x) ** 2 + (p.z - z) ** 2 < (p.r + 0.35) ** 2) return false;
      const y = groundHeight(x, z) + 1.0;
      return physics.world.intersectionWithShape({ x, y, z }, rot, ball) === null;
    };
    this.nodes = buildPathGraph(isClear);
    const main = largestComponent(this.nodes);
    this.spawnable = [...main];
    this.stats.nodes = this.nodes.length;
    this.seatTaken = new Int32Array(seats.length).fill(-1);
    this.maxCount = NPC_COUNT[preset.id] ?? 100;
    this.drawDist = DRAW_DIST[preset.id] ?? 110;
    this.nearDist = NEAR_DIST[preset.id] ?? 24;
    const nearCap = Math.min(this.maxCount, preset.id === 'rendah' ? 20 : 45);
    this.renderer = new CrowdRenderer(nearCap, this.maxCount, preset.shadowMap > 0);
    scene.add(this.renderer.group);
    for (let i = 0; i < this.maxCount; i++) this.npcs.push(this.makeNpc());

    events.on('jenayah', (e) => this.panic(e.x, e.z, e.type === 'langgar_kenderaan' ? 18 : e.type === 'langgar_pejalan' ? 26 : 32));
  }

  private makeNpc(): Npc {
    const r = this.rng;
    const variant = r.int(0, VARIANTS.length - 1);
    const v = VARIANTS[variant];
    const fem = v.body === 'perempuan';
    const shirt = r.pick(SHIRT);
    const kurung = fem && r.chance(0.5);
    const child = r.chance(0.08);
    const look: CrowdLook = {
      variant,
      skin: new THREE.Color(r.pick(SKIN)),
      shirt: new THREE.Color(shirt),
      pants: new THREE.Color(kurung ? shirt : r.pick(PANTS)),
      hair: new THREE.Color(v.hairStyle === 'tudung' ? r.pick(TUDUNG) : v.hairStyle === 'botak' ? '#2a211b' : r.pick(HAIR)),
      scale: child ? r.range(0.58, 0.7) : fem ? r.range(0.9, 0.99) : r.range(0.95, 1.05),
      child,
    };
    if (kurung) look.pants.multiplyScalar(0.92);
    return {
      active: false, x: 0, z: 0, y: 0, heading: 0, speed: 0, cruise: child ? r.range(0.95, 1.3) : r.range(1.05, 1.55), from: 0, to: 0,
      side: r.range(-0.45, 0.45), state: 'walk', timer: 0, look, umbColor: new THREE.Color(r.pick(UMB)),
      umbrella: false, phase: r.range(0, 10), sit: 0, seat: -1, crossing: false,
      vx: 0, vy: 0, vz: 0, tilt: 0, tiltV: 0, fleeFrom: new THREE.Vector2(),
    };
  }

  get activeCount(): number { return this.stats.active; }

  /** Bilangan orang dalam radius (untuk bunyi riuh). */
  nearby(p: THREE.Vector3, r: number): number {
    let n = 0;
    const r2 = r * r;
    for (const a of this.npcs) if (a.active && (a.x - p.x) ** 2 + (a.z - p.z) ** 2 < r2) n++;
    return n;
  }

  /** Mula: penuhkan kawasan sekitar pemain. */
  populate(player: THREE.Vector3): void {
    const want = Math.round(this.maxCount * this.density);
    let n = 0;
    for (const a of this.npcs) {
      if (n >= want) break;
      if (this.spawn(a, player, 4, SPAWN_MAX, null)) n++;
    }
  }

  private spawn(a: Npc, player: THREE.Vector3, minR: number, maxR: number, frustum: THREE.Frustum | null): boolean {
    const r = this.rng;
    // 15% di tempat duduk
    if (!a.look.child && r.chance(0.15) && this.seats.length) {
      for (let t = 0; t < 6; t++) {
        const si = r.int(0, this.seats.length - 1);
        if (this.seatTaken[si] >= 0) continue;
        const s = this.seats[si];
        const d = Math.hypot(s.x - player.x, s.z - player.z);
        if (d < minR || d > maxR) continue;
        if (frustum && d < 80 && frustum.containsPoint(_p.set(s.x, s.y, s.z))) continue;
        this.seatTaken[si] = this.npcs.indexOf(a);
        Object.assign(a, { active: true, x: s.x, z: s.z, y: s.y, heading: s.yaw, speed: 0, state: 'sit' as State, sit: 1, seat: si, timer: r.range(40, 160), tilt: 0, crossing: false });
        return true;
      }
    }
    for (let t = 0; t < 12; t++) {
      const id = this.spawnable[r.int(0, this.spawnable.length - 1)];
      const n = this.nodes[id];
      const d = Math.hypot(n.x - player.x, n.z - player.z);
      if (d < minR || d > maxR) continue;
      // lebih ramai dekat pemain
      if (d > 70 && r.chance(0.5)) continue;
      if (frustum && d < 90 && frustum.containsPoint(_p.set(n.x, 1, n.z))) continue;
      const to = n.nb.length ? r.pick(n.nb) : id;
      Object.assign(a, {
        active: true, x: n.x, z: n.z, y: groundHeight(n.x, n.z), from: id, to, speed: 0, state: 'walk' as State,
        sit: 0, seat: -1, timer: 0, tilt: 0, crossing: false, umbrella: this.rain > 0.15 && r.chance(0.7),
      });
      a.heading = Math.atan2(this.nodes[to].x - n.x, this.nodes[to].z - n.z);
      return true;
    }
    return false;
  }

  private despawn(a: Npc): void {
    a.active = false;
    if (a.seat >= 0) this.seatTaken[a.seat] = -1;
    a.seat = -1;
  }

  /** Orang sekeliling lari daripada (x,z). */
  panic(x: number, z: number, radius: number): void {
    for (const a of this.npcs) {
      if (!a.active || a.state === 'down' || a.state === 'getup') continue;
      const d = Math.hypot(a.x - x, a.z - z);
      if (d > radius) continue;
      this.startFlee(a, x, z, this.rng.range(7, 12));
    }
  }

  private startFlee(a: Npc, x: number, z: number, secs: number): void {
    if (a.seat >= 0) { this.seatTaken[a.seat] = -1; a.seat = -1; }
    if (a.state === 'sit' || a.state === 'idle' || a.state === 'wait') {
      // cari nod terdekat untuk mula lari
      let best = this.spawnable[0], bd = 1e9;
      for (const id of this.spawnable) {
        const n = this.nodes[id];
        const d = (n.x - a.x) ** 2 + (n.z - a.z) ** 2;
        if (d < bd) { bd = d; best = id; }
      }
      a.from = best;
      a.to = best;
    }
    if (a.state !== 'flee') this.shout(a, 'flee');
    a.state = 'flee';
    a.timer = secs;
    a.fleeFrom.set(x, z);
    a.crossing = false;
  }

  /** Pilih nod seterusnya. Semasa lari: nod yang paling menjauhi bahaya. */
  private pickNext(a: Npc): void {
    const n = this.nodes[a.to];
    const r = this.rng;
    let opts = n.nb.map((id, i) => ({ id, cross: n.cross[i] })).filter((o) => o.id !== a.from);
    if (!opts.length) opts = n.nb.map((id, i) => ({ id, cross: n.cross[i] }));
    if (!opts.length) return;
    let pick = opts[0];
    if (a.state === 'flee') {
      const safe = opts.filter((o) => !o.cross);
      if (safe.length) opts = safe;
      let best = -1e9;
      for (const o of opts) {
        const m = this.nodes[o.id];
        const score = Math.hypot(m.x - a.fleeFrom.x, m.z - a.fleeFrom.y) + (o.cross ? -4 : 0) + r.range(0, 2);
        if (score > best) { best = score; pick = o; }
      }
    } else {
      // kurang suka melintas jalan, lebih suka terus ke hadapan
      const hx = Math.sin(a.heading), hz = Math.cos(a.heading);
      let total = 0;
      const w = opts.map((o) => {
        const m = this.nodes[o.id];
        const dl = Math.hypot(m.x - n.x, m.z - n.z) || 1;
        const straight = ((m.x - n.x) * hx + (m.z - n.z) * hz) / dl;
        const v = (o.cross ? 0.35 : 1) * (1.2 + straight);
        total += v;
        return v;
      });
      let x = r.next() * total;
      for (let i = 0; i < opts.length; i++) if ((x -= w[i]) <= 0) { pick = opts[i]; break; }
    }
    a.from = a.to;
    a.to = pick.id;
    a.crossing = pick.cross;
    if (pick.cross && a.state === 'walk') { a.state = 'wait'; a.timer = 0; }
  }

  /** Ada kenderaan bergerak menghampiri titik ini? */
  private trafficNear(x: number, z: number, x2: number, z2: number): boolean {
    const mx = (x + x2) / 2, mz = (z + z2) / 2;
    for (const v of this.vehicles) {
      const s = v.speed;
      if (Math.abs(s) < 1.2) continue;
      const p = v.currPos;
      const dx = mx - p.x, dz = mz - p.z;
      const d = Math.hypot(dx, dz);
      if (d > 30) continue;
      const f = v.forward(_p);
      if ((f.x * dx + f.z * dz) * Math.sign(s) > -2) return true;
    }
    return false;
  }

  private rebuildGrid(): void {
    this.grid.clear();
    this.npcs.forEach((a, i) => {
      if (!a.active) return;
      const k = (Math.floor(a.x / 3) + 500) * 1000 + Math.floor(a.z / 3) + 500;
      let c = this.grid.get(k);
      if (!c) this.grid.set(k, (c = []));
      c.push(i);
    });
  }

  private neighbours(x: number, z: number, out: number[]): number[] {
    out.length = 0;
    const cx = Math.floor(x / 3), cz = Math.floor(z / 3);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const c = this.grid.get((cx + i + 500) * 1000 + cz + j + 500);
      if (c) out.push(...c);
    }
    return out;
  }

  /**
   * Jarak pejalan kaki di hadapan sinar (untuk trafik AI berhenti). null = tiada.
   */
  probe(o: THREE.Vector3, d: THREE.Vector3, maxD: number): number | null {
    let best: number | null = null;
    for (const a of this.npcs) {
      if (!a.active || a.state === 'sit') continue;
      const dx = a.x - o.x, dz = a.z - o.z;
      const t = dx * d.x + dz * d.z;
      if (t < 0 || t > maxD) continue;
      const lat = Math.abs(dx * d.z - dz * d.x);
      if (lat < 1.4 && (best === null || t < best)) best = t;
    }
    return best;
  }

  private nb: number[] = [];

  update(dt: number, player: THREE.Vector3, playerOnFoot: boolean, camera: THREE.Camera): void {
    this.time += dt;
    dt = Math.min(dt, 0.1);
    _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _fr.setFromProjectionMatrix(_pm);
    this.rebuildGrid();
    const r = this.rng;
    const want = Math.round(this.maxCount * this.density);
    let active = 0;
    for (const a of this.npcs) if (a.active) active++;

    let knocked = 0;
    for (let i = 0; i < this.npcs.length; i++) {
      const a = this.npcs[i];
      if (!a.active) {
        // isi semula di luar pandangan
        if (active < want && r.chance(0.2)) { if (this.spawn(a, player, 40, SPAWN_MAX, _fr)) active++; }
        continue;
      }
      const dP = Math.hypot(a.x - player.x, a.z - player.z);
      if (dP > DESPAWN || (active > want + 2 && dP > 60 && !_fr.containsPoint(_p.set(a.x, 1, a.z)))) {
        this.despawn(a);
        active--;
        continue;
      }
      if (a.state === 'down' || a.state === 'getup') knocked++;
      this.step(a, i, dt, player, playerOnFoot);
    }
    this.vehicleContacts();
    this.stats.active = active;
    this.stats.knocked = knocked;
  }

  private step(a: Npc, i: number, dt: number, player: THREE.Vector3, playerOnFoot: boolean): void {
    const r = this.rng;
    let desired = 0;
    let tx = a.x, tz = a.z;
    switch (a.state) {
      case 'sit': {
        a.sit = Math.min(1, a.sit + dt * 2);
        a.timer -= dt;
        if (a.timer <= 0) {
          // bangun & sambung berjalan
          if (a.seat >= 0) this.seatTaken[a.seat] = -1;
          a.seat = -1;
          this.startFlee(a, a.x, a.z, 0); // cari nod laluan terdekat
          a.state = 'walk';
        }
        a.phase += dt * 3;
        break;
      }
      case 'idle':
        a.timer -= dt;
        a.phase += dt * 3;
        if (a.timer <= 0) a.state = 'walk';
        break;
      case 'down': {
        // terpelanting, jatuh, baring
        a.vy -= 9.8 * dt;
        a.x += a.vx * dt; a.z += a.vz * dt; a.y += a.vy * dt;
        const g = groundHeight(a.x, a.z);
        a.tilt = Math.min(Math.PI / 2, a.tilt + a.tiltV * dt);
        if (a.y <= g) {
          a.y = g;
          a.vx *= 0.8; a.vz *= 0.8;
          if (Math.abs(a.vy) > 2) a.vy = -a.vy * 0.25; else a.vy = 0;
          a.tiltV = 6;
        }
        a.timer -= dt;
        if (a.timer <= 0 && a.y <= g + 0.01) { a.state = 'getup'; a.timer = 0.9; this.shout(a, 'getup'); }
        a.phase += dt;
        return;
      }
      case 'dodge': {
        // langkah pantas ke tepi, kemudian sambung berjalan
        a.x += a.vx * dt; a.z += a.vz * dt;
        a.y += (groundHeight(a.x, a.z) - a.y) * Math.min(1, dt * 12);
        a.speed = 3.5;
        a.timer -= dt;
        a.phase += dt * (3 + a.speed * 1.35);
        if (a.timer <= 0) { a.state = 'walk'; a.speed = 1; }
        return;
      }
      case 'getup':
        a.tilt = Math.max(0, a.tilt - dt * 2);
        a.timer -= dt;
        if (a.timer <= 0) { a.tilt = 0; this.startFlee(a, a.x - Math.sin(a.heading), a.z - Math.cos(a.heading), r.range(5, 9)); }
        return;
      default:
        break;
    }

    if (a.state === 'walk' || a.state === 'flee' || a.state === 'wait') {
      const A = this.nodes[a.from], B = this.nodes[a.to];
      const len = Math.hypot(B.x - A.x, B.z - A.z) || 1;
      const lx = (B.z - A.z) / len, lz = -(B.x - A.x) / len;
      const side = a.crossing ? a.side * 2 : a.side;
      tx = B.x + lx * side; tz = B.z + lz * side;
      if (a.state === 'wait') {
        // tunggu di tepi jalan sehingga selamat (maks 10 s; trafik akan berhenti untuk pejalan kaki)
        desired = 0;
        a.timer += dt;
        tx = A.x; tz = A.z;
        if (!this.trafficNear(A.x, A.z, B.x, B.z) || a.timer > 10) a.state = 'walk';
      } else {
        desired = a.state === 'flee' ? 4.6 : a.crossing ? a.cruise * 1.25 : a.cruise;
        if (this.rain > 0.3 && !a.umbrella && a.state === 'walk') desired *= 1.35;
        if (a.state === 'flee') {
          a.timer -= dt;
          if (a.timer <= 0) a.state = 'walk';
        }
        const d = Math.hypot(tx - a.x, tz - a.z);
        if (d < 0.7 || (a.crossing && d < 1.2)) {
          a.crossing = false;
          this.pickNext(a);
          if (a.state === 'walk' && r.chance(0.04)) { a.state = 'idle'; a.timer = r.range(3, 12); }
        }
      }
    }

    // kemudi: ke sasaran + jauhkan diri dari orang lain & pemain
    let sx = tx - a.x, sz = tz - a.z;
    const sl = Math.hypot(sx, sz);
    if (sl > 0.001) { sx /= sl; sz /= sl; }
    let px = 0, pz = 0;
    for (const j of this.neighbours(a.x, a.z, this.nb)) {
      if (j === i) continue;
      const b = this.npcs[j];
      if (b.state === 'down') continue;
      const dx = a.x - b.x, dz = a.z - b.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < 0.72 && d2 > 1e-6) {
        const d = Math.sqrt(d2);
        px += (dx / d) * (0.85 - d);
        pz += (dz / d) * (0.85 - d);
      }
    }
    if (playerOnFoot) {
      const dx = a.x - player.x, dz = a.z - player.z;
      const d = Math.hypot(dx, dz);
      if (d < 1.3 && d > 1e-4) {
        px += (dx / d) * (1.3 - d) * 3;
        pz += (dz / d) * (1.3 - d) * 3;
      }
    }

    a.speed += (desired - a.speed) * Math.min(1, dt * 4);
    if (a.state === 'walk' || a.state === 'flee') {
      a.x += sx * a.speed * dt;
      a.z += sz * a.speed * dt;
      if (a.speed > 0.2) {
        const want = Math.atan2(sx, sz);
        let dh = want - a.heading;
        dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        a.heading += dh * Math.min(1, dt * 8);
      }
    } else if (a.state === 'wait') {
      // hadap ke seberang jalan
      const B = this.nodes[a.to];
      const want = Math.atan2(B.x - a.x, B.z - a.z);
      let dh = want - a.heading;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      a.heading += dh * Math.min(1, dt * 4);
    }
    if (a.state !== 'sit') {
      a.x += px * Math.min(1, dt * 6);
      a.z += pz * Math.min(1, dt * 6);
      a.y += (groundHeight(a.x, a.z) - a.y) * Math.min(1, dt * 12);
      a.sit = Math.max(0, a.sit - dt * 2);
    }
    a.phase += dt * (3 + a.speed * 1.35);
  }

  /** Langgar & elak kenderaan. */
  private vehicleContacts(): void {
    for (const v of this.vehicles) {
      const sp = v.speed;
      if (Math.abs(sp) < 1.5) continue;
      const p = v.currPos;
      const f = v.forward(_p);
      const fx = f.x, fz = f.z;
      const fl = Math.hypot(fx, fz) || 1;
      const ux = fx / fl, uz = fz / fl;
      const hl = v.spec.length / 2 + 0.25, hw = v.spec.width / 2 + 0.25;
      for (const j of this.neighbours(p.x, p.z, this.nb)) this.contact(this.npcs[j], v, ux, uz, hl, hw, sp);
      // kawasan di hadapan (lebih luas jika laju)
      const ahead = Math.min(12, Math.abs(sp) * 0.9) * Math.sign(sp);
      for (const j of this.neighbours(p.x + ux * ahead, p.z + uz * ahead, this.nb)) this.contact(this.npcs[j], v, ux, uz, hl, hw, sp);
    }
  }

  private contact(a: Npc, v: Vehicle, ux: number, uz: number, hl: number, hw: number, sp: number): void {
    if (!a.active || a.state === 'down' || a.state === 'getup') return;
    const p = v.currPos;
    const dx = a.x - p.x, dz = a.z - p.z;
    const lon = dx * ux + dz * uz;
    const lat = dx * uz - dz * ux;
    if (Math.abs(lon) < hl && Math.abs(lat) < hw && a.y < p.y + 1.5 && a.look.child) {
      // kanak-kanak tidak pernah dilanggar: sentiasa sempat melompat keluar dari laluan
      const side = Math.sign(lat) || 1;
      const delta = side * (hw + 0.35) - lat;
      a.x += uz * delta; a.z -= ux * delta;
      a.vx = uz * side * 3.5; a.vz = -ux * side * 3.5;
      a.heading = Math.atan2(a.vx, a.vz);
      a.state = 'dodge';
      a.timer = 0.6;
      return;
    }
    if (Math.abs(lon) < hl && Math.abs(lat) < hw && a.y < p.y + 1.5) {
      // dilanggar: terpelanting ke hadapan & ke tepi (kartun, tanpa darah)
      const k = Math.abs(sp);
      const side = Math.sign(lat) || 1;
      a.state = 'down';
      this.shout(a, 'hit');
      a.vx = ux * sp * 0.55 + uz * side * 1.5;
      a.vz = uz * sp * 0.55 - ux * side * 1.5;
      a.vy = Math.min(5, 1.5 + k * 0.25);
      a.tilt = 0;
      a.tiltV = 4 + k * 0.3;
      a.timer = 3.5 + Math.random() * 2;
      a.heading = Math.atan2(-ux * Math.sign(sp), -uz * Math.sign(sp));
      if (a.seat >= 0) { this.seatTaken[a.seat] = -1; a.seat = -1; }
      if (v === this.playerVehicle) {
        this.events.emit('jenayah', { type: 'langgar_pejalan', x: a.x, z: a.z, time: this.time });
      }
      return;
    }
    // hampir dilanggar: lompat ke tepi
    const ahead = Math.sign(sp) * lon;
    if (ahead > 0 && ahead < Math.abs(sp) * 1.1 + 3 && Math.abs(lat) < hw + 0.9 && Math.abs(sp) > 3.5 && a.state !== 'dodge' && a.state !== 'sit') {
      const side = Math.sign(lat) || 1;
      // ke tepi, menjauhi laluan kenderaan
      a.vx = uz * side * 3.5;
      a.vz = -ux * side * 3.5;
      a.heading = Math.atan2(a.vx, a.vz);
      a.state = 'dodge';
      a.timer = 0.55;
      this.shout(a, 'dodge');
    }
  }

  /**
   * Kuasa (hentakan/petir): orang DEWASA dalam radius terpelanting & jatuh (kartun, tanpa darah).
   * Kanak-kanak tidak pernah jadi sasaran: mereka hanya lari. Pulangkan bilangan yang jatuh.
   */
  blast(x: number, z: number, r: number, strength: number): number {
    let n = 0;
    for (const a of this.npcs) {
      if (!a.active || a.state === 'down' || a.state === 'getup') continue;
      const dx = a.x - x, dz = a.z - z;
      const d = Math.hypot(dx, dz);
      if (d > r) continue;
      const k = (1 - d / r) * strength;
      if (a.look.child || k < 1.5) { this.startFlee(a, x, z, this.rng.range(7, 11)); continue; }
      const ux = d > 0.01 ? dx / d : 1, uz = d > 0.01 ? dz / d : 0;
      if (a.seat >= 0) { this.seatTaken[a.seat] = -1; a.seat = -1; }
      a.state = 'down';
      a.vx = ux * k; a.vz = uz * k;
      a.vy = Math.min(6, 2 + k * 0.4);
      a.tilt = 0; a.tiltV = 4 + k * 0.3;
      a.timer = 3.5 + Math.random() * 2;
      a.heading = Math.atan2(-ux, -uz);
      a.sit = 0;
      this.shout(a, 'hit');
      n++;
    }
    this.panic(x, z, r * 2.5);
    if (n > 0) this.events.emit('jenayah', { type: 'serangan_kuasa', x, z, time: this.time });
    return n;
  }

  /**
   * Tumbukan pemain (FASA 5): orang DEWASA terdekat di hadapan jatuh sebentar (kartun, tanpa darah).
   * Kanak-kanak tidak pernah jadi sasaran - tumbukan tidak kena, mereka hanya lari.
   * Pulangkan 'dewasa' jika kena, 'budak' jika hanya kanak-kanak di hadapan, atau null.
   */
  punch(x: number, z: number, facing: number, reach = 1.7): 'dewasa' | 'budak' | null {
    const fx = Math.sin(facing), fz = Math.cos(facing);
    let best: Npc | null = null, bd = reach;
    let child: Npc | null = null;
    for (const a of this.npcs) {
      if (!a.active || a.state === 'down' || a.state === 'getup') continue;
      const dx = a.x - x, dz = a.z - z;
      const d = Math.hypot(dx, dz);
      if (d > reach || (dx * fx + dz * fz) / Math.max(0.01, d) < 0.45) continue;
      if (a.look.child) { child = a; continue; }
      if (d < bd) { bd = d; best = a; }
    }
    if (!best) {
      if (child) this.startFlee(child, x, z, this.rng.range(6, 9));
      return child ? 'budak' : null;
    }
    const a = best;
    if (a.seat >= 0) { this.seatTaken[a.seat] = -1; a.seat = -1; }
    a.state = 'down';
    a.vx = fx * 2.5; a.vz = fz * 2.5; a.vy = 2.2;
    a.tilt = 0; a.tiltV = 4.5;
    a.timer = 2.8 + Math.random() * 1.5;
    a.heading = Math.atan2(-fx, -fz);
    a.sit = 0;
    this.shout(a, 'hit');
    this.panic(x, z, 14);
    return 'dewasa';
  }

  /** Perisai/larian: orang dalam radius melangkah ke tepi (tidak jatuh). */
  shove(x: number, z: number, r: number): void {
    for (const a of this.npcs) {
      if (!a.active || a.state === 'down' || a.state === 'getup' || a.state === 'sit' || a.state === 'dodge') continue;
      const dx = a.x - x, dz = a.z - z;
      const d = Math.hypot(dx, dz);
      if (d > r || d < 1e-3) continue;
      a.vx = (dx / d) * 4; a.vz = (dz / d) * 4;
      a.heading = Math.atan2(a.vx, a.vz);
      a.state = 'dodge';
      a.timer = 0.5;
    }
  }
  /** Bunyi hon: orang di hadapan kenderaan beralih. */
  honk(v: Vehicle): void {
    const p = v.currPos;
    const f = v.forward(_p);
    for (const a of this.npcs) {
      if (!a.active || a.state === 'sit' || a.state === 'down') continue;
      const dx = a.x - p.x, dz = a.z - p.z;
      const lon = dx * f.x + dz * f.z;
      const lat = dx * f.z - dz * f.x;
      if (lon > 0 && lon < 14 && Math.abs(lat) < 3) {
        const side = Math.sign(lat) || 1;
        a.vx = f.z * side * 3.5;
        a.vz = -f.x * side * 3.5;
        a.heading = Math.atan2(a.vx, a.vz);
        a.state = 'dodge';
        a.timer = 0.6;
        this.shout(a, 'honk');
      }
    }
  }

  private shout(a: Npc, kind: ShoutKind): void {
    if (this.shouts.length < 24) this.shouts.push({ a, kind });
  }

  /** Orang berhenti & pandang (x,z) selama beberapa saat - untuk bersembang. */
  face(a: Npc, x: number, z: number, secs: number): void {
    if (!a.active || a.state === 'down' || a.state === 'getup' || a.state === 'flee') return;
    if (a.state === 'sit') return; // yang duduk kekal di kerusi
    a.heading = Math.atan2(x - a.x, z - a.z);
    a.state = 'idle'; a.timer = secs; a.speed = 0;
  }

  /** Kumpul instance untuk dilukis. */
  render(camPos: THREE.Vector3): void {
    const R = this.renderer;
    R.begin();
    const dd2 = this.drawDist * this.drawDist, nd2 = this.nearDist * this.nearDist;
    for (const a of this.npcs) {
      if (!a.active) continue;
      const d2 = (a.x - camPos.x) ** 2 + (a.z - camPos.z) ** 2;
      if (d2 > dd2) continue;
      _sphere.center.set(a.x, a.y + 0.9, a.z);
      _sphere.radius = 1.3;
      if (!_fr.intersectsSphere(_sphere)) continue;
      const sc = a.look.scale;
      _q.setFromAxisAngle(Y, a.heading);
      let y = a.y;
      if (a.state === 'sit' || a.sit > 0.5) {
        y = a.y + 0.08 - HIP_Y * sc;
      }
      if (a.tilt > 0) {
        // baring telentang
        _q2.setFromAxisAngle(X, -a.tilt);
        _q.multiply(_q2);
        y += Math.sin(a.tilt) * 0.12;
      }
      _p.set(a.x, y, a.z);
      _s.setScalar(sc);
      _m.compose(_p, _q, _s);
      const k = Math.min(1, a.speed / WALK_MAX);
      const umb = a.umbrella && this.rain > 0.1 && a.state !== 'down' && a.state !== 'getup' ? 1 : 0;
      const lod = d2 < nd2 ? 0 : 1;
      if (!R.push(a.look, lod, _m, a.phase, k, a.sit, umb) && lod === 0) R.push(a.look, 1, _m, a.phase, k, a.sit, umb);
      if (umb) {
        _um.makeTranslation(0.14, 1.32, 0.3);
        _um.premultiply(_m);
        R.pushUmbrella(_um, a.umbColor);
      }
    }
    R.end();
    const dr = R.drawn;
    this.stats.near = dr.near;
    this.stats.far = dr.far;
  }
}
