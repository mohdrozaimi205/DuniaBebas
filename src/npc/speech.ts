import * as THREE from 'three';
import type { NpcSystem, Npc, ShoutKind } from './system';
import type { RoleDef } from '../characters/roles';
import type { Input } from '../core/input';

/**
 * Dialog orang ramai: gelembung cakap di atas kepala NPC yang boleh dibaca.
 * - Sembang sendiri (ikut waktu, cuaca, kanak-kanak)
 * - Tegur pemain bila dekat (ikut watak pemain)
 * - Reaksi: lari, jatuh, nyaris dilanggar, hon, kuasa
 * - Tekan E dekat seseorang untuk bersembang
 * Semua ayat ditulis asli dalam Bahasa Melayu.
 */

export interface SpeechContext {
  hour: number;
  weather: string; // cerah | berawan | mendung | hujan | ribut | jerebu
  role: RoleDef;
}

type Pool = readonly string[];

export const LINES = {
  umum: [
    'Jom minum teh tarik!', 'Bas lambat lagi ke ni?', 'Harga barang naik lagi...', 'Nanti singgah kedai mamak.',
    'Eh, kau dah makan?', 'Jalan sesak betul hari ni.', 'Hujung minggu ni nak balik kampung.', 'Wifi rumah aku lembab gila.',
    'Tengok laut tu, cantik!', 'Aku lupa bawa dompet...', 'Gaji masuk esok, alhamdulillah.', 'Kedai buku tu ada jualan murah.',
    'Kucing aku hilang semalam.', 'Nak cari parking pun susah.', 'Jom jogging kat Persiaran Pantai.', 'Bila nak siap jalan tu?',
  ],
  pagi: ['Selamat pagi!', 'Dah lambat nak masuk kerja!', 'Sarapan nasi lemak dulu.', 'Mengantuknya pagi ni...', 'Udara pagi segar betul.'],
  tengahari: ['Panasnya tengah hari ni!', 'Lunch kat mana hari ni?', 'Nak air sejuk...', 'Rehat sekejap lah.'],
  petang: ['Petang ni main bola, jom!', 'Lepas kerja terus balik.', 'Matahari dah nak terbenam.', 'Jom ronda tepi pantai.'],
  malam: ['Lewat dah ni, jom balik.', 'Lapar pula malam-malam ni.', 'Banyak bintang malam ni.', 'Mamak buka 24 jam kan?', 'Esok kerja awal...'],
  hujan: ['Alamak, hujan lebat!', 'Basah kuyup aku...', 'Mana payung aku?', 'Tunggu hujan reda dulu.'],
  ribut: ['Kilat kuat tu!', 'Takutnya bunyi guruh!', 'Cepat, cari tempat teduh!'],
  jerebu: ['Jerebu lagi, sesak nafas.', 'Pakai topeng muka, jerebu teruk.', 'Tak nampak menara pun hari ni.'],
  cerah: ['Cuaca cantik hari ni!', 'Langit biru, best!'],
  budak: [
    'Mak, nak aiskrim!', 'Jom main kejar-kejar!', 'Esok sekolah... malasnya.', 'Wah, kereta tu laju!',
    'Bila besar saya nak jadi superhero!', 'Ayah, dukung!', 'Saya dapat bintang dari cikgu!', 'Jom main kat Dataran!',
  ],
  tegur: ['Hai!', 'Apa khabar?', 'Assalamualaikum.', 'Hai, selamat datang ke Seri Bayu!', 'Hari yang baik, kan?'],
  sembang: [
    'Kalau nak buat tugas, tekan J tau.', 'Dengar cerita ada orang terbang atas menara malam tadi.',
    'Kedai mamak dekat Persiaran Pantai tu sedap!', 'Jangan bawa laju, ramai budak sekolah kat sini.',
    'Masjid Seri Bayu tu cantik waktu malam.', 'Kalau sesat, tekan M untuk tengok peta.',
    'Aku kerja kat Pusat Kewangan, penat betul.', 'Jeti tu tempat terbaik tengok matahari terbenam.',
    'Klinik Sejahtera buka sampai malam.', 'Hati-hati, kadang-kadang ada ribut petir waktu petang.',
  ],
  sembangBudak: ['Abang/kakak nak main dengan saya?', 'Saya tengah tunggu mak beli barang.', 'Tadi saya nampak kapal besar kat laut!'],
  flee: ['Tolong!', 'Lari!!', 'Apa tu?!', 'Bahaya!', 'Cepat, lari!'],
  hit: ['Aaaa!', 'Woaa!', 'Eh eh eh!'],
  getup: ['Aduh!', 'Hati-hati la!', 'Adoi, sakit punggung...', 'Apa ni?!', 'Nasib baik tak apa-apa.'],
  dodge: ['Woi! Perlahan sikit!', 'Nyaris!', 'Bawa elok-elok!', 'Hampir kena aku!'],
  honk: ['Ya, ya, sabar!', 'Hon-hon pula...', 'Okay, okay!', 'Bisinglah!'],
  kagum: ['Wah, hebatnya!', 'Macam dalam filem!', 'Kau nampak tu?!', 'Gila hebat!'],
} as const satisfies Record<string, Pool>;

