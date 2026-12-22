import RAPIER from '@dimforge/rapier3d-compat';

export type Rapier = typeof RAPIER;

/** Pembalut ringkas untuk dunia fizik Rapier. */
export class Physics {
  readonly world: RAPIER.World;
  colliderCount = 0;

  private constructor(readonly R: Rapier) {
    this.world = new R.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = 1 / 60;
  }

  static async create(): Promise<Physics> {
    await RAPIER.init();
    return new Physics(RAPIER);
  }

  /** Kotak statik: pusat (cx,cy,cz), separuh saiz (hx,hy,hz), putaran Y. */
  addBox(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, rotY = 0, rotX = 0): void {
    const desc = this.R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(cx, cy, cz);
    if (rotY !== 0 || rotX !== 0) {
      const cyH = Math.cos(rotY / 2), syH = Math.sin(rotY / 2);
      const cxH = Math.cos(rotX / 2), sxH = Math.sin(rotX / 2);
      // q = qY * qX
      desc.setRotation({ x: cyH * sxH, y: syH * cxH, z: -syH * sxH, w: cyH * cxH });
    }
    this.world.createCollider(desc);
    this.colliderCount++;
  }

  addCylinder(cx: number, cy: number, cz: number, halfH: number, r: number): void {
    this.world.createCollider(this.R.ColliderDesc.cylinder(halfH, r).setTranslation(cx, cy, cz));
    this.colliderCount++;
  }

  step(): void {
    this.world.step();
  }
}
