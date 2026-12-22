import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import type { Preset } from '../core/quality';
import { sunAngles, moonAngles } from './clock';
import type { WeatherParams } from './weather';
import { createDomeMaterial, createClouds, createStars, createMoon, type DomeUniforms, type CloudUniforms } from './atmosphere';

const C = (h: string) => new THREE.Color(h);
const NIGHT_TOP = C('#060b18');
const NIGHT_HOR = C('#2a2636'); // cahaya bandar di ufuk
const OVERCAST = C('#8e979f');
const HAZE = C('#b9a47e');
const MOON_COLOR = C('#9fb4ff');

/**
 * Langit fizikal + matahari/bulan bergerak ikut jam + cahaya ambien + IBL.
 * Cuaca mengubah awan, kabus, kegelapan & kilat.
 */
export class SkySystem {
  readonly sky = new Sky();
  /** Satu cahaya berarah: matahari waktu siang, bulan waktu malam (satu peta bayang sahaja). */
  readonly sun = new THREE.DirectionalLight(0xffd1a1, 3.5);
  readonly hemi = new THREE.HemisphereLight(0xa9c4ff, 0x5a4636, 0.3);
  /** Arah cahaya aktif (matahari atau bulan) - dikongsi dengan air */
  readonly sunDir = new THREE.Vector3(0, 1, 0);
  readonly lightColor = new THREE.Color(1, 1, 1);
  readonly horizonColor = new THREE.Color();
  readonly zenithColor = new THREE.Color();
  /** 0 siang .. 1 malam */
  night = 0;
  /** pendedahan kamera yang disyorkan */
  exposure = 0.62;
  flash = 0;
  onThunder: ((delaySec: number, strength: number) => void) | null = null;

  private envSky = new Sky();
  private envScene = new THREE.Scene();
  private envRT: THREE.WebGLRenderTarget | null = null;
  private envKey = '';
  private envTimer = 0;
  private envStep = 1.5;
  private domeU: DomeUniforms;
  private dome: THREE.Mesh;
  private envDome: THREE.Mesh;
  private clouds: { mesh: THREE.Mesh; u: CloudUniforms };
  private stars: ReturnType<typeof createStars>;
  private moon: THREE.Mesh;
  private trueSun = new THREE.Vector3();
  private moonDir = new THREE.Vector3();
  private baseFog = 0.0015;
  private flashCooldown = 0;

  constructor(private scene: THREE.Scene, preset: Preset) {
    this.sky.scale.setScalar(1200);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -5;
    scene.add(this.sky);
    this.envSky.scale.setScalar(40);
    this.envScene.add(this.envSky);
    for (const s of [this.sky, this.envSky]) {
      const m = s.material;
      const u = m.uniforms;
      u.rayleigh.value = 2.4;
      u.mieCoefficient.value = 0.018;
      u.mieDirectionalG.value = 0.86;
      // langit fizikal terlalu terang bila matahari tinggi: kawal kecerahan sebelum tone mapping
      u.uGain = { value: 1 };
      m.fragmentShader = 'uniform float uGain;\n' + m.fragmentShader.replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb *= uGain;\n#include <tonemapping_fragment>');
    }
    scene.add(this.sun, this.sun.target, this.hemi);
    scene.fog = new THREE.FogExp2(0xd9a98a, 0.0015);

    this.domeU = { uTopColor: { value: new THREE.Color() }, uHorColor: { value: new THREE.Color() }, uTopA: { value: 0 }, uHorA: { value: 0 } };
    const domeMat = createDomeMaterial(this.domeU);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(550, 32, 16), domeMat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -2;
    scene.add(this.dome);
    this.envDome = new THREE.Mesh(new THREE.SphereGeometry(30, 24, 12), domeMat);
    this.envScene.add(this.envDome);

    this.clouds = createClouds(preset.id === 'rendah' ? 3 : 5);
    scene.add(this.clouds.mesh);
    this.stars = createStars(preset.id === 'rendah' ? 700 : 1600);
    scene.add(this.stars.points);
    this.moon = createMoon();
    scene.add(this.moon);
  }

