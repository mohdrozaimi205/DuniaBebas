import * as THREE from 'three';
import { Rng } from '../core/rng';

/** Semua tekstur dijana dengan kod (tiada fail luar) - ringan dan bebas lesen. */

export type FacadeStyle = 'glass' | 'office' | 'condo' | 'shopUpper' | 'shopFront' | 'mosque';

export interface FacadeTex {
  map: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
  /** Lebar & tinggi satu jubin tekstur dalam meter */
  tileW: number;
  tileH: number;
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function toTex(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function makeFacade(style: FacadeStyle, seed: number): FacadeTex {
  const rng = new Rng(seed);
  const S = 256;
  const [c, g] = canvas(S, S);
  const [ce, ge] = canvas(S, S);
  ge.fillStyle = '#000';
  ge.fillRect(0, 0, S, S);

  let cols = 4, rows = 4, tileW = 12, tileH = 14;
  const lit = (x: number, y: number, w: number, h: number, p: number) => {
    if (!rng.chance(p)) return;
    const warm = rng.chance(0.8);
    const b = rng.range(0.55, 1);
    ge.fillStyle = warm
      ? `rgb(${255 * b | 0},${200 * b | 0},${120 * b | 0})`
      : `rgb(${170 * b | 0},${210 * b | 0},${255 * b | 0})`;
    ge.fillRect(x, y, w, h);
  };

  switch (style) {
    case 'glass': {
      cols = 4; rows = 4; tileW = 12; tileH = 14;
      const grd = g.createLinearGradient(0, 0, 0, S);
      grd.addColorStop(0, '#5d7f99');
      grd.addColorStop(1, '#2c4256');
      g.fillStyle = grd;
      g.fillRect(0, 0, S, S);
      const cw = S / cols, rh = S / rows;
      for (let r = 0; r < rows; r++) {
        // jalur lantai
        g.fillStyle = '#9aa7b0';
        g.fillRect(0, r * rh, S, 5);
        for (let k = 0; k < cols; k++) {
          g.fillStyle = `rgba(255,255,255,${rng.range(0, 0.09)})`;
          g.fillRect(k * cw + 2, r * rh + 6, cw - 4, rh - 8);
          lit(k * cw + 2, r * rh + 6, cw - 4, rh - 8, 0.3);
        }
      }
      g.fillStyle = '#b6c0c7';
      for (let k = 0; k <= cols; k++) g.fillRect(k * cw - 1, 0, 2, S);
      break;
    }
    case 'office':
    case 'condo': {
      const condo = style === 'condo';
      cols = condo ? 3 : 4; rows = 4; tileW = condo ? 10.5 : 12; tileH = condo ? 12 : 14;
      const walls = condo ? ['#e8dcc6', '#d9c9ae', '#efe6d8', '#cfd6d8'] : ['#c9c3b8', '#b9b4ab', '#d6d1c7'];
      g.fillStyle = rng.pick(walls);
      g.fillRect(0, 0, S, S);
      const cw = S / cols, rh = S / rows;
      for (let r = 0; r < rows; r++) {
        for (let k = 0; k < cols; k++) {
          const x = k * cw + cw * 0.14, y = r * rh + rh * 0.22, w = cw * 0.72, h = rh * 0.56;
          const gg = g.createLinearGradient(0, y, 0, y + h);
          gg.addColorStop(0, '#6f8aa0');
          gg.addColorStop(1, '#30404e');
          g.fillStyle = gg;
          g.fillRect(x, y, w, h);
          g.fillStyle = 'rgba(0,0,0,0.25)';
          g.fillRect(x, y + h, w, 3);
          if (condo) {
            // balkoni
            g.fillStyle = 'rgba(255,255,255,0.85)';
            g.fillRect(x - 4, y + h - 10, w + 8, 4);
            g.fillStyle = 'rgba(60,60,60,0.5)';
            for (let i = 0; i < 6; i++) g.fillRect(x - 4 + i * (w + 8) / 5, y + h - 10, 1, 10);
          }
          lit(x, y, w, h, condo ? 0.45 : 0.3);
        }
      }
      break;
    }
    case 'shopUpper': {
      // tingkat atas rumah kedai: 1 unit = 5m lebar, 1 tingkat = 3.6m
      cols = 2; rows = 1; tileW = 5; tileH = 3.6;
      g.fillStyle = '#f4f1ea';
      g.fillRect(0, 0, S, S);
      for (let k = 0; k < 2; k++) {
        const x = 28 + k * 128, y = 50, w = 72, h = 150;
        g.fillStyle = '#e2dccf';
        g.fillRect(x - 8, y - 8, w + 16, h + 16);
        g.fillStyle = '#3d4a52';
        g.fillRect(x, y, w, h);
        // bidai kayu tingkap
        g.fillStyle = 'rgba(120,80,50,0.9)';
        g.fillRect(x, y, w / 2 - 2, h);
        g.fillStyle = 'rgba(0,0,0,0.25)';
        for (let i = 0; i < 12; i++) g.fillRect(x, y + i * 12, w / 2 - 2, 2);
        lit(x + w / 2, y, w / 2, h, 0.5);
      }
      g.fillStyle = '#d8d1c3';
      g.fillRect(0, 0, S, 14);
      g.fillRect(0, S - 18, S, 18);
      break;
    }
    case 'shopFront': {
      cols = 1; rows = 1; tileW = 5; tileH = 3.6;
      g.fillStyle = '#d9d4ca';
      g.fillRect(0, 0, S, S);
      const shutter = rng.chance(0.25);
      if (shutter) {
        g.fillStyle = '#9aa0a4';
        g.fillRect(20, 40, S - 40, S - 40);
        g.fillStyle = 'rgba(0,0,0,0.18)';
        for (let i = 0; i < 40; i++) g.fillRect(20, 40 + i * 5.4, S - 40, 1.5);
      } else {
        const gg = g.createLinearGradient(0, 40, 0, S);
        gg.addColorStop(0, '#8a6b4a');
        gg.addColorStop(1, '#3a2a1e');
        g.fillStyle = gg;
        g.fillRect(20, 40, S - 40, S - 40);
        g.fillStyle = 'rgba(255,255,255,0.18)';
        g.fillRect(24, 44, 100, S - 48);
        g.fillRect(132, 44, 100, S - 48);
        ge.fillStyle = '#ffd9a0';
        ge.fillRect(24, 44, S - 48, S - 48);
      }
      break;
    }
    case 'mosque': {
      cols = 1; rows = 1; tileW = 4; tileH = 10;
      g.fillStyle = '#f2ede2';
      g.fillRect(0, 0, S, S);
      g.fillStyle = '#2f5d5a';
      g.beginPath();
      g.moveTo(80, 230);
      g.lineTo(80, 110);
      g.quadraticCurveTo(128, 30, 176, 110);
      g.lineTo(176, 230);
      g.closePath();
      g.fill();
      g.strokeStyle = '#c9a55a';
      g.lineWidth = 6;
      g.stroke();
      ge.fillStyle = '#5a4a2a';
      ge.fillRect(90, 120, 76, 100);
      break;
    }
  }
  const map = toTex(c);
  const emissive = toTex(ce);
  return { map, emissive, tileW, tileH };
}

/** Atlas papan tanda kedai (asli, rekaan). 2 lajur x 8 baris. */
export const SIGNS: { text: string; sub: string; bg: string; fg: string }[] = [
  { text: 'RESTORAN MAMAK SERI BAYU', sub: 'NASI KANDAR • ROTI CANAI • 24 JAM', bg: '#1f6b3a', fg: '#ffe680' },
  { text: 'KEDAI RUNCIT PAK MAT', sub: 'BARANG DAPUR & MINUMAN', bg: '#b3261e', fg: '#ffffff' },
  { text: 'KOPITIAM 88', sub: 'KOPI • ROTI BAKAR • TELUR SEPARUH MASAK', bg: '#5b3a1e', fg: '#ffd27a' },
  { text: 'FARMASI BAYU', sub: 'UBAT & KESIHATAN', bg: '#0d5c8c', fg: '#ffffff' },
  { text: 'KEDAI GUNTING ZAKI', sub: 'GUNTING RAMBUT LELAKI', bg: '#202020', fg: '#ff5a5a' },
  { text: 'TELEFON BIMBIT JAYA', sub: 'BAIKI • TOPUP • AKSESORI', bg: '#ffcc00', fg: '#1a1a1a' },
  { text: 'KEDAI EMAS PERMATA', sub: 'EMAS 916 • 999', bg: '#7a1022', fg: '#f6d27a' },
  { text: 'DOBI LAYAN DIRI', sub: 'BASUH • KERING • 24 JAM', bg: '#1d8fbf', fg: '#ffffff' },
  { text: 'KLINIK SEJAHTERA', sub: 'DOKTOR BERTUGAS', bg: '#ffffff', fg: '#c4161c' },
  { text: 'BENGKEL MOTOR AMIN', sub: 'SERVIS • TAYAR • MINYAK HITAM', bg: '#333a40', fg: '#ffb020' },
  { text: 'NASI LEMAK MAK LIMAH', sub: 'SAMBAL SOTONG • RENDANG', bg: '#2d7d46', fg: '#fff3c4' },
  { text: 'KEDAI BUKU ILMU', sub: 'BUKU SEKOLAH • ALAT TULIS', bg: '#3b2f7a', fg: '#ffffff' },
  { text: 'TEKSTIL SRI WANGI', sub: 'KAIN PASANG • BAJU KURUNG', bg: '#a3417a', fg: '#ffffff' },
  { text: 'HOTEL BAYU INN', sub: 'BILIK MURAH • WIFI', bg: '#123a5c', fg: '#9ee6ff' },
  { text: 'KEDAI KOMPUTER CEKAP', sub: 'LAPTOP • PRINTER', bg: '#0b0b0b', fg: '#33ff99' },
  { text: 'BAKERI SEGAR', sub: 'KEK • ROTI • PASTRI', bg: '#f2b8c6', fg: '#5a1a2a' },
  // tempat khas FASA 5 (nama rekaan): tidak dipilih secara rawak
  { text: 'BANK SERI BAYU', sub: 'SIMPANAN • PINJAMAN • ATM', bg: '#0f4c3a', fg: '#f2d16b' },
  { text: 'BALAI POLIS SERI BAYU', sub: 'BERKHIDMAT 24 JAM', bg: '#14285a', fg: '#ffffff' },
  { text: 'BUTIK GAYA', sub: 'BAJU • SELUAR • TUKAR GAYA', bg: '#6a1b9a', fg: '#ffe1ff' },
  { text: 'PASAR MINI 99', sub: 'BARANG HARIAN', bg: '#e65100', fg: '#ffffff' },
];
/** Bilangan baris atlas papan tanda (2 lajur). */
export const SIGN_ROWS = 10;
/** Indeks papan tanda tempat khas */
export const SIGN_ID = { mamak: 0, klinik: 8, bank: 16, balai: 17, butik: 18 } as const;

export function makeSignAtlas(): THREE.CanvasTexture {
  const W = 1024, H = 128 * SIGN_ROWS, cw = 512, ch = 128;
  const [c, g] = canvas(W, H);
  SIGNS.forEach((s, i) => {
    const x = (i % 2) * cw, y = Math.floor(i / 2) * ch;
    g.fillStyle = s.bg;
    g.fillRect(x, y, cw, ch);
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 4;
    g.strokeRect(x + 6, y + 6, cw - 12, ch - 12);
    g.fillStyle = s.fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let size = 52;
    g.font = `900 ${size}px "Arial Black", Arial, sans-serif`;
    while (g.measureText(s.text).width > cw - 40 && size > 20) {
      size -= 2;
      g.font = `900 ${size}px "Arial Black", Arial, sans-serif`;
    }
    g.fillText(s.text, x + cw / 2, y + 52);
    g.font = `700 20px Arial, sans-serif`;
    g.fillText(s.sub, x + cw / 2, y + 102);
  });
  const t = toTex(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Tekstur hingar halus untuk jalan/kaki lima supaya tak nampak rata. */
export function makeGroundTex(base: string, noise: number, seed: number, lines = false): THREE.CanvasTexture {
  const rng = new Rng(seed);
  const S = 256;
  const [c, g] = canvas(S, S);
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 3500; i++) {
    const v = rng.range(-noise, noise);
    g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
    g.fillRect(rng.range(0, S), rng.range(0, S), rng.range(1, 3), rng.range(1, 3));
  }
  if (lines) {
    g.fillStyle = 'rgba(0,0,0,0.18)';
    for (let i = 0; i < S; i += 64) {
      g.fillRect(i, 0, 2, S);
      g.fillRect(0, i, S, 2);
    }
  }
  return toTex(c);
}