/** Ayat bila pemain menghampiri, ikut watak pemain. */
export function greetFor(role: RoleDef, pick: <T>(a: readonly T[]) => T): string {
  if (role.category === 'hero') {
    return pick([`Wah! ${role.name}!`, `${role.name}! Boleh bergambar?`, `Itu ${role.name}! Hebat!`, `Terima kasih jaga Seri Bayu, ${role.name}!`]);
  }
  const byRole: Record<string, string[]> = {
    polis: ['Selamat petang, tuan.', 'Tuan, terima kasih jaga keselamatan.', 'Ada roadblock ke hari ni, tuan?'],
    bomba: ['Terima kasih, abang bomba!', 'Wah, bomba! Ada kebakaran ke?'],
    paramedik: ['Doktor, kepala saya pening sikit...', 'Terima kasih, paramedik!'],
    tentera: ['Tabik, tuan!', 'Wah, askar!'],
    pantai: ['Laut tenang ke hari ni?', 'Selamat bertugas!'],
    kastam: ['Ada barang seludup ke, encik?', 'Selamat bertugas, encik kastam.'],
    keselamatan: ['Selamat malam, pak guard.', 'Abang guard, mana tandas?'],
    penghantar: ['Eh, makanan saya dah sampai ke?', 'Bawa motor elok-elok, bang!'],
    pelancong: ['Welcome to Seri Bayu!', 'Nak saya tolong ambil gambar?'],
    mekanik: ['Bang, kereta saya bunyi pelik la.', 'Bengkel buka esok?'],
    petani: ['Sayur segar ada lagi?', 'Wah, rajin pak tani!'],
    peniaga: ['Barang ada diskaun tak hari ni?', 'Kedai buka pukul berapa?'],
    pelajar: ['Eh, dah siap kerja sekolah?', 'Jom study sama-sama!'],
    pejabat: ['Lambat balik kerja hari ni?', 'Hai, bos!'],
  };
  const list = byRole[role.id];
  return list && Math.random() < 0.6 ? pick(list) : pick(LINES.tegur);
}

/** Panggilan (label) untuk penutur. */
export function speakerLabel(npc: Pick<Npc, 'look'>, seed: number): string {
  if (npc.look.child) return 'Adik';
  const v = npc.look.variant; // 0 lelaki, 1 perempuan, 2 bertudung, 3 lelaki botak
  if (v === 3) return 'Pak Cik';
  if (v === 0) return seed % 3 === 0 ? 'Pak Cik' : 'Abang';
  return seed % 3 === 0 ? 'Mak Cik' : 'Kakak';
}

interface Bubble {
  el: HTMLDivElement;
  text: HTMLSpanElement;
  who: HTMLElement;
  npc: Npc | null;
  until: number;
}

const MAX_BUBBLES = 6;
const SHOW_DIST = 30;
const _v = new THREE.Vector3();

export class Speech {
  private layer: HTMLDivElement;
  private bubbles: Bubble[] = [];
  private time = 0;
  private ambientT = 2;
  private cooldown = new WeakMap<Npc, number>();
  private greeted = new WeakMap<Npc, number>();
  private chatTarget: Npc | null = null;
  /** jumlah ayat yang dipaparkan (untuk ujian) */
  said = 0;

