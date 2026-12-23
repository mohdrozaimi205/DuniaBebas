import * as THREE from 'three';
import type { Physics } from '../core/physics';
import type { Player } from '../player/player';
import type { VehicleSystem } from '../vehicles/system';
import type { Vehicle, Controls } from '../vehicles/vehicle';
import { lanePoint, type RoadNode } from '../vehicles/traffic';
import { buildHumanoid, HumanAnimator } from '../characters/humanoid';
import { lookFor, sanitizeChoice } from '../characters/roles';
import { groundHeight } from '../world/layout';
import type { Sfx } from '../audio/sfx';
import type { Wanted } from './wanted';

/** Bilangan unit kereta polis yang dikehendaki bagi setiap tahap (0 = peronda biasa) */
export const UNITS_BY_LEVEL = [0, 2, 3, 4, 5, 6] as const;
/** Had kereta polis mengikut preset (prestasi) */
export const POLICE_CAP: Record<string, number> = { rendah: 4, sederhana: 6, tinggi: 7, ultra: 8 };
export const PATROL_COUNT: Record<string, number> = { rendah: 2, sederhana: 3, tinggi: 3, ultra: 4 };
const OFFICER_POOL = 6;
const OFFICER_SPEED = 5.6;
const HOLD: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: false, hold: true };

type Mode = 'patrol' | 'pursuit' | 'block' | 'spare';
interface Unit {
  v: Vehicle;
  mode: Mode;
  from: number; to: number; next: number;
  stuck: number; reverseUntil: number;
  officers: number;
  deployCd: number;
  blockUntil: number;
  blockDir: THREE.Vector2;
}
type OState = 'chase' | 'down' | 'back' | 'off';
interface Officer {
  model: THREE.Group;
  anim: HumanAnimator;
  pos: THREE.Vector3;
  heading: number;
  state: OState;
  timer: number;
  unit: Unit | null;
  turnUntil: number;
  turnDir: number;
  tilt: number;
}

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const yawOf = (dx: number, dz: number) => Math.atan2(-dz, dx);

/** Helikopter polis (kotak, rekaan sendiri) dengan lampu suluh. */
class Helicopter {
  readonly group = new THREE.Group();
  private rotor: THREE.Mesh;
  private tailRotor: THREE.Mesh;
  private cone: THREE.Mesh;
  private disc: THREE.Mesh;
  private lamps: THREE.Mesh[] = [];
  private blink = 0;
  readonly pos = new THREE.Vector3(0, 60, -400);
  private vel = new THREE.Vector3();
  readonly spot = new THREE.Vector3();
  active = false;
  leaving = 0;
  private orbit = Math.random() * 6;

