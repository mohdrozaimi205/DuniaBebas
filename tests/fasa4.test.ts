import { describe, it, expect } from 'vitest';
import { ROLES, ROLE_BY_ID, sanitizeChoice, lookFor, DEFAULT_CHOICE, type PowerId } from '../src/characters/roles';
import { humanoidParts, DEFAULT_LOOK } from '../src/characters/humanoid';
import { SPECS, CAR_TYPES, validateSpec } from '../src/vehicles/types';
import { buildVehicleGeo } from '../src/vehicles/models';
import { MISSIONS, MissionState, validateMission, type MissionDef } from '../src/missions/missions';
import { EnergyMeter, POWER_INFO } from '../src/powers/powers';

const verts = (parts: ReturnType<typeof humanoidParts>) => parts.reduce((s, p) => s + p.geo.getAttribute('position').count, 0);

describe('Watak (FASA 4)', () => {
  it('ada 7 orang awam, 7 beruniform dan sekurang-kurangnya 6 superhero', () => {
    expect(ROLES.filter((r) => r.category === 'awam').length).toBe(7);
    expect(ROLES.filter((r) => r.category === 'uniform').length).toBe(7);
    expect(ROLES.filter((r) => r.category === 'hero').length).toBeGreaterThanOrEqual(6);
  });

  it('enam kuasa berbeza: terbang, laju, kuat, petir, telekinesis, perisai', () => {
    const powers = new Set(ROLES.filter((r) => r.power).map((r) => r.power));
    for (const p of ['terbang', 'laju', 'kuat', 'petir', 'telekinesis', 'perisai'] as PowerId[]) expect(powers.has(p)).toBe(true);
    for (const p of powers) expect(POWER_INFO[p!]).toBeDefined();
  });

  it('id unik, setiap watak ada tugas sah & kenderaan wujud', () => {
    expect(new Set(ROLES.map((r) => r.id)).size).toBe(ROLES.length);
    for (const r of ROLES) {
      expect(MISSIONS[r.mission], r.id).toBeDefined();
      if (r.vehicle) expect(SPECS[r.vehicle], r.id).toBeDefined();
    }
    // semua beruniform ada kenderaan sendiri
    for (const r of ROLES.filter((x) => x.category === 'uniform')) expect(r.vehicle, r.id).toBeTruthy();
  });

  it('pilihan rosak/lama dibaiki kepada nilai selamat', () => {
    expect(sanitizeChoice(null)).toEqual(DEFAULT_CHOICE);
    const c = sanitizeChoice({ role: 'tiada', custom: { body: 'lelaki', hairStyle: 'tudung', skin: 'merah', height: 99 } });
    expect(c.role).toBe(DEFAULT_CHOICE.role);
    expect(c.custom.hairStyle).toBe('pendek'); // tudung untuk perempuan sahaja
    expect(c.custom.skin).toMatch(/^#[0-9a-f]{6}$/i);
    expect(c.custom.height).toBeLessThanOrEqual(1.08);
  });

  it('uniform kekal walaupun warna baju dipilih; orang awam boleh tukar warna', () => {
    const polis = lookFor({ role: 'polis', custom: { ...DEFAULT_CHOICE.custom, shirt: '#ff0000' } });
    expect(polis.shirt).toBe(ROLE_BY_ID.polis.shirt);
    const pelajar = lookFor({ role: 'pelajar', custom: { ...DEFAULT_CHOICE.custom, shirt: '#ff0000' } });
    expect(pelajar.shirt).toBe('#ff0000');
    expect(lookFor({ role: 'gagah', custom: DEFAULT_CHOICE.custom }).height).toBeGreaterThan(1);
  });

  it('pakaian menambah aksesori (jubah, topi, beg) pada model', () => {
    const base = verts(humanoidParts(DEFAULT_LOOK, 1));
    for (const id of ['helang', 'bomba', 'penghantar', 'pelancong', 'polis']) {
      const n = verts(humanoidParts(lookFor({ role: id, custom: DEFAULT_CHOICE.custom }), 1));
      expect(n, id).toBeGreaterThan(base);
      expect(n, id).toBeLessThan(40000);
    }
    // orang ramai (tanpa outfit) tidak berubah
    expect(verts(humanoidParts(DEFAULT_LOOK, 0))).toBeLessThan(3000);
  });
});

describe('Kenderaan perkhidmatan', () => {
  it('data sah, tidak masuk trafik biasa, ada lampu siren', () => {
    for (const id of ['polis', 'ambulans', 'bomba', 'tentera', 'kastam', 'keselamatan', 'botPantai']) {
      const s = SPECS[id];
      expect(validateSpec(s), id).toEqual([]);
      expect(s.service).toBe(true);
      expect(CAR_TYPES.includes(id)).toBe(false);
    }
    for (const id of ['polis', 'ambulans', 'bomba', 'kastam', 'keselamatan', 'botPantai']) {
      expect(buildVehicleGeo(SPECS[id]).beacons.length, id).toBeGreaterThan(0);
    }
    expect(buildVehicleGeo(SPECS.sedan).beacons.length).toBe(0);
  });
});

describe('Tenaga kuasa', () => {
  it('belanja, cooldown, habis dan pulih semula', () => {
    const m = new EnergyMeter(100, 10);
    expect(m.spend(30, 2)).toBe(true);
    expect(m.energy).toBe(70);
    expect(m.spend(30, 2)).toBe(false); // masih bertenang
    m.update(2.1, false);
    expect(m.cooldown).toBe(0);
    expect(m.spend(30, 0)).toBe(true);
    expect(m.drain(100)).toBe(false);
    expect(m.energy).toBe(0);
    for (let i = 0; i < 200; i++) m.update(0.1, false);
    expect(m.energy).toBe(100);
    // tidak pulih semasa aktif
    m.drain(50);
    m.update(5, true);
    expect(m.energy).toBe(50);
  });
});

describe('Tugas', () => {
  it('semua tugas sah', () => {
    for (const m of Object.values(MISSIONS)) expect(validateMission(m), m.id).toEqual([]);
  });

  const def: MissionDef = {
    id: 't', title: 'Uji', intro: '', reward: 10, timeLimit: 20, steps: [
      { kind: 'reach', x: 10, z: 0, r: 3, need: 'car', text: 'a' },
      { kind: 'hold', x: 20, z: 0, r: 3, hold: 2, text: 'b' },
      { kind: 'power', x: 0, z: 0, r: 5, power: 'petir', text: 'c' },
    ],
  };

  it('langkah maju ikut syarat (kenderaan, tahan E, kuasa)', () => {
    const s = new MissionState(def);
    expect(s.tick(0.1, { x: 10, y: 1, z: 0 }, 'foot', false, false)).toBe('none'); // perlu kereta
    expect(s.tick(0.1, { x: 10, y: 1, z: 0 }, 'car', false, false)).toBe('step');
    expect(s.tick(1, { x: 20, y: 1, z: 0 }, 'foot', false, false)).toBe('none'); // tidak tahan E
    s.tick(1, { x: 20, y: 1, z: 0 }, 'foot', true, false);
    expect(s.tick(1.1, { x: 20, y: 1, z: 0 }, 'foot', true, false)).toBe('step');
    expect(s.powerUsed('kuat', 0, 0)).toBe('none'); // kuasa salah
    expect(s.powerUsed('petir', 30, 0)).toBe('none'); // terlalu jauh
    expect(s.powerUsed('petir', 1, 1)).toBe('done');
    expect(s.done).toBe(true);
  });

  it('gagal bila masa tamat', () => {
    const s = new MissionState(def);
    let r = 'none';
    for (let i = 0; i < 25 && r === 'none'; i++) r = s.tick(1, { x: 0, y: 0, z: 0 }, 'foot', false, false);
    expect(r).toBe('fail');
    expect(s.failed).toBe(true);
  });

  it('gelang udara mesti dilalui pada ketinggiannya', () => {
    const s = new MissionState({ id: 'u', title: '', intro: '', reward: 1, steps: [{ kind: 'reach', x: 0, z: 0, y: 50, r: 5, text: '' }] });
    expect(s.tick(0.1, { x: 0, y: 1, z: 0 }, 'foot', false, false)).toBe('none');
    expect(s.tick(0.1, { x: 1, y: 49, z: 0 }, 'foot', false, false)).toBe('done');
  });
});
