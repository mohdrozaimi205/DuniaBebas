import * as THREE from 'three';
import type { Input } from '../core/input';
import type { EventBus } from '../core/events';
import type { Sfx } from '../audio/sfx';
import type { Player } from '../player/player';
import type { VehicleSystem } from '../vehicles/system';
import type { PowerSystem } from '../powers/powers';
import { Sparks } from '../powers/powers';
import { buildHumanoid } from '../characters/humanoid';
import { MISSIONS, MissionState, type MissionDef, type Step } from './missions';

export interface MissionHud { title: string; text: string; timer: string; progress: number; dist: string; idle: string }

const KIND_COLOR: Record<Step['kind'], string> = { reach: '#4cc9f0', hold: '#ffd166', power: '#ff4fd8', shield: '#5ff5e0' };
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _c = new THREE.Color();

function beamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color() }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 uColor; uniform float uTime; varying vec2 vUv;
      void main(){
        float a = pow(1.0 - vUv.y, 2.0) * (0.55 + 0.15 * sin(uTime * 4.0));
        a += smoothstep(0.96, 1.0, fract(vUv.y * 6.0 - uTime * 0.8)) * (1.0 - vUv.y) * 0.4;
        gl_FragColor = vec4(uColor * 1.6, a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
  });
}

/** Menjalankan tugas watak: penanda, kesan (api, pesakit, kotak), HUD, ganjaran. */
export class MissionRunner {
  state: MissionState | null = null;
  private def: MissionDef | null = null;
  private group = new THREE.Group();
  private beam: THREE.Mesh;
  private beamMat = beamMaterial();
  private disc: THREE.Mesh;
  private ring: THREE.Mesh;
  private ringMat = new THREE.MeshBasicMaterial({ color: '#4cc9f0', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  private fx = new Sparks(500);
  private crate: THREE.Mesh;
  private cabinet: THREE.Mesh;
  private patient: THREE.Group;
  private flames: THREE.Group;
  private flameMat: THREE.ShaderMaterial;
  private time = 0;
  private spraying = false;
  private lastStep = -1;
  private resultMsg = '';
  private resultT = 0;

  constructor(scene: THREE.Scene, private player: Player, private vehicles: VehicleSystem, private powers: PowerSystem, private sfx: Sfx, private events: EventBus) {
    scene.add(this.group);
    this.group.add(this.fx.points);
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 28, 1, true).translate(0, 0.5, 0), this.beamMat);
    this.disc = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2), this.ringMat);
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 8, 48), this.ringMat);
    for (const m of [this.beam, this.disc, this.ring]) { m.frustumCulled = false; m.renderOrder = 4; this.group.add(m); }
    const wood = new THREE.MeshStandardMaterial({ color: '#9b7447', roughness: 0.8 });
    this.crate = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.9), wood);
    this.crate.castShadow = true;
    this.group.add(this.crate);
    this.cabinet = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.6, 0.6), new THREE.MeshStandardMaterial({ color: '#4f6d5a', roughness: 0.6, metalness: 0.3 }));
    this.cabinet.castShadow = true;
    this.group.add(this.cabinet);
    const h = buildHumanoid({ skin: '#c99271', shirt: '#6a994e', pants: '#3d405b', shoes: '#222', hair: '#1c1410', hairStyle: 'pendek', body: 'lelaki' }, 0.5);
    this.patient = new THREE.Group();
    h.mesh.rotation.x = -Math.PI / 2;
    h.mesh.position.set(0, 0.12, 0.9);
    this.patient.add(h.mesh);
    this.group.add(this.patient);
    // api: kon bercahaya yang berkelip (tiada lampu tambahan)
    this.flameMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; uniform float uTime; void main(){ vUv = uv; vec3 p = position; p.x += sin(uTime*9.0 + p.y*3.0) * 0.08 * p.y; p.z += cos(uTime*7.0 + p.y*2.0) * 0.08 * p.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.0); }',
      fragmentShader: 'varying vec2 vUv; uniform float uTime; void main(){ float t = vUv.y; vec3 c = mix(vec3(1.0,0.85,0.3), vec3(1.0,0.25,0.02), t); float a = (1.0 - t) * (0.75 + 0.25*sin(uTime*13.0 + vUv.x*20.0)); gl_FragColor = vec4(c*2.2, a); }',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    });
    this.flames = new THREE.Group();
    const fg = new THREE.ConeGeometry(0.55, 2.2, 10, 4, true).translate(0, 1.1, 0);
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(fg, this.flameMat);
      m.position.set((i - 3) * 0.6, 0, (i % 2) * 0.5);
      m.scale.setScalar(0.7 + ((i * 37) % 10) / 15);
      m.renderOrder = 5;
      this.flames.add(m);
    }
    const tong = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.5, 1.4), new THREE.MeshStandardMaterial({ color: '#2b2522', roughness: 1 }));
    tong.position.y = 0.25;
    this.flames.add(tong);
    this.group.add(this.flames);
    this.hideAll();
    powers.onUse = (id, x, z) => {
      if (!this.state) return;
      const r = this.state.powerUsed(id, x, z);
      if (r !== 'none') this.onProgress(r);
    };
  }

  private hideAll(): void {
    this.beam.visible = this.disc.visible = this.ring.visible = false;
    this.crate.visible = this.cabinet.visible = this.patient.visible = this.flames.visible = false;
  }

  /** Tukar tugas ikut watak; batalkan tugas yang sedang berjalan. */
  setMission(id: string | null): void {
    this.cancel(false);
    this.def = id ? MISSIONS[id] ?? null : null;
  }

  get title(): string { return this.def?.title ?? ''; }

  start(): void {
    if (!this.def) return;
    const def: MissionDef = structuredClone(this.def);
    // langkah 'kereta diletak terdekat' - pilih kereta sebenar 40–220 m dari pemain
    const pp = this.player.renderPos;
    for (const s of def.steps) {
      if (s.dyn !== 'parkedCar') continue;
      const cands = this.vehicles.vehicles.filter((v) => this.vehicles.roles.get(v) === 'parked' && v.kind === 'car'
        && v.currPos.distanceTo(pp) > 40 && v.currPos.distanceTo(pp) < 220);
      const v = cands.length ? cands[Math.floor(Math.random() * cands.length)] : this.vehicles.vehicles.find((o) => this.vehicles.roles.get(o) === 'parked');
      if (v) { s.x = v.currPos.x; s.z = v.currPos.z; }
    }
    this.state = new MissionState(def);
    this.lastStep = -1;
    this.sfx.chime(false);
    this.events.emit('subtitle', { text: `Tugas: ${def.title}. ${def.intro}`, seconds: 5 });
  }

  cancel(say = true): void {
    if (this.state && say) this.events.emit('subtitle', { text: 'Tugas dibatalkan.', seconds: 2 });
    this.state = null;
    this.hideAll();
    if (this.spraying) { this.spraying = false; this.sfx.setSpray(false); }
  }

  private onProgress(r: 'step' | 'done' | 'fail'): void {
    if (r === 'step') { this.sfx.chime(false); return; }
    const def = this.state!.def;
    if (r === 'done') {
      this.player.money += def.reward;
      this.sfx.chime(true);
      this.resultMsg = `Tugas selesai: ${def.title}  +RM${def.reward}`;
      this.events.emit('subtitle', { text: `${this.resultMsg}. Tekan J untuk tugas lagi.`, seconds: 4 });
    } else {
      this.resultMsg = 'Masa tamat';
      this.events.emit('subtitle', { text: 'Masa tamat! Tekan J untuk cuba lagi.', seconds: 4 });
    }
    this.resultT = 4;
    this.state = null;
    this.hideAll();
    if (this.spraying) { this.spraying = false; this.sfx.setSpray(false); }
  }

  private mode(): 'foot' | 'car' | 'boat' | 'moto' | 'other' {
    const v = this.vehicles.current;
    if (this.vehicles.state === 'foot') return 'foot';
    if (this.vehicles.state !== 'driving' || !v) return 'other';
    return v.kind === 'boat' ? 'boat' : v.kind === 'moto' ? 'moto' : 'car';
  }

  update(dt: number, input: Input | null, playing: boolean, camPos: THREE.Vector3): void {
    this.time += dt;
    this.resultT -= dt;
    if (playing && input && this.def && input.wasPressed('KeyJ')) {
      if (this.state) this.cancel(); else this.start();
    }
    const st = this.state;
    const s = st?.current ?? null;
    const holding = !!input && input.down('KeyE');
    if (st && s && playing) {
      const mode = this.mode();
      const p = mode === 'foot' || mode === 'other' ? this.player.renderPos : this.vehicles.current!.currPos;
      const before = st.step;
      const r = st.tick(dt, p, mode, holding, this.powers.active);
      if (r !== 'none') this.onProgress(r);
      // pancutan air bomba
      const spray = !!this.state && s.fx === 'fire' && st.step === before && holding && st.inside(s, p.x, p.y, p.z);
      if (spray !== this.spraying) { this.spraying = spray; this.sfx.setSpray(spray); }
      if (spray) {
        const pp = this.player.renderPos;
        this.player.facing = Math.atan2(s.x - pp.x, s.z - pp.z);
        this.player.armPose = 'hold';
        for (let k = 0; k < 4; k++) {
          _v.set(pp.x + Math.sin(this.player.facing) * 0.5, pp.y + 0.4, pp.z + Math.cos(this.player.facing) * 0.5);
          _v2.set(s.x - _v.x, 0, s.z - _v.z).normalize().multiplyScalar(9).setY(3.5);
          this.fx.emit(_v, _v2, _c.set('#bfe6ff').multiplyScalar(0.7), 0.7, 1.2, 9);
        }
      } else if (this.player.armPose === 'hold' && s.fx === 'fire') this.player.armPose = null;
    }
    this.drawMarker(camPos);
    this.fx.update(dt);
  }

  private drawMarker(camPos: THREE.Vector3): void {
    const st = this.state;
    const s = st?.current ?? null;
    if (!st || !s) { this.hideAll(); return; }
    const col = KIND_COLOR[s.kind];
    this.beamMat.uniforms.uColor.value.set(col);
    this.beamMat.uniforms.uTime.value = this.time;
    this.ringMat.color.set(col);
    const air = s.y !== undefined && s.y > 5;
    const by = MissionState.baseY(s);
    this.beam.visible = !air;
    this.disc.visible = !air;
    this.ring.visible = air;
    if (air) {
      this.ring.position.set(s.x, s.y!, s.z);
      this.ring.scale.setScalar(s.r);
      this.ring.lookAt(camPos.x, s.y!, camPos.z);
    } else {
      const rr = Math.min(s.r, 5) * 0.85;
      this.beam.position.set(s.x, by, s.z);
      this.beam.scale.set(rr, 45, rr);
      const near = Math.hypot(this.player.renderPos.x - s.x, this.player.renderPos.z - s.z) < s.r + 2;
      this.beam.visible = !near;
      this.disc.position.set(s.x, by + 0.06, s.z);
      this.disc.scale.setScalar(s.r);
    }
    // kesan setempat
    const stepChanged = st.step !== this.lastStep;
    this.lastStep = st.step;
    this.crate.visible = s.fx === 'crate';
    this.cabinet.visible = s.fx === 'spark';
    this.patient.visible = s.fx === 'injured';
    this.flames.visible = s.fx === 'fire';
    if (stepChanged) {
      this.flames.position.set(s.x, by, s.z - 3.5);
      this.crate.position.set(s.x + 1.2, by + 0.35, s.z);
      this.cabinet.position.set(s.x, by + 0.8, s.z);
      this.patient.position.set(s.x, by, s.z);
    }
    const progress = s.kind === 'hold' || s.kind === 'shield' ? st.holdT / (s.hold ?? 1) : 0;
    if (s.fx === 'fire') {
      // api mengecil bila disembur
      const k = 1 - progress * 0.85;
      this.flameMat.uniforms.uTime.value = this.time;
      this.flames.scale.set(1, Math.max(0.08, k), 1);
      for (let i = 0; i < Math.ceil(5 * k); i++) {
        _v.set(s.x + (Math.random() - 0.5) * 4, by + 0.2 + Math.random() * 1.5, s.z - 3.5 + (Math.random() - 0.5) * 1.5);
        this.fx.emit(_v, _v2.set(0, 2.5 + Math.random() * 2, 0), _c.setHSL(0.03 + Math.random() * 0.08, 1, 0.55), 0.8, 0.8);
      }
      if (Math.random() < 0.5) {
        _v.set(s.x + (Math.random() - 0.5) * 3, by + 2.5, s.z - 3.5);
        this.fx.emit(_v, _v2.set(0.4, 2, 0), _c.set('#3a3a3a').multiplyScalar(0.25), 2.5, 0.8);
      }
    } else if (s.fx === 'smoke') {
      _v.set(s.x, by + 1.3, s.z);
      if (Math.random() < 0.6) this.fx.emit(_v, _v2.set(0.2, 1.6, 0), _c.set('#777777').multiplyScalar(0.35), 2, 0.6);
    } else if (s.fx === 'spark' && Math.random() < 0.15) {
      _v.set(s.x, by + 1.7, s.z);
      for (let k = 0; k < 6; k++) this.fx.emit(_v, _v2.set(0, 2, 0), _c.set('#8fe9ff'), 0.4, 4, 9);
    }
  }

  /** Adakah tugas sedang perlukan kekunci E di tempat pemain berdiri? */
  wantsE(p: THREE.Vector3): boolean {
    const s = this.state?.current;
    return !!s && s.kind === 'hold' && this.state!.inside(s, p.x, p.y, p.z);
  }

  /** Penanda untuk peta mini. */
  blip(): { x: number; z: number } | null {
    const s = this.state?.current;
    return s ? { x: s.x, z: s.z } : null;
  }

  hud(focus: THREE.Vector3): MissionHud {
    const st = this.state;
    const s = st?.current;
    const idle = this.def && !st ? (this.resultT > 0 ? this.resultMsg + ' · ' : '') + `J — mula tugas: ${this.def.title}` : '';
    if (!st || !s) return { title: '', text: '', timer: '', progress: 0, dist: '', idle };
    const d = Math.hypot(focus.x - s.x, focus.z - s.z);
    const t = st.def.timeLimit ? Math.max(0, st.timeLeft) : 0;
    return {
      title: `${st.def.title} (${st.step + 1}/${st.def.steps.length})`,
      text: s.text + (s.kind === 'hold' ? ' — tahan E' : ''),
      timer: st.def.timeLimit ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : '',
      progress: s.kind === 'hold' || s.kind === 'shield' ? Math.min(1, st.holdT / (s.hold ?? 1)) : 0,
      dist: d > 8 ? `${Math.round(d)} m` : '',
      idle: '',
    };
  }
}