  constructor(scene: THREE.Scene) {
    const mat = (c: string) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, metalness: 0.2 });
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      this.group.add(b);
      return b;
    };
    const navy = mat('#1b2a4a'), white = mat('#e9edf2'), dark = mat('#14161a');
    const glass = new THREE.MeshStandardMaterial({ color: '#7fb3d9', roughness: 0.1, metalness: 0.4 });
    box(2.0, 1.5, 3.6, 0, 0, 0, navy); // badan
    box(2.02, 0.35, 3.62, 0, -0.2, 0, white); // jalur
    box(1.7, 1.0, 1.1, 0, 0.15, 2.1, glass); // kokpit
    box(0.45, 0.45, 4.2, 0, 0.3, -3.6, navy); // ekor
    box(0.12, 1.2, 0.8, 0, 0.8, -5.5, navy); // sirip
    box(0.15, 0.15, 3.0, -0.75, -1.05, 0.2, dark); // gelincir
    box(0.15, 0.15, 3.0, 0.75, -1.05, 0.2, dark);
    box(0.3, 0.3, 0.3, 0, 0.95, 0, dark); // hab
    this.rotor = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.06, 0.35), dark);
    this.rotor.position.set(0, 1.12, 0);
    this.group.add(this.rotor);
    const r2 = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.06, 10.5), dark);
    this.rotor.add(r2);
    // lampu navigasi berkelip supaya nampak waktu malam
    const lamp = (c: string, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshBasicMaterial({ color: c, toneMapped: false }));
      m.position.set(x, y, z);
      this.group.add(m);
      return m;
    };
    this.lamps = [lamp('#ff2a2a', 0, 1.5, -5.6), lamp('#ffffff', 0, -0.85, 0.5), lamp('#3b6bff', -1.05, 0.2, 0), lamp('#ff3030', 1.05, 0.2, 0)];
    this.tailRotor = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.8, 0.2), dark);
    this.tailRotor.position.set(0.15, 0.6, -5.5);
    this.group.add(this.tailRotor);
    const beam = new THREE.MeshBasicMaterial({ color: '#fff4c8', transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide });
    // kon dari asal (0,0,0) ke bawah 1 unit; dipanjangkan ikut jarak ke tanah
    const cg = new THREE.CylinderGeometry(0.25, 8, 1, 20, 1, true);
    cg.translate(0, -0.5, 0);
    this.cone = new THREE.Mesh(cg, beam);
    this.cone.frustumCulled = false;
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(8, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#fff0b0', transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4 }));
    this.group.visible = false;
    this.cone.visible = this.disc.visible = false;
    scene.add(this.group, this.cone, this.disc);
  }

  start(from: THREE.Vector3): void {
    if (this.active) { this.leaving = 0; return; }
    this.active = true;
    this.leaving = 0;
    this.pos.set(from.x + 150, 70, from.z - 150);
    this.spot.set(from.x, 0, from.z);
    this.vel.set(0, 0, 0);
    this.group.visible = this.cone.visible = this.disc.visible = true;
  }

  leave(): void { if (this.active && !this.leaving) this.leaving = 0.001; }

  update(dt: number, target: THREE.Vector3, night: number): void {
    if (!this.active) return;
    this.orbit += dt * 0.25;
    let goal: THREE.Vector3;
    if (this.leaving > 0) {
      this.leaving += dt;
      goal = _a.set(this.pos.x + 200, 90, this.pos.z - 200);
      if (this.leaving > 14) {
        this.active = false;
        this.group.visible = this.cone.visible = this.disc.visible = false;
        return;
      }
    } else {
      goal = _a.set(target.x + Math.cos(this.orbit) * 22, 34, target.z + Math.sin(this.orbit) * 22);
    }
    const d = _b.subVectors(goal, this.pos);
    const want = d.clone().multiplyScalar(0.8).clampLength(0, 42);
    this.vel.lerp(want, Math.min(1, dt * 1.2));
    this.pos.addScaledVector(this.vel, dt);
    this.group.position.copy(this.pos);
    this.group.rotation.y = Math.atan2(this.vel.x, this.vel.z) || this.group.rotation.y;
    this.group.rotation.x = THREE.MathUtils.clamp(this.vel.length() * 0.008, 0, 0.3);
    this.rotor.rotation.y += dt * 32;
    this.blink += dt;
    const on = Math.floor(this.blink * 2.5) % 2 === 0;
    this.lamps[0].visible = on;
    this.lamps[2].visible = on;
    this.lamps[3].visible = !on;
    const k = 1.6 + night * 1.4; // lebih besar waktu malam supaya mudah dilihat
    for (const l of this.lamps) l.scale.setScalar(k);
    this.tailRotor.rotation.x += dt * 40;
    // lampu suluh mengekori sasaran dengan lambat (boleh dielak bila laju)
    if (!this.leaving) {
      const sd = _b.set(target.x - this.spot.x, 0, target.z - this.spot.z);
      const len = sd.length();
      const step = Math.min(len, dt * 15);
      if (len > 1e-3) this.spot.addScaledVector(sd, step / len);
    }
    this.spot.y = groundHeight(this.spot.x, this.spot.z);
    const top = _v2.set(this.pos.x, this.pos.y - 1.2, this.pos.z);
    const dir = _b.subVectors(this.spot, top);
    const L = dir.length();
    this.cone.position.copy(top);
    this.cone.scale.set(1, L, 1);
    this.cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.normalize());
    (this.cone.material as THREE.MeshBasicMaterial).opacity = 0.035 + night * 0.13;
    this.disc.position.set(this.spot.x, this.spot.y + 0.05, this.spot.z);
    (this.disc.material as THREE.MeshBasicMaterial).opacity = 0.08 + night * 0.4;
  }
}

/**
 * Polis: kereta peronda, kejaran mengikut tahap dikehendaki, anggota berjalan kaki yang menangkap,
 * sekatan jalan (3★+), unit khas (4★+) dan helikopter (5★). Aksi arked tanpa gore.
 */
export class PoliceSystem {
  readonly units: Unit[] = [];
  readonly officers: Officer[] = [];
  readonly heli: Helicopter;
  /** 0..1 - bila penuh pemain ditangkap */
  arrest = 0;
  /** ada unit nampak pemain (dikemas kini setiap 0.2 s) */
  seen = false;
  private seenTimer = 0;
  private spawnTimer = 0;
  private blockTimer = 20;
  private sayCd = 0;
  private hitCd = 0;
  private vehHandles = new Set<number>();
  private vehCount = -1;
  private cap: number;
  private patrolTarget: number;
  /** penapis halangan pandangan tambahan (bom asap) */
  blocker: ((a: THREE.Vector3, b: THREE.Vector3) => boolean) | null = null;
  onSay: ((text: string) => void) | null = null;
  onBusted: (() => void) | null = null;
  time = 0;