  constructor(private npcs: NpcSystem) {
    this.layer = document.createElement('div');
    this.layer.id = 'speech';
    document.getElementById('hud')!.appendChild(this.layer);
    for (let i = 0; i < MAX_BUBBLES; i++) {
      const el = document.createElement('div');
      el.className = 'bubble hidden';
      const who = document.createElement('b');
      const text = document.createElement('span');
      el.append(who, text);
      this.layer.appendChild(el);
      this.bubbles.push({ el, who, text, npc: null, until: 0 });
    }
  }

  private pick<T>(a: readonly T[]): T { return a[Math.floor(Math.random() * a.length)]; }

  /** Paparkan ayat di atas kepala NPC. */
  say(a: Npc, text: string, secs = 3.2, force = false): boolean {
    if (!force && (this.cooldown.get(a) ?? 0) > this.time) return false;
    let b = this.bubbles.find((x) => x.npc === a) ?? this.bubbles.find((x) => !x.npc || x.until <= this.time);
    if (!b) {
      if (!force) return false;
      b = this.bubbles.reduce((m, x) => (x.until < m.until ? x : m));
    }
    b.npc = a;
    b.until = this.time + secs;
    b.who.textContent = speakerLabel(a, this.npcs.npcs.indexOf(a));
    b.text.textContent = text;
    b.el.classList.remove('hidden');
    b.el.classList.toggle('shout', LINES.flee.includes(text as never));
    this.cooldown.set(a, this.time + secs + 4);
    this.said++;
    return true;
  }

  private ambientLine(a: Npc, ctx: SpeechContext): string {
    if (a.look.child) return this.pick(LINES.budak);
    const r = Math.random();
    const w = ctx.weather;
    if ((w === 'hujan' || w === 'ribut' || w === 'jerebu' || w === 'cerah') && r < 0.3) return this.pick(LINES[w]);
    if (r < 0.6) {
      const h = ctx.hour;
      const p = h >= 6 && h < 11 ? LINES.pagi : h >= 11 && h < 15 ? LINES.tengahari : h >= 15 && h < 19.5 ? LINES.petang : LINES.malam;
      return this.pick(p);
    }
    return this.pick(LINES.umum);
  }

  private nearest(p: THREE.Vector3, r: number, filter: (a: Npc) => boolean): Npc | null {
    let best: Npc | null = null, bd = r * r;
    for (const a of this.npcs.npcs) {
      if (!a.active || !filter(a)) continue;
      const d = (a.x - p.x) ** 2 + (a.z - p.z) ** 2;
      if (d < bd) { bd = d; best = a; }
    }
    return best;
  }

  /** Pemain pakai kuasa di (x,z): orang yang tidak lari kagum. */
  powerSeen(x: number, z: number): void {
    const a = this.nearest(new THREE.Vector3(x, 0, z), 25, (n) => n.state !== 'down' && n.state !== 'getup' && n.state !== 'flee');
    if (a) this.say(a, this.pick(LINES.kagum), 2.5);
  }

