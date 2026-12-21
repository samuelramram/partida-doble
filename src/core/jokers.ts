// Lógica de comodines (GDD §5.4, §11.2): efectos de puntaje, crecimiento y utilidades.
import { JOKERS, type JokerEffect, type JokerId } from '../data/jokers';
import type { PolizaId } from '../data/polizas';
import { isPuente, type Card } from './cards';

/** Comodín en juego. Serializable: solo id, uid y contador. */
export interface JokerInstance {
  id: JokerId;
  uid: string;
  counter: number;
}

export function newJoker(id: JokerId, uid: string): JokerInstance {
  return { id, uid, counter: 0 };
}

export interface EffectInput {
  cards: readonly Card[];
  poliza: PolizaId;
  money: number;
}

/** Acumulador del puntaje mientras se aplican comodines en orden. */
export interface Tally {
  chips: number;
  mult: number;
}

/** Aplica un comodín; regresa true si hizo algo. */
export function applyJoker(j: JokerInstance, input: EffectInput, t: Tally): boolean {
  const effect: JokerEffect | undefined = JOKERS[j.id].effect;
  if (!effect) return false;
  const { cards } = input;
  switch (effect.type) {
    case 'xMultSinPuente':
      if (cards.some(isPuente)) return false;
      t.mult *= effect.x;
      return true;
    case 'xMultPoliza':
      if (!effect.polizas.includes(input.poliza)) return false;
      t.mult *= effect.x;
      return true;
    case 'chipsPerCard': {
      const n = cards.filter(
        (c) => effect.accounts.includes(c.account) && (!effect.side || c.side === effect.side),
      ).length;
      if (n === 0) return false;
      t.chips += n * effect.chips;
      return true;
    }
    case 'xMultBancosAmbos': {
      const c = cards.some((x) => x.account === 'bancos' && x.side === 'C');
      const a = cards.some((x) => x.account === 'bancos' && x.side === 'A');
      if (!c || !a) return false;
      t.mult *= effect.x;
      return true;
    }
    case 'multPerMoney': {
      const add = Math.floor(Math.max(0, input.money) / effect.per);
      if (add === 0) return false;
      t.mult += add;
      return true;
    }
    case 'xMult':
      t.mult *= effect.x;
      return true;
    case 'xMultPerCounter':
      if (j.counter === 0) return false;
      t.mult *= 1 + effect.per * j.counter;
      return true;
    case 'chipsPerCounter':
      if (j.counter === 0) return false;
      t.chips += effect.per * j.counter;
      return true;
    case 'multPerCounter':
      if (j.counter === 0) return false;
      t.mult += effect.per * j.counter;
      return true;
  }
}

/**
 * Después de jugar una mano: crecen contadores y se destruyen los frágiles. No muta.
 * `poliza` es null si la mano no puntuó (descuadrada o anulada por un jefe).
 */
export function onHandPlayed(
  jokers: readonly JokerInstance[],
  hand: { balanced: boolean; poliza: PolizaId | null },
): JokerInstance[] {
  return jokers
    .filter((j) => !(JOKERS[j.id].destroyOn === 'descuadre' && !hand.balanced))
    .map((j) => {
      const g = JOKERS[j.id].grows;
      const grows =
        (g === 'manoValida' && hand.poliza !== null) ||
        (g === 'polizaVentas' && (hand.poliza === 'ventas' || hand.poliza === 'ciclo'));
      return grows ? { ...j, counter: j.counter + 1 } : { ...j };
    });
}

/** Al cerrar el mes. No muta. */
export function onMonthEnd(jokers: readonly JokerInstance[], month: { approved: boolean }): JokerInstance[] {
  return jokers.map((j) =>
    JOKERS[j.id].grows === 'mesAprobado' && month.approved ? { ...j, counter: j.counter + 1 } : { ...j },
  );
}

export interface ClosingMods {
  extraDiscards: number;
  peek: number;
  clearAclarar: number;
  ignoreBossFirstHand: boolean;
}

export function closingMods(jokers: readonly JokerInstance[]): ClosingMods {
  const mods: ClosingMods = { extraDiscards: 0, peek: 0, clearAclarar: 0, ignoreBossFirstHand: false };
  for (const j of jokers) {
    const u = JOKERS[j.id].utility;
    if (!u) continue;
    mods.extraDiscards += u.extraDiscards ?? 0;
    mods.peek = Math.max(mods.peek, u.peek ?? 0);
    mods.clearAclarar += u.clearAclarar ?? 0;
    mods.ignoreBossFirstHand ||= u.ignoreBossFirstHand ?? false;
  }
  return mods;
}
