import * as THREE from 'three';
import type { StreetLamp } from './city';

/**
 * Cahaya sebenar (PointLight) hanya untuk beberapa lampu jalan terdekat dengan kamera.
 * Lampu lain guna bulatan cahaya palsu (murah). Bilangan ikut preset (Rendah = 0).
 * Bilangan lampu tetap sepanjang permainan supaya shader tak perlu dikompil semula.
 */
export class LampLights {
  private lights: THREE.PointLight[] = [];
  private timer = 0;
  private order: number[] = [];

  constructor(scene: THREE.Scene, private lamps: StreetLamp[], count: number) {
    for (let i = 0; i < count; i++) {
      const l = new THREE.PointLight(0xffc98a, 0, 26, 2);
      l.castShadow = false;
      scene.add(l);
      this.lights.push(l);
    }
    this.order = lamps.map((_, i) => i);
  }

  get count(): number { return this.lights.length; }

  update(dt: number, cam: THREE.Vector3, night: number): void {
    if (!this.lights.length) return;
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 0.4;
      const d = (i: number) => {
        const l = this.lamps[i];
        return (l.hx - cam.x) ** 2 + (l.hz - cam.z) ** 2;
      };
      this.order.sort((a, b) => d(a) - d(b));
      this.lights.forEach((light, k) => {
        const l = this.lamps[this.order[k]];
        light.position.set(l.hx, l.hy - 0.3, l.hz);
      });
    }
    const on = THREE.MathUtils.clamp((night - 0.35) / 0.4, 0, 1);
    // jangan sorok (visible=false): bilangan lampu berubah = semua shader dikompil semula
    for (const l of this.lights) l.intensity = on * 60;
  }
}
