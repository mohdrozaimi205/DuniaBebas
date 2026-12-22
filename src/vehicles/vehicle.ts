import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { Physics } from '../core/physics';
import type { VehicleSpec } from './types';
import { BODY_BOTTOM, type VehicleGeo } from './models';
import { waterHeight } from '../world/water';

export interface Controls {
  throttle: number; // 0..1
  brake: number; // 0..1 (brek; bila hampir berhenti = gear undur)
  steer: number; // -1 (kanan) .. 1 (kiri)
  handbrake: boolean;
  /** AI: berhenti & tahan (brek penuh, tanpa gear undur) */
  hold?: boolean;
}
export const NO_CONTROLS: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: false };

export type Driver = 'none' | 'ai' | 'player';

const REST = 0.25;
const CONN_Y = BODY_BOTTOM + 0.2;
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Satu kenderaan: badan fizik + kawalan + data untuk dilukis. */
export class Vehicle {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  readonly controller: RAPIER.DynamicRayCastVehicleController | null = null;
  readonly color: THREE.Color;
  driver: Driver = 'none';
  /** kenderaan diletak - perlu pecah tingkap untuk curi */
  locked: boolean;
  health = 100;
  lightsOn = false;
  /** siren & lampu kecemasan (kenderaan perkhidmatan) */
  siren = false;
  alarmUntil = 0;
  speed = 0; // m/s, positif = ke hadapan
  steerAngle = 0;
  engineOn = false;
  airborne = false;
  inWater = false;
  readonly prevPos = new THREE.Vector3();
  readonly currPos = new THREE.Vector3();
  readonly prevQuat = new THREE.Quaternion();
  readonly currQuat = new THREE.Quaternion();
  readonly renderPos = new THREE.Vector3();
  readonly renderQuat = new THREE.Quaternion();
  readonly matrix = new THREE.Matrix4();
  private lastVel = new THREE.Vector3();
  private uprightTimer = 0;
  /** rawak 0..1 untuk variasi */
  readonly seed = Math.random();
  /** titik tambatan bot (bila tiada pemandu) */
  mooring: THREE.Vector3 | null = null;
  /** kereta masuk air dalam: enjin mati */
  flooded = false;
  index = -1;

