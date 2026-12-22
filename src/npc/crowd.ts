import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { humanoidParts, jointPivots, ROLE_INDEX, type Look } from '../characters/humanoid';

/**
 * Orang ramai dilukis dengan InstancedMesh + animasi berjalan di dalam shader (GPU).
 * Setiap jenis badan x 2 tahap perincian = 1 draw call, walaupun ada ratusan NPC.
 * Warna kulit/baju/seluar/rambut/kasut ditukar ikut instance.
 */

export interface CrowdVariant { body: Look['body']; hairStyle: Look['hairStyle'] }
export const VARIANTS: CrowdVariant[] = [
  { body: 'lelaki', hairStyle: 'pendek' },
  { body: 'perempuan', hairStyle: 'panjang' },
  { body: 'perempuan', hairStyle: 'tudung' },
  { body: 'lelaki', hairStyle: 'botak' },
];

// warna penanda (unik) supaya setiap bahagian dapat peranannya
const TEMPLATE = { skin: '#010101', shirt: '#020202', pants: '#030303', shoes: '#040404', hair: '#050505' };

function buildCrowdGeo(v: CrowdVariant, detail: number): THREE.BufferGeometry {
  const look: Look = { ...TEMPLATE, hairStyle: v.hairStyle, body: v.body };
  const geos = humanoidParts(look, detail).map(({ geo, bone, role, color }) => {
    const n = geo.getAttribute('position').count;
    const bp = new Float32Array(n * 2);
    const col = new Float32Array(n * 3);
    const c = new THREE.Color(role === 'fixed' ? color : '#ffffff');
    for (let i = 0; i < n; i++) {
      bp[i * 2] = bone;
      bp[i * 2 + 1] = ROLE_INDEX[role];
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('aBP', new THREE.BufferAttribute(bp, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return geo;
  });
  const g = mergeGeometries(geos, false)!;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.2);
  return g;
}

/** GLSL: matriks tulang dikira daripada fasa langkah (sama formula dengan HumanAnimator). */
function animGlsl(sh: number): string {
  const p = jointPivots('lelaki');
  const f = (n: number) => n.toFixed(4);
  return /* glsl */ `
    attribute vec2 aBP;
    attribute vec3 iSkin;
    attribute vec3 iShirt;
    attribute vec3 iPants;
    attribute vec3 iHair;
    attribute vec4 iAnim;
    mat4 cTr(vec3 p) { return mat4(1.0,0.0,0.0,0.0, 0.0,1.0,0.0,0.0, 0.0,0.0,1.0,0.0, p.x,p.y,p.z,1.0); }
    mat4 cRx(float a, vec3 p) { float c = cos(a), s = sin(a); return cTr(p) * mat4(1.0,0.0,0.0,0.0, 0.0,c,s,0.0, 0.0,-s,c,0.0, 0.0,0.0,0.0,1.0) * cTr(-p); }
    mat4 cRy(float a, vec3 p) { float c = cos(a), s = sin(a); return cTr(p) * mat4(c,0.0,-s,0.0, 0.0,1.0,0.0,0.0, s,0.0,c,0.0, 0.0,0.0,0.0,1.0) * cTr(-p); }
    mat4 cRz(float a, vec3 p) { float c = cos(a), s = sin(a); return cTr(p) * mat4(c,s,0.0,0.0, -s,c,0.0,0.0, 0.0,0.0,1.0,0.0, 0.0,0.0,0.0,1.0) * cTr(-p); }
    mat4 crowdBone(float bone) {
      float ph = iAnim.x, k = iAnim.y, sit = iAnim.z, umb = iAnim.w;
      float m = smoothstep(0.02, 0.08, k) * (1.0 - sit);
      float sw = sin(ph);
      float br = sin(ph * 0.45) * 0.012;
      float amp = 0.38 + k * 0.62;
      float legL = mix(sw * amp * m, -1.45, sit);
      float legR = mix(-sw * amp * m, -1.45, sit);
      float shinL = mix(mix(0.02, max(0.0, -sw) * (0.6 + k * 1.1) + 0.08, m), 1.35, sit);
      float shinR = mix(mix(0.02, max(0.0, sw) * (0.6 + k * 1.1) + 0.08, m), 1.35, sit);
      float armL = mix(mix(br, -sw * amp * 0.8, m), -0.45, sit);
      float armR = mix(mix(-br, sw * amp * 0.8, m), -0.45, sit);
      float fore = mix(mix(-0.12, -0.25 - k * 1.0, m), -0.7, sit);
      float foreR = fore;
      armR = mix(armR, -0.55, umb);
      foreR = mix(foreR, -1.55, umb);
      float bob = mix(br, -0.015 + abs(cos(ph)) * 0.045 * (0.5 + k), m);
      float spX = mix(mix(br, 0.04 + k * 0.2, m), 0.04, sit);
      float spY = sw * 0.12 * (0.4 + k) * m;
      float hipY = -sw * 0.08 * (0.4 + k) * m;
      float headX = -k * 0.12 * m;
      vec3 pHip = vec3(0.0, ${f(p.hips)}, 0.0);
      vec3 pSpine = vec3(0.0, ${f(p.spine)}, 0.0);
      mat4 H = cTr(vec3(0.0, bob, 0.0)) * cRy(hipY, pHip);
      if (bone < 0.5) return H;
      if (bone > 6.5) {
        // kaki: 7 legL, 8 shinL, 9 legR, 10 shinR
        bool left = bone < 8.5;
        float sx = left ? -0.09 : 0.09;
        mat4 L = H * cRx(left ? legL : legR, vec3(sx, ${f(p.hipJoint)}, 0.0));
        if (bone < 7.5 || (bone > 8.5 && bone < 9.5)) return L;
        return L * cRx(left ? shinL : shinR, vec3(sx, ${f(p.knee)}, 0.0));
      }
      mat4 S = H * cRx(spX, pSpine) * cRy(spY, pSpine);
      if (bone < 1.5) return S;
      if (bone < 2.5) return S * cRx(headX, vec3(0.0, ${f(p.head)}, 0.0));
      // lengan: 3 armL, 4 foreL, 5 armR, 6 foreR
      bool lft = bone < 4.5;
      float ax = lft ? -${f(sh)} : ${f(sh)};
      vec3 sp = vec3(ax, ${f(p.shoulder)}, 0.0);
      mat4 A = S * cRz(lft ? -0.09 : 0.09, sp) * cRx(lft ? armL : armR, sp);
      if (bone < 3.5 || (bone > 4.5 && bone < 5.5)) return A;
      return A * cRx(lft ? fore : foreR, vec3(ax, ${f(p.elbow)}, 0.0));
    }
  `;
}

function patchMaterial(mat: THREE.Material, sh: number, withColor: boolean): void {
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + animGlsl(sh));
    if (withColor) {
      s.vertexShader = s.vertexShader
        .replace('#include <color_vertex>', /* glsl */ `
          vColor = vec4(color, 1.0);
          float part = aBP.y;
          if (part < 0.5) vColor.rgb = iSkin;
          else if (part < 1.5) vColor.rgb = iShirt;
          else if (part < 2.5) vColor.rgb = iPants;
          else if (part < 3.5) vColor.rgb = iShirt * 0.35 + vec3(0.12);
          else if (part < 4.5) vColor.rgb = iHair;
        `)
        .replace('#include <beginnormal_vertex>', /* glsl */ `
          mat4 cBM = crowdBone(aBP.x);
          vec3 objectNormal = mat3(cBM) * normal;
        `)
        .replace('#include <begin_vertex>', 'vec3 transformed = (cBM * vec4(position, 1.0)).xyz;');
    } else {
      s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = (crowdBone(aBP.x) * vec4(position, 1.0)).xyz;');
    }
  };
  mat.customProgramCacheKey = () => `crowd-${sh}-${withColor}`;
}

