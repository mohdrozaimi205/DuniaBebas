import { describe, it, expect, afterEach } from 'vitest';
import { humanoidParts, DEFAULT_LOOK, setCharStyle, getCharStyle } from '../src/characters/humanoid';
import { ROLES, lookFor, DEFAULT_CHOICE, ROLE_BY_ID } from '../src/characters/roles';
import { LINES, greetFor, speakerLabel } from '../src/npc/speech';

const verts = (parts: ReturnType<typeof humanoidParts>) => parts.reduce((s, p) => s + p.geo.getAttribute('position').count, 0);
const first = <T,>(a: readonly T[]) => a[0];

describe('Gaya watak blok', () => {
  afterEach(() => setCharStyle('blok'));

  it('gaya lalai ialah blok, dan semua bahagian ialah kotak', () => {
    expect(getCharStyle()).toBe('blok');
    for (const p of humanoidParts(DEFAULT_LOOK, 1)) expect(p.geo.getAttribute('position').count % 36).toBe(0);
  });

  it('ketinggian dan semua tulang digunakan', () => {
    let top = -1, bottom = 9;
    const bones = new Set<number>();
    for (const p of humanoidParts(DEFAULT_LOOK, 1)) {
      p.geo.computeBoundingBox();
      top = Math.max(top, p.geo.boundingBox!.max.y);
      bottom = Math.min(bottom, p.geo.boundingBox!.min.y);
      bones.add(p.bone);
    }
    expect(top).toBeGreaterThan(1.8);
    expect(top).toBeLessThan(1.95);
    expect(bottom).toBeCloseTo(0, 2);
    expect(bones.size).toBe(11);
  });

  it('gaya licin masih boleh dipilih dan berbeza', () => {
    const blok = verts(humanoidParts(DEFAULT_LOOK, 1));
    setCharStyle('licin');
    expect(verts(humanoidParts(DEFAULT_LOOK, 1))).toBeGreaterThan(blok * 3);
  });

  it('setiap watak (20) dibina dalam gaya blok, pakaian menambah kotak', () => {
    const base = verts(humanoidParts(DEFAULT_LOOK, 1));
    for (const r of ROLES) {
      const parts = humanoidParts(lookFor({ role: r.id, custom: DEFAULT_CHOICE.custom }), 1);
      for (const p of parts) expect(p.geo.getAttribute('position').count % 36, r.id).toBe(0);
      expect(verts(parts), r.id).toBeLessThan(4000);
    }
    expect(verts(humanoidParts(lookFor({ role: 'helang', custom: DEFAULT_CHOICE.custom }), 1))).toBeGreaterThan(base);
  });

  it('tudung dan rambut panjang ada', () => {
    const tud = humanoidParts({ ...DEFAULT_LOOK, body: 'perempuan', hairStyle: 'tudung', hair: '#123456' }, 1);
    expect(tud.some((p) => p.role === 'hair')).toBe(true);
  });
});

describe('Dialog NPC', () => {
  it('setiap kumpulan ayat ada isi dan tidak terlalu panjang untuk gelembung', () => {
    for (const [k, pool] of Object.entries(LINES)) {
      expect(pool.length, k).toBeGreaterThan(0);
      for (const t of pool) expect(t.length, t).toBeLessThan(80);
    }
    for (const k of ['flee', 'hit', 'getup', 'dodge', 'honk']) expect(LINES[k as keyof typeof LINES]).toBeDefined();
  });

  it('superhero ditegur dengan nama; watak lain ada ayat sendiri', () => {
    for (const r of ROLES.filter((x) => x.category === 'hero')) expect(greetFor(r, first)).toContain(r.name);
    for (const r of ROLES) expect(greetFor(r, first).length).toBeGreaterThan(1);
    expect(greetFor(ROLE_BY_ID.polis, first).length).toBeGreaterThan(1);
  });

  it('label penutur ikut jenis orang', () => {
    expect(speakerLabel({ look: { variant: 0, child: true } } as never, 0)).toBe('Adik');
    expect(speakerLabel({ look: { variant: 3 } } as never, 1)).toBe('Pak Cik');
    expect(['Kakak', 'Mak Cik']).toContain(speakerLabel({ look: { variant: 2 } } as never, 1));
  });
});
