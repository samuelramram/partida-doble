import { describe, expect, it } from 'vitest';
import { PLANT } from '../../data/balance';
import { Rng } from '../rng';
import { sumSide } from '../transactions';
import { staffedSet } from './crew';
import { monthLotes } from './orders';
import { advanceByTime, advancePlant, closePlantMonth, monthDone, newPlant, resumePlant, startPlantMonth, type Plant } from './plant';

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

  it('el mes 1 con la línea inicial se completa en ~30 min a ×1 (~10 min a ×3, GDD §3.6)', () => {
    const p = started();
    expect(p.orders.reduce((a, o) => a + o.lotes, 0)).toBe(monthLotes(1, 1));
    const { plant, ticks } = runToEnd(p);
    expect(monthDone(plant)).toBe(true);
    expect(ticks).toBeGreaterThanOrEqual(25 * 60);
    expect(ticks).toBeLessThanOrEqual(40 * 60);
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

  it('la velocidad multiplica los ticks: ×2 el doble, ×3 el triple; en pausa no avanza', () => {
    const p = started();
    expect(p.speed).toBe(1);
    expect(advanceByTime(p, T0 + 10_000).report.ticks).toBe(10);
    expect(advanceByTime({ ...p, speed: 2 }, T0 + 10_000).report.ticks).toBe(20);
    expect(advanceByTime({ ...p, speed: 3 }, T0 + 10_000).report.ticks).toBe(30);
    const paused = advanceByTime({ ...p, speed: 0 }, T0 + 10_000);
    expect(paused.report.ticks).toBe(0);
    expect(paused.plant.updatedAt).toBe(T0 + 10_000); // al quitar la pausa no se cobra el tiempo pausado
  });

  it('el reloj real no retrocede', () => {
    const p = started();
    const back = advanceByTime(p, T0 - 5000);
    expect(back.report.ticks).toBe(0);
    expect(back.plant.updatedAt).toBe(p.updatedAt);
  });

  it('con la pestaña en segundo plano los timestamps compensan los timers lentos', () => {
    // el navegador puede disparar el intervalo cada minuto en vez de cada segundo: se cobra todo
    const p = advanceByTime(started(), T0 + 60_000);
    expect(p.report.ticks).toBe(60);
  });

  it('un hueco absurdo (la compu se durmió con la pestaña abierta) cuenta como mucho liveGapCapMs', () => {
    const p = started();
    const r = advanceByTime(p, T0 + 10 * 3600 * 1000);
    expect(r.report.ticks).toBe(PLANT.liveGapCapMs / 1000);
    expect(r.plant.updatedAt).toBe(T0 + 10 * 3600 * 1000);
  });

  it('al abrir la pestaña la planta sigue donde se congeló: nada de progreso offline', () => {
    const p = started();
    const reopened = resumePlant(p, T0 + 5 * 3600 * 1000);
    expect(reopened.runtime).toEqual(p.runtime);
    expect(advanceByTime(reopened, T0 + 5 * 3600 * 1000 + 3000).report.ticks).toBe(3);
  });

  it('los milisegundos sueltos no se pierden, a cualquier velocidad', () => {
    let p = started();
    for (let i = 1; i <= 4; i++) p = advanceByTime(p, T0 + i * 1500).plant;
    expect(p.runtime.tick).toBe(6);
    let q: Plant = { ...started(), speed: 3 };
    for (let i = 1; i <= 7; i++) q = advanceByTime(q, T0 + i * 250).plant;
    expect(q.runtime.tick).toBe(5); // 1750 ms × 3 = 5.25 ticks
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
