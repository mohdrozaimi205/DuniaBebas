/** Saluran peristiwa permainan. FASA 5 (polis & tahap dikehendaki) akan mendengar 'jenayah'. */
export interface CrimeEvent {
  type: 'curi_kenderaan' | 'rampas_kenderaan' | 'langgar_kenderaan' | 'langgar_pejalan' | 'serangan_kuasa';
  x: number;
  z: number;
  time: number;
}

export interface GameEvents {
  jenayah: CrimeEvent;
  subtitle: { text: string; seconds?: number };
}

type Handler<T> = (e: T) => void;

export class EventBus {
  private handlers: Record<string, Handler<never>[]> = {};
  readonly crimeLog: CrimeEvent[] = [];

  on<K extends keyof GameEvents>(k: K, h: Handler<GameEvents[K]>): void {
    (this.handlers[k] ??= []).push(h as Handler<never>);
  }

  emit<K extends keyof GameEvents>(k: K, e: GameEvents[K]): void {
    if (k === 'jenayah') {
      this.crimeLog.push(e as CrimeEvent);
      if (this.crimeLog.length > 50) this.crimeLog.shift();
    }
    for (const h of this.handlers[k] ?? []) (h as Handler<GameEvents[K]>)(e);
  }
}
