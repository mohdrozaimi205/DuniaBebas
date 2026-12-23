import { describe, it, expect } from 'vitest';
import { buildHumanoid, HumanAnimator, DEFAULT_LOOK } from '../src/characters/humanoid';

describe('Kaki tidak bersilang', () => {
  it('pose motosikal buka kaki ke luar, dan kaki lurus semula selepas turun', () => {
    const { rig } = buildHumanoid(DEFAULT_LOOK, 0.5);
    const an = new HumanAnimator(rig);
    for (let i = 0; i < 60; i++) an.pose(1 / 60, 'ride');
    // kaki kiri (x negatif) mesti condong ke kiri: putaran z negatif
    expect(rig.legL.rotation.z).toBeLessThan(-0.1);
    expect(rig.legR.rotation.z).toBeGreaterThan(0.1);
    for (let i = 0; i < 60; i++) an.update(1 / 60, 0, 6, true); // berdiri
    expect(Math.abs(rig.legL.rotation.z)).toBeLessThan(0.01);
    expect(Math.abs(rig.legR.rotation.z)).toBeLessThan(0.01);
    for (let i = 0; i < 60; i++) an.pose(1 / 60, 'ride');
    for (let i = 0; i < 60; i++) an.update(1 / 60, 3, 6, true); // berjalan
    expect(Math.abs(rig.legL.rotation.z)).toBeLessThan(0.01);
  });
});
