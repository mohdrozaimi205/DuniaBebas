import { describe, it, expect } from 'vitest';
import { SPECS, CAR_TYPES, validateSpec } from '../src/vehicles/types';
import { buildRoadGraph, lanePoint, leftOf, laneOffset } from '../src/vehicles/traffic';
import { waterHeight, SEA_LEVEL } from '../src/world/water';
import { ROADS_X, ROADS_Z, ROAD_W } from '../src/world/layout';

describe('data kenderaan (vehicles.json)', () => {
  it('semua jenis sah', () => {
    for (const s of Object.values(SPECS)) expect(validateSpec(s)).toEqual([]);
  });
  it('ada kereta, motosikal dan bot', () => {
    const kinds = new Set(Object.values(SPECS).map((s) => s.kind));
    expect(kinds).toEqual(new Set(['car', 'moto', 'boat']));
    expect(CAR_TYPES.length).toBeGreaterThanOrEqual(5);
  });
  it('mengesan data rosak', () => {
    const bad = { ...SPECS.sedan, wheelbase: 99, colors: [] };
    expect(validateSpec(bad).length).toBe(2);
  });
});

describe('graf jalan trafik', () => {
  const nodes = buildRoadGraph();
  it('satu nod setiap simpang', () => {
    expect(nodes.length).toBe(ROADS_X.length * (ROADS_Z.length + 1));
  });
  it('jiran simetri (jalan dua hala)', () => {
    nodes.forEach((n, i) => n.nb.forEach((j) => expect(nodes[j].nb).toContain(i)));
  });
  it('memandu di sebelah kiri (Malaysia)', () => {
    // ke timur (+x): kiri = -z (utara)
    expect(leftOf(1, 0)).toEqual([0, -1]);
    const a = nodes.find((n) => n.x === -90 && n.z === -90)!;
    const b = nodes.find((n) => n.x === 0 && n.z === -90)!;
    const p = lanePoint(a, b, 30);
    expect(p.z).toBeCloseTo(-90 - ROAD_W / 4);
    // arah bertentangan: lorong di sebelah lain
    const q = lanePoint(b, a, 30);
    expect(q.z).toBeCloseTo(-90 + ROAD_W / 4);
    expect(laneOffset(a, b)).toBe(ROAD_W / 4);
  });
});

describe('ombak laut', () => {
  it('ketinggian air dalam julat munasabah', () => {
    for (let i = 0; i < 200; i++) {
      const h = waterHeight(i * 13.7 - 900, 150 + i * 2.3, i * 0.37);
      expect(h).toBeGreaterThan(SEA_LEVEL - 0.5);
      expect(h).toBeLessThan(SEA_LEVEL + 0.5);
    }
  });
});
