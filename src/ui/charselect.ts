import * as THREE from 'three';
import { buildHumanoid, HumanAnimator, type Look } from '../characters/humanoid';
import {
  ROLES, ROLE_BY_ID, CATEGORY_LABEL, SKIN_TONES, HAIR_COLORS, TUDUNG_COLORS, SHIRT_COLORS, PANTS_COLORS,
  lookFor, type CharacterChoice, type RoleCategory,
} from '../characters/roles';
import { SPECS } from '../vehicles/types';
import { MISSIONS } from '../missions/missions';
import { POWER_INFO } from '../powers/powers';

/**
 * Skrin pilih watak dengan pratonton 3D (berpusing, boleh diseret).
 * Pratonton guna WebGLRenderer kecil sendiri yang dibuang bila skrin ditutup.
 */
export class CharSelect {
  private root: HTMLDivElement;
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 0.75, 0.1, 30);
  private model: THREE.Group = new THREE.Group();
  private mesh: THREE.SkinnedMesh | null = null;
  private anim: HumanAnimator | null = null;
  private choice!: CharacterChoice;
  private tab: RoleCategory = 'awam';
  private yaw = 0.5;
  private dragging = false;
  private lastX = 0;
  private raf = 0;
  private last = 0;
  private onApply: ((c: CharacterChoice) => void) | null = null;
  private onClose: (() => void) | null = null;
  isOpen = false;
  private used = false;

  constructor() {
    this.root = document.createElement('div');
    this.root.id = 'charsel';
    this.root.className = 'hidden';
    this.root.innerHTML = `
      <div class="cs-panel">
        <div class="cs-col cs-left">
          <h2>PILIH WATAK</h2>
          <div class="cs-tabs"></div>
          <div class="cs-list"></div>
        </div>
        <div class="cs-col cs-mid">
          <canvas class="cs-preview" width="440" height="580"></canvas>
          <div class="cs-drag">Seret untuk pusing</div>
          <div class="cs-name"></div>
          <div class="cs-desc"></div>
          <div class="cs-info"></div>
        </div>
        <div class="cs-col cs-right">
          <div class="cs-opts"></div>
          <div class="cs-buttons">
            <button class="primary cs-apply">GUNA WATAK INI</button>
            <button class="cs-cancel">Batal</button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(this.root);
    this.canvas = this.root.querySelector('.cs-preview')!;
    this.bindCanvas();

    this.root.querySelector<HTMLButtonElement>('.cs-apply')!.onclick = () => {
      const c = structuredClone(this.choice);
      this.close();
      this.onApply?.(c);
    };
    this.root.querySelector<HTMLButtonElement>('.cs-cancel')!.onclick = () => this.close();

    window.addEventListener('keydown', (e) => { if (this.isOpen && e.code === 'Escape') this.close(); });

    // pentas pratonton
    this.scene.background = new THREE.Color('#151924');
    this.scene.add(new THREE.HemisphereLight('#cfe4ff', '#3a2e26', 1.4));
    const key = new THREE.DirectionalLight('#fff1dc', 2.6);
    key.position.set(2.5, 4, 3);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight('#7fb6ff', 1.6);
    rim.position.set(-3, 2.5, -3);
    this.scene.add(rim);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.1, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#2a3040', roughness: 0.9 }));
    this.scene.add(floor);
    this.scene.add(this.model);
    this.camera.position.set(0, 1.15, 4.6);
    this.camera.lookAt(0, 0.95, 0);
  }

  /** Pasang kawalan seret pada kanvas pratonton semasa. */
  private bindCanvas(): void {
    const cv = this.canvas;
    cv.addEventListener('pointerdown', (e) => { this.dragging = true; this.lastX = e.clientX; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      this.yaw += (e.clientX - this.lastX) * 0.012;
      this.lastX = e.clientX;
    });
    cv.addEventListener('pointerup', () => { this.dragging = false; });
  }

  open(choice: CharacterChoice, onApply: (c: CharacterChoice) => void, onClose?: () => void): void {
    this.choice = structuredClone(choice);
    this.onApply = onApply;
    this.onClose = onClose ?? null;
    this.tab = ROLE_BY_ID[choice.role].category;
    this.root.classList.remove('hidden');
    this.isOpen = true;
    if (!this.renderer) {
      // konteks lama sudah dibuang (forceContextLoss) - guna kanvas baharu
      if (this.used) {
        const fresh = this.canvas.cloneNode(false) as HTMLCanvasElement;
        this.canvas.replaceWith(fresh);
        this.canvas = fresh;
        this.bindCanvas();
      }
      this.used = true;
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true });
      this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
      this.renderer.setSize(440, 580, false);
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    }
    this.renderAll();
    this.last = performance.now();
    const loop = (now: number) => {
      if (!this.isOpen) return;
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      if (!this.dragging) this.yaw += dt * 0.35;
      this.model.rotation.y = this.yaw;
      this.anim?.update(dt, 0, 7.6, true);
      this.renderer!.render(this.scene, this.camera);
    };
    this.raf = requestAnimationFrame(loop);
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    cancelAnimationFrame(this.raf);
    this.root.classList.add('hidden');
    // buang konteks WebGL pratonton supaya tak membebankan game
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      this.renderer = null;
    }
    this.onClose?.();
  }

  private rebuildModel(): void {
    if (this.mesh) {
      this.model.remove(this.mesh);
      this.mesh.geometry.dispose();
      (this.mesh.material as THREE.Material).dispose();
    }
    const look: Look = lookFor(this.choice);
    const h = buildHumanoid(look);
    h.mesh.castShadow = false;
    this.mesh = h.mesh;
    this.anim = new HumanAnimator(h.rig);
    this.model.add(h.mesh);
  }

  private renderAll(): void {
    this.rebuildModel();
    const role = ROLE_BY_ID[this.choice.role];
    // tab
    const tabs = this.root.querySelector('.cs-tabs')!;
    tabs.innerHTML = '';
    for (const cat of ['awam', 'uniform', 'hero'] as RoleCategory[]) {
      const b = document.createElement('button');
      b.textContent = CATEGORY_LABEL[cat];
      b.className = 'cs-tab' + (cat === this.tab ? ' on' : '');
      b.onclick = () => { this.tab = cat; this.renderAll(); };
      tabs.appendChild(b);
    }
    // senarai watak
    const list = this.root.querySelector('.cs-list')!;
    list.innerHTML = '';
    for (const r of ROLES.filter((x) => x.category === this.tab)) {
      const b = document.createElement('button');
      b.className = 'cs-role' + (r.id === this.choice.role ? ' on' : '');
      b.innerHTML = `<i style="background:linear-gradient(135deg, ${r.shirt} 55%, ${r.outfit.cape ?? r.pants} 55%)"></i><span>${r.name}</span>`;
      b.onclick = () => {
        this.choice.role = r.id;
        this.choice.custom.shirt = undefined;
        this.choice.custom.pants = undefined;
        this.renderAll();
      };
      list.appendChild(b);
    }
    // maklumat
    this.root.querySelector('.cs-name')!.textContent = role.name;
    this.root.querySelector('.cs-desc')!.textContent = role.desc;
    const info: string[] = [];
    if (role.power) info.push(`<b>Kuasa:</b> ${POWER_INFO[role.power].name} — ${POWER_INFO[role.power].hint}`);
    if (role.vehicle) info.push(`<b>Kenderaan:</b> ${SPECS[role.vehicle].label} (tekan K untuk panggil)`);
    info.push(`<b>Tugas:</b> ${MISSIONS[role.mission].title} (tekan J)`);
    this.root.querySelector('.cs-info')!.innerHTML = info.map((s) => `<div>${s}</div>`).join('');

    // pilihan rupa
    const c = this.choice.custom;
    const opts = this.root.querySelector('.cs-opts')!;
    opts.innerHTML = '';
    const section = (label: string) => {
      const d = document.createElement('div');
      d.className = 'cs-sec';
      d.innerHTML = `<label>${label}</label><div class="cs-row"></div>`;
      opts.appendChild(d);
      return d.querySelector('.cs-row')!;
    };
    const pill = (row: Element, text: string, on: boolean, fn: () => void) => {
      const b = document.createElement('button');
      b.className = 'cs-pill' + (on ? ' on' : '');
      b.textContent = text;
      b.onclick = () => { fn(); this.renderAll(); };
      row.appendChild(b);
    };
    const swatches = (row: Element, colors: string[], cur: string | undefined, fn: (v: string) => void) => {
      for (const col of colors) {
        const b = document.createElement('button');
        b.className = 'cs-sw' + (col === cur ? ' on' : '');
        b.style.background = col;
        b.title = col;
        b.onclick = () => { fn(col); this.renderAll(); };
        row.appendChild(b);
      }
    };
    const rb = section('Jantina');
    pill(rb, 'Lelaki', c.body === 'lelaki', () => { c.body = 'lelaki'; if (c.hairStyle === 'tudung') c.hairStyle = 'pendek'; });
    pill(rb, 'Perempuan', c.body === 'perempuan', () => { c.body = 'perempuan'; });
    swatches(section('Warna kulit'), SKIN_TONES, c.skin, (v) => { c.skin = v; });
    const rh = section('Rambut');
    pill(rh, 'Pendek', c.hairStyle === 'pendek', () => { c.hairStyle = 'pendek'; });
    pill(rh, 'Panjang', c.hairStyle === 'panjang', () => { c.hairStyle = 'panjang'; });
    pill(rh, 'Botak', c.hairStyle === 'botak', () => { c.hairStyle = 'botak'; });
    if (c.body === 'perempuan') pill(rh, 'Tudung', c.hairStyle === 'tudung', () => { c.hairStyle = 'tudung'; if (!TUDUNG_COLORS.includes(c.hair)) c.hair = TUDUNG_COLORS[0]; });
    if (c.hairStyle !== 'botak') {
      swatches(section(c.hairStyle === 'tudung' ? 'Warna tudung' : 'Warna rambut'), c.hairStyle === 'tudung' ? TUDUNG_COLORS : HAIR_COLORS, c.hair, (v) => { c.hair = v; });
    }
    if (role.custom) {
      swatches(section('Warna baju'), SHIRT_COLORS, c.shirt ?? role.shirt, (v) => { c.shirt = v; });
      if (role.id !== 'mekanik') swatches(section('Warna seluar'), PANTS_COLORS, c.pants ?? role.pants, (v) => { c.pants = v; });
    } else {
      const d = document.createElement('div');
      d.className = 'cs-note';
      d.textContent = role.category === 'hero' ? 'Kostum superhero tetap (rekaan asli).' : 'Uniform tetap dengan lencana rekaan.';
      opts.appendChild(d);
    }
    const hs = document.createElement('div');
    hs.className = 'cs-sec';
    hs.innerHTML = `<label>Tinggi <span>${Math.round(178 * c.height * (role.heightMul ?? 1))} cm</span></label><input type="range" min="0.9" max="1.08" step="0.01" value="${c.height}">`;
    const range = hs.querySelector('input')!;
    range.oninput = () => {
      c.height = Number(range.value);
      hs.querySelector('span')!.textContent = `${Math.round(178 * c.height * (role.heightMul ?? 1))} cm`;
      this.rebuildModel();
    };
    opts.appendChild(hs);
  }
}
