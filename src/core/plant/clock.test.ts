import { describe, expect, it } from 'vitest';
import { PLANT } from '../../data/balance';
import { Rng } from '../rng';
import { estimateRemaining, formatClock, formatGameDuration, gameClock, plantMonthTicks } from './clock';
import { advancePlant, monthDone, newPlant, startPlantMonth, type Plant } from './plant';

const T0 = 1_700_000_000_000;
const started = () => startPlantMonth(newPlant(11, T0), new Rng(4), { ejercicio: 1, mes: 1 });
const TICKS_PER_DAY = (24 * 60) / PLANT.gameMinutesPerTick;

describe('reloj de juego (GDD §3.6)', () => {
  it('el mes arranca el día 1 a las 00:00 y avanza gameMinutesPerTick por tick', () => {
    expect(gameClock(0)).toEqual({ day: 1, hour: 0, minute: 0, overtime: false });
    expect(gameClock(10)).toMatchObject({ day: 1, hour: Math.floor((10 * PLANT.gameMinutesPerTick) / 60) });
    expect(gameClock(TICKS_PER_DAY * 11 + Math.floor(TICKS_PER_DAY / 2))).toMatchObject({ day: 12, overtime: false });
  });

  it('un mes de 30 días; pasado el día 30 son horas extra, sin castigo', () => {
    expect(gameClock(TICKS_PER_DAY * 30 - 1).overtime).toBe(false);
    expect(gameClock(TICKS_PER_DAY * 30)).toMatchObject({ day: 31, overtime: true });
  });

  it('el mes de la línea inicial cae cerca del día 30 (~30 min reales a ×1, ~10 a ×3)', () => {
    let p = started();
    while (!monthDone(p)) p = advancePlant(p, 60).plant;
    const day = gameClock(plantMonthTicks(p)).day;
    expect(day).toBeGreaterThanOrEqual(24);
    expect(day).toBeLessThanOrEqual(34);
  });

  it('formatos', () => {
    expect(formatClock(gameClock(TICKS_PER_DAY * 11 + (14 * 60 + 24) / PLANT.gameMinutesPerTick))).toBe('Día 12 · 14:24');
    expect(formatGameDuration(TICKS_PER_DAY * 9 + (4 * 60) / PLANT.gameMinutesPerTick)).toBe('9 días 4 h');
    expect(formatGameDuration(TICKS_PER_DAY + 1)).toBe('1 día');
    expect(formatGameDuration((5 * 60 + 20) / PLANT.gameMinutesPerTick)).toBe('5 h 20 min');
    expect(formatGameDuration(0)).toBe('nada');
  });

  it('las horas del mes cuentan desde que llegan los pedidos, aunque el runtime venga de meses anteriores', () => {
    const p = advancePlant(started(), 900).plant;
    const next = startPlantMonth(p, new Rng(9), { ejercicio: 1, mes: 2 });
    expect(p.runtime.tick).toBe(900);
    expect(plantMonthTicks(next)).toBe(0);
    expect(plantMonthTicks(advancePlant(next, 50).plant)).toBe(50);
  });
});

describe('estimado de lo que falta', () => {
  it('con la línea inicial, el estimado al arrancar se parece al tiempo real del mes', () => {
    const p0 = started();
    const est = estimateRemaining(p0)!;
    let p = p0;
    let ticks = 0;
    while (!monthDone(p)) {
      p = advancePlant(p, 60).plant;
      ticks += 60;
    }
    expect(est.ticks).toBeGreaterThan(ticks * 0.9);
    expect(est.ticks).toBeLessThan(ticks * 1.1);
  });

  it('a media producción el estimado se parece a lo que de verdad falta', () => {
    let p: Plant = started();
    while (p.orders.reduce((a, o) => a + o.shipped, 0) < 10) p = advancePlant(p, 60).plant;
    const est = estimateRemaining(p)!;
    let ticks = 0;
    while (!monthDone(p)) {
      p = advancePlant(p, 60).plant;
      ticks += 60;
    }
    expect(est.ticks).toBeGreaterThan(ticks * 0.85);
    expect(est.ticks).toBeLessThan(ticks * 1.15);
  });

  it('a media producción usa el ritmo real y va bajando', () => {
    let p: Plant = started();
    p = advancePlant(p, 800).plant;
    const a = estimateRemaining(p)!;
    p = advancePlant(p, 200).plant;
    const b = estimateRemaining(p)!;
    expect(b.ticks).toBeLessThan(a.ticks);
  });

  it('tiempo real según la velocidad; en pausa no hay tiempo real', () => {
    const p = started();
    const t = estimateRemaining(p)!.ticks;
    expect(estimateRemaining({ ...p, speed: 1 })!.realSeconds).toBe(t);
    expect(estimateRemaining({ ...p, speed: 2 })!.realSeconds).toBe(Math.ceil(t / 2));
    expect(estimateRemaining({ ...p, speed: 3 })!.realSeconds).toBe(Math.ceil(t / 3));
    expect(estimateRemaining({ ...p, speed: 0 })!.realSeconds).toBeNull();
  });

  it('sin operador en una etapa la línea está parada: no hay estimado', () => {
    const p = started();
    const pegadora = p.layout.machines.find((m) => m.kind === 'pegadora')!;
    const operators = p.operators.map((o) => (o.machine === pegadora.uid ? { ...o, machine: null } : o));
    expect(estimateRemaining({ ...p, operators })).toBeNull();
  });

  it('sin pedidos o ya embarcado todo, no falta nada', () => {
    expect(estimateRemaining(newPlant(1, T0))).toEqual({ ticks: 0, realSeconds: 0 });
    let p = started();
    while (!monthDone(p)) p = advancePlant(p, 600).plant;
    expect(estimateRemaining(p)).toEqual({ ticks: 0, realSeconds: 0 });
  });
});
