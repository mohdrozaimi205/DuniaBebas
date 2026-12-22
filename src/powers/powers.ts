import * as THREE from 'three';
import type { Physics } from '../core/physics';
import type { Input } from '../core/input';
import type { Sfx } from '../audio/sfx';
import type { Player } from '../player/player';
import type { VehicleSystem } from '../vehicles/system';
import type { Vehicle } from '../vehicles/vehicle';
import type { NpcSystem } from '../npc/system';
import type { SkySystem } from '../world/sky';
import type { PowerId } from '../characters/roles';
import { groundHeight } from '../world/layout';

/**
 * Kuasa superhero asli. Setiap kuasa ada kesan visual, bar tenaga dan masa bertenang (cooldown).
 * Gaya arked: kereta terpelanting & orang dewasa jatuh tanpa darah; kanak-kanak tidak pernah jadi sasaran.
 */

export interface PowerInfo {
  name: string;
  mode: 'toggle' | 'tap' | 'hold';
  /** tenaga sekali guna (tap) */
  cost: number;
  /** tenaga sesaat semasa aktif (toggle/hold) */
  drain: number;
  cooldown: number;
  hint: string;
}

export const POWER_INFO: Record<PowerId, PowerInfo> = {
  terbang: { name: 'Terbang', mode: 'toggle', cost: 8, drain: 5, cooldown: 1, hint: 'Q terbang/mendarat · Space naik · Ctrl turun · Shift laju' },
  laju: { name: 'Larian Kilat', mode: 'toggle', cost: 5, drain: 8, cooldown: 1, hint: 'Q hidup/matikan · Shift lari paling laju' },
  kuat: { name: 'Hentakan Bumi', mode: 'tap', cost: 30, drain: 0, cooldown: 3, hint: 'Q hentak bumi · Space lompat tinggi' },
  petir: { name: 'Panah Petir', mode: 'tap', cost: 22, drain: 0, cooldown: 1.6, hint: 'Halakan tengah skrin · Q lepaskan petir' },
  telekinesis: { name: 'Telekinesis', mode: 'hold', cost: 6, drain: 13, cooldown: 1.2, hint: 'Halakan pada kereta · tahan Q angkat · lepas Q lontar' },
  perisai: { name: 'Perisai Tenaga', mode: 'toggle', cost: 6, drain: 10, cooldown: 1.5, hint: 'Q hidup/matikan perisai' },
};

export interface PowerHud { visible: boolean; name: string; energy: number; cooldown: number; active: boolean; hint: string }

/** Kiraan tenaga tulen (diuji dalam tests/fasa4.test.ts). */
export class EnergyMeter {
  energy = 100;
  cooldown = 0;
  private sinceUse = 99;
  constructor(public max = 100, public regen = 9) {}
  canUse(cost: number): boolean { return this.cooldown <= 0 && this.energy >= cost; }
  spend(cost: number, cooldown: number): boolean {
    if (!this.canUse(cost)) return false;
    this.energy -= cost;
    this.cooldown = cooldown;
    this.sinceUse = 0;
    return true;
  }
  /** pulangkan false bila tenaga habis */
  drain(amount: number): boolean {
    this.energy = Math.max(0, this.energy - amount);
    this.sinceUse = 0;
    return this.energy > 0;
  }
  update(dt: number, active: boolean): void {
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.sinceUse += dt;
    if (!active && this.sinceUse > 0.8) this.energy = Math.min(this.max, this.energy + this.regen * dt);
  }
}

