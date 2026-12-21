import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balance';
import { TX_KINDS, TX_TEMPLATES } from '../data/transactions';
import { Rng } from './rng';
import { buildTransaction, ivaOf, randomTransaction, roundAmount, sumSide } from './transactions';

describe('IVA', () => {
  it('las cartas de IVA van de 1 a 3 (pedido de Samuel)', () => {
    expect([5, 10, 15, 20, 25, 30].map((b) => ivaOf(b))).toEqual([1, 1, 2, 2, 3, 3]);
    expect(ivaOf(1)).toBe(1);
    expect(ivaOf(60)).toBe(3);
  });
  it('con IVA al 18 % sube un escalón antes', () => {
    expect([5, 10, 15, 20, 25, 30].map((b) => ivaOf(b, 0.18))).toEqual([1, 2, 2, 3, 3, 3]);
  });
});

describe('plantillas con los ejemplos de GDD §4', () => {
  it('compra de cartón 10', () => {
    const tx = buildTransaction('compra', 't1', 10);
    expect(tx.cards.map((c) => [c.account, c.side, c.amount])).toEqual([
      ['inventarioMP', 'C', 10],
      ['ivaAcreditable', 'C', 1],
      ['proveedores', 'A', 11],
    ]);
  });

  it('embarque (venta) 20', () => {
    const tx = buildTransaction('venta', 't2', 20);
    expect(tx.cards.map((c) => [c.account, c.side, c.amount])).toEqual([
      ['clientes', 'C', 22],
      ['ventas', 'A', 20],
      ['ivaTrasladado', 'A', 2],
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

describe('montos redondos (pedido de Samuel)', () => {
  it('roundAmount: al múltiplo de 5 más cercano, entre 5 y 30', () => {
    expect([1, 2, 3, 7, 8, 12, 13, 30, 33, 40].map(roundAmount)).toEqual([5, 5, 5, 5, 10, 10, 15, 30, 30, 30]);
  });
  it.each(TX_KINDS)('%s: montos base en múltiplos de 5 entre 5 y 30; IVA de 1 a 3', (kind) => {
    const rng = new Rng(77);
    const seen = new Set<number>();
    for (let i = 0; i < 300; i++) {
      const tx = randomTransaction(rng, kind, `t${i}`);
      tx.cards.forEach((c, j) => {
        const part = TX_TEMPLATES[kind].lines[j].part;
        if (part === 'iva') {
          expect(c.amount).toBeGreaterThanOrEqual(1);
          expect(c.amount).toBeLessThanOrEqual(3);
        } else if (part === 'base' || !TX_TEMPLATES[kind].withIva) {
          expect(c.amount % BALANCE.amountStep).toBe(0);
          expect(c.amount).toBeGreaterThanOrEqual(5);
          expect(c.amount).toBeLessThanOrEqual(30);
          seen.add(c.amount);
        }
      });
    }
    expect(seen.size).toBeGreaterThan(1);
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