  constructor(
    private physics: Physics,
    scene: THREE.Scene,
    private player: Player,
    private vehicles: VehicleSystem,
    private sfx: Sfx,
    private wanted: Wanted,
    private camera: THREE.Camera,
    presetId: string,
  ) {
    this.cap = POLICE_CAP[presetId] ?? 6;
    this.patrolTarget = PATROL_COUNT[presetId] ?? 3;
    this.heli = new Helicopter(scene);
    const look = lookFor(sanitizeChoice({ role: 'polis' }));
    for (let i = 0; i < OFFICER_POOL; i++) {
      const h = buildHumanoid({ ...look, height: 0.97 + (i % 3) * 0.03 }, 0.5);
      const model = new THREE.Group();
      model.add(h.mesh);
      model.visible = false;
      scene.add(model);
      this.officers.push({ model, anim: new HumanAnimator(h.rig), pos: new THREE.Vector3(), heading: 0, state: 'off', timer: 0, unit: null, turnUntil: 0, turnDir: 1, tilt: 0 });
    }
    // peronda biasa: kereta polis dalam trafik
    for (let i = 0; i < this.patrolTarget; i++) {
      const u = this.newUnit('polis');
      const e = this.vehicles.placeOnRoad(u.v, player.renderPos.x, player.renderPos.z, 40, 260);
      if (e) { this.enable(u.v, true); u.from = e.from; u.to = e.to; this.vehicles.toPatrol(u.v); u.mode = 'patrol'; } else this.toSpare(u);
    }
  }

  private newUnit(spec: string): Unit {
    const v = this.vehicles.addService(spec);
    this.enable(v, false);
    const u: Unit = { v, mode: 'spare', from: 0, to: 1, next: -1, stuck: 0, reverseUntil: 0, officers: 0, deployCd: 0, blockUntil: 0, blockDir: new THREE.Vector2() };
    this.units.push(u);
    return u;
  }

  private enable(v: Vehicle, on: boolean): void {
    v.body.setEnabled(on);
    if (!on) { v.siren = false; v.driver = 'none'; }
  }

  private toSpare(u: Unit): void {
    this.vehicles.setExternal(u.v, null);
    u.v.place(new THREE.Vector3(0, -60 - this.units.indexOf(u) * 6, 0), 0);
    this.enable(u.v, false);
    u.mode = 'spare';
  }

  /** Unit yang boleh digunakan (bukan kenderaan pemain) */
  private usable(u: Unit): boolean {
    return u.v !== this.vehicles.current && this.vehicles.roles.get(u.v) === 'police';
  }

  get activeCount(): number { return this.units.filter((u) => u.mode !== 'spare' && this.usable(u)).length; }
  get pursuitCount(): number { return this.units.filter((u) => u.mode === 'pursuit' && this.usable(u)).length; }

  isPoliceVehicle(v: Vehicle | null): boolean { return !!v && this.units.some((u) => u.v === v); }

  /** Pemain dalam kawasan pandangan kamera? (unit baru jangan muncul depan mata) */
  private inView(p: THREE.Vector3): boolean {
    const cam = this.camera.position;
    const f = this.camera.getWorldDirection(_v2);
    const dx = p.x - cam.x, dz = p.z - cam.z;
    const d = Math.hypot(dx, dz);
    return d < 25 || (dx * f.x + dz * f.z) / Math.max(1, d) > 0.35;
  }

  private colliderFilter(): Set<number> {
    if (this.vehCount !== this.vehicles.vehicles.length) {
      this.vehCount = this.vehicles.vehicles.length;
      this.vehHandles = new Set(this.vehicles.vehicles.map((v) => v.collider.handle));
    }
    return this.vehHandles;
  }

  /** Garis pandangan dari a ke b tidak dihalang bangunan (kenderaan diabaikan). */
  lineOfSight(a: THREE.Vector3, b: THREE.Vector3): boolean {
    if (this.blocker?.(a, b)) return false;
    const R = this.physics.R;
    const d = _v.subVectors(b, a);
    const L = d.length();
    if (L < 0.5) return true;
    d.divideScalar(L);
    const skip = this.colliderFilter();
    const ph = this.player.collider.handle;
    const hit = this.physics.world.castRay(new R.Ray(a, d), L - 0.4, true, undefined, undefined, undefined, undefined,
      (c) => c.handle !== ph && !skip.has(c.handle));
    return !hit;
  }

  /** Adakah polis (unit atau anggota) boleh nampak titik ini? Untuk saksi jenayah. */
  witnesses(x: number, z: number, range = 60): boolean {
    const p = _a.set(x, groundHeight(x, z) + 1.2, z);
    for (const u of this.units) {
      if (u.mode === 'spare' || !this.usable(u)) continue;
      const q = _b.copy(u.v.currPos); q.y += 1.4;
      if (q.distanceTo(p) < range && this.lineOfSight(q, p)) return true;
    }
    for (const o of this.officers) {
      if (o.state === 'off' || o.state === 'down') continue;
      const q = _b.set(o.pos.x, o.pos.y + 1.6, o.pos.z);
      if (q.distanceTo(p) < range * 0.7 && this.lineOfSight(q, p)) return true;
    }
    return false;
  }

