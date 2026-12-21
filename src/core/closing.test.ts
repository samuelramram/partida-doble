import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balance';
import { generateFakeMonth, monthCards } from './fakeMonth';
import { Rng } from './rng';
import { makeCard, type Card } from './cards';
import { discard, peekCards, playHand, previewHand, startClosing, type ClosingState } from './closing';
import { newJoker } from './jokers';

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

describe('comodines en el cierre', () => {
  it('Contralor suma descartes y Becario saca una carta por aclarar del mazo', () => {
    const aclarar = makeCard('pa1', 'partidaPorAclarar', 'C', 7, { origin: 'aclarar' });
    const s = start([...pairsDeck(5), aclarar], 1000, {
      jokers: [newJoker('contralor', 'j1'), newJoker('becario', 'j2')],
    });
    expect(s.discardsLeft).toBe(4);
    expect([...s.hand, ...s.drawPile].map((c) => c.id)).not.toContain('pa1');
    expect(s.clearedByBecario.map((c) => c.id)).toEqual(['pa1']);
  });

  it('el puntaje usa comodines, dinero y niveles; los contadores crecen al jugar', () => {
    const s0 = start(pairsDeck(10), 1000, {
      jokers: [newJoker('archivero', 'a'), newJoker('cajaChica', 'b')],
      money: 4,
      polizaLevels: { simple: 1 },
    });
    // simple nivel 1: fichas 10, mult 2; caja chica $4 ⇒ +2 mult ⇒ (5 + 10) × 4
    const r1 = playHand(s0, ['c0', 'a0']);
    expect(r1.score.points).toBe(60);
    expect(r1.state.jokers[0].counter).toBe(1);
    // archivero ya suma 5: (5 + 10 + 5) × 4
    expect(playHand(r1.state, ['c1', 'a1']).score.points).toBe(80);
  });

  it('descuadrar destruye la Política de cero diferencias', () => {
    const s0 = start(pairsDeck(10), 1000, { jokers: [newJoker('ceroDiferencias', 'z')] });
    expect(playHand(s0, ['c0', 'c1']).state.jokers).toEqual([]);
  });

  it('peek muestra las siguientes cartas del mazo con Software', () => {
    const s = start(pairsDeck(10), 1000, { jokers: [newJoker('software', 's')] });
    expect(peekCards(s).map((c) => c.id)).toEqual(s.drawPile.slice(0, 3).map((c) => c.id));
    expect(peekCards(start(pairsDeck(10)))).toEqual([]);
  });
});

describe('previewHand (puntaje en vivo para la UI)', () => {
  it('da el mismo resultado que jugar, sin cambiar el estado', () => {
    const s0 = start(pairsDeck(10));
    const before = structuredClone(s0);
    const p = previewHand(s0, ['c0', 'a0']);
    expect(p.score.points).toBe(playHand(s0, ['c0', 'a0']).score.points);
    expect(s0).toEqual(before);
  });

  it('con menos de 2 cartas o tamaño inválido, regresa la evaluación sin puntaje', () => {
    const s0 = start(pairsDeck(10));
    expect(previewHand(s0, []).eval).toEqual({ ok: false, error: 'tamaño' });
    expect(previewHand(s0, ['c0']).score.points).toBe(0);
  });
});

describe('robo con lados parejos en el cierre', () => {
  it('la mano nunca pasa del 60 % de un lado mientras el mazo tenga del otro', () => {
    const maxSide = Math.round(BALANCE.handSize * BALANCE.handSideMax);
    for (let seed = 1; seed <= 200; seed++) {
      const cards = monthCards(generateFakeMonth(new Rng(seed), { ejercicio: 1, mes: 1 }));
      let s = startClosing({ cards, target: 9999, rngState: seed, idPrefix: 'e1m1' });
      for (let turn = 0; turn < 3 && s.status === 'jugando'; turn++) {
        for (const side of ['C', 'A'] as const) {
          const n = s.hand.filter((c) => c.side === side).length;
          const otherLeft = s.drawPile.some((c) => c.side !== side);
          if (otherLeft) expect(n).toBeLessThanOrEqual(maxSide);
        }
        s = discard(s, s.hand.slice(0, 3).map((c) => c.id));
      }
    }
  });
});

describe('folios en el cierre', () => {
  it('el cierre guarda un folio para cada transacción de su mazo, numerado en el orden del mes', () => {
    const txs = generateFakeMonth(new Rng(5), { ejercicio: 1, mes: 1 });
    const s = startClosing({ cards: monthCards(txs), target: 100, rngState: 9, idPrefix: 'e1m1' });
    for (const c of [...s.hand, ...s.drawPile]) if (c.txId) expect(s.folios[c.txId]).toBeDefined();
    const first = txs[0];
    expect(s.folios[first.id].label.endsWith('-01')).toBe(true);
  });
});
