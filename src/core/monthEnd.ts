// Fin de mes: arrastre de Pendientes y economía (GDD §5.3, §11.1).
import { BALANCE } from '../data/balance';
import { isPendiente, makeCard, uglyAmount, type Card } from './cards';
import type { ClosingState } from './closing';
import { onMonthEnd, type JokerInstance } from './jokers';

function toPartidaPorAclarar(card: Card): Card {
  return makeCard(`${card.id}-pa`, 'partidaPorAclarar', card.side ?? 'C', uglyAmount(card.amount), {
    origin: 'aclarar',
  });
}

export interface CarryInput {
  played: readonly Card[];
  unplayed: readonly Card[];
  newAclarar: readonly Card[];
}

/**
 * Cartas que pasan al mazo del mes siguiente (sin contar el mazo base, que regresa solo):
 * - Pendientes: cartas no jugadas de transacciones incompletas.
 * - Partidas/Diferencias por aclarar no jugadas, más las nuevas del mes.
 */
export function carryOver({ played, unplayed, newAclarar }: CarryInput): Card[] {
  const touchedTx = new Set(played.filter((c) => c.origin === 'mes').map((c) => c.txId));
  const pendientes: Card[] = [];
  const aclarar: Card[] = [];

  for (const card of unplayed) {
    if (card.origin === 'aclarar') {
      aclarar.push(card);
    } else if (card.origin === 'mes') {
      if (isPendiente(card)) {
        if (card.pendingAge! >= BALANCE.pendienteMaxAge) aclarar.push(toPartidaPorAclarar(card));
        else pendientes.push({ ...card, pendingAge: card.pendingAge! + 1 });
      } else if (touchedTx.has(card.txId)) {
        pendientes.push({ ...card, pendingAge: 1 });
      }
    }
  }

  // Tope: si hay de más, las más viejas pasan a Partida por aclarar (empate: orden de llegada).
  const excess = pendientes.length - BALANCE.pendienteMaxCount;
  if (excess > 0) {
    const oldest = pendientes
      .map((card, i) => ({ card, i }))
      .sort((x, y) => y.card.pendingAge! - x.card.pendingAge! || x.i - y.i)
      .slice(0, excess)
      .map((x) => x.card.id);
    const drop = new Set(oldest);
    for (const card of pendientes.filter((c) => drop.has(c.id))) aclarar.push(toPartidaPorAclarar(card));
    return [...pendientes.filter((c) => !drop.has(c.id)), ...aclarar, ...newAclarar];
  }
  return [...pendientes, ...aclarar, ...newAclarar];
}

export interface EconomyInput {
  score: number;
  target: number;
  handsLeft: number;
  money: number;
  debt: number;
  /** Jefe mayor de fin de ejercicio: no vencerlo es clausura. */
  isFinalBoss: boolean;
}

export interface EconomyResult {
  approved: boolean;
  utilidad: number;
  multa: number;
  money: number;
  debt: number;
  clausura: boolean;
}

const EPS = 1e-9;

export function monthEconomy(input: EconomyInput): EconomyResult {
  const B = BALANCE;
  let { money, debt } = input;
  const approved = input.score >= input.target;

  if (approved) {
    const excess = (input.score - input.target) / input.target;
    const excessBonus = Math.min(
      B.utilidadExcessCap,
      Math.floor(excess / B.utilidadExcessStep + EPS) * B.utilidadPerExcessStep,
    );
    const utilidad = B.utilidadBase + input.handsLeft * B.utilidadPerHandLeft + excessBonus;
    const pay = Math.min(debt, utilidad);
    debt -= pay;
    money += utilidad - pay;
    return { approved, utilidad, multa: 0, money, debt, clausura: debt > B.clausuraDebt };
  }

  const short = (input.target - input.score) / input.target;
  const multa = B.multaBase + Math.floor(short / B.multaShortStep + EPS) * B.multaPerShortStep;
  money -= multa;
  if (money < 0) {
    debt += -money;
    money = 0;
  }
  return { approved, utilidad: 0, multa, money, debt, clausura: debt > B.clausuraDebt || input.isFinalBoss };
}

export interface MonthResult extends EconomyResult {
  carry: Card[];
  /** Comodines tras el fin de mes (los que crecen por mes aprobado ya crecieron). */
  jokers: JokerInstance[];
}

export function closeMonth(
  state: ClosingState,
  ctx: { money: number; debt: number; isFinalBoss: boolean },
): MonthResult {
  const carry = carryOver({
    played: state.played,
    unplayed: [...state.drawPile, ...state.hand, ...state.discarded],
    newAclarar: state.newAclarar,
  });
  const eco = monthEconomy({ score: state.score, target: state.target, handsLeft: state.handsLeft, ...ctx });
  return { ...eco, carry, jokers: onMonthEnd(state.jokers, { approved: eco.approved }) };
}