  /** Kedudukan sasaran: pemain jika nampak, jika tidak kedudukan terakhir dilihat */
  private target(out: THREE.Vector3): THREE.Vector3 {
    if (this.seen) return out.copy(this.playerPos());
    return out.set(this.wanted.lastSeen.x, 0, this.wanted.lastSeen.z);
  }

  private playerPos(): THREE.Vector3 {
    const cur = this.vehicles.current;
    return cur && this.vehicles.state === 'driving' ? cur.currPos : this.player.renderPos;
  }

  private playerSpeed(): number {
    const cur = this.vehicles.current;
    return cur && this.vehicles.state === 'driving' ? Math.abs(cur.speed) : this.player.speed;
  }

  // ---------------- Pemanduan kejaran ----------------
  private pursuitDriver = (u: Unit) => (v: Vehicle, dt: number, time: number): Controls => {
    if (u.mode === 'block') return HOLD;
    const nodes = this.vehicles.roadNodes;
    const P = v.currPos;
    const f = v.forward(_v2); f.y = 0; f.normalize();
    const tgt = this.target(new THREE.Vector3());
    const pp = this.playerPos();
    const dist = Math.hypot(tgt.x - P.x, tgt.z - P.z);
    const speed = Math.max(0, v.speed);
    const max = v.spec.maxSpeed * 0.82;
    let aim: THREE.Vector3;
    let desired: number;
    // dinding di hadapan? (untuk elak memandu terus ke bangunan)
    const R = this.physics.R;
    const skip = this.colliderFilter();
    const wall = this.physics.world.castRay(new R.Ray({ x: P.x, y: P.y + 0.6, z: P.z }, { x: f.x, y: 0, z: f.z }), 7, true,
      undefined, undefined, undefined, v.body, (c) => !skip.has(c.handle) && c.handle !== this.player.collider.handle);
    const direct = this.seen && dist < 40 && !wall;
    if (direct) {
      const pv = this.vehicles.state === 'driving' && this.vehicles.current ? this.vehicles.current.body.linvel() : { x: 0, z: 0 };
      aim = new THREE.Vector3(pp.x + pv.x * 0.5, 0, pp.z + pv.z * 0.5);
      const onFoot = this.vehicles.state !== 'driving';
      desired = onFoot ? Math.max(0, (dist - 7) * 0.9) : Math.min(max, 6 + dist * 0.9);
    } else {
      // ikut graf jalan: pilih simpang yang mendekatkan ke sasaran
      let A = nodes[u.from], B = nodes[u.to];
      let len = Math.hypot(B.x - A.x, B.z - A.z);
      let dx = (B.x - A.x) / len, dz = (B.z - A.z) / len;
      let t = (P.x - A.x) * dx + (P.z - A.z) * dz;
      if (u.next < 0 && len - t < 26) {
        let best = -1, bd = 1e9;
        for (const n of B.nb) {
          const N = nodes[n];
          const d = Math.hypot(N.x - tgt.x, N.z - tgt.z) + (n === u.from ? 45 : 0);
          if (d < bd) { bd = d; best = n; }
        }
        u.next = best;
      }
      if (t > len - 3 && u.next >= 0) {
        u.from = u.to; u.to = u.next; u.next = -1;
        A = nodes[u.from]; B = nodes[u.to];
        len = Math.hypot(B.x - A.x, B.z - A.z);
        dx = (B.x - A.x) / len; dz = (B.z - A.z) / len;
        t = (P.x - A.x) * dx + (P.z - A.z) * dz;
      }
      const look = 7 + speed * 0.5;
      desired = max;
      if (u.next >= 0 && t + look > len - 6) {
        const N = nodes[u.next];
        const nl = Math.hypot(N.x - B.x, N.z - B.z);
        const turn = Math.abs(((N.x - B.x) / nl) * dx + ((N.z - B.z) / nl) * dz) < 0.5;
        aim = lanePoint(B, N, Math.max(4, t + look - len), new THREE.Vector3());
        if (turn) desired = Math.min(desired, 7 + Math.max(0, len - t - 8) * 0.45);
      } else {
        aim = lanePoint(A, B, Math.min(len, Math.max(0, t) + look), new THREE.Vector3());
      }
      // hampir kedudukan terakhir dilihat tetapi tidak nampak: ronda perlahan
      if (!this.seen && dist < 30) desired = Math.min(desired, 8);
    }
    // halangan (kenderaan lain) - tetapi kereta pemain boleh dirempuh
    const origin = new THREE.Vector3(P.x + f.x * (v.spec.length / 2 + 0.3), P.y + 0.8, P.z + f.z * (v.spec.length / 2 + 0.3));
    const hit = this.vehicles.ray(origin, f, 4 + speed * 0.9, v);
    if (hit !== null && !direct) desired = Math.min(desired, Math.max(2, (hit - 2) * 1.2));
    if (wall !== null && !direct) desired = Math.min(desired, 10);

    const tx = aim.x - P.x, tz = aim.z - P.z;
    const cross = f.x * tz - f.z * tx;
    const ang = Math.atan2(cross, f.x * tx + f.z * tz);
    const steer = THREE.MathUtils.clamp(-ang * 2.4, -1, 1);
    if (time < u.reverseUntil) return { throttle: 0, brake: 1, steer: -steer, handbrake: false };
    const err = desired - speed;
    const throttle = err > 0 ? Math.min(1, err * 0.4 + 0.2) : 0;
    const brake = speed > 0.8 && err < -1.5 ? Math.min(1, -err * 0.3) : 0;
    if (Math.abs(v.speed) < 0.5 && desired > 3) u.stuck += dt; else u.stuck = Math.max(0, u.stuck - dt);
    if (u.stuck > 1.8) { u.reverseUntil = time + 1.3; u.stuck = 0; }
    return { throttle, brake, steer, handbrake: false, hold: desired < 0.5 && speed < 0.8 };
  };

