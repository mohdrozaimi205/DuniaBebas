import * as THREE from 'three';
import type { Physics } from '../core/physics';
import type { Input } from '../core/input';
import type { EventBus, CrimeEvent } from '../core/events';
import type { Player } from '../player/player';
import type { VehicleSystem } from '../vehicles/system';
import type { Vehicle } from '../vehicles/vehicle';
import type { NpcSystem } from '../npc/system';
import type { Sfx } from '../audio/sfx';
import { groundHeight, LANDMARK_NAMES, type Landmark, type LandmarkId } from '../world/layout';
import { Wanted, CRIME_LABEL } from './wanted';
import { PoliceSystem } from './police';
import { SmokeBombs } from './tools';
import { Heist, HEIST_ZONE, arrestFine, clinicFee } from './heist';
import type { Blip } from '../ui/minimap';

const SHIRTS = ['#c0392b', '#2980b9', '#27ae60', '#f39c12', '#8e44ad', '#ecf0f1', '#34495e', '#16a085', '#d35400', '#f06292', '#212121'];
const PANTS = ['#2a2c33', '#3b4a6b', '#5b4a3a', '#1d1d1d', '#6d6d6d', '#c8b28a'];
const BUTIK_PRICE = 40;
const MASK_COLOR = '#1c1c1e';

const LANDMARK_COLOR: Record<LandmarkId, string> = { bank: '#35d07f', balai: '#4d8dff', klinik: '#ff5a5a', butik: '#c77dff' };

export interface CrimeHud {
  level: number;
  searching: boolean;
  searchProgress: number;
  seen: boolean;
  arrest: number;
  heist: { state: string; progress: number; bag: number };
  smoke: number;
  smokeRefill: number;
  masked: boolean;
  pursuit: number;
}

/**
 * Pengarah jenayah: dengar peristiwa jenayah -> tahap dikehendaki; polis; alat 1–4;
 * rompak bank; ditangkap (Balai Polis) atau pengsan (Klinik).
 */
export class CrimeDirector {
  readonly wanted = new Wanted();
  readonly police: PoliceSystem;
  readonly smoke: SmokeBombs;
  readonly heist = new Heist();
  readonly landmarks: Record<LandmarkId, Landmark>;
  masked = false;
  private unmaskedLook: Player['look'] | null = null;
  private punchT = 0;
  private punchCd = 0;
  private noteCd = 0;
  private lastHealth = new WeakMap<Vehicle, number>();
  private rammCd = 0;
  private lastVehicle: Vehicle | null = null;
  /** urutan skrin ditangkap/klinik */
  private seq: { kind: 'tangkap' | 'klinik'; t: number; done: boolean; surrendered: boolean } | null = null;
  private screen = document.getElementById('crime-screen');
  private nearLandmark: Landmark | null = null;
  time = 0;
  /** dipanggil bila rupa pemain ditukar oleh sistem ini (topeng/butik) */
  onLook: (() => void) | null = null;

