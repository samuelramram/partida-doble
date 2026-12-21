import { describe, expect, it } from 'vitest';
import { PLANT } from '../data/balance';
import { awaySummary, formatDuration, mergeReports, pendingCount, plantProgress, tabTitle } from './progress';
import { advanceRun, leaveShop, newRun, runUntilCierre, type RunState } from './run';
import type { AdvanceReport } from './plant/plant';

const enPlanta = (): RunState => leaveShop(newRun(7), 0);
const report = (p: Partial<AdvanceReport> = {}): AdvanceReport => ({
  ticks: 0,
  lotes: 0,
  compras: 0,
  mermas: 0,
  completed: [],
  ...p,
});

describe('avance de la planta', () => {
  it('cuenta lotes embarcados contra el total del mes', () => {
    const run = enPlanta();
    const total = run.plant.orders.reduce((a, o) => a + o.lotes, 0);
    expect(plantProgress(run.plant)).toEqual({ done: 0, total, pct: 0 });
    const later = advanceRun(run, 40 * 60 * 1000).run;
    const p = plantProgress(later.plant);
    expect(p.done).toBeGreaterThan(0);
    expect(p.pct).toBe(Math.floor((p.done / total) * 100));
  });
  it('sin pedidos es 0 de 0', () => {
    expect(plantProgress(newRun(7).plant)).toEqual({ done: 0, total: 0, pct: 0 });
  });
});

describe('título de la pestaña', () => {
  it('en la planta enseña el porcentaje', () => {
    expect(tabTitle(enPlanta())).toBe('0 % · Partida Doble');
  });
  it('con el cierre esperando enseña un pendiente', () => {
    const run = runUntilCierre(enPlanta());
    expect(pendingCount(run)).toBe(1);
    expect(tabTitle(run)).toBe('🔴 1 · Partida Doble');
  });
  it('en la tienda es el nombre a secas', () => {
    expect(pendingCount(newRun(7))).toBe(0);
    expect(tabTitle(newRun(7))).toBe('Partida Doble');
  });
});

describe('duración legible', () => {
  it('minutos y horas', () => {
    expect(formatDuration(59)).toBe('menos de 1 min');
    expect(formatDuration(8 * 60 + 30)).toBe('8 min');
    expect(formatDuration(3600)).toBe('1 h');
    expect(formatDuration(3600 + 12 * 60)).toBe('1 h 12 min');
  });
});

describe('juntar reportes', () => {
  it('suma todo y concatena pedidos completos', () => {
    const o = enPlanta().plant.orders;
    const m = mergeReports(report({ ticks: 10, lotes: 1, completed: [o[0]] }), report({ ticks: 5, mermas: 2, compras: 1, completed: [o[1]] }));
    expect(m).toEqual({ ticks: 15, lotes: 1, compras: 1, mermas: 2, completed: [o[0], o[1]] });
  });
});

describe('Mientras no estabas…', () => {
  const run = enPlanta();
  it('no sale por ratitos', () => {
    expect(awaySummary(report({ ticks: PLANT.awaySummaryMinTicks - 1, lotes: 3 }), run, run)).toBeNull();
  });
  it('cuenta lotes, pedidos completos y merma', () => {
    const o = run.plant.orders[0];
    const s = awaySummary(report({ ticks: 25 * 60, lotes: 7, mermas: 2, completed: [o] }), run, run)!;
    expect(s.title).toBe('Mientras no estabas (25 min)…');
    expect(s.lines).toContain('Se embarcaron 7 lotes (7,000 cajas).');
    expect(s.lines).toContain(`Pedido de ${o.client} completo.`);
    expect(s.lines).toContain('Se mermaron 2 lotes.');
  });
  it('avisa si la planta no embarcó nada', () => {
    const s = awaySummary(report({ ticks: 30 * 60 }), run, run)!;
    expect(s.lines.join(' ')).toMatch(/no embarcó nada/);
  });
  it('avisa cuando ya espera el cierre', () => {
    const after = runUntilCierre(run);
    const s = awaySummary(report({ ticks: 2 * 3600, lotes: 20 }), run, after)!;
    expect(s.lines.at(-1)).toMatch(/te espera el cierre de enero/);
  });
  it('avisa del tope de horas fuera', () => {
    const s = awaySummary(report({ ticks: PLANT.offlineCapTicks, lotes: 1 }), run, run)!;
    expect(s.lines.join(' ')).toMatch(/16 h/);
  });
});