  private startPursuit(u: Unit): void {
    const d = this.vehicles.traffic.get(u.v);
    if (d) { u.from = d.from; u.to = d.to; }
    u.next = -1;
    u.mode = 'pursuit';
    u.v.siren = true;
    u.v.lightsOn = true;
    this.vehicles.setExternal(u.v, this.pursuitDriver(u));
  }

  /** Bawa unit baru masuk dari luar pandangan */
  private spawnPursuit(): boolean {
    const lvl = this.wanted.level;
    const spec = lvl >= 4 && this.units.filter((u) => u.v.spec.id === 'unitKhas' && u.mode === 'pursuit').length < 2 ? 'unitKhas' : 'polis';
    let u = this.units.find((x) => x.mode === 'spare' && x.v.spec.id === spec && this.usable(x));
    if (!u) {
      if (this.units.filter((x) => this.usable(x)).length >= this.cap) {
        u = this.units.find((x) => x.mode === 'spare' && this.usable(x));
        if (!u) return false;
      } else u = this.newUnit(spec);
    }
    const c = this.target(_a);
    this.enable(u.v, true);
    const e = this.vehicles.placeOnRoad(u.v, c.x, c.z, 70, 140, (p) => !this.inView(p));
    if (!e) { this.toSpare(u); return false; }
    u.from = e.from; u.to = e.to;
    u.v.health = 100;
    this.startPursuit(u);
    return true;
  }

  // ---------------- Sekatan jalan (3★+) ----------------
  /** Pulangkan true jika sekatan dipasang */
  private tryRoadblock(): boolean {
    const cur = this.vehicles.current;
    if (!cur || this.vehicles.state !== 'driving' || Math.abs(cur.speed) < 8) return false;
    if (this.units.some((u) => u.mode === 'block')) return false;
    const P = cur.currPos;
    const f = cur.forward(_v2); f.y = 0; f.normalize();
    const nodes = this.vehicles.roadNodes;
    let best: RoadNode | null = null, bd = 1e9;
    for (const N of nodes) {
      const dx = N.x - P.x, dz = N.z - P.z;
      const lon = dx * f.x + dz * f.z, lat = Math.abs(dx * f.z - dz * f.x);
      if (lon > 75 && lon < 170 && lat < 9 && lon < bd) { bd = lon; best = N; }
    }
    if (!best) return false;
    // jalan ikut paksi x atau z
    const ax = Math.abs(f.x) > Math.abs(f.z);
    const dir = ax ? new THREE.Vector2(Math.sign(f.x), 0) : new THREE.Vector2(0, Math.sign(f.z));
    const cx = best.x - dir.x * 13, cz = best.z - dir.y * 13;
    const spots: THREE.Vector3[] = [];
    for (const s of [-1, 1]) {
      const lx = -dir.y * s * 2.9, lz = dir.x * s * 2.9;
      spots.push(new THREE.Vector3(cx + lx, 0, cz + lz));
    }
    let placed = 0;
    for (const p of spots) {
      if (this.inView(p) && p.distanceTo(P) < 90) continue;
      let u = this.units.find((x) => x.mode === 'spare' && this.usable(x) && x.v.spec.id === 'polis')
        ?? this.units.find((x) => x.mode === 'spare' && this.usable(x));
      if (!u) {
        if (this.units.filter((x) => this.usable(x)).length >= this.cap + 2) break;
        u = this.newUnit('polis');
      }
      this.enable(u.v, true);
      // melintang jalan
      u.v.place(p, yawOf(-dir.y, dir.x) + (placed ? Math.PI : 0));
      u.v.health = 100;
      u.mode = 'block';
      u.blockUntil = this.time + 45;
      u.blockDir.copy(dir);
      u.v.siren = true;
      u.v.lightsOn = true;
      u.from = this.nearestNodeIdx(p.x, p.z);
      u.to = nodes[u.from].nb[0];
      this.vehicles.setExternal(u.v, this.pursuitDriver(u));
      placed++;
    }
    if (placed) this.onSay?.('Radio polis: Sekatan jalan dipasang di hadapan!');
    return placed > 0;
  }

