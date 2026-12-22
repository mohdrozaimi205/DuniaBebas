import * as THREE from 'three';
import { SPECS } from './types';
import { buildVehicleGeo, buildWheelGeo, BODY_BOTTOM, type VehicleGeo } from './models';
import type { Vehicle } from './vehicle';

const _m = new THREE.Matrix4();
const _w = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _qs = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Zax = new THREE.Vector3(0, 0, 1);
const Xax = new THREE.Vector3(1, 0, 0);

interface TypeMeshes {
  body: THREE.InstancedMesh;
  glass: THREE.InstancedMesh;
  lights: THREE.InstancedMesh;
  list: Vehicle[];
}

/**
 * Semua kenderaan dilukis dengan InstancedMesh: setiap jenis = 3 draw call (badan, kaca, lampu),
 * semua roda = 1 draw call. Jadi 30 kereta tak jadi 300 draw call.
 */
export class VehicleRenderer {
  readonly group = new THREE.Group();
  readonly geos: Record<string, VehicleGeo> = {};
  private types: Record<string, TypeMeshes> = {};
  private wheels: THREE.InstancedMesh;
  private wheelCount = 0;

  constructor(maxPerType: number, clearcoat: boolean) {
    const glassMat = new THREE.MeshStandardMaterial({ color: '#0e151c', roughness: 0.06, metalness: 0.9, envMapIntensity: 1.6 });
    const lightMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    for (const spec of Object.values(SPECS)) {
      const g = buildVehicleGeo(spec);
      this.geos[spec.id] = g;
      const paint = clearcoat
        ? new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.2 })
        : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.4, envMapIntensity: 1.2 });
      // warna instance hanya untuk bucu "cat" (putih tulen); bahagian lain (trim, bumbung teksi) kekal warna asal
      paint.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', /* glsl */ `
          vColor = vec4(1.0);
          #ifdef USE_COLOR
            vColor.rgb *= color.rgb;
          #endif
          #ifdef USE_INSTANCING_COLOR
            if (color.r > 0.995 && color.g > 0.995 && color.b > 0.995) vColor.rgb = instanceColor.rgb;
          #endif
        `);
      };
      const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, shadow: boolean) => {
        const im = new THREE.InstancedMesh(geo, mat, maxPerType);
        im.count = 0;
        im.frustumCulled = false;
        im.castShadow = shadow;
        im.receiveShadow = shadow;
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.group.add(im);
        return im;
      };
      const body = mk(g.body, paint, true);
      body.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(maxPerType * 3).fill(1), 3);
      const lights = mk(g.lights, lightMat, false);
      lights.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(maxPerType * 3).fill(1), 3);
      this.types[spec.id] = { body, glass: mk(g.glass, glassMat, false), lights, list: [] };
    }
    const wheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.2 });
    this.wheels = new THREE.InstancedMesh(buildWheelGeo(), wheelMat, maxPerType * Object.keys(SPECS).length * 4);
    this.wheels.count = 0;
    this.wheels.frustumCulled = false;
    this.wheels.castShadow = true;
    this.wheels.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.wheels);
  }

  add(v: Vehicle): void {
    const t = this.types[v.spec.id];
    v.index = t.list.length;
    t.list.push(v);
    t.body.count = t.glass.count = t.lights.count = t.list.length;
    t.body.setColorAt(v.index, v.color);
    t.body.instanceColor!.needsUpdate = true;
  }

  /** Kemas kini matriks semua kenderaan (dipanggil setiap frame selepas interpolasi). */
  update(time: number, hidden: Set<Vehicle> = new Set()): void {
    this.wheelCount = 0;
    for (const t of Object.values(this.types)) {
      for (const v of t.list) {
        const i = v.index;
        const m = hidden.has(v) ? ZERO : v.matrix;
        if (v.kind === 'moto') {
          // condong ke dalam selekoh (visual sahaja)
          const lean = THREE.MathUtils.clamp(-v.steerAngle * Math.abs(v.speed) * 0.09, -0.6, 0.6);
          _m.copy(v.matrix).multiply(_w.makeRotationAxis(Xax, lean));
          t.body.setMatrixAt(i, hidden.has(v) ? ZERO : _m);
          t.glass.setMatrixAt(i, hidden.has(v) ? ZERO : _m);
          t.lights.setMatrixAt(i, hidden.has(v) ? ZERO : _m);
        } else {
          t.body.setMatrixAt(i, m);
          t.glass.setMatrixAt(i, m);
          t.lights.setMatrixAt(i, m);
        }
        // lampu: hadapan terang bila dihidupkan, kecemasan berkelip bila penggera
        const alarm = v.alarmUntil > time && Math.floor(time * 3) % 2 === 0;
        const k = alarm ? 3 : v.lightsOn ? 2.2 : v.engineOn ? 0.55 : 0.25;
        t.lights.setColorAt(i, _c.setScalar(k));
        if (!hidden.has(v)) this.addWheels(v);
      }
      t.body.instanceMatrix.needsUpdate = true;
      t.glass.instanceMatrix.needsUpdate = true;
      t.lights.instanceMatrix.needsUpdate = true;
      if (t.lights.instanceColor) t.lights.instanceColor.needsUpdate = true;
    }
    this.wheels.count = this.wheelCount;
    this.wheels.instanceMatrix.needsUpdate = true;
  }

  private addWheels(v: Vehicle): void {
    const c = v.controller;
    if (!c) return;
    const s = v.spec;
    const moto = s.kind === 'moto';
    const width = moto ? 0.11 : 0.24;
    const idx = moto ? [0, 2] : [0, 1, 2, 3];
    const lean = moto ? THREE.MathUtils.clamp(-v.steerAngle * Math.abs(v.speed) * 0.09, -0.6, 0.6) : 0;
    for (const i of idx) {
      const cp = c.wheelChassisConnectionPointCs(i);
      if (!cp) continue;
      const susp = c.wheelSuspensionLength(i) ?? 0.2;
      _p.set(cp.x, cp.y - susp, moto ? 0 : cp.z);
      if (moto) _p.applyAxisAngle(Xax, lean);
      _q.setFromAxisAngle(Y, c.wheelSteering(i) ?? 0);
      _qs.setFromAxisAngle(Zax, -(c.wheelRotation(i) ?? 0));
      _q.multiply(_qs);
      if (moto) _q.premultiply(_qs.setFromAxisAngle(Xax, lean));
      _s.set(s.wheelRadius, s.wheelRadius, width);
      _w.compose(_p, _q, _s);
      _m.multiplyMatrices(v.matrix, _w);
      this.wheels.setMatrixAt(this.wheelCount++, _m);
    }
  }
}

export { BODY_BOTTOM };

/** Sudut condong motosikal (visual) - dikongsi dengan penunggang. */
export function motoLean(v: Vehicle): number {
  return THREE.MathUtils.clamp(-v.steerAngle * Math.abs(v.speed) * 0.09, -0.6, 0.6);
}
