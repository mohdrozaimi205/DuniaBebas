import {
  getBlocks, ROADS_X, ROADS_Z, ROAD_W, COAST_ROAD_Z, COAST_ROAD_W, PROMENADE, BEACH, BOUNDS, JETTY, ZONE_NAMES, type BlockKind,
} from '../world/layout';

/** Kawasan peta (meter) */
const MAP = { x0: -260, x1: 260, z0: -250, z1: 280 };
const PPM = 2; // piksel per meter dalam imej statik

const BLOCK_COLOR: Record<BlockKind, string> = {
  hotel: '#c7c0d8', shophouse: '#e0c7a8', dataran: '#7fae6a', condo: '#bcd0c6', office: '#b9c3cf', mosque: '#d9d1b8', towers: '#a9b6c8',
};

export interface Blip { x: number; z: number; color: string; size?: number; label?: string }

/** Lukis peta statik bandar sekali sahaja (jalan, blok, pantai, laut, jeti). */
function buildStaticMap(): HTMLCanvasElement {
  const w = (MAP.x1 - MAP.x0) * PPM, h = (MAP.z1 - MAP.z0) * PPM;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  const X = (x: number) => (x - MAP.x0) * PPM;
  const Z = (z: number) => (z - MAP.z0) * PPM;
  const rect = (x0: number, z0: number, x1: number, z1: number, col: string) => {
    g.fillStyle = col;
    g.fillRect(X(x0), Z(z0), (x1 - x0) * PPM, (z1 - z0) * PPM);
  };
  rect(MAP.x0, MAP.z0, MAP.x1, MAP.z1, '#5d6b4c');
  // laut & pantai
  rect(MAP.x0, BEACH.z0 + 32, MAP.x1, MAP.z1, '#2b6f8f');
  rect(MAP.x0, BEACH.z0, MAP.x1, BEACH.z0 + 32, '#e2cf9c');
  // kawasan bandar (asfalt)
  rect(BOUNDS.x0 - 20, BOUNDS.z0 - 20, BOUNDS.x1 + 20, PROMENADE.z0, '#41464e');
  rect(MAP.x0, PROMENADE.z0, MAP.x1, PROMENADE.z1, '#c9c3b6');
  for (const b of getBlocks()) rect(b.x0, b.z0, b.x1, b.z1, BLOCK_COLOR[b.kind]);
  // garis tengah jalan
  g.strokeStyle = 'rgba(255,255,255,0.18)';
  g.lineWidth = 1;
  g.setLineDash([6, 6]);
  for (const x of ROADS_X) { g.beginPath(); g.moveTo(X(x), Z(BOUNDS.z0)); g.lineTo(X(x), Z(COAST_ROAD_Z)); g.stroke(); }
  for (const z of ROADS_Z) { g.beginPath(); g.moveTo(X(BOUNDS.x0), Z(z)); g.lineTo(X(BOUNDS.x1), Z(z)); g.stroke(); }
  g.setLineDash([]);
  g.strokeStyle = '#e8b923';
  g.beginPath(); g.moveTo(X(MAP.x0), Z(COAST_ROAD_Z)); g.lineTo(X(MAP.x1), Z(COAST_ROAD_Z)); g.stroke();
  // jeti
  rect(JETTY.x - JETTY.w / 2, BEACH.z0, JETTY.x + JETTY.w / 2, JETTY.z1, '#8a6a4a');
  void ROAD_W; void COAST_ROAD_W;
  return c;
}

export class Minimap {
  private static map: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D;
  private bigCtx: CanvasRenderingContext2D;
  private zoom = 1.2;
  open = false;

  constructor(private canvas: HTMLCanvasElement, private big: HTMLCanvasElement, private bigWrap: HTMLElement) {
    Minimap.map ??= buildStaticMap();
    this.ctx = canvas.getContext('2d')!;
    this.bigCtx = big.getContext('2d')!;
  }

  toggle(): void {
    this.open = !this.open;
    this.bigWrap.classList.toggle('hidden', !this.open);
    this.canvas.parentElement?.classList.toggle('hidden', this.open);
  }