  private nearestNodeIdx(x: number, z: number): number {
    let bi = 0, bd = 1e9;
    this.vehicles.roadNodes.forEach((n, i) => { const d = Math.hypot(n.x - x, n.z - z); if (d < bd) { bd = d; bi = i; } });
    return bi;
  }

  // ---------------- Anggota polis berjalan kaki ----------------
  private deploy(u: Unit): void {
    const n = this.wanted.level >= 4 ? 3 : 2;
    for (let k = 0; k < n; k++) {
      const o = this.officers.find((x) => x.state === 'off');
      if (!o) break;
      const side = k % 2 === 0 ? 1 : -1;
      const door = u.v.localToWorld(0.3 - k * 0.9, 0, side * (u.v.spec.width / 2 + 0.7), _v);
      o.pos.set(door.x, groundHeight(door.x, door.z), door.z);
      o.state = 'chase';
      o.unit = u;
      o.timer = 0;
      o.tilt = 0;
      o.model.visible = true;
      o.model.rotation.set(0, 0, 0);
      u.officers++;
    }
    if (this.sayCd <= 0) {
      this.onSay?.(Math.random() < 0.5 ? 'Polis: Berhenti! Angkat tangan!' : 'Polis: Jangan lari! Anda ditahan!');
      this.sayCd = 7;
    }
  }

  /** Tumbukan pemain kena anggota polis? Pulangkan true jika kena (anggota jatuh sebentar). */
  punchOfficer(x: number, z: number, facing: number, reach = 1.8): boolean {
    const fx = Math.sin(facing), fz = Math.cos(facing);
    for (const o of this.officers) {
      if (o.state !== 'chase' && o.state !== 'back') continue;
      const dx = o.pos.x - x, dz = o.pos.z - z;
      const d = Math.hypot(dx, dz);
      if (d > reach || (dx * fx + dz * fz) / Math.max(0.01, d) < 0.4) continue;
      o.state = 'down';
      o.timer = 0;
      o.tilt = 0;
      o.heading = Math.atan2(-dx, -dz);
      return true;
    }
    return false;
  }

  private releaseOfficer(o: Officer): void {
    if (o.unit) o.unit.officers = Math.max(0, o.unit.officers - 1);
    o.state = 'off';
    o.unit = null;
    o.model.visible = false;
  }

  private updateOfficers(dt: number): void {
    const R = this.physics.R;
    const pp = this.playerPos();
    const driving = this.vehicles.state === 'driving';
    const pSpeed = this.playerSpeed();
    let close = false;
    for (const o of this.officers) {
      if (o.state === 'off') continue;
      o.timer += dt;
      if (o.state === 'down') {
        // jatuh terlentang (kartun) kemudian bangun
        o.tilt = Math.min(Math.PI / 2, o.tilt + dt * 6);
        if (o.timer > 3.5) { o.state = 'chase'; o.timer = 0; }
        o.model.position.copy(o.pos);
        o.model.rotation.set(-o.tilt, o.heading, 0, 'YXZ');
        o.anim.update(dt, 0, OFFICER_SPEED, true);
        continue;
      }
      if (o.tilt > 0) { o.tilt = Math.max(0, o.tilt - dt * 4); }
      let goal: THREE.Vector3;
      if (!this.wanted.active || (o.state === 'chase' && Math.hypot(pp.x - o.pos.x, pp.z - o.pos.z) > 45) || o.timer > 40) o.state = 'back';
      if (o.state === 'chase') goal = pp;
      else {
        const u = o.unit;
        if (!u || u.mode === 'spare' || !this.usable(u)) { this.releaseOfficer(o); continue; }
        goal = u.v.currPos;
        if (Math.hypot(goal.x - o.pos.x, goal.z - o.pos.z) < 2.6) { this.releaseOfficer(o); continue; }
      }
      const dx = goal.x - o.pos.x, dz = goal.z - o.pos.z;
      const d = Math.hypot(dx, dz);
      let speed = 0;
      const reach = o.state === 'chase' ? (driving ? 2.6 : 1.4) : 0.5;
      if (d > reach) {
        let h = Math.atan2(dx, dz);
        if (this.time < o.turnUntil) h += o.turnDir * Math.PI / 2;
        const sx = Math.sin(h), sz = Math.cos(h);
        const hit = this.physics.world.castRay(new R.Ray({ x: o.pos.x, y: o.pos.y + 0.9, z: o.pos.z }, { x: sx, y: 0, z: sz }), 1.0, true,
          undefined, undefined, this.player.collider);
        if (hit && this.time >= o.turnUntil) {
          o.turnUntil = this.time + 0.8;
          o.turnDir = Math.random() < 0.5 ? 1 : -1;
        } else if (!hit) {
          speed = o.state === 'chase' ? OFFICER_SPEED : 3.2;
          o.pos.x += sx * speed * dt;
          o.pos.z += sz * speed * dt;
        }
        o.heading = h;
      } else if (o.state === 'chase') {
        o.heading = Math.atan2(dx, dz);
        close = true;
        // pemain melawan/lari: pukulan belantan (kartun, tiada darah)
        if (!driving && pSpeed > 3 && this.hitCd <= 0) {
          this.player.hurt(7);
          this.sfx.punch();
          this.hitCd = 1.2;
          if (this.sayCd <= 0) { this.onSay?.('Polis: Jangan melawan!'); this.sayCd = 6; }
        }
      }
      o.pos.y = groundHeight(o.pos.x, o.pos.z);
      o.model.position.copy(o.pos);
      o.model.rotation.set(-o.tilt, o.heading, 0, 'YXZ');
      o.anim.update(dt, speed, 7.6, true);
    }
    // gari: pemain berhenti/perlahan berhampiran anggota
    if (close && ((driving && pSpeed < 1.5) || (!driving && pSpeed < 3))) this.arrest += dt * (driving ? 0.45 : 0.55);
    else if (close && !driving) this.arrest += dt * 0.1;
    else this.arrest = Math.max(0, this.arrest - dt * 0.3);
    if (this.arrest >= 1) {
      this.arrest = 0;
      this.sfx.cuffs();
      this.onBusted?.();
    }
  }

