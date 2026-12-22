import * as THREE from 'three';
import { ROADS_X, ROADS_Z, COAST_ROAD_Z, ROAD_W, COAST_ROAD_W } from '../world/layout';
import type { Rng } from '../core/rng';
import type { Controls, Vehicle } from './vehicle';

/**
 * Graf jalan: nod di setiap simpang, sisi antara simpang bersebelahan.
 * Malaysia memandu di sebelah KIRI, jadi lorong berada di kiri garis tengah ikut arah perjalanan.
 */
export interface RoadNode { x: number; z: number; nb: number[] }

export function buildRoadGraph(): RoadNode[] {
  const zs = [...ROADS_Z, COAST_ROAD_Z];
  const nodes: RoadNode[] = [];
  const id = (ix: number, iz: number) => iz * ROADS_X.length + ix;
  zs.forEach((z, iz) => ROADS_X.forEach((x, ix) => nodes.push({ x, z, nb: [] })));
  zs.forEach((_, iz) => ROADS_X.forEach((_, ix) => {
    const n = nodes[id(ix, iz)];
    if (ix > 0) n.nb.push(id(ix - 1, iz));
    if (ix < ROADS_X.length - 1) n.nb.push(id(ix + 1, iz));
    if (iz > 0) n.nb.push(id(ix, iz - 1));
    if (iz < zs.length - 1) n.nb.push(id(ix, iz + 1));
  }));
  return nodes;
}

/** Jarak lorong dari garis tengah jalan */
export function laneOffset(a: RoadNode, b: RoadNode): number {
  return a.z === COAST_ROAD_Z && b.z === COAST_ROAD_Z ? COAST_ROAD_W / 4 : ROAD_W / 4;
}

/** Vektor kiri bagi arah (dx,dz): untuk pemanduan sebelah kiri */
export function leftOf(dx: number, dz: number): [number, number] {
  return [dz, -dx];
}

/** Titik di lorong kiri bagi sisi a->b pada jarak t dari a */
export function lanePoint(a: RoadNode, b: RoadNode, t: number, out = new THREE.Vector3()): THREE.Vector3 {
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
  const [lx, lz] = leftOf(dx, dz);
  const off = laneOffset(a, b);
  return out.set(a.x + dx * t + lx * off, 0, a.z + dz * t + lz * off);
}

export type RayFn = (origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number, self: Vehicle) => number | null;

const INTERSECTION = 11;
const _t = new THREE.Vector3();
const _f = new THREE.Vector3();

/** Pemandu AI: ikut lorong, belok rawak di simpang, perlahan & brek jika ada halangan. */
export class TrafficDriver {
  next = -1;
  cruise: number;
  blockedFor = 0;
  ignoreUntil = 0;
  stuckFor = 0;
  reverseUntil = 0;
  reversals = 0;
  wantsHorn = false;

  constructor(public from: number, public to: number, private rng: Rng) {
    this.cruise = rng.range(9, 13);
  }

  drive(v: Vehicle, nodes: RoadNode[], dt: number, time: number, ray: RayFn): Controls {
    const A = nodes[this.from], B = nodes[this.to];
    const len = Math.hypot(B.x - A.x, B.z - A.z);
    const dx = (B.x - A.x) / len, dz = (B.z - A.z) / len;
    const P = v.currPos;
    const t = (P.x - A.x) * dx + (P.z - A.z) * dz;
    const speed = Math.max(0, v.speed);
    const look = 6 + speed * 0.55;

    if (this.next < 0 && len - t < 30) {
      const opts = B.nb.filter((n) => n !== this.from);
      this.next = opts.length ? this.rng.pick(opts) : this.from;
    }
    let desired = this.cruise;
    let target: THREE.Vector3;
    let turning = false;
    // perlahan lebih awal sebelum membelok
    if (this.next >= 0) {
      const N = nodes[this.next];
      const nl = Math.hypot(N.x - B.x, N.z - B.z);
      const willTurn = Math.abs(((N.x - B.x) / nl) * dx + ((N.z - B.z) / nl) * dz) < 0.5;
      if (willTurn) desired = Math.min(desired, 5 + Math.max(0, len - t - INTERSECTION) * 0.3);
    }
    if (t + look < len - INTERSECTION || this.next < 0) {
      target = lanePoint(A, B, Math.min(t + look, len), _t);
    } else {
      const N = nodes[this.next];
      const nl = Math.hypot(N.x - B.x, N.z - B.z);
      const ndx = (N.x - B.x) / nl, ndz = (N.z - B.z) / nl;
      turning = Math.abs(ndx * dx + ndz * dz) < 0.5;
      const excess = t + look - (len - INTERSECTION);
      target = lanePoint(B, N, Math.max(3, excess - 2), _t);
      if (turning) desired = Math.min(desired, 5);
      // sudah melepasi simpang ke arah baharu
      const along = (P.x - B.x) * ndx + (P.z - B.z) * ndz;
      if (along > 4 || (!turning && t > len + 3)) {
        this.from = this.to;
        this.to = this.next;
        this.next = -1;
      }
    }

    // halangan di hadapan (kenderaan lain / pemain). Bangunan diabaikan oleh penapis.
    const f = v.forward(_f);
    f.y = 0;
    f.normalize();
    const origin = new THREE.Vector3(P.x + f.x * (v.spec.length / 2 + 0.3), P.y + 0.8, P.z + f.z * (v.spec.length / 2 + 0.3));
    const maxD = 5 + speed * 1.4;
    const hit = time < this.ignoreUntil ? null : ray(origin, f, maxD, v);
    if (hit !== null) {
      desired = Math.min(desired, Math.max(0, (hit - 3) * 0.9));
    }
    if (desired < 0.5 && hit !== null) {
      this.blockedFor += dt;
      if (this.blockedFor > 5) {
        this.ignoreUntil = time + 2.5;
        this.blockedFor = 0;
        this.wantsHorn = true;
      }
    } else this.blockedFor = 0;

    // stereng ke arah sasaran
    const tx = target.x - P.x, tz = target.z - P.z;
    const cross = f.x * tz - f.z * tx; // + = sasaran di sebelah kanan (paksi y ke atas, z ke selatan)
    const dot = f.x * tx + f.z * tz;
    const ang = Math.atan2(cross, dot);
    const steer = THREE.MathUtils.clamp(-ang * 2.2, -1, 1);

    // tersekat (cth tersangkut kaki lima): undur sebentar sambil pusing stereng
    if (time < this.reverseUntil) {
      return { throttle: 0, brake: 1, steer: -steer, handbrake: false };
    }
    const err = desired - speed;
    const throttle = err > 0 ? Math.min(1, err * 0.35 + 0.15) : 0;
    // brek hanya semasa bergerak ke hadapan; bila hampir berhenti guna 'hold' (bukan gear undur)
    const brake = speed > 0.8 && err < -1 ? Math.min(1, -err * 0.25) : 0;
    const hold = desired < 0.5 && speed <= 0.8;

    if (Math.abs(v.speed) < 0.4 && desired > 2) this.stuckFor += dt; else this.stuckFor = Math.max(0, this.stuckFor - dt);
    if (this.stuckFor > 2.2 && this.stuckFor - dt <= 2.2) {
      this.reverseUntil = time + 1.6;
      this.reversals++;
    }
    if (this.stuckFor > 2.2 + 1.6 + 2.2) this.stuckFor = 2.3; // cuba undur lagi; sistem akan letak semula jika masih gagal
    return { throttle, brake, steer, handbrake: false, hold };
  }
}
