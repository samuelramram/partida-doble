import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balance';
import { makeCard, makePuente, type Card } from './cards';
import { biasedShuffle, drawBalanced, partnerNearRate } from './deck';
import { generateFakeMonth, monthCards } from './fakeMonth';
import { Rng } from './rng';

const month = (seed: number) => monthCards(generateFakeMonth(new Rng(seed), { ejercicio: 1, mes: 2 }));

describe('barajado con sesgo de contrapartes', () => {
  it('no pierde ni duplica cartas y es determinista', () => {
    const cards = month(3);
    const a = biasedShuffle(new Rng(9), cards);
    expect([...a].map((c) => c.id).sort()).toEqual(cards.map((c) => c.id).sort());
    expect(biasedShuffle(new Rng(9), cards)).toEqual(a);
  });

  it(`~50 % de las transacciones quedan completas: sus contrapartes en las siguientes ${BALANCE.partnerWindow}`, () => {
    let sum = 0;
    let plain = 0;
    const N = 300;
    for (let s = 1; s <= N; s++) {
      const cards = month(s);
      sum += partnerNearRate(biasedShuffle(new Rng(s * 31), cards));
      plain += partnerNearRate(new Rng(s * 31).shuffle(cards));
    }
    expect(sum / N).toBeGreaterThan(0.42);
    expect(sum / N).toBeLessThan(0.58);
    expect(plain / N).toBeLessThan(0.25); // sin sesgo es mucho menos
  });
});

describe('robo con lados parejos', () => {
  const C = (i: number) => makeCard(`c${i}`, 'bancos', 'C', 5);
  const A = (i: number) => makeCard(`a${i}`, 'bancos', 'A', 5);
  const maxSide = Math.round(BALANCE.handSize * BALANCE.handSideMax);

  it('si el mazo trae puros cargos arriba, se salta a los abonos para que ningún lado pase del 60 %', () => {
    const pile: Card[] = [...Array.from({ length: 10 }, (_, i) => C(i)), ...Array.from({ length: 10 }, (_, i) => A(i))];
    const { hand, pile: rest } = drawBalanced([], pile, BALANCE.handSize);
    expect(hand).toHaveLength(BALANCE.handSize);
    expect(hand.filter((c) => c.side === 'C')).toHaveLength(maxSide);
    expect(hand.filter((c) => c.side === 'A')).toHaveLength(BALANCE.handSize - maxSide);
    expect(rest).toHaveLength(12);
    // las saltadas se quedan arriba, en su orden
    expect(rest[0].id).toBe(`c${maxSide}`);
  });

  it('cuenta lo que ya traía la mano', () => {
    const keep = [C(90), C(91), C(92), C(93), C(94)];
    const pile = [C(0), C(1), A(0), A(1), A(2)];
    const { hand } = drawBalanced(keep, pile, 3);
    expect(hand.filter((c) => c.side === 'C')).toHaveLength(5);
    expect(hand.slice(5).every((c) => c.side === 'A')).toBe(true);
  });

  it('la cuenta puente no cuenta para ningún lado', () => {
    const pile = [makePuente('p1'), C(0), C(1), C(2), C(3), C(4), C(5), A(0), A(1)];
    const { hand } = drawBalanced([], pile, 8);
    expect(hand[0].id).toBe('p1');
    expect(hand.filter((c) => c.side === 'C').length).toBeLessThanOrEqual(maxSide);
  });

  it('si ya no hay del otro lado, roba normal', () => {
    const { hand } = drawBalanced([], Array.from({ length: 8 }, (_, i) => C(i)), 8);
    expect(hand).toHaveLength(8);
  });
});