  // ---------------- Penglihatan ----------------
  private updateSeen(night: number): void {
    const pp = this.playerPos();
    const head = _a.set(pp.x, pp.y + 0.6, pp.z);
    let seen = false;
    const carRange = 55 * (1 - night * 0.3);
    for (const u of this.units) {
      if (seen) break;
      if (u.mode === 'spare' || !this.usable(u)) continue;
      const q = _b.copy(u.v.currPos); q.y += 1.4;
      const d = q.distanceTo(head);
      // pemain bergerak dekat sangat: pasti dikesan
      if (d < 14 || (d < carRange && this.lineOfSight(q, head))) seen = true;
    }
    for (const o of this.officers) {
      if (seen) break;
      if (o.state !== 'chase' && o.state !== 'back') continue;
      const q = _b.set(o.pos.x, o.pos.y + 1.6, o.pos.z);
      if (q.distanceTo(head) < 35 && this.lineOfSight(q, head)) seen = true;
    }
    if (!seen && this.heli.active && !this.heli.leaving) {
      const d = Math.hypot(this.heli.spot.x - pp.x, this.heli.spot.z - pp.z);
      if (d < 8.5) {
        // berlindung di bawah bumbung/kaki lima?
        const R = this.physics.R;
        const skip = this.colliderFilter();
        const cover = this.physics.world.castRay(new R.Ray({ x: pp.x, y: pp.y + 1.2, z: pp.z }, { x: 0, y: 1, z: 0 }), 40, true,
          undefined, undefined, undefined, undefined, (c) => c.handle !== this.player.collider.handle && !skip.has(c.handle));
        if (!cover && !this.blocker?.(head, _b.set(pp.x, pp.y + 20, pp.z))) seen = true;
      }
    }
    // dalam bom asap: tidak nampak
    if (seen && this.blocker?.(head, head)) seen = false;
    this.seen = seen;
  }