  constructor(
    physics: Physics,
    scene: THREE.Scene,
    private player: Player,
    private vehicles: VehicleSystem,
    private npcs: NpcSystem,
    private sfx: Sfx,
    private events: EventBus,
    camera: THREE.Camera,
    landmarks: Landmark[],
    presetId: string,
  ) {
    this.landmarks = Object.fromEntries(landmarks.map((l) => [l.id, l])) as Record<LandmarkId, Landmark>;
    this.smoke = new SmokeBombs(scene);
    this.police = new PoliceSystem(physics, scene, player, vehicles, sfx, this.wanted, camera, presetId);
    this.police.blocker = (a, b) => this.smoke.blocks(a, b);
    this.police.onSay = (t) => this.say(t, 2.5);
    this.police.onBusted = () => this.begin('tangkap', false);
    this.wanted.onChange = (lvl, prev) => {
      if (lvl > prev && lvl >= 3 && prev < 3) this.say('Tahap dikehendaki naik! Polis pasang sekatan jalan.', 3);
      if (lvl === 4 && prev < 4) this.say('Unit Khas polis dihantar!', 3);
      if (lvl === 5 && prev < 5) this.say('Helikopter polis di udara - cari tempat berbumbung!', 3);
      if (lvl === 0 && prev > 0 && !this.seq) {
        this.say('Anda berjaya meloloskan diri. Polis berhenti mencari.', 3.5);
        this.sfx.chime(false);
      }
    };
    this.wanted.onReport = (k) => this.say(k === 'rompak_bank' ? 'Penggera bank sampai ke balai - polis dalam perjalanan!' : `Orang awam melaporkan: ${CRIME_LABEL[k]}.`, 2.5);
    events.on('jenayah', (e) => this.onCrime(e));
    vehicles.onEnter = (v) => this.onEnter(v);
    const bank = this.landmarks.bank;
    vehicles.extraAlarm = () => (this.heist.state === 'rompak' || (this.heist.state === 'lari' && this.wanted.chaseTime < 40)) && bank
      ? Math.hypot(this.player.renderPos.x - bank.x, this.player.renderPos.z - bank.z) : null;
  }

  private say(text: string, seconds = 3): void {
    this.events.emit('subtitle', { text, seconds });
  }

  get frozen(): boolean { return !!this.seq; }

  private onCrime(e: CrimeEvent): void {
    if (this.seq) return;
    let w: 'polis' | 'awam' | 'tiada';
    const alarm = this.vehicles.vehicles.some((v) => v.alarmUntil > this.vehicles.simTime && Math.hypot(v.currPos.x - e.x, v.currPos.z - e.z) < 5);
    // bank: penggera senyap ke balai - polis tahu selepas beberapa saat
    if (e.type === 'rompak_bank') w = 'awam';
    else if (this.police.witnesses(e.x, e.z)) w = 'polis';
    else if (alarm || this.npcs.nearby(new THREE.Vector3(e.x, 0, e.z), 25) > 0) w = 'awam';
    else w = 'tiada';
    const counted = this.wanted.crime(e.type, e.x, e.z, w, e.type === 'rompak_bank' ? 6 : this.masked ? 6 : 3);
    if (!counted) {
      if (w === 'tiada' && this.noteCd <= 0) { this.say('Tiada saksi.', 1.5); this.noteCd = 12; }
      return;
    }
    if (this.noteCd > 0) return;
    this.noteCd = 3;
    if (w === 'polis') this.say(`Polis nampak: ${CRIME_LABEL[e.type]}!`, 2);
    else if (!this.wanted.active) this.say(this.masked ? 'Saksi nampak orang bertopeng... mereka menelefon polis.' : 'Saksi sedang menelefon polis...', 2.5);
  }

  private onEnter(v: Vehicle): void {
    if (this.police.isPoliceVehicle(v)) {
      const p = v.currPos;
      this.events.emit('jenayah', { type: 'curi_polis', x: p.x, z: p.z, time: this.time });
    }
    if (this.lastVehicle && v !== this.lastVehicle && this.wanted.disguise('kenderaan')) {
      this.say('Tukar kenderaan tanpa dilihat - polis hilang jejak!', 2.5);
    }
    this.lastVehicle = v;
  }

  /** Pemain hampir tempat khas yang guna kekunci E? */
  wantsE(): boolean {
    const l = this.nearLandmark;
    return !!l && (l.id === 'bank' || l.id === 'butik') && this.vehicles.state === 'foot';
  }

  private begin(kind: 'tangkap' | 'klinik', surrendered: boolean): void {
    if (this.seq) return;
    this.seq = { kind, t: 0, done: false, surrendered };
    if (this.screen) {
      this.screen.querySelector('h2')!.textContent = kind === 'tangkap' ? (surrendered ? 'MENYERAH DIRI' : 'DITANGKAP') : 'PENGSAN';
      this.screen.querySelector('p')!.textContent = kind === 'tangkap' ? 'Polis membawa anda ke balai...' : 'Ambulans membawa anda ke klinik...';
      this.screen.className = kind === 'tangkap' ? 'tangkap' : 'klinik';
    }
  }

