import { describe, it, expect } from 'vitest';
import { GameClock, sunAngles, moonAngles, nightFactor, crowdDensity, formatHour } from '../src/world/clock';
import { WeatherSim, WEATHER_KINDS, WEATHER_PARAMS } from '../src/world/weather';
import { buildPathGraph, largestComponent } from '../src/npc/paths';
import { groundHeight, CURB_H, PROMENADE, BEACH } from '../src/world/layout';
import { humanoidParts, DEFAULT_LOOK, setCharStyle } from '../src/characters/humanoid';

describe('jam permainan', () => {
  it('1 minit sebenar = 1 jam, berpusing selepas 24 jam', () => {
    const c = new GameClock(23.5);
    c.update(60);
    expect(c.hour).toBeCloseTo(0.5, 5);
    expect(formatHour(13.75)).toBe('13:45');
  });
  it('matahari naik di timur, tinggi waktu tengah hari, di bawah ufuk waktu malam', () => {
    expect(sunAngles(13.25).elevation).toBeGreaterThan(70);
    expect(sunAngles(8).azimuth).toBeLessThan(120);
    expect(sunAngles(18.5).azimuth).toBeGreaterThan(240);
    expect(sunAngles(1).elevation).toBeLessThan(0);
    expect(moonAngles(23).elevation).toBeGreaterThan(30);
  });
  it('faktor malam & kepadatan orang', () => {
    expect(nightFactor(12)).toBe(0);
    expect(nightFactor(0)).toBe(1);
    expect(crowdDensity(3)).toBeLessThan(0.5);
    expect(crowdDensity(18)).toBe(1);
  });
  it('mod tetap bergerak lembut ke waktu sasaran', () => {
    const c = new GameClock(12);
    c.setMode('malam');
    for (let i = 0; i < 300; i++) c.update(1 / 30);
    expect(c.hour).toBeCloseTo(22.5, 1);
  });
});

describe('cuaca', () => {
  it('semua jenis ada parameter sah', () => {
    for (const k of WEATHER_KINDS) {
      const p = WEATHER_PARAMS[k];
      expect(p.cloud).toBeGreaterThanOrEqual(0);
      expect(p.rain).toBeLessThanOrEqual(1);
      expect(p.fog).toBeGreaterThanOrEqual(1);
    }
  });
  it('hujan membasahkan jalan, cerah mengeringkan', () => {
    const w = new WeatherSim(1);
    w.setForced('ribut');
    for (let i = 0; i < 600; i++) w.update(0.1, 0, 15);
    expect(w.params.rain).toBeGreaterThan(0.8);
    expect(w.wetness).toBeGreaterThan(0.5);
    w.setForced('cerah');
    const wet = w.wetness;
    for (let i = 0; i < 600; i++) w.update(0.1, 0, 15);
    expect(w.wetness).toBeLessThan(wet);
    expect(w.params.rain).toBeLessThan(0.1);
  });
  it('mod auto bertukar cuaca dan tak pernah terus ribut -> cerah', () => {
    const w = new WeatherSim(42);
    const seen = new Set<string>();
    let prev = w.kind;
    for (let i = 0; i < 4000; i++) {
      w.update(0.5, 0.05, (i * 0.05) % 24);
      if (w.kind !== prev) {
        expect(prev === 'ribut' && w.kind === 'cerah').toBe(false);
        prev = w.kind;
      }
      seen.add(w.kind);
    }
    expect(seen.size).toBeGreaterThanOrEqual(4);
  });
});

describe('laluan pejalan kaki', () => {
  const g = buildPathGraph(() => true);
  it('graf besar & kebanyakannya bersambung', () => {
    expect(g.length).toBeGreaterThan(400);
    const main = largestComponent(g);
    expect(main.size / g.length).toBeGreaterThan(0.95);
  });
  it('sisi simetri; lintasan jalan ditanda', () => {
    let crosses = 0;
    g.forEach((n, i) => n.nb.forEach((j, k) => {
      expect(g[j].nb).toContain(i);
      if (n.cross[k]) crosses++;
    }));
    expect(crosses / 2).toBeGreaterThan(30);
  });
  it('tiada nod di tengah jalan raya kecuali lintasan', () => {
    for (const n of g) {
      if (n.zone === 'pantai') continue;
      expect(groundHeight(n.x, n.z)).toBeGreaterThan(0.1);
    }
  });
});

describe('ketinggian tanah', () => {
  it('jalan 0, kaki lima & persiaran CURB_H, pasir menurun', () => {
    expect(groundHeight(0, 0)).toBe(0);
    expect(groundHeight(-45, -45)).toBe(CURB_H);
    expect(groundHeight(0, (PROMENADE.z0 + PROMENADE.z1) / 2)).toBe(CURB_H);
    expect(groundHeight(0, BEACH.z0 + 20)).toBeLessThan(groundHeight(0, BEACH.z0 + 2));
  });
});

describe('watak orang ramai', () => {
  it('versi jauh lebih ringan daripada versi dekat (gaya licin & blok)', () => {
    const count = (d: number) => humanoidParts(DEFAULT_LOOK, d).reduce((s, p) => s + p.geo.getAttribute('position').count, 0);
    setCharStyle('licin');
    expect(count(0)).toBeLessThan(count(1) * 0.5);
    expect(count(1)).toBeLessThan(20000);
    setCharStyle('blok');
    // gaya blok memang sangat ringan: semua kotak
    expect(count(0)).toBeLessThan(count(1));
    expect(count(1)).toBeLessThan(2000);
  });
  it('setiap bahagian ada peranan warna', () => {
    const roles = new Set(humanoidParts(DEFAULT_LOOK, 1).map((p) => p.role));
    for (const r of ['skin', 'shirt', 'pants', 'shoes', 'hair']) expect(roles.has(r as never)).toBe(true);
  });
});
