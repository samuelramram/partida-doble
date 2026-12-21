import { describe, expect, it } from 'vitest';
import { REFORMS, REFORM_IDS } from '../data/reforms';
import { evaluateHand } from './hand';
import { bossForRun, reformBonuses, reformIvaRate, rollReforms } from './reforms';
import { Rng } from './rng';
import { scoreHand } from './scoring';
import { buildTransaction } from './transactions';

describe('pool de reformas (GDD §6.4, Fase 1: 3)', () => {
  it('tiene 3 reformas con nombre y texto', () => {
    expect(REFORM_IDS).toHaveLength(3);
    for (const id of REFORM_IDS) {
      expect(REFORMS[id].name.length).toBeGreaterThan(0);
      expect(REFORMS[id].text.length).toBeGreaterThan(0);
    }
  });

  it('cada ejercicio sortea 1 o 2 distintas, determinista', () => {
    const seen = new Set<number>();
    for (let s = 0; s < 50; s++) {
      const r = rollReforms(new Rng(s));
      expect(r.length).toBeGreaterThanOrEqual(1);
      expect(r.length).toBeLessThanOrEqual(2);
      expect(new Set(r).size).toBe(r.length);
      expect(rollReforms(new Rng(s))).toEqual(r);
      seen.add(r.length);
    }
    expect(seen).toEqual(new Set([1, 2]));
  });
});

describe('IVA al 18 %', () => {
  it('sube la tasa de IVA de las transacciones', () => {
    expect(reformIvaRate([])).toBe(0.16);
    expect(reformIvaRate(['iva18'])).toBe(0.18);
    expect(buildTransaction('compra', 'k', 20, { ivaRate: 0.18 }).cards[1].amount).toBe(4);
    expect(buildTransaction('compra', 'k', 20).cards[1].amount).toBe(3);
  });

  it('cada carta de IVA en una mano válida da +5 fichas', () => {
    const compra = buildTransaction('compra', 'k', 10).cards; // (12 + 10) × 3 = 66
    const r = scoreHand(evaluateHand(compra), { jokers: [], money: 0, bonuses: reformBonuses(['iva18']) });
    expect(r.points).toBe((12 + 10 + 5) * 3);
  });
});

describe('Deducción inmediata', () => {
  it('la póliza de compras da +20 fichas', () => {
    const compra = buildTransaction('compra', 'k', 10).cards;
    const bonuses = reformBonuses(['deduccion']);
    expect(scoreHand(evaluateHand(compra), { jokers: [], money: 0, bonuses }).points).toBe((12 + 10 + 20) * 3);
    const nomina = buildTransaction('nomina', 'n', 8).cards;
    expect(scoreHand(evaluateHand(nomina), { jokers: [], money: 0, bonuses }).points).toBe(26);
  });
});

describe('Año electoral', () => {
  it('quita al SAT del mes 3, pero no a los demás jefes', () => {
    expect(bossForRun(3, [])).toBe('sat');
    expect(bossForRun(3, ['electoral'])).toBeNull();
    expect(bossForRun(6, ['electoral'])).toBe('imss');
    expect(bossForRun(12, ['electoral'])).toBe('dueno');
  });
});
