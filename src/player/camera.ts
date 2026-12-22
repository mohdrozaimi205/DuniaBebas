import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { Physics } from '../core/physics';
import type { Input } from '../core/input';

/** Kamera orang ketiga dengan perlanggaran (tak tembus dinding). */
export class ThirdPersonCamera {
  yaw = Math.PI; // pandang ke utara (bandar)
  pitch = 0.12;
  distance = 4.6;
  sensitivity = 0.0022;
  private currentDist = 4.6;
  private pivot = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private fov = 68;

  constructor(readonly camera: THREE.PerspectiveCamera, private physics: Physics) {}

  update(dt: number, input: Input, target: THREE.Vector3, exclude: RAPIER.Collider, sprinting: boolean): void {
    this.yaw -= input.mouseDX * this.sensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch + input.mouseDY * this.sensitivity, -0.7, 1.25);
    if (input.down('KeyQ') && input.down('KeyE')) this.pitch = 0.12;

    const fx = Math.sin(this.yaw) * Math.cos(this.pitch);
    const fy = -Math.sin(this.pitch);
    const fz = Math.cos(this.yaw) * Math.cos(this.pitch);
    // pivot: atas bahu kanan sedikit (gaya sinematik)
    const rx = -Math.cos(this.yaw), rz = Math.sin(this.yaw);
    this.pivot.set(target.x + rx * 0.35, target.y + 0.75, target.z + rz * 0.35);
    this.dir.set(-fx, -fy, -fz).normalize();

    // raycast dari pivot ke belakang
    let maxDist = this.distance;
    const R = this.physics.R;
    const ray = new R.Ray({ x: this.pivot.x, y: this.pivot.y, z: this.pivot.z }, { x: this.dir.x, y: this.dir.y, z: this.dir.z });
    const hit = this.physics.world.castRay(ray, this.distance + 0.3, true, undefined, undefined, exclude);
    if (hit) {
      const toi = (hit as unknown as { timeOfImpact?: number; toi?: number }).timeOfImpact ?? (hit as unknown as { toi: number }).toi;
      maxDist = Math.max(0.6, toi - 0.3);
    }
    // dekat serta-merta, jauh semula perlahan
    if (maxDist < this.currentDist) this.currentDist = maxDist;
    else this.currentDist += (maxDist - this.currentDist) * Math.min(1, dt * 4);

    this.camera.position.copy(this.pivot).addScaledVector(this.dir, this.currentDist);
    this.camera.lookAt(this.pivot.x + fx, this.pivot.y + fy, this.pivot.z + fz);

    const wantFov = sprinting ? 76 : 68;
    this.fov += (wantFov - this.fov) * Math.min(1, dt * 3);
    if (Math.abs(this.camera.fov - this.fov) > 0.01) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
