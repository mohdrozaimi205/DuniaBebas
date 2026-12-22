import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { Physics } from '../core/physics';
import type { Input } from '../core/input';

export interface CamOptions {
  excludeCollider?: RAPIER.Collider;
  excludeBody?: RAPIER.RigidBody;
  sprinting?: boolean;
  /** jarak kamera (lalai 4.6 berjalan kaki) */
  distance?: number;
  /** tinggi pivot dari sasaran */
  height?: number;
  /** jika diberi: kamera perlahan-lahan kembali ke belakang kenderaan bila tetikus tak bergerak */
  followYaw?: number | null;
  /** kelajuan (m/s) untuk FOV & ikut-belakang */
  speed?: number;
}

/** Kamera orang ketiga dengan perlanggaran (tak tembus dinding). Juga kamera kejar kenderaan. */
export class ThirdPersonCamera {
  yaw = Math.PI; // pandang ke utara (bandar)
  pitch = 0.12;
  distance = 4.6;
  sensitivity = 0.0022;
  private currentDist = 4.6;
  private pivot = new THREE.Vector3();
  private smoothTarget = new THREE.Vector3();
  private hasTarget = false;
  private dir = new THREE.Vector3();
  private fov = 68;
  private idle = 0;
  private height = 0.75;

  constructor(readonly camera: THREE.PerspectiveCamera, private physics: Physics) {}

  update(dt: number, input: Input, target: THREE.Vector3, opts: CamOptions = {}): void {
    const moved = input.mouseDX !== 0 || input.mouseDY !== 0;
    this.yaw -= input.mouseDX * this.sensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch + input.mouseDY * this.sensitivity, -0.7, 1.25);
    if (input.down('KeyQ') && input.down('KeyE')) this.pitch = 0.12;
    this.idle = moved ? 0 : this.idle + dt;

    const speed = opts.speed ?? 0;
    if (opts.followYaw != null && this.idle > 1.2 && speed > 2) {
      let d = opts.followYaw - this.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * Math.min(1, dt * 2.2);
      this.pitch += (0.2 - this.pitch) * Math.min(1, dt * 1.5);
    }
    const wantDist = opts.distance ?? this.distance;
    const wantH = opts.height ?? 0.75;
    this.height += (wantH - this.height) * Math.min(1, dt * 5);

    // kenderaan: sasaran dilicinkan sedikit supaya kamera tak bergegar
    if (!this.hasTarget || opts.followYaw == null) this.smoothTarget.copy(target);
    else this.smoothTarget.lerp(target, Math.min(1, dt * 18));
    this.hasTarget = true;
    const tg = this.smoothTarget;

    const fx = Math.sin(this.yaw) * Math.cos(this.pitch);
    const fy = -Math.sin(this.pitch);
    const fz = Math.cos(this.yaw) * Math.cos(this.pitch);
    // pivot: atas bahu kanan sedikit (gaya sinematik); berpusat bila memandu
    const side = opts.followYaw != null ? 0 : 0.35;
    const rx = -Math.cos(this.yaw), rz = Math.sin(this.yaw);
    this.pivot.set(tg.x + rx * side, tg.y + this.height, tg.z + rz * side);
    this.dir.set(-fx, -fy, -fz).normalize();

    // raycast dari pivot ke belakang
    let maxDist = wantDist;
    const R = this.physics.R;
    const ray = new R.Ray({ x: this.pivot.x, y: this.pivot.y, z: this.pivot.z }, { x: this.dir.x, y: this.dir.y, z: this.dir.z });
    const hit = this.physics.world.castRay(ray, wantDist + 0.3, true, undefined, undefined, opts.excludeCollider, opts.excludeBody);
    if (hit) {
      const toi = (hit as unknown as { timeOfImpact?: number; toi?: number }).timeOfImpact ?? (hit as unknown as { toi: number }).toi;
      maxDist = Math.max(0.6, toi - 0.3);
    }
    // dekat serta-merta, jauh semula perlahan
    if (maxDist < this.currentDist) this.currentDist = maxDist;
    else this.currentDist += (maxDist - this.currentDist) * Math.min(1, dt * 4);

    this.camera.position.copy(this.pivot).addScaledVector(this.dir, this.currentDist);
    this.camera.lookAt(this.pivot.x + fx, this.pivot.y + fy, this.pivot.z + fz);

    const wantFov = opts.followYaw != null ? 66 + Math.min(14, speed * 0.3) : opts.sprinting ? 76 : 68;
    this.fov += (wantFov - this.fov) * Math.min(1, dt * 3);
    if (Math.abs(this.camera.fov - this.fov) > 0.01) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
