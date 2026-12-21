import { describe, expect, it } from 'vitest';
import { makeCard, type Card } from './cards';
import { discard, playHand, startClosing, type ClosingState } from './closing';

/** Deck ordenado: pares (bancos C n, capitalSocial A n) => cada par cuadra como asiento simple. */
function pairsDeck(n: number, amount = 5): Card[] {
  const out: Card[] = [];
  for (let i = 0; i < n; i++) {
    out.push(makeCard(`c${i}`, 'sueldos', 'C', amount));
    out.push(makeCard(`a${i}`, 'capitalSocial', 'A', amount));
  }
  return out;
}

const start = (cards: Card[], target = 1000, extra: Partial<Parameters<typeof startClosing>[0]> = {}) =>
  startClosing({ cards, target, rngState: 1, idPrefix: 'e1m1', shuffle: false, ...extra });

describe('startClosing', () => {
  it('roba 8 cartas y deja el resto en el mazo', () => {
    const s = start(pairsDeck(10));
    expect(s.hand).toHaveLength(8);
    expect(s.drawPile).toHaveLength(12);
    expect(s).toMatchObject({ handsLeft: 4, discardsLeft: 3, score: 0, status: 'jugando', target: 1000 });
  });

  it('baraja de forma determinista con la semilla', () => {
    const a = startClosing({ cards: pairsDeck(10), target: 1, rngState: 7, idPrefix: 'x' });
    const b = startClosing({ cards: pairsDeck(10), target: 1, rngState: 7, idPrefix: 'x' });
    const c = startClosing({ cards: pairsDeck(10), target: 1, rngState: 8, idPrefix: 'x' });
    expect(a).toEqual(b);
    expect(a.hand).not.toEqual(c.hand);
  });

  it('acepta manos/descartes personalizados (comodines, jefes)', () => {
    const s = start(pairsDeck(10), 1000, { hands: 5, discards: 4 });
    expect(s).toMatchObject({ handsLeft: 5, discardsLeft: 4 });
  });
});

describe('playHand', () => {
  it('una mano válida suma puntos, gasta una mano y rellena a 8', () => {
    const s0 = start(pairsDeck(10));
    const { state: s1, score } = playHand(s0, ['c0', 'a0']);
    expect(score.points).toBe(5);
    expect(s1.score).toBe(5);
    expect(s1.handsLeft).toBe(3);
    expect(s1.hand).toHaveLength(8);
    expect(s1.hand.map((c) => c.id)).not.toContain('c0');
    expect(s1.played.map((c) => c.id)).toEqual(['c0', 'a0']);
    expect(s1.drawPile).toHaveLength(10);
  });

  it('no muta el estado anterior', () => {
    const s0 = start(pairsDeck(10));
    const snapshot = structuredClone(s0);
    playHand(s0, ['c0', 'a0']);
    expect(s0).toEqual(snapshot);
  });

  it('rechaza cartas que no están en la mano, repetidas o tamaño inválido', () => {
    const s0 = start(pairsDeck(10));
    expect(() => playHand(s0, ['c9', 'a0'])).toThrow();
    expect(() => playHand(s0, ['c0', 'c0'])).toThrow();
    expect(() => playHand(s0, ['c0'])).toThrow();
  });

  it('mano descuadrada: 0 puntos, gasta mano y deja una Diferencia por aclarar', () => {
    const s0 = start(pairsDeck(10));
    const { state: s1, score } = playHand(s0, ['c0', 'c1']);
    expect(score.points).toBe(0);
    expect(s1.handsLeft).toBe(3);
    expect(s1.newAclarar).toHaveLength(1);
    expect(s1.newAclarar[0]).toMatchObject({ account: 'diferenciaPorAclarar', id: 'e1m1-x1' });
  });

  it('llegar a la meta aprueba el mes y ya no se puede jugar', () => {
    const s0 = start(pairsDeck(10), 10);
    const s1 = playHand(s0, ['c0', 'a0']).state;
    expect(s1.status).toBe('jugando');
    const s2 = playHand(s1, ['c1', 'a1']).state;
    expect(s2.status).toBe('aprobado');
    expect(() => playHand(s2, ['c2', 'a2'])).toThrow();
  });

  it('sin manos restantes el mes queda agotado', () => {
    let s: ClosingState = start(pairsDeck(10));
    for (let i = 0; i < 4; i++) s = playHand(s, [`c${i}`, `a${i}`]).state;
    expect(s.status).toBe('agotado');
    expect(s.handsLeft).toBe(0);
  });

  it('si ya no alcanzan las cartas para una mano, el mes se agota', () => {
    let s: ClosingState = start(pairsDeck(1));
    s = playHand(s, ['c0', 'a0']).state;
    expect(s.hand).toHaveLength(0);
    expect(s.status).toBe('agotado');
  });
});

describe('discard', () => {
  it('descarta, gasta un descarte y rellena', () => {
    const s0 = start(pairsDeck(10));
    const s1 = discard(s0, ['c0', 'a0', 'c1']);
    expect(s1.discardsLeft).toBe(2);
    expect(s1.hand).toHaveLength(8);
    expect(s1.discarded.map((c) => c.id)).toEqual(['c0', 'a0', 'c1']);
    expect(s1.handsLeft).toBe(4);
  });

  it('rechaza sin descartes, vacío, más del máximo o cartas ajenas', () => {
    let s = start(pairsDeck(10));
    expect(() => discard(s, [])).toThrow();
    expect(() => discard(s, ['c0', 'a0', 'c1', 'a1', 'c2', 'a2'])).toThrow();
    expect(() => discard(s, ['c9'])).toThrow();
    s = discard(s, ['c0']);
    s = discard(s, ['a0']);
    s = discard(s, ['c1']);
    expect(() => discard(s, ['a1'])).toThrow();
  });
});