  applyPreset(p: Preset): void {
    this.baseFog = p.fogDensity;
    this.envStep = p.id === 'rendah' ? 3 : 1.5;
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

  /** Kemas kini langit ikut jam & cuaca. dt = saat sebenar, time = masa berterusan (animasi). */
  update(hour: number, w: WeatherParams, dt: number, time: number): void {
    const sa = sunAngles(hour);
    const ma = moonAngles(hour);
    const dir = (out: THREE.Vector3, el: number, az: number) =>
      out.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - el), THREE.MathUtils.degToRad(az));
    dir(this.trueSun, sa.elevation, sa.azimuth);
    dir(this.moonDir, ma.elevation, ma.azimuth);
    this.sky.material.uniforms.sunPosition.value.copy(this.trueSun);
    this.envSky.material.uniforms.sunPosition.value.copy(this.trueSun);

    const e = sa.elevation;
    const night = THREE.MathUtils.clamp((4 - e) / 12, 0, 1);
    this.night = night;
    const day = 1 - night;
    const golden = THREE.MathUtils.clamp(1 - Math.abs(e - 4) / 14, 0, 1) * day; // senja/subuh
    const cloud = w.cloud;
    const over = THREE.MathUtils.clamp((cloud - 0.45) / 0.55, 0, 1);

    // langit fizikal: mendung = lebih kabur
    const su = this.sky.material.uniforms;
    su.turbidity.value = 2 + over * 9 + w.haze * 8;
    su.rayleigh.value = 2.4 - over * 1.4 + golden * 0.6;
    su.mieCoefficient.value = 0.004 + golden * 0.014 + w.haze * 0.02 + over * 0.01;
    su.uGain.value = 1 - 0.78 * THREE.MathUtils.smoothstep(e, 5, 35);
    for (const k of ['mieCoefficient', 'uGain'] as const) this.envSky.material.uniforms[k].value = su[k].value;
    this.envSky.material.uniforms.turbidity.value = su.turbidity.value;
    this.envSky.material.uniforms.rayleigh.value = su.rayleigh.value;

    // warna ufuk & zenit (air, kabus)
    const t = THREE.MathUtils.clamp(e / 30, 0, 1);
    this.horizonColor.setRGB(1, 0.66, 0.45).lerp(C('#bfd9ff'), t);
    this.zenithColor.setRGB(0.28, 0.42, 0.7).lerp(C('#4080f2'), t);
    const grey = OVERCAST.clone().multiplyScalar(1 - w.dark * 0.55);
    this.horizonColor.lerp(grey, over * 0.85).lerp(HAZE, w.haze * 0.7);
    this.zenithColor.lerp(grey, over * 0.9);
    this.horizonColor.lerp(NIGHT_HOR, night);
    this.zenithColor.lerp(NIGHT_TOP, night);

    // kubah: mendung / jerebu / malam
    const du = this.domeU;
    du.uTopColor.value.copy(grey).lerp(NIGHT_TOP, night);
    du.uHorColor.value.copy(grey).lerp(HAZE, w.haze).lerp(NIGHT_HOR, night);
    du.uTopA.value = Math.max(over * 0.92, night * 0.82, w.haze * 0.35);
    du.uHorA.value = Math.max(over * 0.97, night * 0.9, w.haze * 0.85);

    // cahaya utama: matahari, bertukar ke bulan selepas senja
    const sunUp = THREE.MathUtils.clamp((e + 1.5) / 6, 0, 1);
    const moonK = (1 - sunUp) * THREE.MathUtils.clamp(ma.elevation / 10, 0, 1);
    if (sunUp > 0.001) {
      this.sunDir.copy(this.trueSun);
      this.lightColor.setRGB(1, 0.62 + 0.36 * t, 0.42 + 0.53 * t);
      this.sun.intensity = 2.9 * sunUp * (0.45 + 0.55 * t) * (1 - w.dark * 0.8) * (1 - over * 0.45);
    } else {
      this.sunDir.copy(this.moonDir);
      this.lightColor.copy(MOON_COLOR);
      this.sun.intensity = 0.45 * moonK * (1 - cloud * 0.7);
    }
    this.sun.color.copy(this.lightColor);

    // ambien
    this.hemi.color.set('#a9c4ff').lerp(OVERCAST, over * 0.7).lerp(C('#33416a'), night);
    this.hemi.groundColor.set('#5a4636').lerp(C('#1a1c24'), night);
    this.hemi.intensity = (0.3 + over * 0.35 + w.haze * 0.15) * day + 0.2 * night;

    // kabus
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(this.horizonColor).multiplyScalar(0.72 - night * 0.1);
    fog.density = this.baseFog * w.fog * (1 + night * 0.25);