  private finishSequence(): void {
    const s = this.seq!;
    const lost = this.heist.fail();
    this.vehicles.forceExit();
    this.police.reset();
    this.wanted.clear();
    this.smoke.reset();
    if (this.masked) this.toggleMask(true);
    let msg: string;
    const where = s.kind === 'tangkap' ? this.landmarks.balai : this.landmarks.klinik;
    if (s.kind === 'tangkap') {
      const fine = arrestFine(this.player.money, s.surrendered);
      this.player.money -= fine;
      msg = `Denda RM ${fine}. Anda dilepaskan di ${LANDMARK_NAMES.balai}.`;
    } else {
      const fee = clinicFee(this.player.money);
      this.player.money -= fee;
      this.player.health = 100;
      msg = `Bayaran rawatan RM ${fee}. Anda dirawat di ${LANDMARK_NAMES.klinik}.`;
    }
    if (lost > 0) msg += ` Beg wang RM ${lost.toLocaleString('ms-MY')} dirampas.`;
    if (where) {
      this.player.teleport(new THREE.Vector3(where.fx, groundHeight(where.fx, where.fz), where.fz));
      this.player.facing = Math.atan2(where.fx - where.x, where.fz - where.z);
    }
    this.player.health = Math.max(this.player.health, 60);
    this.player.sinceHurt = 99;
    if (this.screen) this.screen.querySelector('p')!.textContent = msg;
    s.done = true;
  }

  private toggleMask(silent = false): void {
    if (!this.masked) {
      this.unmaskedLook = this.player.look;
      const l = this.player.look;
      this.player.setLook({ ...l, outfit: { ...(l.outfit ?? {}), mask: MASK_COLOR } });
      this.masked = true;
      if (!silent) this.say('Topeng dipakai. Saksi lambat cam anda.', 2);
    } else {
      if (this.unmaskedLook) this.player.setLook(this.unmaskedLook);
      this.masked = false;
      if (!silent) {
        if (this.wanted.disguise('topeng')) this.say('Topeng dibuang tanpa dilihat - polis keliru (-1 bintang).', 3);
        else this.say(this.wanted.active && !this.wanted.searching ? 'Topeng dibuang... tetapi polis sedang nampak anda!' : 'Topeng dibuka.', 2);
      }
    }
    this.onLook?.();
  }

  /** Rupa pemain ditukar dari luar (pilih watak): topeng hilang */
  lookReset(): void {
    this.masked = false;
    this.unmaskedLook = null;
  }

  private butik(): void {
    if (this.wanted.active && !this.wanted.searching) {
      this.say('Polis sedang nampak anda! Hilangkan diri dulu sebelum tukar baju.', 2.5);
      return;
    }
    if (this.player.money < BUTIK_PRICE) { this.say(`Tukar baju: RM ${BUTIK_PRICE}. Wang tidak cukup.`, 2); return; }
    this.player.money -= BUTIK_PRICE;
    const base = this.masked && this.unmaskedLook ? this.unmaskedLook : this.player.look;
    const pick = <T,>(a: T[], not?: T) => { let x = a[Math.floor(Math.random() * a.length)]; if (x === not) x = a[(a.indexOf(x) + 1) % a.length]; return x; };
    const look = { ...base, shirt: pick(SHIRTS, base.shirt), pants: pick(PANTS, base.pants) };
    if (this.masked) { this.unmaskedLook = look; this.player.setLook({ ...look, outfit: { ...(look.outfit ?? {}), mask: MASK_COLOR } }); } else this.player.setLook(look);
    this.sfx.door();
    this.onLook?.();
    if (this.wanted.disguise('baju')) this.say(`Baju baharu (RM ${BUTIK_PRICE}) - polis tidak cam anda lagi (-2 bintang).`, 3);
    else this.say(`Baju baharu! RM ${BUTIK_PRICE}.`, 2);
  }