  constructor(private physics: Physics, readonly spec: VehicleSpec, readonly geo: VehicleGeo, pos: THREE.Vector3, yaw: number, color: THREE.Color, locked = true) {
    const R = physics.R;
    this.color = color;
    this.locked = locked;
    _q.setFromAxisAngle(UP, yaw);
    const boat = spec.kind === 'boat';
    const moto = spec.kind === 'moto';
    const startY = boat ? pos.y : pos.y + spec.wheelRadius + REST * 0.6 - CONN_Y + 0.15;
    this.body = physics.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(pos.x, startY, pos.z)
        .setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w })
        .setLinearDamping(boat ? 0.35 : 0.04)
        .setAngularDamping(boat ? 1.6 : moto ? 2.5 : 0.8)
        .setCanSleep(true),
    );
    const L = spec.length, W = spec.width;
    let hx = L / 2, hy: number, hz = W / 2, cy: number;
    if (boat) { hy = 0.48; cy = 0.02; }
    else if (moto) { hx = L / 2 - 0.05; hy = 0.38; hz = 0.22; cy = 0.45; }
    else {
      const top = spec.body === 'van' ? 1.9 : spec.body === 'suv' || spec.body === 'pickup' ? 1.6 : 1.3;
      hy = (top - BODY_BOTTOM) / 2 * 0.92; cy = BODY_BOTTOM + hy; hx *= 0.97; hz *= 0.94;
    }
    const m = spec.mass;
    const inertia = {
      x: (m / 12) * (4 * hy * hy + 4 * hz * hz) * (moto ? 1.5 : 1),
      y: (m / 12) * (4 * hx * hx + 4 * hz * hz),
      z: (m / 12) * (4 * hx * hx + 4 * hy * hy),
    };
    const com = { x: 0, y: boat ? -0.25 : moto ? 0.02 : BODY_BOTTOM + 0.15, z: 0 };
    this.collider = physics.world.createCollider(
      R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(0, cy, 0)
        .setMassProperties(m, com, inertia, { w: 1, x: 0, y: 0, z: 0 })
        .setFriction(boat ? 0.3 : 0.6).setRestitution(0.1),
      this.body,
    );

    if (!boat) {
      const c = physics.world.createVehicleController(this.body);
      const xf = spec.wheelbase / 2, tz = spec.track / 2;
      const pts = [[xf, -tz], [xf, tz], [-xf, -tz], [-xf, tz]];
      pts.forEach(([x, z], i) => {
        // paksi gandar +z: arah hadapan roda = atas x gandar = +x
        c.addWheel({ x, y: CONN_Y, z }, { x: 0, y: -1, z: 0 }, { x: 0, y: 0, z: 1 }, REST, spec.wheelRadius);
        c.setWheelSuspensionStiffness(i, moto ? 40 : 30);
        c.setWheelSuspensionCompression(i, 3.2);
        c.setWheelSuspensionRelaxation(i, 4.2);
        c.setWheelMaxSuspensionTravel(i, 0.22);
        c.setWheelMaxSuspensionForce(i, m * 45);
        c.setWheelFrictionSlip(i, moto ? 2.6 : 2.2);
        c.setWheelSideFrictionStiffness(i, 1.0);
      });
      this.controller = c;
    }
    this.syncFromBody();
    this.prevPos.copy(this.currPos);
    this.prevQuat.copy(this.currQuat);
    this.renderPos.copy(this.currPos);
    this.renderQuat.copy(this.currQuat);
  }

  get kind() { return this.spec.kind; }

  /** Arah hadapan dunia (dari kedudukan fizik semasa) */
  forward(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(1, 0, 0).applyQuaternion(this.currQuat);
  }
  up(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(0, 1, 0).applyQuaternion(this.currQuat);
  }
  /** Sudut yaw kamera (atan2(fx, fz)) */
  cameraYaw(): number {
    const f = this.forward(_v);
    return Math.atan2(f.x, f.z);
  }

  /** Kenakan kawalan (pemain atau AI). Dipanggil setiap langkah fizik. */
  applyControls(c: Controls, dt: number): void {
    const s = this.spec;
    const dead = this.health <= 0 || this.flooded;
    this.engineOn = this.driver !== 'none' && !dead;
    if (c.throttle > 0 || c.brake > 0 || Math.abs(c.steer) > 0) this.body.wakeUp();
    if (this.kind === 'boat') return this.boatControls(c, dt, dead);
    const ctrl = this.controller!;
    const v = this.speed;
    let engine = 0, brake = 0;
    if (c.hold) {
      brake = s.brake;
    } else if (!dead) {
      if (c.throttle > 0 && v < s.maxSpeed) engine = c.throttle * s.engine;
      if (c.brake > 0) {
        if (v > 0.8) brake = c.brake * s.brake;
        else if (v > -9) engine = -c.brake * s.engine * 0.6;
      }
    }
    if (this.driver === 'none') brake = Math.max(brake, s.brake * 0.4);
    else if (engine === 0 && brake === 0) brake = s.brake * 0.06; // brek enjin ringan
    const maxSteer = s.steer / (1 + Math.abs(v) / 18);
    const target = c.steer * maxSteer;
    this.steerAngle += (target - this.steerAngle) * Math.min(1, dt * 8);
    const rearSlip = c.handbrake ? 0.9 : this.kind === 'moto' ? 2.6 : 2.2;
    for (let i = 0; i < 4; i++) {
      const front = i < 2;
      ctrl.setWheelSteering(i, front ? this.steerAngle : 0);
      const drive = this.kind === 'moto' ? !front : !front;
      ctrl.setWheelEngineForce(i, drive ? engine : 0);
      ctrl.setWheelBrake(i, brake + (c.handbrake && !front ? s.brake * 1.5 : 0));
      if (!front) ctrl.setWheelFrictionSlip(i, rearSlip);
    }
  }

  private boatControls(c: Controls, dt: number, dead: boolean): void {
    if (!this.inWater || dead) return;
    const s = this.spec;
    const f = this.forward(_v);
    f.y = 0;
    f.normalize();
    let thrust = 0;
    if (c.throttle > 0 && this.speed < s.maxSpeed) thrust = c.throttle * s.engine;
    if (c.brake > 0) thrust = this.speed > 1 ? -c.brake * s.engine * 0.8 : -c.brake * s.engine * 0.4;
    const stern = this.localToWorld(-s.length / 2 + 0.3, -0.3, 0, _v2);
    this.body.applyImpulseAtPoint({ x: f.x * thrust * dt, y: 0, z: f.z * thrust * dt }, stern, true);
    // stereng: tork pada paksi Y (lebih berkesan bila bergerak)
    // tork ikut momen inersia yaw (≈ m(L²+W²)/12) supaya pusingan ~1-2 rad/s²
    const iy = (s.mass * (s.length * s.length + s.width * s.width)) / 12;
    const steerK = iy * 1.3 * s.steer * (0.35 + Math.min(1, Math.abs(this.speed) / 8));
    const dir = this.speed >= -0.5 ? 1 : -1;
    this.body.applyTorqueImpulse({ x: 0, y: c.steer * steerK * dir * dt, z: 0 }, true);
    this.steerAngle = c.steer * 0.5;
  }

  localToWorld(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    return out.set(x, y, z).applyQuaternion(this.currQuat).add(this.currPos);
  }

  /** Sebelum physics.step(): suspensi, apungan, kestabilan. */
  fixedUpdate(dt: number, time: number): void {
    const lv = this.body.linvel();
    this.lastVel.set(lv.x, lv.y, lv.z);
    if (this.body.isSleeping()) return;
    if (this.kind === 'boat') {
      this.buoyancy(dt, time);
    } else {
      this.controller!.updateVehicle(dt);
      let contact = 0;
      for (let i = 0; i < 4; i++) if (this.controller!.wheelIsInContact(i)) contact++;
      this.airborne = contact === 0;
      this.speed = this.controller!.currentVehicleSpeed();
      this.stabilize(dt, contact);
      // air: kereta tenggelam perlahan, rintangan tinggi, enjin mati bila dalam
      const wy = waterHeight(this.currPos.x, this.currPos.z, time);
      const depth = wy - this.currPos.y;
      if (this.currPos.z > 140 && depth > 0) {
        if (depth > 0.5) this.flooded = true;
        const k = this.spec.mass * Math.min(1, depth) * 1.5 * dt;
        this.body.applyImpulse({ x: -lv.x * k, y: -lv.y * k * 0.5, z: -lv.z * k }, true);
      }
    }
  }

  /** Bantuan supaya kenderaan tak mudah terbalik (gaya arked) + motosikal kekal tegak. */
  private stabilize(dt: number, contact: number): void {
    const up = this.up(_v);
    const f = this.forward(_v2);
    const av = this.body.angvel();
    // tork pembetul guling: up x UP memberi paksi untuk kembali tegak
    const axis = new THREE.Vector3().crossVectors(up, UP);
    // komponen guling (sekitar paksi hadapan)
    const rollAxisComp = axis.dot(f);
    const angRoll = av.x * f.x + av.y * f.y + av.z * f.z;
    if (this.kind === 'moto') {
      // motosikal: kawal terus halaju guling (stabil tanpa ayunan) supaya sentiasa tegak
      const want = rollAxisComp * 9;
      const dw = want - angRoll;
      // junam (wheelie / terjungkit): biar ikut cerun kecil, betulkan bila melampau
      const s = new THREE.Vector3().crossVectors(f, UP).normalize();
      const pitchComp = axis.dot(s);
      const angPitch = av.x * s.x + av.y * s.y + av.z * s.z;
      const wantP = Math.abs(f.y) > 0.12 ? pitchComp * 6 : angPitch * 0.8;
      const dp = wantP - angPitch;
      this.body.setAngvel({
        x: av.x + f.x * dw + s.x * dp,
        y: av.y + f.y * dw + s.y * dp,
        z: av.z + f.z * dw + s.z * dp,
      }, true);
      this.uprightTimer = 0;
      return;
    }
    const k = contact > 0 ? 4 : 1.5;
    const d = 1;
    const m = this.spec.mass;
    const tx = f.x * (rollAxisComp * k - angRoll * d) * m * dt;
    const ty = f.y * (rollAxisComp * k - angRoll * d) * m * dt;
    const tz = f.z * (rollAxisComp * k - angRoll * d) * m * dt;
    this.body.applyTorqueImpulse({ x: tx, y: ty, z: tz }, true);
    // terbalik terlalu lama: tegakkan semula secara automatik
    if (up.y < 0.35 && Math.abs(this.speed) < 2) {
      this.uprightTimer += dt;
      if (this.uprightTimer > 2.5) this.resetUpright();
    } else this.uprightTimer = 0;
  }

  resetUpright(): void {
    const yaw = Math.atan2(-this.forward(_v).z, this.forward(_v).x);
    _q.setFromAxisAngle(UP, yaw);
    const t = this.body.translation();
    this.body.setTranslation({ x: t.x, y: t.y + 1.2, z: t.z }, true);
    this.body.setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.uprightTimer = 0;
  }

  private buoyancy(dt: number, time: number): void {
    const s = this.spec;
    const m = s.mass;
    const pts: [number, number][] = [[s.length * 0.38, s.width * 0.32], [s.length * 0.38, -s.width * 0.32], [-s.length * 0.4, s.width * 0.36], [-s.length * 0.4, -s.width * 0.36]];
    const lv = this.body.linvel();
    const av = this.body.angvel();
    const t = this.body.translation();
    let submerged = 0;
    for (const [lx, lz] of pts) {
      const p = this.localToWorld(lx, -0.35, lz, _v);
      const wy = waterHeight(p.x, p.z, time);
      const depth = wy - p.y;
      if (depth <= 0) continue;
      submerged++;
      // halaju titik = v + w x r
      const rx = p.x - t.x, rz = p.z - t.z;
      const pvy = lv.y + (av.z * rx - av.x * rz);
      const lift = Math.min(depth, 0.9) * m * 9.81 * 1.05 - pvy * m * 0.9;
      this.body.applyImpulseAtPoint({ x: 0, y: lift * dt, z: 0 }, { x: p.x, y: p.y, z: p.z }, true);
    }
    // tertambat: bot tanpa pemandu kekal dekat jeti
    if (this.driver === 'none' && this.mooring) {
      const k = m * 0.6 * dt;
      this.body.applyImpulse({ x: (this.mooring.x - t.x) * k - lv.x * m * dt, y: 0, z: (this.mooring.z - t.z) * k - lv.z * m * dt }, true);
    }
    this.inWater = submerged > 0;
    const f = this.forward(_v2);
    f.y = 0;
    f.normalize();
    this.speed = lv.x * f.x + lv.z * f.z;
    if (this.inWater) {
      // rintangan sisi (lunas) kuat, rintangan hadapan lemah
      const side = new THREE.Vector3(-f.z, 0, f.x);
      const vs = lv.x * side.x + lv.z * side.z;
      const k = m * 2.5 * dt;
      this.body.applyImpulse({ x: -side.x * vs * k, y: 0, z: -side.z * vs * k }, true);
      this.body.applyImpulse({ x: -f.x * this.speed * m * 0.08 * dt, y: 0, z: -f.z * this.speed * m * 0.08 * dt }, true);
    }
    this.airborne = !this.inWater;
  }

  /** Selepas physics.step(): simpan kedudukan & kira kerosakan hentaman. */
  postPhysics(): number {
    this.prevPos.copy(this.currPos);
    this.prevQuat.copy(this.currQuat);
    this.syncFromBody();
    const lv = this.body.linvel();
    const dv = Math.hypot(lv.x - this.lastVel.x, (lv.y - this.lastVel.y) * 0.5, lv.z - this.lastVel.z);
    let dmg = 0;
    if (dv > 5.5 && this.kind !== 'boat') {
      dmg = (dv - 5.5) * 7;
      this.health = Math.max(0, this.health - dmg);
    }
    if (this.currPos.y < -40) this.resetUpright();
    return dmg;
  }

  private syncFromBody(): void {
    const t = this.body.translation();
    const r = this.body.rotation();
    this.currPos.set(t.x, t.y, t.z);
    this.currQuat.set(r.x, r.y, r.z, r.w);
  }

  render(alpha: number): void {
    this.renderPos.lerpVectors(this.prevPos, this.currPos, alpha);
    this.renderQuat.slerpQuaternions(this.prevQuat, this.currQuat, alpha);
    this.matrix.compose(this.renderPos, this.renderQuat, _s1);
  }

  /** Letak semula kenderaan (cth trafik yang tersangkut). */
  place(pos: THREE.Vector3, yaw: number): void {
    _q.setFromAxisAngle(UP, yaw);
    const y = pos.y + this.spec.wheelRadius + REST * 0.6 - CONN_Y + 0.15;
    this.body.setTranslation({ x: pos.x, y, z: pos.z }, true);
    this.body.setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.syncFromBody();
    this.prevPos.copy(this.currPos);
    this.prevQuat.copy(this.currQuat);
    this.health = 100;
  }

  /** Kedudukan dunia pintu pemandu (tempat pemain berdiri) */
  doorWorld(out = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(this.geo.door).applyQuaternion(this.currQuat).add(this.currPos);
  }
  seatWorld(out = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(this.geo.seat).applyQuaternion(this.renderQuat).add(this.renderPos);
  }

  dispose(): void {
    if (this.controller) this.physics.world.removeVehicleController(this.controller);
    this.physics.world.removeRigidBody(this.body);
  }
}

const _s1 = new THREE.Vector3(1, 1, 1);
