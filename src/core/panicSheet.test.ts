import { describe, expect, it } from 'vitest';
import { panicSheets, panicTitle, type Sheet } from './panicSheet';
import { advanceRun, leaveShop, newRun, runUntilCierre, type RunState } from './run';
import { newJoker } from './jokers';

const toCierre = (r: RunState) => runUntilCierre(leaveShop(r, 0));

const rowOf = (sheet: Sheet, label: string) => sheet.rows.find((r) => r[0]?.v === label)!;
const sheet = (run: RunState, name: string) => panicSheets(run).find((s) => s.name === name)!;

describe('título de la pestaña en modo pánico', () => {
  it('usa el mes abreviado', () => {
    expect(panicTitle(12)).toBe('Conciliación_dic.xlsx');
    expect(panicTitle(1)).toBe('Conciliación_ene.xlsx');
  });
  it('antepone los pendientes entre paréntesis', () => {
    expect(panicTitle(3, 2)).toBe('(2) Conciliación_mar.xlsx');
  });
});

describe('hojas del modo pánico', () => {
  it('tiene Conciliación, Producción, Resumen y Personal', () => {
    expect(panicSheets(newRun(7)).map((s) => s.name)).toEqual(['Conciliación', 'Producción', 'Resumen', 'Personal']);
  });

  it('Producción lista pedidos con fórmula de faltante y avance, y las máquinas con su estado', () => {
    const run = advanceRun(leaveShop(newRun(7), 0), 30 * 60 * 1000).run;
    const s = sheet(run, 'Producción');
    expect(s.rows[0].map((c) => c.v)).toEqual(['Pedido', 'Cliente', 'Lotes', 'Embarcados', 'Faltan', 'Avance']);
    const orders = run.plant.orders;
    orders.forEach((o, i) => {
      const row = s.rows[i + 1];
      expect(row.map((c) => c.v)).toEqual([o.id, o.client, o.lotes, o.shipped, o.lotes - o.shipped, `${Math.floor((o.shipped / o.lotes) * 100)} %`]);
      expect(row[4].f).toBe(`=C${i + 2}-D${i + 2}`);
    });
    const tot = rowOf(s, 'Total');
    expect(tot[2]).toMatchObject({ v: orders.reduce((a, o) => a + o.lotes, 0), f: `=SUMA(C2:C${orders.length + 1})` });
    const head = s.rows.findIndex((r) => r[0]?.v === 'Máquina');
    expect(s.rows[head].map((c) => c.v)).toEqual(['Máquina', 'Estado', 'Operador', 'Entrada', 'Salida']);
    expect(s.rows.slice(head + 1, head + 1 + run.plant.layout.machines.length).map((r) => r[0].v)).toContain('Impresora offset');
    expect(rowOf(s, 'Impresora offset')[2].v).not.toBe('');
  });

  it('Producción sin pedidos dice que no hay', () => {
    expect(sheet(newRun(7), 'Producción').rows[1][0].v).toBe('Sin pedidos este mes');
  });

  it('en el cierre, Conciliación lista la mano con totales reales y fórmulas', () => {
    const run = toCierre(newRun(7));
    const hand = run.closing!.hand;
    const s = sheet(run, 'Conciliación');
    expect(s.rows[0].map((c) => c.v)).toEqual(['Cuenta', 'Cargo', 'Abono', 'Referencia']);
    expect(s.rows.slice(1, 1 + hand.length)).toHaveLength(hand.length);
    const sumC = hand.filter((c) => c.side === 'C').reduce((a, c) => a + c.amount, 0);
    const sumA = hand.filter((c) => c.side === 'A').reduce((a, c) => a + c.amount, 0);
    const tot = rowOf(s, 'Totales');
    expect(tot[1]).toMatchObject({ v: sumC, f: `=SUMA(B2:B${hand.length + 1})` });
    expect(tot[2]).toMatchObject({ v: sumA, f: `=SUMA(C2:C${hand.length + 1})` });
    expect(rowOf(s, 'Diferencia')[1].v).toBe(sumC - sumA);
    expect(rowOf(s, 'Meta')[1].v).toBe(run.closing!.target);
    expect(rowOf(s, 'Avance')[1].v).toBe(run.closing!.score);
  });

  it('en la tienda, Conciliación lista el mazo base y los pendientes', () => {
    const run = newRun(7);
    const n = run.wallet.baseDeck.length + run.wallet.carry.length;
    const s = sheet(run, 'Conciliación');
    const tot = s.rows.findIndex((r) => r[0]?.v === 'Totales');
    // encabezado + n filas + renglón en blanco
    expect(tot).toBe(n + 2);
    expect(rowOf(s, 'Meta')).toBeUndefined();
  });

  it('respeta los montos ocultos del jefe: #N/D', () => {
    const run = structuredClone(toCierre(newRun(7)));
    run.closing!.hideAmounts = true;
    const s = sheet(run, 'Conciliación');
    const first = s.rows[1];
    expect([first[1].v, first[2].v]).toContain('#N/D');
    expect(rowOf(s, 'Totales')[1].v).toBe('#N/D');
  });

  it('Resumen trae un renglón por mes con su variación', () => {
    const run = structuredClone(newRun(7));
    run.monthLog = [
      { mes: 1, score: 320, target: 300, approved: true, boss: null },
      { mes: 2, score: 100, target: 410, approved: false, boss: null },
    ];
    run.debt = 4;
    const s = sheet(run, 'Resumen');
    expect(s.rows[1].map((c) => c.v).slice(0, 5)).toEqual(['enero', 300, 320, 20, 'Aprobado']);
    expect(s.rows[2][3]).toMatchObject({ v: -310, f: '=C3-B3' });
    expect(s.rows[2][4].v).toBe('Multa');
    expect(rowOf(s, 'Deuda')[1].v).toBe(4);
    expect(rowOf(s, 'Utilidad')[1].v).toBe(run.wallet.money);
  });

  it('Personal lista los comodines con su indicador', () => {
    const run = structuredClone(newRun(7));
    run.wallet.jokers = [{ ...newJoker('archivero', 'j1'), counter: 3 }];
    const s = sheet(run, 'Personal');
    expect(s.rows).toHaveLength(2);
    expect(s.rows[1][0].v).toBe('Archivero');
    expect(s.rows[1][2].v).toBe(3);
  });
});
