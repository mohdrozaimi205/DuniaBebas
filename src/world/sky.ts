import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import type { Preset } from '../core/quality';

/**
 * Langit fizikal + matahari + cahaya ambien + IBL (pantulan dari langit).
 * FASA 3 akan gerakkan matahari ikut jam; sekarang ditetapkan pada waktu senja keemasan.
 */
export class SkySystem {
  readonly sky = new Sky();
  readonly sun = new THREE.DirectionalLight(0xffd1a1, 3.5);
  readonly hemi = new THREE.HemisphereLight(0xa9c4ff, 0x5a4636, 0.3);
  readonly sunDir = new THREE.Vector3();
  readonly horizonColor = new THREE.Color();
  readonly zenithColor = new THREE.Color();
  private envSky = new Sky();
  private envScene = new THREE.Scene();
  private envRT: THREE.WebGLRenderTarget | null = null;

  constructor(private scene: THREE.Scene) {
    this.sky.scale.setScalar(1200);
    this.sky.frustumCulled = false;
    scene.add(this.sky);
    this.envSky.scale.setScalar(40);
    this.envScene.add(this.envSky);
    for (const s of [this.sky, this.envSky]) {
      const u = s.material.uniforms;
      u.rayleigh.value = 2.4;
      u.mieCoefficient.value = 0.018;
      u.mieDirectionalG.value = 0.86;
    }
    scene.add(this.sun, this.sun.target, this.hemi);
    scene.fog = new THREE.FogExp2(0xd9a98a, 0.0015);
  }

  setSun(elevationDeg: number, azimuthDeg: number): void {
    const phi = THREE.MathUtils.degToRad(90 - elevationDeg);
    const theta = THREE.MathUtils.degToRad(azimuthDeg);
    this.sunDir.setFromSphericalCoords(1, phi, theta);
    this.sky.material.uniforms.sunPosition.value.copy(this.sunDir);
    this.envSky.material.uniforms.sunPosition.value.copy(this.sunDir);
    // Warna kabus & ufuk ikut ketinggian matahari (senja = jingga)
    const t = THREE.MathUtils.clamp(elevationDeg / 30, 0, 1);
    this.horizonColor.setRGB(1, 0.66, 0.45).lerp(new THREE.Color(0.75, 0.85, 1), t);
    this.zenithColor.setRGB(0.28, 0.42, 0.7).lerp(new THREE.Color(0.25, 0.5, 0.95), t);
    (this.scene.fog as THREE.FogExp2).color.copy(this.horizonColor).multiplyScalar(0.85);
    this.sun.color.setRGB(1, 0.72 + 0.25 * t, 0.5 + 0.45 * t);
  }

  applyPreset(p: Preset): void {
    (this.scene.fog as THREE.FogExp2).density = p.fogDensity;
    this.sun.castShadow = p.shadowMap > 0;
    if (p.shadowMap > 0) {
      const sh = this.sun.shadow;
      sh.mapSize.set(p.shadowMap, p.shadowMap);
      const r = p.shadowRange;
      const cam = sh.camera;
      cam.left = -r; cam.right = r; cam.top = r; cam.bottom = -r;
      cam.near = 1; cam.far = 600;
      cam.updateProjectionMatrix();
      sh.bias = -0.0004;
      sh.normalBias = 0.04;
      sh.map?.dispose();
      sh.map = null;
    }
  }

  /** Jana peta persekitaran (IBL) daripada langit - kaca & logam nampak memantul. */
  updateEnvironment(renderer: THREE.WebGLRenderer): void {
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT?.dispose();
    this.envRT = pmrem.fromScene(this.envScene as any, 0, 0.1, 100);
    this.scene.environment = this.envRT.texture;
    // IBL hanya untuk pantulan & isian lembut; jika terlalu kuat bayang hilang
    this.scene.environmentIntensity = 0.4;
    pmrem.dispose();
  }

  /** Bayang & langit mengikut pemain. */
  follow(target: THREE.Vector3, shadowRange: number): void {
    this.sky.position.copy(target);
    // snap ke grid texel supaya bayang tak berkelip
    const snap = shadowRange > 0 ? (shadowRange * 2) / this.sun.shadow.mapSize.x : 1;
    const tx = Math.round(target.x / snap) * snap;
    const tz = Math.round(target.z / snap) * snap;
    this.sun.target.position.set(tx, 0, tz);
    this.sun.position.set(tx + this.sunDir.x * 300, this.sunDir.y * 300, tz + this.sunDir.z * 300);
    this.sun.target.updateMatrixWorld();
  }
}