  /**
   * Dipanggil setiap frame selepas kuasa. Pulangkan teks gesaan (E) atau ''.
   */
  update(dt: number, input: Input | null, playing: boolean, night: number): string {
    this.time += dt;
    this.noteCd -= dt;
    this.punchCd -= dt;
    this.rammCd -= dt;
    let prompt = '';
    const pp = this.player.renderPos;
    const onFoot = this.vehicles.state === 'foot';

    // ---- skrin ditangkap / klinik ----
    if (this.seq) {
      const s = this.seq;
      s.t += dt;
      if (this.screen) {
        this.screen.classList.remove('hidden');
        this.screen.style.opacity = String(Math.min(1, s.t / 0.5, Math.max(0, (4.2 - s.t) / 0.6)));
      }
      if (s.t > 1.0 && !s.done) this.finishSequence();
      if (s.t > 4.2) { this.seq = null; this.screen?.classList.add('hidden'); }
      this.police.update(dt, night);
      this.smoke.update(dt);
      return '';
    }

    // ---- tempat khas berhampiran ----
    this.nearLandmark = null;
    for (const l of Object.values(this.landmarks)) {
      if (Math.hypot(pp.x - l.x, pp.z - l.z) < 3.2) { this.nearLandmark = l; break; }
    }
    const nl = this.nearLandmark;
    if (playing && onFoot && nl) {
      if (nl.id === 'bank') {
        if (this.heist.canStart()) prompt = `E — Rompak ${LANDMARK_NAMES.bank} (peti besi ~RM ${this.heist.vault.toLocaleString('ms-MY')})`;
        else if (this.heist.state === 'tutup') prompt = `Bank dikawal ketat. Cuba lagi dalam ${Math.ceil(this.heist.cooldown / 60)} minit.`;
        if (input?.wasPressed('KeyE') && this.heist.start()) {
          this.events.emit('jenayah', { type: 'rompak_bank', x: nl.x, z: nl.z, time: this.time });
          this.npcs.panic(nl.x, nl.z, 35);
          this.say('Rompakan bermula! Penggera berbunyi - polis tiba tidak lama lagi. Kekal dekat pintu bank!', 3.5);
        }
      } else if (nl.id === 'butik') {
        prompt = `E — Tukar baju di ${LANDMARK_NAMES.butik} (RM ${BUTIK_PRICE})`;
        if (input?.wasPressed('KeyE')) this.butik();
      }
    }

    // ---- alat 1–4 ----
    if (playing && input) {
      if (input.wasPressed('Digit1') && onFoot && !this.player.flying && this.punchCd <= 0) {
        this.punchCd = 0.55;
        this.punchT = 0.28;
        this.sfx.punch();
        const f = this.player.facing;
        if (this.police.punchOfficer(pp.x, pp.z, f)) {
          this.events.emit('jenayah', { type: 'serang_polis', x: pp.x, z: pp.z, time: this.time });
        } else {
          const r = this.npcs.punch(pp.x, pp.z, f);
          if (r === 'dewasa') this.events.emit('jenayah', { type: 'serang_orang', x: pp.x, z: pp.z, time: this.time });
          else if (r === 'budak') this.say('Tidak! Kanak-kanak bukan sasaran. Mereka lari.', 2);
        }
      }
      if (input.wasPressed('Digit2') && onFoot) {
        if (this.smoke.throw(pp.x, pp.z)) { this.sfx.hiss(); this.say('Bom asap! Polis tidak dapat melihat anda dalam asap.', 2); }
        else this.say(`Bom asap habis. Satu lagi dalam ${Math.ceil((1 - this.smoke.refillProgress) * 75)} saat.`, 2);
      }
      if (input.wasPressed('Digit3') && onFoot) this.toggleMask();
      if (input.wasPressed('Digit4')) {
        if (this.wanted.active) this.begin('tangkap', true);
        else this.say('Anda tidak dikehendaki polis.', 1.5);
      }
    }
    if (this.punchT > 0) {
      this.punchT -= dt;
      this.player.armPose = this.punchT > 0 ? 'cast' : null;
    }

    // ---- rempuh kereta polis ----
    const cur = this.vehicles.current;
    if (cur && this.vehicles.state === 'driving') {
      const prev = this.lastHealth.get(cur) ?? cur.health;
      if (prev - cur.health > 3 && this.rammCd <= 0) {
        const hitPolice = this.police.units.some((u) => u.v !== cur && u.mode !== 'spare' && u.v.currPos.distanceTo(cur.currPos) < cur.spec.length + 1.8);
        if (hitPolice) {
          this.rammCd = 3;
          this.events.emit('jenayah', { type: 'rempuh_polis', x: cur.currPos.x, z: cur.currPos.z, time: this.time });
        }
      }
      this.lastHealth.set(cur, cur.health);
    }

    // ---- polis & tahap ----
    if (playing) {
      this.police.update(dt, night);
      this.wanted.update(dt, this.police.seen, pp.x, pp.z);
      this.smoke.update(dt);
      // rompakan
      const bank = this.landmarks.bank;
      const inZone = !!bank && onFoot && Math.hypot(pp.x - bank.x, pp.z - bank.z) < HEIST_ZONE;
      const ev = this.heist.update(dt, inZone, this.wanted.active);
      if (ev === 'penuh') { this.sfx.chime(true); this.say(`Beg penuh: RM ${this.heist.bag.toLocaleString('ms-MY')}! Lari dan hilangkan diri daripada polis.`, 4); }
      else if (ev === 'tinggal') this.say(`Anda lari dengan RM ${this.heist.bag.toLocaleString('ms-MY')}. Hilangkan diri daripada polis!`, 3.5);
      else if (ev === 'kosong') this.say('Anda lari terlalu awal - beg kosong.', 3);
      else if (ev === 'berjaya') {
        this.player.money += this.heist.payout;
        this.sfx.chime(true);
        this.say(`Berjaya! RM ${this.heist.payout.toLocaleString('ms-MY')} kini milik anda.`, 4);
      }
      // nyawa: pulih perlahan bila tidak dikehendaki; 0 = pengsan
      this.player.sinceHurt += dt;
      if (!this.wanted.active && this.player.sinceHurt > 6 && this.player.health < 100) this.player.health = Math.min(100, this.player.health + dt * 2);
      if (this.player.health <= 0) this.begin('klinik', false);
    }
    return prompt;
  }

