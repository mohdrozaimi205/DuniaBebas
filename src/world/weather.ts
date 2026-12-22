import { Rng } from '../core/rng';

/** Cuaca tropika: cerah, berawan, mendung, hujan, ribut petir, berjerebu. */
export type WeatherKind = 'cerah' | 'berawan' | 'mendung' | 'hujan' | 'ribut' | 'jerebu';
export const WEATHER_KINDS: WeatherKind[] = ['cerah', 'berawan', 'mendung', 'hujan', 'ribut', 'jerebu'];
export const WEATHER_LABEL: Record<WeatherKind, string> = {
  cerah: 'Cerah', berawan: 'Berawan', mendung: 'Mendung', hujan: 'Hujan', ribut: 'Ribut petir', jerebu: 'Berjerebu',
};

export interface WeatherParams {
  /** liputan awan 0..1 */
  cloud: number;
  /** keamatan hujan 0..1 */
  rain: number;
  /** pendarab ketebalan kabus */
  fog: number;
  /** angin 0..1 */
  wind: number;
  /** kegelapan tambahan (awan tebal) 0..1 */
  dark: number;
  /** jerebu (kabus kekuningan) 0..1 */
  haze: number;
  /** kilat 0..1 */
  storm: number;
}

export const WEATHER_PARAMS: Record<WeatherKind, WeatherParams> = {
  cerah: { cloud: 0.18, rain: 0, fog: 1, wind: 0.2, dark: 0, haze: 0, storm: 0 },
  berawan: { cloud: 0.5, rain: 0, fog: 1.1, wind: 0.35, dark: 0.08, haze: 0, storm: 0 },
  mendung: { cloud: 0.85, rain: 0, fog: 1.5, wind: 0.45, dark: 0.3, haze: 0, storm: 0 },
  hujan: { cloud: 0.95, rain: 0.65, fog: 2.3, wind: 0.6, dark: 0.45, haze: 0, storm: 0 },
  ribut: { cloud: 1, rain: 1, fog: 3, wind: 1, dark: 0.6, haze: 0, storm: 1 },
  jerebu: { cloud: 0.2, rain: 0, fog: 4.2, wind: 0.1, dark: 0.12, haze: 1, storm: 0 },
};

/** Peluang cuaca seterusnya (Markov). Petang lebih kerap ribut (seperti di Malaysia). */
function nextWeather(cur: WeatherKind, hour: number, rng: Rng): WeatherKind {
  const afternoon = hour >= 13 && hour <= 18;
  const w: Record<WeatherKind, number> = {
    cerah: 4, berawan: 3, mendung: 1.5, hujan: afternoon ? 1.6 : 0.8, ribut: afternoon ? 1.2 : 0.3, jerebu: 0.35,
  };
  // hujan/ribut tak terus ke cerah tanpa melalui berawan/mendung
  if (cur === 'ribut') { w.cerah = 0; w.jerebu = 0; w.hujan += 3; w.mendung += 2; }
  if (cur === 'hujan') { w.cerah = 0.5; w.jerebu = 0; w.berawan += 2; w.mendung += 1; }
  if (cur === 'cerah') { w.ribut = 0; w.hujan *= 0.4; }
  if (cur === 'jerebu') { w.jerebu = 2; w.ribut = 0; }
  w[cur] *= 0.4;
  const total = Object.values(w).reduce((s, v) => s + v, 0);
  let r = rng.next() * total;
  for (const k of WEATHER_KINDS) if ((r -= w[k]) <= 0) return k;
  return 'cerah';
}

export class WeatherSim {
  kind: WeatherKind = 'cerah';
  /** null = auto, selainnya dikunci oleh pemain */
  forced: WeatherKind | null = null;
  readonly params: WeatherParams = { ...WEATHER_PARAMS.cerah };
  /** kebasahan jalan 0..1 */
  wetness = 0;
  /** jam permainan sehingga cuaca berubah */
  private hoursLeft: number;
  private rng: Rng;

  constructor(seed = 7, start: WeatherKind = 'cerah') {
    this.rng = new Rng(seed);
    this.kind = start;
    Object.assign(this.params, WEATHER_PARAMS[start]);
    this.hoursLeft = this.rng.range(2, 5);
  }

  setForced(k: WeatherKind | null): void {
    this.forced = k;
    if (k) this.kind = k;
  }

  /** dt saat sebenar, gameHours = jam permainan yang berlalu */
  update(dt: number, gameHours: number, hour: number): void {
    if (!this.forced) {
      this.hoursLeft -= gameHours;
      if (this.hoursLeft <= 0) {
        this.kind = nextWeather(this.kind, hour, this.rng);
        this.hoursLeft = this.kind === 'ribut' ? this.rng.range(0.8, 2) : this.rng.range(2, 6);
      }
    }
    // peralihan lembut ~25 saat
    const target = WEATHER_PARAMS[this.kind];
    const a = Math.min(1, dt / 25);
    const p = this.params as unknown as Record<string, number>;
    const tg = target as unknown as Record<string, number>;
    for (const key of Object.keys(target)) p[key] += (tg[key] - p[key]) * a;
    // awan & gelap mendahului hujan; hujan berhenti dulu sebelum awan hilang
    this.wetness = Math.min(1, Math.max(0, this.wetness + (this.params.rain > 0.1 ? dt * this.params.rain * 0.05 : -dt * 0.004)));
  }

  get label(): string {
    return WEATHER_LABEL[this.kind];
  }
}
