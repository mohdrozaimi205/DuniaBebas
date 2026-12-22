import data from '../data/vehicles.json';

export type VehicleKind = 'car' | 'moto' | 'boat';
export type BodyType = 'sedan' | 'hatch' | 'suv' | 'pickup' | 'van' | 'moto' | 'boat';

/** Satu jenis kenderaan, dibaca daripada src/data/vehicles.json (tambah jenis baru di situ). */
export interface VehicleSpec {
  id: string;
  label: string;
  kind: VehicleKind;
  body: BodyType;
  livery?: string;
  /** kenderaan perkhidmatan (polis, bomba...) - bukan trafik biasa */
  service?: boolean;
  length: number;
  width: number;
  mass: number;
  engine: number;
  maxSpeed: number;
  brake: number;
  steer: number;
  wheelRadius: number;
  wheelbase: number;
  track: number;
  seatHeight: number;
  colors: string[];
}

export const SPECS: Record<string, VehicleSpec> = Object.fromEntries(
  Object.entries(data as Record<string, Omit<VehicleSpec, 'id'>>).map(([id, s]) => [id, { id, ...s }]),
);

export const CAR_TYPES = Object.values(SPECS).filter((s) => s.kind === 'car' && !s.service).map((s) => s.id);

/** Semak data kenderaan supaya fail JSON yang salah dikesan awal. */
export function validateSpec(s: VehicleSpec): string[] {
  const err: string[] = [];
  if (!['car', 'moto', 'boat'].includes(s.kind)) err.push(`${s.id}: kind tidak sah`);
  if (!(s.length > 0 && s.width > 0 && s.mass > 0)) err.push(`${s.id}: saiz/jisim mesti positif`);
  if (s.kind !== 'boat' && !(s.wheelRadius > 0 && s.wheelbase > 0 && s.track > 0)) err.push(`${s.id}: data roda tidak lengkap`);
  if (s.wheelbase >= s.length) err.push(`${s.id}: jarak roda mesti kurang daripada panjang`);
  if (!s.colors?.length) err.push(`${s.id}: tiada warna`);
  return err;
}
