// Reloj de juego de la planta (GDD §3.5): día y hora del mes, y estimado de lo que falta para embarcar todo.
import { PLANT } from '../../data/balance';
import { MACHINES, type MachineKind } from '../../data/machines';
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
 * Lo que falta para embarcar todo. Con pocos lotes embarcados usa el ritmo teórico de la etapa más lenta
 * (capacidad de las máquinas con operador, descontando merma) más lo que tarda en llenarse la línea;
 * después, el ritmo real del mes. null si la línea está parada (una etapa sin máquina trabajando).
 */
export function estimateRemaining(plant: Plant): Remaining | null {
  const left = openLotes(plant.orders);
  if (left === 0) return { ticks: 0, realSeconds: 0 };
  const shipped = plant.orders.reduce((a, o) => a + o.shipped, 0);
  const elapsed = plantMonthTicks(plant);

  let ticks: number;
  if (shipped >= OBSERVED_MIN_LOTES && elapsed > 0) {
    ticks = Math.ceil((left * elapsed) / shipped);
  } else {
    const staffed = staffedSet(plant.operators, plant.layout);
    const capacity = new Map<MachineKind, number>();
    for (const m of plant.layout.machines) {
      if (MACHINES[m.kind].needsOperator && !staffed.has(m.uid)) continue;
      capacity.set(m.kind, (capacity.get(m.kind) ?? 0) + 1 / PLANT.machines[m.kind].cycle);
    }
    const kinds = [...new Set(plant.layout.machines.map((m) => m.kind))];
    if (kinds.some((k) => !capacity.get(k))) return null;
    let survive = 1;
    let fill = 0;
    for (const k of kinds) {
      survive *= 1 - PLANT.machines[k].merma;
      fill += PLANT.machines[k].cycle;
    }
    fill += plant.layout.belts.reduce((a, b) => a + b.path.length, 0) * PLANT.beltTicksPerCell;
    const rate = Math.min(...kinds.map((k) => capacity.get(k)!)) * survive;
    ticks = Math.ceil(left / rate + (shipped === 0 ? fill : 0));
  }
  return { ticks, realSeconds: plant.speed === 0 ? null : Math.ceil(ticks / plant.speed) };
}
