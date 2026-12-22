import {
  getBlocks, ROADS_X, ROADS_Z, ROAD_W, COAST_ROAD_Z, COAST_ROAD_W, PROMENADE, BOUNDS, type Block,
} from '../world/layout';

/**
 * Graf laluan pejalan kaki: kaki lima keliling setiap blok, lintasan zebra di simpang,
 * persiaran pantai (2 lorong), pantai, dan laluan dalam dataran.
 * isClear(x,z) = tiada bangunan/tiang di situ (diuji dengan fizik semasa bina).
 */
export interface PathNode { x: number; z: number; nb: number[]; cross: boolean[]; zone: 'kaki' | 'persiaran' | 'pantai' | 'dataran' }
export type ClearFn = (x: number, z: number) => boolean;

const LANE = 1.6;
const ZEBRA = 2.2;
const STEP = 5;

export function buildPathGraph(isClear: ClearFn): PathNode[] {
  const nodes: PathNode[] = [];
  const key = new Map<string, number>();
  const k = (x: number, z: number) => `${Math.round(x * 10)},${Math.round(z * 10)}`;

  function node(x: number, z: number, zone: PathNode['zone'], force = false): number {
    const kk = k(x, z);
    const ex = key.get(kk);
    if (ex !== undefined) return ex;
    if (!force && !isClear(x, z)) return -1;
    nodes.push({ x, z, nb: [], cross: [], zone });
    key.set(kk, nodes.length - 1);
    return nodes.length - 1;
  }
  function segClear(a: PathNode, b: PathNode): boolean {
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.ceil(len / 0.6));
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (!isClear(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false;
    }
    return true;
  }
  function link(a: number, b: number, cross = false, check = true): void {
    if (a < 0 || b < 0 || a === b) return;
    const A = nodes[a], B = nodes[b];
    if (A.nb.includes(b)) return;
    if (check && !segClear(A, B)) return;
    A.nb.push(b); A.cross.push(cross);
    B.nb.push(a); B.cross.push(cross);
  }

  // ---------- Kaki lima keliling blok ----------
  const blocks = getBlocks();
  /** nod lintasan bagi setiap blok: kunci "sisi:hujung" */
  const crossNodes = new Map<Block, Record<string, number>>();
  for (const b of blocks) {
    const x0 = b.x0 + LANE, x1 = b.x1 - LANE, z0 = b.z0 + LANE, z1 = b.z1 - LANE;
    // sisi mengikut arah jam: utara (x0->x1 di z0), timur, selatan, barat
    const sides: { ax: number; az: number; bx: number; bz: number; name: string }[] = [
      { ax: x0, az: z0, bx: x1, bz: z0, name: 'N' },
      { ax: x1, az: z0, bx: x1, bz: z1, name: 'E' },
      { ax: x1, az: z1, bx: x0, bz: z1, name: 'S' },
      { ax: x0, az: z1, bx: x0, bz: z0, name: 'W' },
    ];
    const cn: Record<string, number> = {};
    let prev = -1;
    let first = -1;
    for (const s of sides) {
      const len = Math.hypot(s.bx - s.ax, s.bz - s.az);
      const dx = (s.bx - s.ax) / len, dz = (s.bz - s.az) / len;
      // normal ke dalam blok (untuk anjak jika laluan terhalang)
      const nx = -dz, nz = dx;
      const along = new Set<number>([0, ZEBRA - LANE, len - (ZEBRA - LANE)]);
      for (let t = STEP; t < len - 1; t += STEP) along.add(t);
      if (b.kind === 'dataran') along.add(len / 2);
      const ts = [...along].sort((p, q) => p - q);
      for (const t of ts) {
        const isCross = Math.abs(t - (ZEBRA - LANE)) < 0.01 || Math.abs(t - (len - (ZEBRA - LANE))) < 0.01;
        let id = -1;
        for (const off of isCross ? [0] : [0, 0.4, -0.5, 0.9, 1.6]) {
          const x = s.ax + dx * t + nx * off, z = s.az + dz * t + nz * off;
          id = node(x, z, 'kaki', isCross);
          if (id >= 0) break;
        }
        if (id < 0) { prev = -1; continue; }
        if (prev >= 0) link(prev, id);
        if (first < 0) first = id;
        prev = id;
        if (isCross) cn[`${s.name}:${t < len / 2 ? 'a' : 'b'}`] = id;
        if (b.kind === 'dataran' && Math.abs(t - len / 2) < 0.01) cn[`${s.name}:mid`] = id;
      }
    }
    if (prev >= 0 && first >= 0) link(prev, first);
    crossNodes.set(b, cn);
  }

  // ---------- Lintasan zebra antara blok bersebelahan ----------
  const at = (bx: number, bz: number) => blocks.find((b) => b.bx === bx && b.bz === bz);
  for (const b of blocks) {
    const cn = crossNodes.get(b)!;
    const east = at(b.bx + 1, b.bz);
    if (east) {
      const ce = crossNodes.get(east)!;
      // sisi timur blok ini (E:a utara, E:b selatan) <-> sisi barat blok timur (W:b utara, W:a selatan)
      link(cn['E:a'], ce['W:b'], true, false);
      link(cn['E:b'], ce['W:a'], true, false);
    }
    const south = at(b.bx, b.bz + 1);
    if (south) {
      const cs = crossNodes.get(south)!;
      // sisi selatan (S:b barat, S:a timur) <-> sisi utara blok selatan (N:a barat, N:b timur)
      link(cn['S:b'], cs['N:a'], true, false);
      link(cn['S:a'], cs['N:b'], true, false);
    }
  }

  // ---------- Persiaran pantai: 2 lorong ----------
  const laneZ = [PROMENADE.z0 + LANE, PROMENADE.z0 + 5.4];
  const promLanes: number[][] = [[], []];
  const xs: number[] = [];
  for (let x = BOUNDS.x0 + 4; x <= BOUNDS.x1 - 4; x += STEP) xs.push(x);
  // titik lintasan Jalan Pantai
  for (const rx of ROADS_X) for (const s of [-1, 1]) xs.push(rx + s * (ROAD_W / 2 + ZEBRA));
  const gapXs: number[] = [];
  for (let x = BOUNDS.x0 + 40; x < BOUNDS.x1; x += 40) gapXs.push(x);
  xs.push(...gapXs);
  const sorted = [...new Set(xs.map((x) => Math.round(x * 10) / 10))].filter((x) => x > BOUNDS.x0 + 2 && x < BOUNDS.x1 - 2).sort((a, b) => a - b);
  laneZ.forEach((z, li) => {
    let prev = -1;
    for (const x of sorted) {
      const id = node(x, z, 'persiaran');
      if (id >= 0 && prev >= 0) link(prev, id);
      if (id >= 0) promLanes[li].push(id);
      prev = id;
    }
  });
  for (let i = 0; i < promLanes[0].length; i += 4) {
    const a = nodes[promLanes[0][i]];
    const j = promLanes[1].find((id) => Math.abs(nodes[id].x - a.x) < 0.1);
    if (j !== undefined) link(promLanes[0][i], j);
  }
  // lintasan Jalan Pantai: blok baris selatan <-> persiaran
  for (const b of blocks.filter((bb) => bb.bz === 2)) {
    const cn = crossNodes.get(b)!;
    for (const key2 of ['S:a', 'S:b']) {
      const id = cn[key2];
      if (id === undefined) continue;
      const x = nodes[id].x;
      const p = promLanes[0].find((pid) => Math.abs(nodes[pid].x - x) < 0.15);
      if (p !== undefined) link(id, p, true, false);
    }
  }

  // ---------- Pantai: melalui bukaan pagar ----------
  const beachLanes = [124, 132];
  const beachIds: number[][] = [[], []];
  beachLanes.forEach((z, li) => {
    let prev = -1;
    for (let x = BOUNDS.x0 + 8; x <= BOUNDS.x1 - 8; x += 8) {
      const id = node(x, z, 'pantai');
      if (id >= 0 && prev >= 0) link(prev, id);
      if (id >= 0) beachIds[li].push(id);
      prev = id;
    }
  });
  for (let i = 0; i < beachIds[0].length; i += 3) {
    const a = nodes[beachIds[0][i]];
    const j = beachIds[1].find((id) => Math.abs(nodes[id].x - a.x) < 0.1);
    if (j !== undefined) link(beachIds[0][i], j);
  }
  for (const gx of gapXs) {
    const p = promLanes[1].find((id) => Math.abs(nodes[id].x - gx) < 0.15);
    const g = node(gx, PROMENADE.z1 + 1.2, 'pantai');
    let bestB = -1, bd = 1e9;
    for (const id of beachIds[0]) {
      const d = Math.abs(nodes[id].x - gx);
      if (d < bd) { bd = d; bestB = id; }
    }
    if (p !== undefined && g >= 0) {
      link(p, g, false, false);
      if (bestB >= 0) link(g, bestB);
    }
  }

  // ---------- Dataran: gelang air pancut + laluan bersilang ----------
  for (const b of blocks.filter((bb) => bb.kind === 'dataran')) {
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    const ring: number[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ring.push(node(cx + Math.cos(a) * 9, cz + Math.sin(a) * 9, 'dataran'));
    }
    ring.forEach((id, i) => link(id, ring[(i + 1) % 12]));
    const cn = crossNodes.get(b)!;
    // E = a 0, S = a 90deg (z+), W = 180, N = 270
    link(ring[0], cn['E:mid']);
    link(ring[3], cn['S:mid']);
    link(ring[6], cn['W:mid']);
    link(ring[9], cn['N:mid']);
  }

  void ROADS_Z; void COAST_ROAD_Z; void COAST_ROAD_W;
  return nodes;
}

/** Komponen bersambung terbesar (untuk ujian & untuk spawn). */
export function largestComponent(nodes: PathNode[]): Set<number> {
  const seen = new Int32Array(nodes.length).fill(-1);
  let best: number[] = [];
  for (let s = 0; s < nodes.length; s++) {
    if (seen[s] >= 0) continue;
    const comp: number[] = [];
    const stack = [s];
    seen[s] = s;
    while (stack.length) {
      const n = stack.pop()!;
      comp.push(n);
      for (const m of nodes[n].nb) if (seen[m] < 0) { seen[m] = s; stack.push(m); }
    }
    if (comp.length > best.length) best = comp;
  }
  return new Set(best);
}
