// Validación de una mano: Σ cargos = Σ abonos, con cuenta puente opcional (GDD §5.1, §11.1).
import { BALANCE } from '../data/balance';
import { isPuente, makeCard, uglyAmount, type Card, type Side } from './cards';
import { sumSide } from './transactions';

export type HandError = 'tamaño' | 'dosPuentes';

export interface PuenteUse {
  cardId: string;
  /** Lado en que jugó la puente; null si no tuvo que absorber nada. */
  side: Side | null;
  amount: number;
}

export type HandEval =
  | { ok: false; error: HandError }
  | {
      ok: true;
      balanced: boolean;
      /** Sumas finales (incluye lo que absorbió la puente). */
      sumC: number;
      sumA: number;
      /** Σ cargos − Σ abonos sin contar la puente. */
      diff: number;
      puente?: PuenteUse;
      cards: readonly Card[];
    };

export function evaluateHand(cards: readonly Card[], puenteCap: number = BALANCE.puenteCap): HandEval {
  if (cards.length < BALANCE.playMin || cards.length > BALANCE.playMax) {
    return { ok: false, error: 'tamaño' };
  }
  const puentes = cards.filter(isPuente);
  if (puentes.length > 1) return { ok: false, error: 'dosPuentes' };

  const sumC = sumSide(cards, 'C');
  const sumA = sumSide(cards, 'A');
  const diff = sumC - sumA;
  const base = { ok: true as const, diff, cards };

  if (puentes.length === 1 && Math.abs(diff) <= puenteCap) {
    const amount = Math.abs(diff);
    const side: Side | null = diff > 0 ? 'A' : diff < 0 ? 'C' : null;
    const top = Math.max(sumC, sumA);
    return { ...base, balanced: true, sumC: top, sumA: top, puente: { cardId: puentes[0].id, side, amount } };
  }
  return { ...base, balanced: diff === 0, sumC, sumA };
}

const flip = (s: Side): Side => (s === 'C' ? 'A' : 'C');

/** Cartas por aclarar que deja una mano jugada (van al mazo de meses siguientes). */
export function handConsequences(ev: HandEval, newId: () => string): Card[] {
  if (!ev.ok) return [];
  if (!ev.balanced) {
    const shortSide: Side = ev.diff > 0 ? 'A' : 'C';
    return [
      makeCard(newId(), 'diferenciaPorAclarar', shortSide, uglyAmount(Math.abs(ev.diff)), { origin: 'aclarar' }),
    ];
  }
  if (ev.puente && ev.puente.side && ev.puente.amount > 0) {
    return [
      makeCard(newId(), 'partidaPorAclarar', flip(ev.puente.side), ev.puente.amount, { origin: 'aclarar' }),
    ];
  }
  return [];
}