    // awan
    const cu = this.clouds.u;
    cu.uTime.value = time;
    cu.uCover.value = cloud;
    cu.uDark.value = w.dark;
    cu.uSunDir.value.copy(this.sunDir);
    cu.uSunColor.value.copy(this.lightColor).multiplyScalar(sunUp > 0 ? 1.15 : 0.25);
    cu.uAmbient.value.copy(this.horizonColor).lerp(grey, 0.5).multiplyScalar(0.85 - night * 0.7);
    cu.uWind.value.set(0.004 + w.wind * 0.012, 0.0015 + w.wind * 0.004);

    // bintang & bulan
    this.stars.opacity.value = night * night * (1 - Math.min(1, cloud * 1.2)) * (1 - w.haze);
    (this.stars.points.material as THREE.ShaderMaterial).uniforms.uTime.value = time;
    const moonVis = THREE.MathUtils.clamp(ma.elevation / 6, 0, 1) * (1 - over * 0.95) * (0.25 + night * 0.75);
    (this.moon.material as THREE.MeshBasicMaterial).opacity = moonVis;
    this.moon.visible = moonVis > 0.01;

    // kilat semasa ribut
    this.flash = Math.max(0, this.flash - dt * 5);
    this.flashCooldown -= dt;
    if (w.storm > 0.5 && this.flashCooldown <= 0 && Math.random() < dt * 0.12 * w.storm) {
      this.flash = 1;
      this.flashCooldown = 2.5;
      this.onThunder?.(0.6 + Math.random() * 3, 0.6 + Math.random() * 0.4);
    }
    cu.uFlash.value = this.flash;
    this.hemi.intensity += this.flash * 1.6;

    // pendedahan: malam lebih cerah sedikit supaya masih nampak
    this.exposure = 0.56 + night * 0.4 + over * 0.12 * day;

    this.envTimer -= dt;
  }

  /** Jana semula peta persekitaran bila langit berubah ketara (bukan setiap frame). */
  maybeUpdateEnvironment(renderer: THREE.WebGLRenderer, force = false): boolean {
    const sa = Math.round(THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(this.trueSun.y, -1, 1))) / this.envStep);
    const key = `${sa}|${Math.round(this.domeU.uTopA.value * 12)}|${Math.round(this.night * 6)}`;
    if (!force && (key === this.envKey || this.envTimer > 0)) return false;
    this.envKey = key;
    this.envTimer = 1.5;
    this.updateEnvironment(renderer);
    return true;
  }

  /** Jana peta persekitaran (IBL) daripada langit - kaca & logam nampak memantul. */
  updateEnvironment(renderer: THREE.WebGLRenderer): void {
    // penjana disimpan: cipta baharu setiap kali = shader dikompil semula (~30 ms tersentak)
    this.pmrem ??= new THREE.PMREMGenerator(renderer);
    const old = this.envRT;
    this.envRT = this.pmrem.fromScene(this.envScene as unknown as THREE.Scene, 0, 0.1, 100);
    this.scene.environment = this.envRT.texture;
    old?.dispose();
    this.scene.environmentIntensity = 0.4 - this.night * 0.15;
  }
  private pmrem: THREE.PMREMGenerator | null = null;

  /** Bayang, langit, awan & bintang mengikut kamera/pemain. */
  follow(target: THREE.Vector3, shadowRange: number, camPos: THREE.Vector3): void {
    this.sky.position.copy(camPos);
    this.dome.position.copy(camPos);
    this.stars.points.position.copy(camPos);
    this.clouds.mesh.position.set(camPos.x, camPos.y + 350, camPos.z);
    this.moon.position.copy(this.moonDir).multiplyScalar(480).add(camPos);
    this.moon.lookAt(camPos);
    // snap ke grid texel supaya bayang tak berkelip
    const snap = shadowRange > 0 ? (shadowRange * 2) / this.sun.shadow.mapSize.x : 1;
    const tx = Math.round(target.x / snap) * snap;
    const tz = Math.round(target.z / snap) * snap;
    this.sun.target.position.set(tx, 0, tz);
    const d = this.sunDir;
    // elakkan cahaya dari bawah ufuk (bayang sangat panjang)
    const dy = Math.max(d.y, 0.08);
    this.sun.position.set(tx + d.x * 300, dy * 300, tz + d.z * 300);
    this.sun.target.updateMatrixWorld();
  }
}
