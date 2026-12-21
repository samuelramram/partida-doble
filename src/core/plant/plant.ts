// La planta completa (GDD §3): layout, operadores, simulación, pedidos y lo que pasó en el mes.
// Avanza en vivo o con el tiempo offline (tope 16 h); igual de determinista en un tramo o en varios.
import { PLANT } from '../../data/balance';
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
  /** Hasta qué momento (ms epoch) ya se simuló. */
  updatedAt: number;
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
  };
}

/** Llegan los pedidos del mes. */
export function startPlantMonth(plant: Plant, rng: Rng, ref: MonthRef): Plant {
  return {
    ...plant,
    orders: generateOrders(rng, ref.mes, ref.ejercicio, `e${ref.ejercicio}m${ref.mes}`),
    activity: emptyActivity(),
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

/** Avanza con el reloj real: lo que pasó desde `updatedAt`, con tope de 16 h. */
export function advanceByTime(plant: Plant, now: number): { plant: Plant; report: AdvanceReport } {
  const elapsed = Math.floor((now - plant.updatedAt) / 1000);
  if (elapsed <= 0) return { plant, report: { ticks: 0, lotes: 0, compras: 0, mermas: 0, completed: [] } };
  const capped = elapsed > PLANT.offlineCapTicks;
  const ticks = capped ? PLANT.offlineCapTicks : elapsed;
  const r = advancePlant(plant, ticks);
  return { ...r, plant: { ...r.plant, updatedAt: capped ? now : plant.updatedAt + ticks * 1000 } };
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