  /**
   * Setiap frame. Pulangkan teks gesaan ('E — sembang') bila boleh bersembang, atau ''.
   * canChat: pemain berjalan kaki dan tiada tugas yang perlukan E di sini.
   */
  update(dt: number, camera: THREE.Camera, player: THREE.Vector3, ctx: SpeechContext, input: Input | null, canChat: boolean): string {
    this.time += dt;
    const live = (n: Npc) => n.state !== 'down' && n.state !== 'getup';
    // ---- reaksi ----
    const shouts = this.npcs.shouts;
    for (const s of shouts) {
      const d = Math.hypot(s.a.x - player.x, s.a.z - player.z);
      if (d > SHOW_DIST) continue;
      const pool = LINES[s.kind as ShoutKind];
      // jeritan lari tidak perlu semua orang - satu dua cukup
      if (s.kind === 'flee' && Math.random() < 0.6) continue;
      this.say(s.a, this.pick(pool), s.kind === 'flee' ? 2 : 2.6, s.kind === 'getup');
    }
    shouts.length = 0;
    // ---- sembang sendiri ----
    this.ambientT -= dt;
    if (this.ambientT <= 0) {
      this.ambientT = 1.6 + Math.random() * 2.2;
      const cands: Npc[] = [];
      for (const a of this.npcs.npcs) {
        if (!a.active || !live(a) || a.state === 'flee') continue;
        const d = Math.hypot(a.x - player.x, a.z - player.z);
        if (d < 22 && d > 1.5) cands.push(a);
      }
      if (cands.length) { const a = this.pick(cands); this.say(a, this.ambientLine(a, ctx)); }
    }
    // ---- tegur pemain ----
    const near = this.nearest(player, 3.2, (n) => live(n) && n.state !== 'flee');
    if (near && (this.greeted.get(near) ?? -99) < this.time - 25) {
      this.greeted.set(near, this.time);
      this.say(near, greetFor(ctx.role, (a) => this.pick(a)), 3);
    }
    // ---- bersembang (E) ----
    let prompt = '';
    this.chatTarget = canChat ? this.nearest(player, 2.6, (n) => live(n) && n.state !== 'flee') : null;
    if (this.chatTarget) {
      prompt = 'E — sembang';
      if (input?.wasPressed('KeyE')) {
        const a = this.chatTarget;
        this.npcs.face(a, player.x, player.z, 5);
        this.say(a, this.pick(a.look.child ? LINES.sembangBudak : LINES.sembang), 4.5, true);
      }
    }
    this.layout(camera);
    return prompt;
  }

  /** Letak gelembung di skrin mengikut kepala NPC; yang bertindih ditolak ke atas supaya semua boleh dibaca. */
  private layout(camera: THREE.Camera): void {
    const w = innerWidth, h = innerHeight;
    const camPos = camera.position;
    const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
    const items: { b: Bubble; sx: number; sy: number; sc: number; dist: number; fade: number }[] = [];
    for (const b of this.bubbles) {
      const a = b.npc;
      if (!a || b.until <= this.time || !a.active) {
        if (a) { b.npc = null; b.el.classList.add('hidden'); }
        continue;
      }
      const head = a.state === 'down' ? 0.7 : (a.state === 'sit' ? 1.5 : 2.05) * a.look.scale;
      _v.set(a.x, a.y + head, a.z);
      const dist = _v.distanceTo(camPos);
      _v.project(camera);
      if (_v.z > 1 || dist > SHOW_DIST || Math.abs(_v.x) > 1.1 || Math.abs(_v.y) > 1.1) { b.el.style.opacity = '0'; continue; }
      const sc = Math.max(0.85, Math.min(1.1, 10 / dist));
      const fade = Math.min(1, (b.until - this.time) * 3) * Math.min(1, (SHOW_DIST - dist) / 6);
      items.push({ b, sx: (_v.x * 0.5 + 0.5) * w, sy: (-_v.y * 0.5 + 0.5) * h, sc, dist, fade });
    }
    items.sort((p, q) => p.dist - q.dist); // yang dekat kekal di tempatnya
    for (const it of items) {
      const bw = it.b.el.offsetWidth * it.sc, bh = it.b.el.offsetHeight * it.sc;
      let y1 = it.sy; // bawah gelembung (hujung ekor)
      for (let guard = 0; guard < 8; guard++) {
        const x0 = it.sx - bw / 2, x1 = it.sx + bw / 2, y0 = y1 - bh;
        const hit = placed.find((r) => x0 < r.x1 && x1 > r.x0 && y0 < r.y1 && y1 > r.y0);
        if (!hit) break;
        y1 = hit.y0 - 6;
      }
      placed.push({ x0: it.sx - bw / 2, x1: it.sx + bw / 2, y0: y1 - bh, y1 });
      it.b.el.style.opacity = it.fade.toFixed(2);
      it.b.el.style.transform = `translate(${it.sx.toFixed(0)}px, ${y1.toFixed(0)}px) translate(-50%, -100%) scale(${it.sc.toFixed(2)})`;
    }
  }

  /** Bilangan gelembung yang sedang dipapar. */
  get visibleCount(): number { return this.bubbles.filter((b) => b.npc && b.until > this.time).length; }
}
