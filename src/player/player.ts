import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { Physics } from '../core/physics';
import type { Input } from '../core/input';
import { buildHumanoid, HumanAnimator, DEFAULT_LOOK, HIP_Y, type Look } from '../characters/humanoid';
import { WADE_LIMIT_Z, BEACH } from '../world/layout';
import { SEA_LEVEL } from '../world/water';

const HALF_H = 0.55;
const RADIUS = 0.35;
export const CENTER_Y = HALF_H + RADIUS; // 0.9: pusat kapsul dari tapak kaki
const _up = new THREE.Vector3();
/** model manusia menghadap +z; kenderaan menghadap +x */
const SEAT_TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);

export const SPEED = { walk: 1.8, jog: 4.4, sprint: 7.6 };
const GRAVITY = -22;
const JUMP_V = 6.4;

/** Watak pemain: kapsul fizik (Rapier character controller) + watak manusia licin beranimasi. */
export class Player {
  readonly model = new THREE.Group();
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  private controller: RAPIER.KinematicCharacterController;
  private prev = new THREE.Vector3();
  private curr = new THREE.Vector3();
  readonly renderPos = new THREE.Vector3();
  private velH = new THREE.Vector2();
  private velY = 0;
  grounded = true;
  facing = Math.PI;
  speed = 0;
  sprinting = false;
  health = 100;
  stamina = 100;
  money = 250;
  private exhausted = false;
  seated = false;
  private animator: HumanAnimator;
  private blob: THREE.Mesh;

