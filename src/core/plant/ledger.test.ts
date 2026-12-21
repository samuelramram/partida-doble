import { describe, expect, it } from 'vitest';
import { PLANT } from '../../data/balance';
import { sumSide } from '../transactions';
import { emptyActivity, plantMonthTransactions, type MonthActivity } from './ledger';

const ref = { ejercicio: 1, mes: 2 };
const act = (over: Partial<MonthActivity> = {}): MonthActivity => ({ ...emptyActivity(), ...over });
const kinds = (txs: { kind: string }[]) => txs.map((t) => t.kind);

describe('libro de la planta', () => {
  it('un mes sin actividad no da cartas', () => {
    expect(plantMonthTransactions(act(), ref)).toEqual([]);
  });

  it('cada compra genera su transacción y todas menos la última se pagan', () => {
    const txs = plantMonthTransactions(act({ compras: [10, 10, 10] }), ref);
    expect(kinds(txs).filter((k) => k === 'compra')).toHaveLength(3);
    expect(kinds(txs).filter((k) => k === 'pago')).toHaveLength(2);
    const compra = txs.find((t) => t.kind === 'compra')!;
    expect(compra.cards.find((c) => c.account === 'inventarioMP')!.amount).toBe(10 * PLANT.cartonPorLote);
    const pago = txs.find((t) => t.kind === 'pago')!;
    expect(sumSide(pago.cards, 'C')).toBe(sumSide(compra.cards, 'C'));
  });

  it('cada pedido completo es una venta; todas menos la última se cobran, ligadas', () => {
    const txs = plantMonthTransactions(act({ ventas: [{ orderId: 'p1', base: 20 }, { orderId: 'p2', base: 30 }] }), ref);
    const ventas = txs.filter((t) => t.kind === 'venta');
    const cobranzas = txs.filter((t) => t.kind === 'cobranza');
    expect(ventas).toHaveLength(2);
    expect(cobranzas).toHaveLength(1);
    expect(cobranzas[0].linkTx).toBe(ventas[0].id);
    expect(sumSide(cobranzas[0].cards, 'C')).toBe(sumSide(ventas[0].cards, 'C'));
    expect(ventas[1].cards.find((c) => c.account === 'ventas')!.amount).toBe(30);
  });

  it('la merma se agrupa por máquina y se parte si se pasa del tope', () => {
    const txs = plantMonthTransactions(act({ merma: { impresora: 3, pegadora: 9 } }), ref);
    const mermas = txs.filter((t) => t.kind === 'merma').map((t) => sumSide(t.cards, 'C'));
    // impresora 3×2 = 6; pegadora 9×4 = 36 ⇒ 30 + 6
    expect(mermas).toEqual([6, 30, 6]);
  });

  it('la nómina sale por quincena con el total de operadores; sin operadores no hay', () => {
    const txs = plantMonthTransactions(act({ operadores: 3 }), ref);
    const nominas = txs.filter((t) => t.kind === 'nomina');
    expect(nominas).toHaveLength(PLANT.nominasPorMes);
    expect(sumSide(nominas[0].cards, 'C')).toBe(3 * PLANT.sueldoOperador);
    expect(plantMonthTransactions(act({ operadores: 0 }), ref)).toEqual([]);
  });

  it('el IMSS mete nóminas extra', () => {
    const txs = plantMonthTransactions(act({ operadores: 2 }), ref, { extra: { nomina: 3 } });
    expect(kinds(txs).filter((k) => k === 'nomina')).toHaveLength(PLANT.nominasPorMes + 3);
  });

  it('todas cuadran solas, con montos de 1 a 40 e ids únicos del mes', () => {
    const txs = plantMonthTransactions(
      act({
        compras: [10, 10, 10, 10],
        ventas: [{ orderId: 'a', base: 33 }, { orderId: 'b', base: 8 }, { orderId: 'c', base: 18 }],
        merma: { impresora: 4, suajadora: 2, pegadora: 1 },
        operadores: 5,
      }),
      ref,
      { ivaRate: 0.18 },
    );
    for (const t of txs) {
      expect(sumSide(t.cards, 'C')).toBe(sumSide(t.cards, 'A'));
      for (const c of t.cards) {
        expect(c.amount).toBeGreaterThanOrEqual(1);
        expect(c.amount).toBeLessThanOrEqual(40);
      }
    }
    expect(new Set(txs.map((t) => t.id)).size).toBe(txs.length);
    expect(txs[0].id).toBe('e1m2t0');
  });
});
