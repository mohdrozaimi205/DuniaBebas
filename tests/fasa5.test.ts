import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Wanted, levelFor, escapeTime, THRESHOLDS, CRIME_POINTS } from '../src/crime/wanted';
import { Heist, HEIST_TIME, HEIST_COOLDOWN, arrestFine, clinicFee } from '../src/crime/heist';
import { segmentHitsSphere } from '../src/crime/tools';
import { UNITS_BY_LEVEL, POLICE_CAP } from '../src/crime/police';
import { SIGNS, SIGN_ID, SIGN_ROWS } from '../src/world/textures';
import { SPECS, validateSpec } from '../src/vehicles/types';

const run = (w: Wanted, secs: number, seen: boolean) => { for (let t = 0; t < secs; t += 0.1) w.update(0.1, seen, 0, 0); };

describe('Tahap dikehendaki', () => {
  it('mata jenayah menjadi bintang 1–5', () => {
    expect(levelFor(0)).toBe(0);
    expect(levelFor(THRESHOLDS[0])).toBe(1);
    expect(levelFor(THRESHOLDS[4] + 50)).toBe(5);
    expect(levelFor(CRIME_POINTS.rompak_bank)).toBe(3); // rompak bank terus 3 bintang
  });

  it('polis nampak = terus; orang awam = selepas laporan; tiada saksi = tiada bintang', () => {
    const w = new Wanted();
    expect(w.crime('curi_kenderaan', 0, 0, 'tiada')).toBe(false);
    expect(w.level).toBe(0);
    w.crime('curi_kenderaan', 5, 5, 'awam', 3);
    expect(w.level).toBe(0);
    run(w, 3.2, false);
    expect(w.level).toBe(1);
    const w2 = new Wanted();
    w2.crime('rampas_kenderaan', 0, 0, 'polis');
    expect(w2.level).toBe(1);
    expect(w2.lastSeen).toEqual({ x: 0, z: 0 });
  });

  it('langgar kenderaan hanya dikira jika polis nampak', () => {
    const w = new Wanted();
    expect(w.crime('langgar_kenderaan', 0, 0, 'awam')).toBe(false);
    expect(w.crime('langgar_kenderaan', 0, 0, 'polis')).toBe(true);
  });

  it('hilang daripada pandangan cukup lama = bebas; dilihat = masa mencari bermula semula', () => {
    const w = new Wanted();
    w.crime('serang_polis', 0, 0, 'polis'); // 2 bintang
    expect(w.level).toBe(2);
    run(w, escapeTime(2) - 3, false);
    expect(w.active).toBe(true);
    run(w, 1, true);
    expect(w.searching).toBe(false);
    run(w, escapeTime(w.level) + 0.5, false);
    expect(w.level).toBe(0);
  });

  it('tukar baju turun 2 bintang, topeng 1, hanya ketika tidak dilihat dan sekali sahaja', () => {
    const w = new Wanted();
    w.points = THRESHOLDS[3]; // 4 bintang
    w.crime('curi_kenderaan', 0, 0, 'polis');
    expect(w.disguise('baju')).toBe(false); // sedang dilihat
    run(w, 1, false);
    expect(w.disguise('baju')).toBe(true);
    expect(w.level).toBe(2);
    expect(w.disguise('baju')).toBe(false);
    expect(w.disguise('topeng')).toBe(true);
    expect(w.level).toBe(1);
  });
});

describe('Rompak bank', () => {
  it('beg penuh selepas masa rompakan, wang dikreditkan bila bebas', () => {
    const h = new Heist(() => 0.5);
    expect(h.start()).toBe(true);
    let ev = null;
    for (let t = 0; t < HEIST_TIME + 0.2 && !ev; t += 0.1) ev = h.update(0.1, true, true);
    expect(ev).toBe('penuh');
    expect(h.bag).toBe(4500);
    expect(h.update(0.1, false, true)).toBe(null); // masih dikehendaki
    expect(h.update(0.1, false, false)).toBe('berjaya');
    expect(h.payout).toBe(4500);
    expect(h.state).toBe('tutup');
    expect(h.start()).toBe(false);
    for (let t = 0; t < HEIST_COOLDOWN + 1; t += 1) h.update(1, false, false);
    expect(h.state).toBe('sedia');
  });

  it('lari awal = beg separa atau kosong; ditangkap = beg dirampas', () => {
    const h = new Heist(() => 0);
    h.start();
    h.update(1, true, true);
    expect(h.update(0.1, false, true)).toBe('kosong');
    const h2 = new Heist(() => 0);
    h2.start();
    for (let t = 0; t < HEIST_TIME / 2; t += 0.1) h2.update(0.1, true, true);
    expect(h2.update(0.1, false, true)).toBe('tinggal');
    expect(h2.bag).toBeGreaterThan(1000);
    const bag = h2.bag;
    expect(h2.fail()).toBe(bag);
    expect(h2.bag).toBe(0);
    expect(h2.state).toBe('tutup');
  });

  it('denda & bayaran klinik tidak melebihi wang yang ada', () => {
    expect(arrestFine(1000, false)).toBe(100);
    expect(arrestFine(1000, true)).toBe(50);
    expect(arrestFine(200, false)).toBe(50);
    expect(arrestFine(20, false)).toBe(20);
    expect(clinicFee(90)).toBe(90);
    expect(clinicFee(5000)).toBe(150);
  });
});

describe('Polis & alat', () => {
  it('bilangan unit naik ikut tahap dan dihadkan ikut preset', () => {
    for (let l = 1; l < 5; l++) expect(UNITS_BY_LEVEL[l + 1]).toBeGreaterThan(UNITS_BY_LEVEL[l]);
    expect(POLICE_CAP.rendah).toBeLessThan(POLICE_CAP.ultra);
  });

  it('asap menghalang garis pandangan', () => {
    const a = new THREE.Vector3(0, 1, 0), b = new THREE.Vector3(20, 1, 0);
    expect(segmentHitsSphere(a, b, 10, 1, 0, 3)).toBe(true);
    expect(segmentHitsSphere(a, b, 10, 1, 8, 3)).toBe(false);
  });

  it('van Unit Khas sah dan papan tanda tempat khas wujud', () => {
    expect(validateSpec(SPECS.unitKhas)).toEqual([]);
    expect(SPECS.unitKhas.service).toBe(true);
    expect(SIGNS[SIGN_ID.bank].text).toContain('BANK');
    expect(SIGNS[SIGN_ID.balai].text).toContain('POLIS');
    expect(SIGNS.length).toBeLessThanOrEqual(SIGN_ROWS * 2);
  });
});