interface Slot {
  mesh: THREE.InstancedMesh;
  attrs: { skin: THREE.InstancedBufferAttribute; shirt: THREE.InstancedBufferAttribute; pants: THREE.InstancedBufferAttribute; hair: THREE.InstancedBufferAttribute; anim: THREE.InstancedBufferAttribute };
  n: number;
  cap: number;
}

export interface CrowdLook { variant: number; skin: THREE.Color; shirt: THREE.Color; pants: THREE.Color; hair: THREE.Color; scale: number; child?: boolean }

export class CrowdRenderer {
  readonly group = new THREE.Group();
  private slots: Slot[] = []; // indeks = variant * 2 + lod
  private umbrellas: THREE.InstancedMesh;
  private umbCount = 0;
  vertsNear = 0;
  vertsFar = 0;

  constructor(capNear: number, capFar: number, shadows: boolean) {
    VARIANTS.forEach((v) => {
      const sh = jointPivots(v.body).sh;
      for (let lod = 0; lod < 2; lod++) {
        const geo = buildCrowdGeo(v, lod === 0 ? 0.5 : 0);
        if (lod === 0) this.vertsNear = Math.max(this.vertsNear, geo.getAttribute('position').count);
        else this.vertsFar = Math.max(this.vertsFar, geo.getAttribute('position').count);
        const cap = lod === 0 ? capNear : capFar;
        const mk = (name: string, size: number) => {
          const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size);
          a.setUsage(THREE.DynamicDrawUsage);
          geo.setAttribute(name, a);
          return a;
        };
        const attrs = { skin: mk('iSkin', 3), shirt: mk('iShirt', 3), pants: mk('iPants', 3), hair: mk('iHair', 3), anim: mk('iAnim', 4) };
        const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0 });
        patchMaterial(mat, sh, true);
        const mesh = new THREE.InstancedMesh(geo, mat, cap);
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.castShadow = shadows && lod === 0;
        mesh.receiveShadow = lod === 0;
        if (mesh.castShadow) {
          const dm = new THREE.MeshDepthMaterial();
          patchMaterial(dm, sh, false);
          mesh.customDepthMaterial = dm;
        }
        this.group.add(mesh);
        this.slots.push({ mesh, attrs, n: 0, cap });
      }
    });
    // payung (bila hujan)
    const canopy = new THREE.ConeGeometry(0.62, 0.28, 10, 1, true);
    canopy.translate(0, 0.86, 0);
    const pole = new THREE.CylinderGeometry(0.012, 0.012, 0.9, 5);
    pole.translate(0, 0.45, 0);
    const ug = mergeGeometries([canopy.toNonIndexed(), pole.toNonIndexed()], false)!;
    this.umbrellas = new THREE.InstancedMesh(ug, new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide }), capNear + capFar);
    this.umbrellas.count = 0;
    this.umbrellas.frustumCulled = false;
    this.umbrellas.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.umbrellas.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array((capNear + capFar) * 3), 3);
    this.group.add(this.umbrellas);
  }

  begin(): void {
    for (const s of this.slots) s.n = 0;
    this.umbCount = 0;
  }

  /** Pulangkan false jika slot penuh. */
  push(look: CrowdLook, lod: 0 | 1, m: THREE.Matrix4, phase: number, k: number, sit: number, umb: number): boolean {
    const s = this.slots[look.variant * 2 + lod];
    if (s.n >= s.cap) return false;
    const i = s.n++;
    s.mesh.setMatrixAt(i, m);
    s.attrs.skin.setXYZ(i, look.skin.r, look.skin.g, look.skin.b);
    s.attrs.shirt.setXYZ(i, look.shirt.r, look.shirt.g, look.shirt.b);
    s.attrs.pants.setXYZ(i, look.pants.r, look.pants.g, look.pants.b);
    s.attrs.hair.setXYZ(i, look.hair.r, look.hair.g, look.hair.b);
    s.attrs.anim.setXYZW(i, phase, k, sit, umb);
    return true;
  }

  pushUmbrella(m: THREE.Matrix4, color: THREE.Color): void {
    if (this.umbCount >= this.umbrellas.instanceMatrix.count) return;
    this.umbrellas.setMatrixAt(this.umbCount, m);
    this.umbrellas.setColorAt(this.umbCount, color);
    this.umbCount++;
  }

  end(): void {
    for (const s of this.slots) {
      s.mesh.count = s.n;
      if (s.n === 0) continue;
      s.mesh.instanceMatrix.needsUpdate = true;
      for (const a of Object.values(s.attrs)) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, s.n * a.itemSize);
        a.needsUpdate = true;
      }
    }
    this.umbrellas.count = this.umbCount;
    this.umbrellas.instanceMatrix.needsUpdate = true;
    if (this.umbrellas.instanceColor) this.umbrellas.instanceColor.needsUpdate = true;
  }

  get drawn(): { near: number; far: number } {
    let near = 0, far = 0;
    this.slots.forEach((s, i) => (i % 2 === 0 ? (near += s.n) : (far += s.n)));
    return { near, far };
  }
}
