// La planta completa (GDD §3): layout, operadores, simulación, pedidos y lo que pasó en el mes.
// Avanza con el reloj real mientras la pestaña está abierta, a la velocidad elegida; al cerrarla se congela (GDD §3.6).
// Igual de determinista en un tramo o en varios.
import { PLANT, type Speed } from '../../data/balance';
import type { MachineKind } from '../../data/machines';
import type { TxKind } from '../../data/transactions';
import type { MonthRef } from '../fakeMonth';
import type { Rng } from '../rng';
import type { Transaction } from '../transactions';
import { assignOperator, hireOperator, staffedSet, type Operator } from './crew';
import { emptyActivity, plantMonthTransactions, type MonthActivity } from './ledger';
import type { Layout } from './layout';
import { generateOrders, openLotes, shipLotes, type Order } from './orders';
import { newRuntime, runTicks, type Runtime } from './sim';
import { startingLayout } from './starting';

export interface Plant {
  layout: Layout;
  operators: Operator[];
  runtime: Runtime;
  orders: Order[];
  activity: MonthActivity;
  /** Máquinas compradas en la tienda que todavía no se colocan en la nave. */
  stock: MachineKind[];
  /** Hasta qué momento (ms epoch) del reloj real ya se simuló. */
  updatedAt: number;
  /** Pausa, ×1, ×2 o ×3; se guarda con la partida. */
  speed: Speed;
  /** `runtime.tick` cuando llegaron los pedidos del mes: de ahí cuenta el reloj de juego. */
  monthStartTick: number;
}

export interface AdvanceReport {
  ticks: number;
  /** Lotes embarcados. */
  lotes: number;
  compras: number;
  mermas: number;
  /** Pedidos que se completaron en el tramo. */
  completed: Order[];
}

export function newPlant(seed: number, now: number): Plant {
  const layout = startingLayout();
  let operators: Operator[] = [];
  const staffable = layout.machines.filter((m) => m.kind !== 'almacen' && m.kind !== 'embarque');
  for (let i = 0; i < PLANT.startingOperators; i++) {
    operators = hireOperator(operators);
    if (staffable[i]) operators = assignOperator(operators, layout, operators[i].id, staffable[i].uid);
  }
  return {
    layout,
    operators,
    runtime: newRuntime(layout, seed),
    orders: [],
    activity: emptyActivity(),
    stock: [],
    updatedAt: now,
    speed: 1,
    monthStartTick: 0,
  };
}

/** Llegan los pedidos del mes. */
export function startPlantMonth(plant: Plant, rng: Rng, ref: MonthRef): Plant {
  return {
    ...plant,
    orders: generateOrders(rng, ref.mes, ref.ejercicio, `e${ref.ejercicio}m${ref.mes}`),
    activity: emptyActivity(),
    monthStartTick: plant.runtime.tick,
  };
}

export function monthDone(plant: Plant): boolean {
  return plant.orders.length > 0 && openLotes(plant.orders) === 0;
}

export function advancePlant(plant: Plant, ticks: number): { plant: Plant; report: AdvanceReport } {
  const { runtime, events } = runTicks(
    plant.runtime,
    plant.layout,
    { staffed: staffedSet(plant.operators, plant.layout), demand: openLotes(plant.orders) },
    ticks,
  );
  const activity: MonthActivity = {
    ...plant.activity,
    compras: [...plant.activity.compras],
    ventas: [...plant.activity.ventas],
    merma: { ...plant.activity.merma },
  };
  let lotes = 0;
  let mermas = 0;
  for (const e of events) {
    if (e.type === 'compra') activity.compras.push(e.lotes);
    else if (e.type === 'merma') {
      activity.merma[e.kind] = (activity.merma[e.kind] ?? 0) + 1;
      mermas++;
    } else lotes++;
  }
  const shipped = shipLotes(plant.orders, lotes);
  for (const o of shipped.completed) activity.ventas.push({ orderId: o.id, base: o.base });
  return {
    plant: { ...plant, runtime, orders: shipped.orders, activity },
    report: {
      ticks,
      lotes,
      compras: events.filter((e) => e.type === 'compra').length,
      mermas,
      completed: shipped.completed,
    },
  };
}

const NOTHING: AdvanceReport = { ticks: 0, lotes: 0, compras: 0, mermas: 0, completed: [] };

/**
 * Avanza con el reloj real lo que pasó desde `updatedAt`, a la velocidad actual. Va por timestamps, así que
 * los timers lentos de una pestaña en segundo plano no frenan la planta. Los milisegundos que no alcanzan
 * un tick se quedan para el siguiente paso. Un hueco mayor a `liveGapCapMs` (la compu dormida) se recorta.
 */
export function advanceByTime(plant: Plant, now: number): { plant: Plant; report: AdvanceReport } {
  if (now <= plant.updatedAt) return { plant, report: NOTHING };
  if (plant.speed === 0) return { plant: { ...plant, updatedAt: now }, report: NOTHING };
  const gap = now - plant.updatedAt;
  const capped = gap > PLANT.liveGapCapMs;
  const ms = capped ? PLANT.liveGapCapMs : gap;
  const ticks = Math.floor((ms * plant.speed) / 1000);
  if (ticks <= 0) return { plant, report: NOTHING };
  const r = advancePlant(plant, ticks);
  const updatedAt = capped ? now : plant.updatedAt + (ticks * 1000) / plant.speed;
  return { ...r, plant: { ...r.plant, updatedAt } };
}

/** Al abrir la pestaña: el tiempo con el juego cerrado no cuenta, la planta sigue donde se congeló. */
export function resumePlant(plant: Plant, now: number): Plant {
  return { ...plant, updatedAt: now };
}

/** Cambia la velocidad sin cobrar ni regalar: lo corrido hasta `now` va a la velocidad anterior. */
export function setPlantSpeed(plant: Plant, speed: Speed, now: number): { plant: Plant; report: AdvanceReport } {
  const r = advanceByTime(plant, now);
  return { report: r.report, plant: { ...r.plant, updatedAt: Math.max(r.plant.updatedAt, now), speed } };
}

/** Cierra el mes de la planta: lo que pasó se vuelve transacciones y la planta espera los pedidos del siguiente. */
export function closePlantMonth(
  plant: Plant,
  ref: MonthRef,
  opts: { ivaRate?: number; extra?: Partial<Record<TxKind, number>> } = {},
): { plant: Plant; transactions: Transaction[] } {
  const transactions = plantMonthTransactions({ ...plant.activity, operadores: plant.operators.length }, ref, opts);
  return { plant: { ...plant, orders: [], activity: emptyActivity() }, transactions };
}