// ---------------------------------------------------------------- kesan visual
function dotTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.6)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Zarah bercahaya (percikan, debu, jejak). Satu draw call untuk semua kuasa. */
export class Sparks {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private col: Float32Array;
  private base: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private grav: Float32Array;
  private next = 0;
  constructor(private n = 600) {
    this.pos = new Float32Array(n * 3).fill(-9999);
    this.col = new Float32Array(n * 3);
    this.base = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.maxLife = new Float32Array(n).fill(1);
    this.grav = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(g, new THREE.PointsMaterial({
      size: 0.32, map: dotTexture(), vertexColors: true, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }
  emit(p: THREE.Vector3, v: THREE.Vector3, color: THREE.Color, life: number, spread = 0, gravity = 0): void {
    const i = this.next++ % this.n;
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = v.x + (Math.random() - 0.5) * spread;
    this.vel[i * 3 + 1] = v.y + (Math.random() - 0.5) * spread;
    this.vel[i * 3 + 2] = v.z + (Math.random() - 0.5) * spread;
    this.base[i * 3] = color.r; this.base[i * 3 + 1] = color.g; this.base[i * 3 + 2] = color.b;
    this.life[i] = this.maxLife[i] = life * (0.7 + Math.random() * 0.6);
    this.grav[i] = gravity;
  }
  get alive(): number {
    let k = 0;
    for (let i = 0; i < this.n; i++) if (this.life[i] > 0) k++;
    return k;
  }
  update(dt: number): void {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        if (this.pos[i * 3 + 1] > -9000) this.pos[i * 3 + 1] = -9999;
        continue;
      }
      this.life[i] -= dt;
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      for (let k = 0; k < 3; k++) this.pos[i * 3 + k] += this.vel[i * 3 + k] * dt;
      const f = Math.max(0, this.life[i] / this.maxLife[i]);
      for (let k = 0; k < 3; k++) this.col[i * 3 + k] = this.base[i * 3 + k] * f;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}

/** Bahan fresnel bercahaya (perisai, aura telekinesis). */
function glowMaterial(color: string, strength: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uAlpha: { value: 1 }, uStrength: { value: strength } },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        vP = position;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime; uniform float uAlpha; uniform float uStrength;
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
        // corak heksagon kasar + gelombang bergerak
        float hex = abs(sin(vP.x * 9.0 + uTime) * sin(vP.y * 9.0 - uTime * 0.7) * sin(vP.z * 9.0));
        float band = smoothstep(0.92, 1.0, sin(vP.y * 6.0 - uTime * 4.0) * 0.5 + 0.5);
        float a = (f * 0.85 + hex * 0.08 + band * 0.25) * uAlpha;
        gl_FragColor = vec4(uColor * uStrength * (0.6 + f), a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
  });
}

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

const COL: Record<PowerId, THREE.Color> = {
  terbang: new THREE.Color('#ffd9a0'),
  laju: new THREE.Color('#ffe14d'),
  kuat: new THREE.Color('#ff9a3c'),
  petir: new THREE.Color('#8fe9ff'),
  telekinesis: new THREE.Color('#e070ff'),
  perisai: new THREE.Color('#5ff5e0'),
};

export class PowerSystem {
  power: PowerId | null = null;
  readonly meter = new EnergyMeter();
  active = false;
  /** gegaran kamera (dibaca oleh main.ts) */
  shake = 0;
  private sparks = new Sparks();
  private group = new THREE.Group();
  private shield: THREE.Mesh;
  private shieldMat: THREE.ShaderMaterial;
  private aura: THREE.Mesh;
  private auraMat: THREE.ShaderMaterial;
  private ring: THREE.Mesh;
  private ringT = 99;
  private bolt: THREE.Mesh | null = null;
  private boltGlow: THREE.Mesh | null = null;
  private boltT = 99;
  private boltMat = new THREE.MeshBasicMaterial({ color: '#e8fbff', toneMapped: false });
  private boltGlowMat = new THREE.MeshBasicMaterial({ color: '#5fd0ff', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  private held: Vehicle | null = null;
  private slamT = -1;
  private poseT = 0;
  private time = 0;
  /** dipanggil bila kuasa dipakai pada (x,z) - untuk tugas superhero */
  onUse: ((id: PowerId, x: number, z: number) => void) | null = null;

  constructor(
    scene: THREE.Scene, private physics: Physics, private player: Player, private vehicles: VehicleSystem,
    private npcs: NpcSystem, private sfx: Sfx, private sky: SkySystem, private camera: THREE.PerspectiveCamera,
  ) {
    scene.add(this.group);
    this.group.add(this.sparks.points);
    this.shieldMat = glowMaterial('#5ff5e0', 1.6);
    this.shield = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20), this.shieldMat);
    this.shield.visible = false;
    this.shield.renderOrder = 6;
    this.group.add(this.shield);
    this.auraMat = glowMaterial('#e070ff', 2.0);
    this.aura = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), this.auraMat);
    this.aura.visible = false;
    this.aura.renderOrder = 6;
    this.group.add(this.aura);
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#ffb46b', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    );
    this.ring.visible = false;
    this.group.add(this.ring);
  }

  /** Tukar kuasa bila watak bertukar (null = bukan superhero). */
  setPower(id: PowerId | null): void {
    this.deactivate();
    this.power = id;
    this.meter.energy = this.meter.max;
    this.meter.cooldown = 0;
    this.player.jumpMul = id === 'kuat' ? 2.3 : 1;
    this.player.speedMul = id === 'kuat' ? 1.15 : 1;
  }

  /** Matikan kuasa aktif (cth masuk kenderaan, tenaga habis). */
  deactivate(): void {
    if (this.power === 'terbang') this.player.setFlying(false);
    if (this.power === 'laju') this.player.speedMul = 1;
    if (this.held) this.releaseHeld(false);
    this.active = false;
    this.shield.visible = false;
    this.player.armPose = null;
    this.sfx.setLoop('angin', 0);
    this.sfx.setLoop('dengung', 0);
    this.sfx.setLoop('minda', 0);
  }

  get invulnerable(): boolean { return this.power === 'perisai' && this.active; }

  private aim(out: THREE.Vector3): THREE.Vector3 {
    const R = this.physics.R;
    const o = this.camera.position;
    this.camera.getWorldDirection(_dir);
    const hit = this.physics.world.castRay(new R.Ray(o, _dir), 120, true, undefined, undefined, this.player.collider);
    const toi = hit ? ((hit as unknown as { timeOfImpact?: number; toi?: number }).timeOfImpact ?? (hit as unknown as { toi: number }).toi) : 70;
    return out.copy(o).addScaledVector(_dir, toi);
  }

  private faceTowards(p: THREE.Vector3): void {
    const pp = this.player.renderPos;
    this.player.facing = Math.atan2(p.x - pp.x, p.z - pp.z);
  }

  // ---------------------------------------------------------------- setiap frame
  update(dt: number, input: Input | null, onFoot: boolean): void {
    this.time += dt;
    const id = this.power;
    const info = id ? POWER_INFO[id] : null;
    if (!onFoot && this.active) this.deactivate();
    this.meter.update(dt, this.active);
    this.shake = Math.max(0, this.shake - dt * 2.5);
    this.poseT -= dt;
    if (this.poseT <= 0 && this.player.armPose && !(id === 'perisai' && this.active) && !this.held) this.player.armPose = null;
    const pp = this.player.renderPos;

    if (id && info && onFoot && input) {
      const pressed = input.wasPressed('KeyQ');
      if (info.mode === 'toggle' && pressed) {
        if (this.active) { this.deactivate(); this.meter.cooldown = info.cooldown; }
        else if (this.meter.spend(info.cost, 0)) this.activate(id);
      } else if (info.mode === 'tap' && pressed) {
        if (this.meter.spend(info.cost, info.cooldown)) this.fire(id);
      } else if (info.mode === 'hold') {
        if (pressed && !this.held && this.meter.canUse(info.cost)) this.grab();
        if (this.held && (!input.down('KeyQ') || this.meter.energy <= 0)) this.releaseHeld(true);
      }
    }
    // tenaga berterusan
    if (id && info && this.active) {
      const moving = this.player.speed > 3;
      const rate = id === 'laju' && !moving ? 1.5 : info.drain;
      if (!this.meter.drain(rate * dt)) { this.deactivate(); this.meter.cooldown = info.cooldown; }
    }
    if (this.held) {
      if (!this.meter.drain(POWER_INFO.telekinesis.drain * dt)) this.releaseHeld(true);
    }

    // hentakan selepas angkat tangan
    if (this.slamT >= 0) {
      this.slamT -= dt;
      if (this.slamT < 0) this.slamImpact();
    }

    // ---- kesan visual & bunyi berterusan ----
    const col = id ? COL[id] : COL.terbang;
    if (id === 'terbang' && this.active) {
      const sp = this.player.speed;
      this.sfx.setLoop('angin', Math.min(1, sp / 30 + 0.15), Math.min(1, sp / 40));
      if (sp > 8) {
        for (let k = 0; k < 2; k++) {
          _v.copy(pp).add(_v2.set((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6));
          this.sparks.emit(_v, _v3.copy(this.player.velocity).multiplyScalar(-0.15), _c.copy(col).multiplyScalar(0.6), 0.5, 0.5);
        }
      }
    } else if (id === 'laju' && this.active) {
      const sp = this.player.speed;
      this.sfx.setLoop('angin', Math.min(1, sp / 25), Math.min(1, sp / 30));
      if (sp > 4) {
        for (let k = 0; k < 3; k++) {
          _v.copy(pp).add(_v2.set((Math.random() - 0.5) * 0.5, (Math.random() - 0.3) * 1.4, (Math.random() - 0.5) * 0.5));
          this.sparks.emit(_v, _v3.set(0, 0.3, 0), k === 0 ? _c.set('#6fc3ff') : col, 0.35, 0.8);
        }
        // debu di kaki
        _v.set(pp.x, this.player.feetY + 0.05, pp.z);
        this.sparks.emit(_v, _v3.set(0, 0.6, 0), _c.set('#8a7a66').multiplyScalar(0.5), 0.6, 1.5);
      }
    } else if (id === 'perisai' && this.active) {
      this.shield.visible = true;
      this.shield.position.copy(pp);
      const pulse = 1 + Math.sin(this.time * 6) * 0.02;
      this.shield.scale.setScalar(2.4 * pulse);
      this.shieldMat.uniforms.uTime.value = this.time;
      this.player.armPose = 'shield';
      this.sfx.setLoop('dengung', 0.8, 0.4);
      if (Math.random() < dt * 20) {
        _v.copy(pp).add(_v2.randomDirection().multiplyScalar(2.4));
        this.sparks.emit(_v, _v3.set(0, 0.4, 0), col, 0.6, 0.3);
      }
    } else if (id === 'petir' && this.meter.cooldown <= 0) {
      // percikan kecil di tangan bila sedia
      if (Math.random() < dt * 8) {
        _v.copy(pp).add(_v2.set(Math.sin(this.player.facing - 1.2) * 0.3, 0.1, Math.cos(this.player.facing - 1.2) * 0.3));
        this.sparks.emit(_v, _v3.set(0, 0.5, 0), col, 0.3, 1.2);
      }
    }
    if (this.held) {
      const v = this.held;
      this.aura.visible = true;
      this.aura.position.copy(v.renderPos);
      this.aura.quaternion.copy(v.renderQuat);
      this.aura.scale.set(v.spec.length * 0.62, v.spec.kind === 'moto' ? 0.9 : 1.2, v.spec.width * 0.75);
      this.auraMat.uniforms.uTime.value = this.time;
      this.sfx.setLoop('minda', 0.9, 0.5 + Math.sin(this.time * 3) * 0.2);
      // aliran zarah dari tangan ke kereta
      for (let k = 0; k < 2; k++) {
        const t = Math.random();
        _v.copy(pp).setY(pp.y + 0.5).lerp(v.renderPos, t);
        this.sparks.emit(_v, _v3.set(0, 0.6, 0), COL.telekinesis, 0.4, 1);
      }
    } else this.aura.visible = false;

    // gelang hentakan
    if (this.ringT < 0.7) {
      this.ringT += dt;
      const k = this.ringT / 0.7;
      this.ring.visible = true;
      this.ring.scale.setScalar(1 + k * 15);
      (this.ring.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.9;
    } else this.ring.visible = false;
    // petir
    if (this.bolt) {
      this.boltT += dt;
      const vis = this.boltT < 0.28 && (this.boltT < 0.08 || Math.floor(this.boltT * 40) % 2 === 0);
      this.bolt.visible = vis;
      this.boltGlow!.visible = vis;
      if (this.boltT > 0.3) {
        this.bolt.geometry.dispose(); this.boltGlow!.geometry.dispose();
        this.group.remove(this.bolt, this.boltGlow!);
        this.bolt = this.boltGlow = null;
      }
    }
    this.sparks.update(dt);
  }

  private activate(id: PowerId): void {
    this.active = true;
    if (id === 'terbang') {
      this.player.setFlying(true);
      this.sfx.whoosh();
    } else if (id === 'laju') {
      this.player.speedMul = 3.6;
      this.sfx.whoosh();
    } else if (id === 'perisai') {
      this.sfx.boom(0.25);
    }
  }

  private fire(id: PowerId): void {
    const pp = this.player.renderPos;
    if (id === 'kuat') {
      this.player.armPose = 'slam';
      this.poseT = 0.5;
      this.slamT = 0.28;
    } else if (id === 'petir') {
      const target = this.aim(new THREE.Vector3());
      this.faceTowards(target);
      this.player.armPose = 'cast';
      this.poseT = 0.45;
      const hand = _v.set(pp.x + Math.sin(this.player.facing) * 0.5, pp.y + 0.55, pp.z + Math.cos(this.player.facing) * 0.5);
      this.makeBolt(hand.clone(), target);
      this.sky.flash = Math.max(this.sky.flash, 0.6);
      this.sfx.zap();
      this.shake = Math.max(this.shake, 0.25);
      for (let k = 0; k < 40; k++) this.sparks.emit(target, _v2.set(0, 2, 0), COL.petir, 0.7, 9, 6);
      for (const v of this.vehicles.vehicles) {
        if (v === this.vehicles.current) continue;
        const d = v.currPos.distanceTo(target);
        if (d > 5.5) continue;
        this.vehicles.releaseFromTraffic(v);
        const m = v.body.mass();
        const k = 1 - d / 5.5;
        v.body.applyImpulse({ x: (Math.random() - 0.5) * m * 2, y: m * (3 + 5 * k), z: (Math.random() - 0.5) * m * 2 }, true);
        v.body.applyTorqueImpulse({ x: (Math.random() - 0.5) * m * 2, y: 0, z: (Math.random() - 0.5) * m * 2 }, true);
        v.health = Math.max(0, v.health - 35 * k);
        v.alarmUntil = this.vehicles.simTime + 10;
      }
      this.npcs.blast(target.x, target.z, 6, 8);
      this.onUse?.('petir', target.x, target.z);
    }
  }

  private slamImpact(): void {
    const pp = this.player.renderPos;
    const fy = this.player.feetY;
    const R = 15;
    this.ring.position.set(pp.x, fy + 0.08, pp.z);
    this.ringT = 0;
    this.shake = Math.max(this.shake, 0.7);
    this.sfx.boom(1);
    for (let k = 0; k < 70; k++) {
      const a = Math.random() * Math.PI * 2;
      _v.set(pp.x + Math.cos(a) * 1.2, fy + 0.2, pp.z + Math.sin(a) * 1.2);
      this.sparks.emit(_v, _v2.set(Math.cos(a) * 9, 2.5, Math.sin(a) * 9), k % 3 ? _c.set('#9c8a72').multiplyScalar(0.55) : COL.kuat, 0.9, 2, 4);
    }
    for (const v of this.vehicles.vehicles) {
      if (v === this.vehicles.current) continue;
      _v.subVectors(v.currPos, pp);
      _v.y = 0;
      const d = _v.length();
      if (d > R || Math.abs(v.currPos.y - fy) > 4) continue;
      this.vehicles.releaseFromTraffic(v);
      const k = 1 - d / R;
      const m = v.body.mass();
      _v.normalize();
      v.body.applyImpulse({ x: _v.x * m * 13 * k, y: m * 7 * k, z: _v.z * m * 13 * k }, true);
      v.body.applyTorqueImpulse({ x: -_v.z * m * 3 * k, y: 0, z: _v.x * m * 3 * k }, true);
      v.alarmUntil = this.vehicles.simTime + 12;
    }
    this.npcs.blast(pp.x, pp.z, 11, 10);
    this.onUse?.('kuat', pp.x, pp.z);
  }

  private makeBolt(a: THREE.Vector3, b: THREE.Vector3): void {
    if (this.bolt) {
      this.bolt.geometry.dispose(); this.boltGlow!.geometry.dispose();
      this.group.remove(this.bolt, this.boltGlow!);
    }
    if (!Number.isFinite(a.x + a.y + a.z + b.x + b.y + b.z + this.player.facing)) return;
    // sasaran terlalu dekat/tidak sah (contoh: terbidik ke dinding di depan muka) - panah 2 m ke depan
    if (!(a.distanceTo(b) > 1.5)) b = a.clone().add(_v3.set(Math.sin(this.player.facing) * 2, -0.3, Math.cos(this.player.facing) * 2));
    const pts: THREE.Vector3[] = [];
    const n = 14;
    const len = a.distanceTo(b);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = a.clone().lerp(b, t);
      if (i > 0 && i < n) p.add(_v3.randomDirection().multiplyScalar(len * 0.035 * Math.sin(t * Math.PI) + 0.15));
      pts.push(p);
    }
    const path = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 0; i < n; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
    this.bolt = new THREE.Mesh(new THREE.TubeGeometry(path, n * 2, 0.05, 5, false), this.boltMat);
    this.boltGlow = new THREE.Mesh(new THREE.TubeGeometry(path, n * 2, 0.28, 6, false), this.boltGlowMat);
    this.bolt.frustumCulled = this.boltGlow.frustumCulled = false;
    this.group.add(this.bolt, this.boltGlow);
    this.boltT = 0;
  }

  // ---------------------------------------------------------------- telekinesis
  private grab(): void {
    const pp = this.player.renderPos;
    const o = this.camera.position;
    this.camera.getWorldDirection(_dir);
    let best: Vehicle | null = null, bestScore = 1e9;
    for (const v of this.vehicles.vehicles) {
      if (v === this.vehicles.current || v.kind === 'boat') continue;
      if (v.currPos.distanceTo(pp) > 45) continue;
      _v.subVectors(v.currPos, o);
      const along = _v.dot(_dir);
      if (along < 2) continue;
      const perp = _v.addScaledVector(_dir, -along).length();
      if (perp > v.spec.length * 0.6 + 2.5) continue;
      const score = perp + along * 0.05;
      if (score < bestScore) { bestScore = score; best = v; }
    }
    if (!best) {
      this.vehicles.say('Tiada kenderaan di sasaran. Halakan tengah skrin pada kereta.');
      return;
    }
    this.meter.spend(POWER_INFO.telekinesis.cost, 0);
    this.held = best;
    this.vehicles.releaseFromTraffic(best);
    best.body.setGravityScale(0, true);
    best.body.wakeUp();
    this.player.armPose = 'hold';
    this.sfx.whoosh();
    this.onUse?.('telekinesis', best.currPos.x, best.currPos.z);
  }

  private releaseHeld(throwIt: boolean): void {
    const v = this.held!;
    this.held = null;
    v.body.setGravityScale(1, true);
    if (throwIt) {
      this.camera.getWorldDirection(_dir);
      v.body.setLinvel({ x: _dir.x * 34, y: _dir.y * 34 + 4, z: _dir.z * 34 }, true);
      v.body.setAngvel({ x: (Math.random() - 0.5) * 3, y: (Math.random() - 0.5) * 3, z: (Math.random() - 0.5) * 3 }, true);
      v.alarmUntil = this.vehicles.simTime + 10;
      this.sfx.whoosh();
      this.meter.cooldown = POWER_INFO.telekinesis.cooldown;
    }
    this.player.armPose = null;
    this.aura.visible = false;
    this.sfx.setLoop('minda', 0);
  }

  // ---------------------------------------------------------------- fizik 60Hz
  fixedUpdate(dt: number): void {
    const pp = this.player.renderPos;
    if (this.held) {
      const v = this.held;
      this.camera.getWorldDirection(_dir);
      _v.copy(pp).addScaledVector(_dir, 9).addScaledVector(UP, 2.5);
      const minY = groundHeight(_v.x, _v.z) + 2.2;
      if (_v.y < minY) _v.y = minY;
      const lv = v.body.linvel();
      const m = v.body.mass();
      const want = _v2.subVectors(_v, v.currPos).multiplyScalar(4);
      if (want.length() > 25) want.setLength(25);
      const k = Math.min(1, dt * 8);
      v.body.applyImpulse({ x: (want.x - lv.x) * m * k, y: (want.y - lv.y) * m * k, z: (want.z - lv.z) * m * k }, true);
      const av = v.body.angvel();
      v.body.setAngvel({ x: av.x * 0.92, y: av.y * 0.92 + 0.02, z: av.z * 0.92 }, true);
    }
    if (this.power === 'perisai' && this.active) {
      const R = 2.4;
      for (const v of this.vehicles.vehicles) {
        if (v === this.vehicles.current) continue;
        _v.subVectors(v.currPos, pp);
        const reach = R + v.spec.length * 0.45;
        const d = _v.length();
        if (d > reach || d < 0.01) continue;
        const m = v.body.mass();
        _v.normalize();
        const lv = v.body.linvel();
        const inward = -(lv.x * _v.x + lv.y * _v.y + lv.z * _v.z);
        const push = (reach - d) * 6 + Math.max(0, inward) * 1.2;
        v.body.applyImpulse({ x: _v.x * m * push * dt * 10, y: m * 0.5 * dt * 10, z: _v.z * m * push * dt * 10 }, true);
        this.vehicles.releaseFromTraffic(v);
      }
      this.npcs.shove(pp.x, pp.z, 3);
    }
    if (this.power === 'laju' && this.active && this.player.speed > 12) this.npcs.shove(pp.x, pp.z, 2.2);
  }

  hud(): PowerHud {
    const id = this.power;
    if (!id) return { visible: false, name: '', energy: 0, cooldown: 0, active: false, hint: '' };
    const info = POWER_INFO[id];
    return {
      visible: true,
      name: info.name,
      energy: this.meter.energy,
      cooldown: info.cooldown > 0 ? this.meter.cooldown / info.cooldown : 0,
      active: this.active || !!this.held,
      hint: info.hint,
    };
  }

  /** untuk ujian */
  get particleCount(): number { return this.sparks.alive; }
}
