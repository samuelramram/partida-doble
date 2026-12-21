// Mazo del cierre: barajado con sesgo de contrapartes y robo con lados parejos (rebalanceo v0.5).
import { BALANCE } from '../data/balance';
import type { Card } from './cards';
import type { Rng } from './rng';

/**
 * Barajado con sesgo: cada transacción, con probabilidad `bias`, viaja como bloque (sus cartas juntas en orden
 * al azar); las demás cartas van sueltas. Luego se barajan bloques y sueltas.
 */
export function biasedShuffle(rng: Rng, cards: readonly Card[], bias: number = BALANCE.partnerBias): Card[] {
  const units: Card[][] = [];
  const byTx = new Map<string, Card[]>();
  for (const c of cards) {
    if (c.txId) byTx.set(c.txId, [...(byTx.get(c.txId) ?? []), c]);
  }
  const clustered = new Set<string>();
  for (const [tx, group] of byTx) {
    if (group.length >= 2 && rng.next() < bias) {
      clustered.add(tx);
      units.push(rng.shuffle(group));
    }
  }
  for (const c of cards) if (!c.txId || !clustered.has(c.txId)) units.push([c]);
  return rng.shuffle(units).flat();
}

/** Fracción de transacciones (de 2+ cartas) que quedaron completas dentro de `window + 1` cartas seguidas. Para medir. */
export function partnerNearRate(deck: readonly Card[], window: number = BALANCE.partnerWindow): number {
  const span = new Map<string, [number, number, number]>();
  deck.forEach((c, i) => {
    if (!c.txId) return;
    const s = span.get(c.txId);
    span.set(c.txId, s ? [s[0], i, s[2] + 1] : [i, i, 1]);
  });
  const groups = [...span.values()].filter(([, , n]) => n >= 2);
  return groups.length ? groups.filter(([a, b]) => b - a <= window).length / groups.length : 0;
}

/** Roba `n` cartas cuidando que ningún lado pase del tope de la mano; si la de arriba lo rompe, toma la primera del otro lado. */
export function drawBalanced(
  hand: readonly Card[],
  pile: readonly Card[],
  n: number,
  handSize: number = BALANCE.handSize,
): { hand: Card[]; pile: Card[] } {
  const maxSide = Math.round(handSize * BALANCE.handSideMax);
  const h = [...hand];
  const p = [...pile];
  const count = (side: 'C' | 'A') => h.filter((c) => c.side === side).length;
  for (let k = 0; k < n && p.length > 0; k++) {
    let idx = 0;
    const side = p[0].side;
    if (side !== null && count(side) >= maxSide) {
      const alt = p.findIndex((c) => c.side !== side);
      if (alt >= 0) idx = alt;
    }
    h.push(p.splice(idx, 1)[0]);
  }
  return { hand: h, pile: p };
}