  hud(): CrimeHud {
    return {
      level: this.wanted.level,
      searching: this.wanted.searching,
      searchProgress: this.wanted.searchProgress,
      seen: this.police.seen,
      arrest: this.police.arrest,
      heist: { state: this.heist.state, progress: this.heist.progress, bag: this.heist.bag },
      smoke: this.smoke.count,
      smokeRefill: this.smoke.refillProgress,
      masked: this.masked,
      pursuit: this.police.pursuitCount,
    };
  }

  /** Titik peta mini: polis + tempat khas */
  blips(time: number): Blip[] {
    const out: Blip[] = [];
    for (const l of Object.values(this.landmarks)) out.push({ x: l.fx, z: l.fz, color: LANDMARK_COLOR[l.id], size: 4.5, label: LANDMARK_NAMES[l.id] });
    const flash = Math.floor(time * 4) % 2 === 0;
    for (const b of this.police.blips()) {
      if (b.kind === 'car') out.push({ x: b.x, z: b.z, color: this.wanted.active ? (flash ? '#ff3b3b' : '#3b7bff') : '#5d8bff', size: 4 });
      else if (b.kind === 'block') out.push({ x: b.x, z: b.z, color: '#ffa000', size: 4.5 });
      else if (b.kind === 'officer') out.push({ x: b.x, z: b.z, color: '#7fb0ff', size: 2.6 });
      else out.push({ x: b.x, z: b.z, color: '#ffffff', size: 5.5 });
    }
    return out;
  }
}
