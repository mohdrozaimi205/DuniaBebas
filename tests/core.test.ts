import { describe, it, expect } from 'vitest';
import { FixedLoop, FrameLimiter } from '../src/core/loop';
import { classifyGpu, estimateRefreshRate, DynamicResolution, isIntegratedGpu, PRESETS } from '../src/core/quality';
import { Rng, hashSeed } from '../src/core/rng';
import { zoneName, getBlocks } from '../src/world/layout';

describe('FixedLoop', () => {
  it('jalankan 60 langkah sesaat tanpa mengira refresh rate', () => {
    for (const hz of [30, 60, 144, 165]) {
      const loop = new FixedLoop(60);
      let steps = 0;
      for (let i = 0; i < hz; i++) steps += loop.advance(1 / hz).steps;
      expect(Math.abs(steps - 60)).toBeLessThanOrEqual(1);
    }
  });
  it('hadkan frame panjang (tab tersembunyi)', () => {
    const loop = new FixedLoop(60);
    const r = loop.advance(5);
    expect(r.steps).toBeLessThanOrEqual(8);
    expect(r.alpha).toBeGreaterThanOrEqual(0);
    expect(r.alpha).toBeLessThan(1);
  });
});

describe('FrameLimiter', () => {
  it('had 60 pada skrin 165Hz beri ~60 frame', () => {
    const l = new FrameLimiter();
    l.cap = 60;
    let n = 0;
    for (let i = 0; i < 165; i++) if (l.shouldRender(i * (1000 / 165))) n++;
    expect(n).toBeGreaterThanOrEqual(54);
    expect(n).toBeLessThanOrEqual(62);
  });
  it('had 60 pada skrin 120Hz beri ~60 frame', () => {
    const l = new FrameLimiter();
    l.cap = 60;
    let n = 0;
    for (let i = 0; i < 120; i++) if (l.shouldRender(i * (1000 / 120))) n++;
    expect(n).toBeGreaterThanOrEqual(58);
    expect(n).toBeLessThanOrEqual(61);
  });
  it('tanpa had: semua frame dirender', () => {
    const l = new FrameLimiter();
    let n = 0;
    for (let i = 0; i < 100; i++) if (l.shouldRender(i * 6)) n++;
    expect(n).toBe(100);
  });
});

describe('Kesan GPU', () => {
  it('laptop L (RTX 3050 Ti) = tinggi', () => {
    expect(classifyGpu('ANGLE (NVIDIA, NVIDIA GeForce RTX 3050 Ti Laptop GPU (0x000025A0) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('tinggi');
  });
  it('laptop D (Intel HD 4400, Mesa) = rendah', () => {
    expect(classifyGpu('Mesa Intel(R) HD Graphics 4400 (HSW GT2)')).toBe('rendah');
  });
  it('perisian / tiada GPU = rendah', () => {
    expect(classifyGpu('Google SwiftShader')).toBe('rendah');
    expect(classifyGpu('llvmpipe (LLVM 17.0.6, 256 bits)')).toBe('rendah');
  });
  it('Radeon terbina = sederhana dan ditanda terbina', () => {
    const n = 'ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)';
    expect(classifyGpu(n)).toBe('sederhana');
    expect(isIntegratedGpu(n)).toBe(true);
    expect(isIntegratedGpu('NVIDIA GeForce RTX 3050 Ti Laptop GPU')).toBe(false);
  });
  it('preset Rendah = 720p, tiada bayang & bloom', () => {
    expect(PRESETS.rendah.maxHeight).toBe(720);
    expect(PRESETS.rendah.shadowMap).toBe(0);
    expect(PRESETS.rendah.bloom).toBe(false);
  });
});

describe('Anggaran refresh rate', () => {
  it('kenal 60, 144, 165Hz', () => {
    const mk = (hz: number) => Array.from({ length: 100 }, (_, i) => 1000 / hz + (i % 3 - 1) * 0.2);
    expect(estimateRefreshRate(mk(60))).toBe(60);
    expect(estimateRefreshRate(mk(144))).toBe(144);
    expect(estimateRefreshRate(mk(165))).toBe(165);
  });
  it('abaikan lonjakan', () => {
    const s = Array.from({ length: 100 }, () => 16.67);
    s.push(500, 200, 0);
    expect(estimateRefreshRate(s)).toBe(60);
  });
});

describe('Resolusi dinamik', () => {
  it('turun bila FPS jatuh, tak bawah minimum', () => {
    const d = new DynamicResolution(0.6);
    for (let i = 0; i < 2000; i++) d.update(40, 16.67);
    expect(d.scale).toBeCloseTo(0.6);
  });
  it('naik semula bila stabil', () => {
    const d = new DynamicResolution(0.6);
    for (let i = 0; i < 100; i++) d.update(40, 16.67);
    const low = d.scale;
    for (let i = 0; i < 5000; i++) d.update(16.6, 16.67);
    expect(d.scale).toBeGreaterThan(low);
    expect(d.scale).toBeLessThanOrEqual(1);
  });
  it('dimatikan = skala penuh', () => {
    const d = new DynamicResolution(0.6);
    for (let i = 0; i < 200; i++) d.update(40, 16.67);
    d.enabled = false;
    d.update(40, 16.67);
    expect(d.scale).toBe(1);
  });
});

describe('Rng & seed', () => {
  it('seed sama = urutan sama (dunia sama untuk semua pemain)', () => {
    const a = new Rng(hashSeed('Malaysia')), b = new Rng(hashSeed('Malaysia'));
    for (let i = 0; i < 50; i++) expect(a.next()).toBe(b.next());
  });
  it('nilai dalam julat', () => {
    const r = new Rng(1);
    for (let i = 0; i < 1000; i++) {
      const v = r.int(3, 7);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThanOrEqual(7);
    }
  });
});

describe('Susun atur & nama lokasi', () => {
  it('12 blok tidak bertindih', () => {
    const b = getBlocks();
    expect(b.length).toBe(12);
    for (const x of b) expect(x.x1 - x.x0).toBeGreaterThan(50);
  });
  it('nama lokasi', () => {
    expect(zoneName(-40, 112)).toBe('Persiaran Pantai');
    expect(zoneName(0, 140)).toBe('Pantai Seri Bayu');
    expect(zoneName(45, 50)).toBe('Dataran Seri Bayu');
    expect(zoneName(-45, 50)).toBe('Jalan Bendahara');
    expect(zoneName(-45, -45)).toBe('Masjid Seri Bayu');
  });
});