  // ---------------- Kemas kini ----------------
  update(dt: number, night: number): void {
    this.time += dt;
    this.sayCd -= dt;
    this.hitCd -= dt;
    const lvl = this.wanted.level;
    const pp = this.playerPos();

    // pemain mencuri kereta polis: keluarkan daripada senarai unit aktif
    for (const u of this.units) {
      if (u.v === this.vehicles.current && u.mode !== 'spare') {
        u.mode = 'spare';
        u.v.siren = false;
      }
    }

    this.seenTimer -= dt;
    if (this.seenTimer <= 0) {
      this.seenTimer = 0.2;
      if (this.wanted.active) this.updateSeen(night); else this.seen = false;
    }

    if (lvl > 0) {
      // semua peronda menyertai kejaran
      for (const u of this.units) if (u.mode === 'patrol' && this.usable(u)) this.startPursuit(u);
      const want = Math.min(this.cap, UNITS_BY_LEVEL[lvl]);
      this.spawnTimer -= dt;
      if (this.pursuitCount < want && this.spawnTimer <= 0) {
        this.spawnTimer = 2.5;
        this.spawnPursuit();
      }
      // unit jauh / tersekat lama: muncul semula lebih dekat (di luar pandangan)
      for (const u of this.units) {
        if (u.mode !== 'pursuit' || !this.usable(u)) continue;
        const d = u.v.currPos.distanceTo(pp);
        const broken = u.v.health <= 0 || u.v.flooded || u.v.up(_v).y < 0.3 || u.v.currPos.y < -3;
        if ((d > 160 || broken || u.stuck > 1.5 && d > 60) && !this.inView(u.v.currPos) && u.officers === 0) {
          const c = this.target(_a);
          const e = this.vehicles.placeOnRoad(u.v, c.x, c.z, 70, 140, (p) => !this.inView(p));
          if (e) { u.from = e.from; u.to = e.to; u.next = -1; u.v.health = 100; }
        }
        // turunkan anggota bila dekat pemain yang berjalan kaki / kereta pemain berhenti
        u.deployCd -= dt;
        const close = d < 16 && Math.abs(u.v.speed) < 3 && (this.vehicles.state !== 'driving' || this.playerSpeed() < 2);
        if (close && u.officers === 0 && u.deployCd <= 0 && this.seen) { this.deploy(u); u.deployCd = 6; }
      }
      // sekatan jalan
      if (lvl >= 3) {
        this.blockTimer -= dt;
        if (this.blockTimer <= 0) this.blockTimer = this.tryRoadblock() ? 35 : 2;
      }
      // helikopter
      if (lvl >= 5) this.heli.start(pp); else this.heli.leave();
    } else {
      this.heli.leave();
      this.arrest = Math.max(0, this.arrest - dt);
      // tamat kejaran: unit lebihan pulang, selebihnya meronda
      let patrols = this.units.filter((u) => u.mode === 'patrol').length;
      for (const u of this.units) {
        if (!this.usable(u) || (u.mode !== 'pursuit' && u.mode !== 'block')) continue;
        if (patrols < this.patrolTarget && u.mode === 'pursuit' && u.v.spec.id === 'polis') {
          this.vehicles.toPatrol(u.v);
          u.mode = 'patrol';
          patrols++;
        } else if (u.officers === 0 && (!this.inView(u.v.currPos) || u.v.currPos.distanceTo(pp) > 120)) this.toSpare(u);
        else { u.v.siren = false; this.vehicles.setExternal(u.v, () => HOLD); }
      }
    }
    // sekatan: bila pemain melepasi / tamat masa, jadi kejaran
    for (const u of this.units) {
      if (u.mode !== 'block') continue;
      const rel = (pp.x - u.v.currPos.x) * u.blockDir.x + (pp.z - u.v.currPos.z) * u.blockDir.y;
      if (rel > 12 || this.time > u.blockUntil || u.v.currPos.distanceTo(pp) > 240) {
        if (lvl > 0) { u.mode = 'pursuit'; u.next = -1; } else this.toSpare(u);
      }
    }
    this.updateOfficers(dt);
    this.heli.update(dt, pp, night);

    // bunyi siren polis terdekat & kipas helikopter
    let sd: number | null = null, pan = 0;
    const cam = this.camera.position;
    const right = _v2.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    for (const u of this.units) {
      if (!u.v.siren || u.mode === 'spare' || !this.usable(u)) continue;
      const d = u.v.currPos.distanceTo(cam);
      if (sd === null || d < sd) {
        sd = d;
        const dx = u.v.currPos.x - cam.x, dz = u.v.currPos.z - cam.z;
        pan = (dx * right.x + dz * right.z) / Math.max(1, Math.hypot(dx, dz));
      }
    }
    this.sfx.setPoliceSiren(sd, pan);
    this.sfx.setRotor(this.heli.active ? this.heli.pos.distanceTo(cam) : null);
  }

  /** Tamatkan semua kejaran serta-merta (ditangkap / ke klinik). */
  reset(): void {
    this.arrest = 0;
    this.seen = false;
    for (const o of this.officers) if (o.state !== 'off') this.releaseOfficer(o);
    let patrols = 0;
    for (const u of this.units) {
      if (!this.usable(u)) continue;
      if (u.mode === 'pursuit' || u.mode === 'block' || u.mode === 'patrol') {
        if (patrols < this.patrolTarget && u.v.spec.id === 'polis') {
          // pindah jauh dan sambung meronda
          const e = this.vehicles.placeOnRoad(u.v, this.player.renderPos.x, this.player.renderPos.z, 120, 300);
          if (e) { u.from = e.from; u.to = e.to; this.vehicles.toPatrol(u.v); u.mode = 'patrol'; patrols++; continue; }
        }
        this.toSpare(u);
      }
    }
    this.heli.leave();
  }

  /** Untuk peta mini */
  blips(): { x: number; z: number; kind: 'car' | 'officer' | 'heli' | 'block' }[] {
    const out: { x: number; z: number; kind: 'car' | 'officer' | 'heli' | 'block' }[] = [];
    for (const u of this.units) {
      if (u.mode === 'spare' || !this.usable(u)) continue;
      out.push({ x: u.v.currPos.x, z: u.v.currPos.z, kind: u.mode === 'block' ? 'block' : 'car' });
    }
    for (const o of this.officers) if (o.state !== 'off') out.push({ x: o.pos.x, z: o.pos.z, kind: 'officer' });
    if (this.heli.active) out.push({ x: this.heli.pos.x, z: this.heli.pos.z, kind: 'heli' });
    return out;
  }

  get officersOut(): number { return this.officers.filter((o) => o.state !== 'off').length; }
}
