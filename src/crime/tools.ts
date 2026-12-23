import * as THREE from 'three';
import { groundHeight } from '../world/layout';

/** Satu awan bom asap */
export interface Cloud { x: number; y: number; z: number; r: number; life: number }

export const SMOKE_MAX = 3;
export const SMOKE_REFILL = 75; // saat bagi setiap bom asap baharu
const SMOKE_LIFE = 14;
const SMOKE_R = 7;

/** Segmen garis a->b melalui sfera (pusat c, jejari r)? */
export function segmentHitsSphere(a: THREE.Vector3, b: THREE.Vector3, cx: number, cy: number, cz: number, r: number): boolean {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const L2 = dx * dx + dy * dy + dz * dz;
  let t = L2 > 1e-6 ? ((cx - a.x) * dx + (cy - a.y) * dy + (cz - a.z) * dz) / L2 : 0;
  t = Math.max(0, Math.min(1, t));
  const px = a.x + dx * t - cx, py = a.y + dy * t - cy, pz = a.z + dz * t - cz;
  return px * px + py * py + pz * pz < r * r;
}

/**
 * Bom asap: awan kelabu yang menghalang pandangan polis selama ~14 saat.
 * Partikel dilukis sebagai Points (1 draw call).
 */
export class SmokeBombs {
  readonly clouds: Cloud[] = [];
  count = SMOKE_MAX;
  private refill = 0;
  readonly points: THREE.Points;
  private pos: Float32Array;
  private seed: Float32Array;
  private readonly N = 160;

  constructor(scene: THREE.Scene) {
    this.pos = new Float32Array(this.N * 3).fill(-9999);
    this.seed = new Float32Array(this.N * 3);
    for (let i = 0; i < this.seed.length; i++) this.seed[i] = Math.random() * 2 - 1;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d')!;
    const grd = x.createRadialGradient(32, 32, 2, 32, 32, 30);
    grd.addColorStop(0, 'rgba(200,200,205,0.85)');
    grd.addColorStop(1, 'rgba(200,200,205,0)');
    x.fillStyle = grd;
    x.fillRect(0, 0, 64, 64);
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size: 4.2, map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, color: '#c9cbd0' }));
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  throw(x: number, z: number): boolean {
    if (this.count <= 0) return false;
    this.count--;
    if (this.clouds.length >= 2) this.clouds.shift();
    this.clouds.push({ x, y: groundHeight(x, z) + 1.5, z, r: 1, life: SMOKE_LIFE });
    return true;
  }

  update(dt: number): void {
    if (this.count < SMOKE_MAX) {
      this.refill += dt;
      if (this.refill >= SMOKE_REFILL) { this.refill = 0; this.count++; }
    } else this.refill = 0;
    for (let i = this.clouds.length - 1; i >= 0; i--) {
      const c = this.clouds[i];
      c.life -= dt;
      c.r = Math.min(SMOKE_R, c.r + dt * 6) * (c.life < 2 ? Math.max(0.2, c.life / 2) : 1);
      if (c.life <= 0) this.clouds.splice(i, 1);
    }
    // partikel dibahagi sama rata antara awan
    const per = this.clouds.length ? Math.floor(this.N / this.clouds.length) : 0;
    for (let i = 0; i < this.N; i++) {
      const ci = per ? Math.floor(i / per) : -1;
      const c = ci >= 0 && ci < this.clouds.length ? this.clouds[ci] : null;
      if (!c) { this.pos[i * 3 + 1] = -9999; continue; }
      const k = c.r * 0.85;
      this.pos[i * 3] = c.x + this.seed[i * 3] * k;
      this.pos[i * 3 + 1] = c.y - 1 + Math.abs(this.seed[i * 3 + 1]) * k * 0.6;
      this.pos[i * 3 + 2] = c.z + this.seed[i * 3 + 2] * k;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }

  /** Garis pandangan a->b dihalang asap, atau salah satu hujung berada dalam asap */
  blocks(a: THREE.Vector3, b: THREE.Vector3): boolean {
    for (const c of this.clouds) if (c.r > 2.5 && segmentHitsSphere(a, b, c.x, c.y, c.z, c.r)) return true;
    return false;
  }

  get refillProgress(): number { return this.count >= SMOKE_MAX ? 1 : this.refill / SMOKE_REFILL; }

  reset(): void { this.count = SMOKE_MAX; this.refill = 0; }
}