  constructor(physics: Physics, spawn: THREE.Vector3, look: Look = DEFAULT_LOOK) {
    const R = physics.R;
    const pos = { x: spawn.x, y: spawn.y + CENTER_Y, z: spawn.z };
    this.body = physics.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, pos.y, pos.z));
    this.collider = physics.world.createCollider(R.ColliderDesc.capsule(HALF_H, RADIUS), this.body);
    this.controller = physics.world.createCharacterController(0.02);
    this.controller.enableAutostep(0.4, 0.25, true);
    this.controller.enableSnapToGround(0.45);
    this.controller.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    this.controller.setMinSlopeSlideAngle((35 * Math.PI) / 180);
    this.controller.setApplyImpulsesToDynamicBodies(true);
    this.curr.set(pos.x, pos.y, pos.z);
    this.prev.copy(this.curr);
    this.renderPos.copy(this.curr);

    const human = buildHumanoid(look);
    this.model.add(human.mesh);
    this.animator = new HumanAnimator(human.rig);
    const blobTex = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d')!;
      const grd = g.createRadialGradient(32, 32, 2, 32, 32, 30);
      grd.addColorStop(0, 'rgba(0,0,0,0.55)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, 64, 64);
      return new THREE.CanvasTexture(c);
    })();
    this.blob = new THREE.Mesh(
      new THREE.PlaneGeometry(1.2, 1.2).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }),
    );
    this.blob.renderOrder = 1;
  }

  /** Bayang bulat murah bila bayang sebenar dimatikan (preset Rendah). */
  setBlobShadow(on: boolean, scene: THREE.Scene): void {
    if (on) scene.add(this.blob);
    else scene.remove(this.blob);
  }

  /** Dipanggil pada kadar tetap 60Hz. camYaw = arah kamera. */
  fixedUpdate(dt: number, input: Input | null, camYaw: number): void {
    this.prev.copy(this.curr);
    let ix = 0, iz = 0;
    let wantSprint = false, walk = false, jump = false;
    if (input) {
      if (input.down('KeyW') || input.down('ArrowUp')) iz += 1;
      if (input.down('KeyS') || input.down('ArrowDown')) iz -= 1;
      if (input.down('KeyD') || input.down('ArrowRight')) ix += 1;
      if (input.down('KeyA') || input.down('ArrowLeft')) ix -= 1;
      wantSprint = input.down('ShiftLeft') || input.down('ShiftRight');
      walk = input.down('ControlLeft') || input.down('AltLeft');
      jump = input.down('Space');
    }
    const moving = ix !== 0 || iz !== 0;
    // stamina
    if (this.stamina <= 0) this.exhausted = true;
    if (this.exhausted && this.stamina > 25) this.exhausted = false;
    this.sprinting = moving && wantSprint && !this.exhausted && !walk;
    this.stamina = THREE.MathUtils.clamp(this.stamina + (this.sprinting ? -18 : 12) * dt, 0, 100);

    const target = new THREE.Vector2();
    if (moving) {
      const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
      const rx = -fz, rz = fx;
      let dx = fx * iz + rx * ix, dz = fz * iz + rz * ix;
      const len = Math.hypot(dx, dz);
      dx /= len;
      dz /= len;
      const sp = walk ? SPEED.walk : this.sprinting ? SPEED.sprint : SPEED.jog;
      target.set(dx * sp, dz * sp);
      const want = Math.atan2(dx, dz);
      let diff = want - this.facing;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.facing += diff * Math.min(1, dt * 12);
    }
    const accel = this.grounded ? 14 : 3;
    this.velH.lerp(target, Math.min(1, accel * dt));

    if (this.grounded) {
      this.velY = jump ? JUMP_V : -1;
    } else {
      this.velY = Math.max(this.velY + GRAVITY * dt, -40);
    }

    const desired = { x: this.velH.x * dt, y: this.velY * dt, z: this.velH.y * dt };
    // belum boleh berenang: berhenti di gigi air dalam (kecuali di atas jeti)
    const pt = this.body.translation();
    if (pt.y - CENTER_Y < 0.2 && pt.z + desired.z > WADE_LIMIT_Z && desired.z > 0) {
      desired.z = 0;
      this.velH.y = 0;
    }
    this.controller.computeColliderMovement(this.collider, desired);
    const m = this.controller.computedMovement();
    const t = this.body.translation();
    this.body.setNextKinematicTranslation({ x: t.x + m.x, y: t.y + m.y, z: t.z + m.z });
    const wasGrounded = this.grounded;
    this.grounded = this.controller.computedGrounded();
    if (!wasGrounded && this.grounded) this.velY = -1;
    // terhantuk siling
    if (this.velY > 0 && m.y < desired.y * 0.5) this.velY = 0;
    this.speed = Math.hypot(m.x, m.z) / dt;
  }

  /** Selepas physics.step(): baca kedudukan baru. */
  postPhysics(): void {
    const t = this.body.translation();
    this.curr.set(t.x, t.y, t.z);
    // jatuh keluar dunia - pulang ke tempat selamat
    if (t.y < -30) this.teleport(new THREE.Vector3(-40, 1, 112));
    // tenggelam (cth keluar dari kereta dalam laut): bawa ke pantai
    else if (t.y - CENTER_Y < SEA_LEVEL - 0.9 && t.z > BEACH.z0) {
      this.teleport(new THREE.Vector3(THREE.MathUtils.clamp(t.x, -190, 190), 0.1, 138));
      this.onRescued?.();
    }
  }

  onRescued: (() => void) | null = null;

  /** Masuk/keluar kenderaan: matikan pelanggar kapsul semasa duduk. */
  setSeated(on: boolean): void {
    this.seated = on;
    this.collider.setEnabled(!on);
    this.velH.set(0, 0);
    this.velY = 0;
    this.speed = 0;
    if (!on) this.model.quaternion.identity();
  }

  /** Letak model di tempat duduk kenderaan (hips pada seat). Kereta: model disorok (cermin gelap). */
  renderSeated(dt: number, seat: THREE.Vector3, quat: THREE.Quaternion, pose: 'sit' | 'ride', visible: boolean): void {
    this.model.visible = visible;
    this.model.quaternion.copy(quat).multiply(SEAT_TURN);
    _up.set(0, 1, 0).applyQuaternion(quat);
    this.model.position.copy(seat).addScaledVector(_up, -HIP_Y);
    this.renderPos.copy(seat);
    this.blob.visible = false;
    this.animator.pose(dt, pose);
  }

  /** Pose berdiri khas (cth pecah tingkap) di kedudukan semasa. */
  renderPose(dt: number, pose: 'smash', facing: number): void {
    this.facing = facing;
    this.render(1, 0);
    this.animator.pose(dt, pose);
  }

  /** Bergerak (tanpa fizik) ke pintu kenderaan semasa animasi masuk. */
  slideTo(feet: THREE.Vector3, k: number, facing: number): void {
    const t = this.body.translation();
    const x = t.x + (feet.x - t.x) * k, z = t.z + (feet.z - t.z) * k;
    const y = t.y + (feet.y + CENTER_Y - t.y) * k;
    this.body.setTranslation({ x, y, z }, true);
    this.prev.copy(this.curr);
    this.curr.set(x, y, z);
    let d = facing - this.facing;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.facing += d * Math.min(1, k * 2);
  }

  get feetY(): number {
    return this.curr.y - CENTER_Y;
  }

  teleport(p: THREE.Vector3): void {
    this.body.setTranslation({ x: p.x, y: p.y + CENTER_Y, z: p.z }, true);
    this.curr.set(p.x, p.y + CENTER_Y, p.z);
    this.prev.copy(this.curr);
    this.velY = 0;
    this.velH.set(0, 0);
  }

  /** Interpolasi antara 2 langkah fizik untuk gerakan licin di skrin 120Hz+. */
  render(alpha: number, dt: number): void {
    this.model.visible = true;
    this.blob.visible = true;
    this.renderPos.lerpVectors(this.prev, this.curr, alpha);
    this.model.position.set(this.renderPos.x, this.renderPos.y - CENTER_Y, this.renderPos.z);
    this.model.quaternion.setFromAxisAngle(_up.set(0, 1, 0), this.facing);
    this.blob.position.set(this.renderPos.x, this.renderPos.y - CENTER_Y + 0.02, this.renderPos.z);
    this.animator.update(dt, this.speed, SPEED.sprint, this.grounded);
  }

}