  /** camYaw: kamera memandang ke (sin yaw, cos yaw). facing: arah pemain/kenderaan (sama konvensyen). */
  draw(px: number, pz: number, camYaw: number, facing: number, speed: number, blips: Blip[]): void {
    if (this.open) { this.drawBig(px, pz, facing, blips); return; }
    const c = this.ctx, W = this.canvas.width, H = this.canvas.height;
    const map = Minimap.map!;
    // zum keluar bila laju
    const want = speed > 8 ? 0.75 : 1.2;
    this.zoom += (want - this.zoom) * 0.05;
    const k = this.zoom; // piksel skrin per meter
    // putaran: arah pandangan kamera ke atas
    const theta = -Math.PI / 2 - Math.atan2(Math.cos(camYaw), Math.sin(camYaw));
    c.save();
    c.fillStyle = '#2b6f8f';
    c.fillRect(0, 0, W, H);
    c.translate(W / 2, H * 0.62);
    c.rotate(theta);
    c.scale(k / PPM, k / PPM);
    c.imageSmoothingEnabled = true;
    c.drawImage(map, -(px - MAP.x0) * PPM, -(pz - MAP.z0) * PPM);
    c.restore();

    // blip
    for (const b of blips) {
      const dx = (b.x - px) * k, dz = (b.z - pz) * k;
      const rx = dx * Math.cos(theta) - dz * Math.sin(theta);
      const rz = dx * Math.sin(theta) + dz * Math.cos(theta);
      let sx = W / 2 + rx, sy = H * 0.62 + rz;
      const edge = sx < 6 || sx > W - 6 || sy < 6 || sy > H - 6;
      sx = Math.min(W - 6, Math.max(6, sx));
      sy = Math.min(H - 6, Math.max(6, sy));
      c.fillStyle = b.color;
      c.globalAlpha = edge ? 0.6 : 1;
      c.beginPath();
      c.arc(sx, sy, b.size ?? 3.5, 0, Math.PI * 2);
      c.fill();
      c.globalAlpha = 1;
    }
    // pemain
    this.arrow(c, W / 2, H * 0.62, theta + Math.atan2(Math.cos(facing), Math.sin(facing)) + Math.PI / 2, 8);
    // penunjuk utara: arah dunia (0,-1) selepas putaran = (sin θ, -cos θ)
    const dx = Math.sin(theta), dy = -Math.cos(theta);
    const cy0 = H * 0.62;
    const tx = dx > 1e-6 ? (W - 10 - W / 2) / dx : dx < -1e-6 ? (10 - W / 2) / dx : 1e9;
    const ty = dy > 1e-6 ? (H - 10 - cy0) / dy : dy < -1e-6 ? (10 - cy0) / dy : 1e9;
    const t = Math.min(tx, ty);
    const cx = W / 2 + dx * t, cy = cy0 + dy * t;
    c.fillStyle = 'rgba(0,0,0,0.6)';
    c.beginPath(); c.arc(cx, cy, 8, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff';
    c.font = 'bold 10px Segoe UI, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('U', cx, cy + 0.5);
  }

  private arrow(c: CanvasRenderingContext2D, x: number, y: number, ang: number, s: number): void {
    c.save();
    c.translate(x, y);
    c.rotate(ang);
    c.fillStyle = '#ffffff';
    c.strokeStyle = '#1a1a1a';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(0, -s);
    c.lineTo(s * 0.7, s * 0.8);
    c.lineTo(0, s * 0.4);
    c.lineTo(-s * 0.7, s * 0.8);
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();
  }

  private drawBig(px: number, pz: number, facing: number, blips: Blip[]): void {
    const c = this.bigCtx;
    const W = this.big.width, H = this.big.height;
    const map = Minimap.map!;
    const s = Math.min(W / map.width, H / map.height);
    const ox = (W - map.width * s) / 2, oy = (H - map.height * s) / 2;
    c.fillStyle = '#2b6f8f';
    c.fillRect(0, 0, W, H);
    c.drawImage(map, ox, oy, map.width * s, map.height * s);
    const P = (x: number, z: number): [number, number] => [ox + (x - MAP.x0) * PPM * s, oy + (z - MAP.z0) * PPM * s];
    // nama kawasan
    c.font = 'bold 12px Segoe UI, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const done = new Set<string>();
    for (const b of getBlocks()) {
      const name = ZONE_NAMES[b.kind];
      const [x, y] = P((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
      if (done.has(name) && b.kind !== 'shophouse') continue;
      done.add(name);
      c.fillStyle = 'rgba(0,0,0,0.55)';
      const w = c.measureText(name).width + 10;
      c.fillRect(x - w / 2, y - 9, w, 18);
      c.fillStyle = '#fff';
      c.fillText(name, x, y);
    }
    for (const [label, x, z] of [['Pantai Seri Bayu', 90, 135], ['Persiaran Pantai', -100, 113], ['Jeti', 14, 190], ['Laut', 0, 250]] as [string, number, number][]) {
      const [sx, sy] = P(x, z);
      c.fillStyle = 'rgba(0,0,0,0.45)';
      const w = c.measureText(label).width + 10;
      c.fillRect(sx - w / 2, sy - 9, w, 18);
      c.fillStyle = '#fff';
      c.fillText(label, sx, sy);
    }
    for (const b of blips) {
      const [x, y] = P(b.x, b.z);
      c.fillStyle = b.color;
      c.beginPath();
      c.arc(x, y, (b.size ?? 3.5) * 1.2, 0, Math.PI * 2);
      c.fill();
      if (b.label) {
        c.font = 'bold 12px Segoe UI, sans-serif';
        c.textAlign = 'center';
        const w = c.measureText(b.label).width + 10;
        c.fillStyle = 'rgba(0,0,0,0.7)';
        c.fillRect(x - w / 2, y - 26, w, 17);
        c.fillStyle = b.color;
        c.fillText(b.label, x, y - 17);
      }
    }
    const [x, y] = P(px, pz);
    this.arrow(c, x, y, Math.atan2(Math.cos(facing), Math.sin(facing)) + Math.PI / 2, 11);
    c.fillStyle = 'rgba(255,255,255,0.85)';
    c.font = '13px Segoe UI, sans-serif';
    c.textAlign = 'left';
    c.fillText('Utara ↑   ·   M tutup peta   ·   ● kuning: kenderaan diletak   ● biru: bot   ● merah/biru berkelip: polis', 16, H - 16);
  }
}
