import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balance';
import { initialBaseDeck } from '../data/baseDeck';
import { isPuente } from './cards';
import { generateFakeMonth, monthCards, txCountRange } from './fakeMonth';
import { Rng } from './rng';
import { sumSide } from './transactions';

describe('generador falso de mes', () => {
  it('es determinista con la misma semilla', () => {
    const a = generateFakeMonth(new Rng(2027), { ejercicio: 1, mes: 1 });
    const b = generateFakeMonth(new Rng(2027), { ejercicio: 1, mes: 1 });
    expect(a).toEqual(b);
  });

  it('semillas distintas dan meses distintos', () => {
    const a = generateFakeMonth(new Rng(1), { ejercicio: 1, mes: 1 });
    const b = generateFakeMonth(new Rng(2), { ejercicio: 1, mes: 1 });
    expect(a).not.toEqual(b);
  });

  it('el número de transacciones crece cada 3 meses', () => {
    expect(txCountRange(1)).toEqual([8, 11]);
    expect(txCountRange(3)).toEqual([8, 11]);
    expect(txCountRange(4)).toEqual([9, 12]);
    expect(txCountRange(12)).toEqual([11, 14]);
  });

  it('para muchas semillas y meses: rango, cuadre, ids únicos, mínimos', () => {
    for (let seed = 0; seed < 50; seed++) {
      for (const mes of [1, 6, 12]) {
        const txs = generateFakeMonth(new Rng(seed), { ejercicio: 2, mes });
        const [min, max] = txCountRange(mes);
        expect(txs.length).toBeGreaterThanOrEqual(min);
        expect(txs.length).toBeLessThanOrEqual(max);

        for (const tx of txs) {
          expect(tx.id.startsWith(`e2m${mes}t`)).toBe(true);
          expect(sumSide(tx.cards, 'C')).toBe(sumSide(tx.cards, 'A'));
        }
        const kinds = txs.map((t) => t.kind);
        expect(kinds).toContain('venta');
        expect(kinds).toContain('compra');
        expect(kinds).toContain('nomina');

        const ids = monthCards(txs).map((c) => c.id);
        expect(new Set(ids).size).toBe(ids.length);
      }
    }
  });

  it('las cobranzas ligadas cobran una venta del mismo mes por su total', () => {
    let linked = 0;
    for (let seed = 0; seed < 50; seed++) {
      const txs = generateFakeMonth(new Rng(seed), { ejercicio: 1, mes: 5 });
      for (const tx of txs.filter((t) => t.kind === 'cobranza' && t.linkTx)) {
        linked++;
        const venta = txs.find((t) => t.id === tx.linkTx);
        expect(venta?.kind).toBe('venta');
        expect(sumSide(tx.cards, 'C')).toBe(sumSide(venta!.cards, 'C'));
      }
      // nunca se cobra dos veces la misma venta
      const links = txs.map((t) => t.linkTx).filter(Boolean);
      expect(new Set(links).size).toBe(links.length);
    }
    expect(linked).toBeGreaterThan(0);
  });
});

describe('mazo base inicial', () => {
  it('trae 2 cuentas puente y cartas neutras con montos válidos', () => {
    const base = initialBaseDeck();
    expect(base.filter(isPuente)).toHaveLength(2);
    for (const c of base) {
      expect(c.origin).toBe('base');
      if (!isPuente(c)) {
        expect(c.amount).toBeGreaterThanOrEqual(BALANCE.amountMin);
        expect(c.amount).toBeLessThanOrEqual(BALANCE.amountMax);
      }
    }
    const ids = base.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
