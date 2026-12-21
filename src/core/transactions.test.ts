import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balance';
import { TX_KINDS } from '../data/transactions';
import { Rng } from './rng';
import { buildTransaction, ivaOf, randomTransaction, sumSide } from './transactions';

describe('IVA', () => {
  it('redondea al 16 % y nunca da 0', () => {
    expect(ivaOf(10)).toBe(2);
    expect(ivaOf(20)).toBe(3);
    expect(ivaOf(1)).toBe(1);
  });
});

describe('plantillas con los ejemplos de GDD §4', () => {
  it('compra de cartón 10', () => {
    const tx = buildTransaction('compra', 't1', 10);
    expect(tx.cards.map((c) => [c.account, c.side, c.amount])).toEqual([
      ['inventarioMP', 'C', 10],
      ['ivaAcreditable', 'C', 2],
      ['proveedores', 'A', 12],
    ]);
  });

  it('embarque (venta) 20', () => {
    const tx = buildTransaction('venta', 't2', 20);
    expect(tx.cards.map((c) => [c.account, c.side, c.amount])).toEqual([
      ['clientes', 'C', 23],
      ['ventas', 'A', 20],
      ['ivaTrasladado', 'A', 3],
    ]);
  });

  it.each([
    ['merma', 4, [['costoMerma', 'C', 4], ['inventarioMP', 'A', 4]]],
    ['nomina', 8, [['sueldos', 'C', 8], ['bancos', 'A', 8]]],
    ['mantenimiento', 3, [['mantenimiento', 'C', 3], ['bancos', 'A', 3]]],
    ['cobranza', 23, [['bancos', 'C', 23], ['clientes', 'A', 23]]],
    ['pago', 12, [['proveedores', 'C', 12], ['bancos', 'A', 12]]],
  ] as const)('%s %i', (kind, amount, expected) => {
    const tx = buildTransaction(kind, 'tx', amount);
    expect(tx.cards.map((c) => [c.account, c.side, c.amount])).toEqual(expected);
  });
});

describe('toda transacción cuadra sola', () => {
  it.each(TX_KINDS)('%s con montos al azar', (kind) => {
    const rng = new Rng(123);
    for (let i = 0; i < 200; i++) {
      const tx = randomTransaction(rng, kind, `t${i}`);
      expect(sumSide(tx.cards, 'C')).toBe(sumSide(tx.cards, 'A'));
      for (const c of tx.cards) {
        expect(Number.isInteger(c.amount)).toBe(true);
        expect(c.amount).toBeGreaterThanOrEqual(BALANCE.amountMin);
        expect(c.amount).toBeLessThanOrEqual(BALANCE.amountMax);
      }
    }
  });
});

describe('ids y vínculos', () => {
  it('cada carta tiene id único y el txId de su transacción', () => {
    const tx = buildTransaction('venta', 'e1m1t3', 15);
    const ids = tx.cards.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of tx.cards) {
      expect(c.txId).toBe('e1m1t3');
      expect(c.origin).toBe('mes');
    }
  });

  it('una cobranza ligada a una venta lleva linkTx en sus cartas', () => {
    const tx = buildTransaction('cobranza', 'c1', 23, { linkTx: 'v1' });
    expect(tx.linkTx).toBe('v1');
    for (const c of tx.cards) expect(c.linkTx).toBe('v1');
  });
});
