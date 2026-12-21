// Reloj de juego de la planta (GDD §3.5): día y hora del mes, y estimado de lo que falta para embarcar todo.
import { PLANT } from '../../data/balance';
import { MACHINE_KINDS, MACHINES, type MachineKind } from '../../data/machines';
import { staffedSet } from './crew';
import { openLotes } from './orders';
import type { Plant } from './plant';

export interface GameClock {
  day: number;
  hour: number;
  minute: number;
  /** Ya pasó del día 30: horas extra (solo se ve en rojo, no castiga). */
  overtime: boolean;
}

/** Ticks corridos desde que llegaron los pedidos del mes. */
export function plantMonthTicks(plant: Plant): number {
  return Math.max(0, plant.runtime.tick - plant.monthStartTick);
}

export function gameClock(monthTicks: number): GameClock {
  const total = Math.floor(monthTicks * PLANT.gameMinutesPerTick);
  const day = Math.floor(total / 1440) + 1;
  return { day, hour: Math.floor((total % 1440) / 60), minute: total % 60, overtime: day > PLANT.monthDays };
}

const pad = (n: number) => String(n).padStart(2, '0');

export function formatClock(c: GameClock): string {
  return `Día ${c.day} · ${pad(c.hour)}:${pad(c.minute)}`;
}

/** "9 días 4 h", "5 h 20 min", "1 día": lo que falta en tiempo de juego, sin precisión de más. */
export function formatGameDuration(ticks: number): string {
  const total = Math.round(ticks * PLANT.gameMinutesPerTick);
  if (total <= 0) return 'nada';
  const d = Math.floor(total / 1440);
  const h = Math.floor((total % 1440) / 60);
  const m = total % 60;
  if (d > 0) return `${d} ${d === 1 ? 'día' : 'días'}${h ? ` ${h} h` : ''}`;
  if (h > 0) return `${h} h${m ? ` ${m} min` : ''}`;
  return `${Math.max(1, m)} min`;
}

export interface Remaining {
  /** Ticks de planta que faltan (tiempo de juego). */
  ticks: number;
  /** Segundos reales a la velocidad actual; null en pausa. */
  realSeconds: number | null;
}

/** Con este ritmo observado ya no se usa el teórico (la línea ya se llenó). */
const OBSERVED_MIN_LOTES = 3;

/**
 * Lo que falta para embarcar todo. Base: el ritmo teórico de la etapa más lenta (máquinas con operador, merma de esa
 * etapa en adelante) y, antes del primer lote, lo que tarda en llenarse la línea. Con unos lotes embarcados se
 * compara con el ritmo real del mes: si la planta va claramente más lenta que lo teórico (atorada), manda lo real.
 * null si la línea está parada (una etapa sin máquina trabajando).
 */
export function estimateRemaining(plant: Plant): Remaining | null {
  const left = openLotes(plant.orders);
  if (left === 0) return { ticks: 0, realSeconds: 0 };
  const shipped = plant.orders.reduce((a, o) => a + o.shipped, 0);
  const elapsed = plantMonthTicks(plant);

  const staffed = staffedSet(plant.operators, plant.layout);
  const capacity = new Map<MachineKind, number>();
  for (const m of plant.layout.machines) {
    if (MACHINES[m.kind].needsOperator && !staffed.has(m.uid)) continue;
    capacity.set(m.kind, (capacity.get(m.kind) ?? 0) + 1 / PLANT.machines[m.kind].cycle);
  }
  const kinds = MACHINE_KINDS.filter((k) => plant.layout.machines.some((m) => m.kind === k));
  if (kinds.some((k) => !capacity.get(k))) return null;
  // la etapa más lenta manda; la merma de antes la compensan las etapas rápidas, la de después no
  const slowest = kinds.reduce((a, k) => (capacity.get(k)! < capacity.get(a)! ? k : a));
  let survive = 1;
  for (const k of kinds.slice(kinds.indexOf(slowest))) survive *= 1 - PLANT.machines[k].merma;
  const steady = left / (capacity.get(slowest)! * survive);
  const fill =
    kinds.reduce((a, k) => a + PLANT.machines[k].cycle, 0) +
    plant.layout.belts.reduce((a, b) => a + b.path.length, 0) * PLANT.beltTicksPerCell;

  let ticks: number;
  if (shipped === 0) ticks = Math.ceil(steady + fill);
  else if (shipped < OBSERVED_MIN_LOTES) ticks = Math.ceil(steady);
  else {
    // el ritmo real del mes incluye lo que tardó en llenarse la línea: nunca se estima más lento que el teórico
    // si la planta va más lenta (atorada), manda el ritmo real
    const observed = (left * elapsed) / shipped;
    ticks = Math.ceil(observed > steady * 1.25 ? observed : Math.min(observed, steady));
  }
  return { ticks, realSeconds: plant.speed === 0 ? null : Math.ceil(ticks / plant.speed) };
}
