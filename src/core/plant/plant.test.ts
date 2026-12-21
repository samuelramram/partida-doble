import { describe, expect, it } from 'vitest';
import { PLANT } from '../../data/balance';
import { Rng } from '../rng';
import { sumSide } from '../transactions';
import { staffedSet } from './crew';
import { monthLotes } from './orders';
import { advanceByTime, advancePlant, closePlantMonth, monthDone, newPlant, startPlantMonth, type Plant } from './plant';

const T0 = 1_700_000_000_000;
const started = () => startPlantMonth(newPlant(11, T0), new Rng(4), { ejercicio: 1, mes: 1 });

function runToEnd(p: Plant, step = 600): { plant: Plant; ticks: number } {
  let ticks = 0;
  while (!monthDone(p) && ticks < 20 * 3600) {
    p = advancePlant(p, step).plant;
    ticks += step;
  }
  return { plant: p, ticks };
}

describe('planta completa', () => {
  it('arranca con la línea inicial y sus operadores asignados', () => {
    const p = newPlant(11, T0);
    expect(p.layout.machines.map((m) => m.kind)).toEqual(['almacen', 'impresora', 'suajadora', 'pegadora', 'embarque']);
    expect(p.operators).toHaveLength(PLANT.startingOperators);
    expect(staffedSet(p.operators, p.layout).size).toBe(3);
    expect(p.orders).toEqual([]);
    expect(monthDone(p)).toBe(false);
  });

  it('sin pedidos la planta no hace nada', () => {
    const { plant, report } = advancePlant(newPlant(11, T0), 3600);
    expect(report.lotes).toBe(0);
    expect(plant.activity.compras).toEqual([]);
  });

  it('el mes 1 con la línea inicial se completa en ~1.5 h', () => {
    const p = started();
    expect(p.orders.reduce((a, o) => a + o.lotes, 0)).toBe(monthLotes(1, 1));
    const { plant, ticks } = runToEnd(p);
    expect(monthDone(plant)).toBe(true);
    expect(ticks).toBeGreaterThanOrEqual(3600);
    expect(ticks).toBeLessThanOrEqual(2.2 * 3600);
    expect(plant.activity.ventas.map((v) => v.orderId)).toEqual(p.orders.map((o) => o.id));
    expect(plant.activity.compras.length).toBeGreaterThanOrEqual(3);
  });

  it('el reporte cuenta lo que pasó en el tramo', () => {
    const { report } = advancePlant(started(), 3600);
    expect(report.ticks).toBe(3600);
    expect(report.lotes).toBeGreaterThan(5);
    expect(report.compras).toBeGreaterThan(0);
  });

  it('avanzar de un jalón o a pedazos da lo mismo', () => {
    const whole = advancePlant(started(), 5000).plant;
    let p = started();
    for (const n of [1234, 1, 2765, 1000]) p = advancePlant(p, n).plant;
    expect(p).toEqual(whole);
  });

  it('el tiempo offline tiene tope de 16 h y no retrocede', () => {
    const p = started();
    const far = advanceByTime(p, T0 + 40 * 3600 * 1000);
    expect(far.report.ticks).toBe(PLANT.offlineCapTicks);
    expect(far.plant.updatedAt).toBe(T0 + 40 * 3600 * 1000);
    const back = advanceByTime(p, T0 - 5000);
    expect(back.report.ticks).toBe(0);
    expect(back.plant.updatedAt).toBe(p.updatedAt);
  });

  it('los milisegundos sueltos no se pierden', () => {
    let p = started();
    for (let i = 1; i <= 4; i++) p = advanceByTime(p, T0 + i * 1500).plant;
    expect(p.runtime.tick).toBe(6);
  });

  it('cerrar el mes da las transacciones de lo que pasó y deja la planta lista', () => {
    const { plant } = runToEnd(started());
    const { plant: after, transactions } = closePlantMonth(plant, { ejercicio: 1, mes: 1 });
    const ventas = transactions.filter((t) => t.kind === 'venta');
    expect(ventas).toHaveLength(plant.orders.length);
    expect(ventas.reduce((a, t) => a + sumSide(t.cards, 'A') - t.cards.find((c) => c.account === 'ivaTrasladado')!.amount, 0)).toBe(
      plant.orders.reduce((a, o) => a + o.base, 0),
    );
    expect(transactions.filter((t) => t.kind === 'nomina')).toHaveLength(PLANT.nominasPorMes);
    expect(after.orders).toEqual([]);
    expect(after.activity.compras).toEqual([]);
    expect(after.layout).toEqual(plant.layout);
  });
});
