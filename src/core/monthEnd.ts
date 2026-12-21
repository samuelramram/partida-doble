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

export interface PayoutLine {
  key: 'base' | 'manos' | 'descartes' | 'excedente' | 'intereses';
  label: string;
  /** Cuántas manos, descartes, escalones de 25 % o bloques de ahorro (para el texto "3 × $1"). */
  qty?: number;
  amount: number;
}

export interface PayoutInput {
  score: number;
  target: number;
  handsLeft: number;
  discardsLeft: number;
  /** Lo ahorrado antes del cobro (para los intereses). */
  money: number;
}

const EPS = 1e-9;

/** Desglose del cobro de un mes aprobado (GDD §5.3): solo líneas que pagan algo, en orden fijo. */
export function monthPayout(input: PayoutInput): { lines: PayoutLine[]; total: number } {
  const B = BALANCE;
  const lines: PayoutLine[] = [{ key: 'base', label: 'Utilidad del mes', amount: B.utilidadBase }];
  if (input.handsLeft > 0) {
    lines.push({ key: 'manos', label: 'Manos sin usar', qty: input.handsLeft, amount: input.handsLeft * B.utilidadPerHandLeft });
  }
  if (input.discardsLeft > 0) {
    lines.push({
      key: 'descartes',
      label: 'Descartes sin usar',
      qty: input.discardsLeft,
      amount: input.discardsLeft * B.utilidadPerDiscardLeft,
    });
  }
  const steps = Math.floor((input.score - input.target) / input.target / B.utilidadExcessStep + EPS);
  if (steps > 0) {
    lines.push({
      key: 'excedente',
      label: `Excedente (cada ${Math.round(B.utilidadExcessStep * 100)} % arriba de la meta)`,
      qty: steps,
      amount: Math.min(B.utilidadExcessCap, steps * B.utilidadPerExcessStep),
    });
  }
  const blocks = Math.floor(Math.max(0, input.money) / B.interestStep);
  if (blocks > 0) {
    lines.push({
      key: 'intereses',
      label: 'Intereses (' + '$1 por cada $' + B.interestStep + ' ahorrados)',
      qty: blocks,
      amount: Math.min(B.interestCap, blocks),
    });
  }
  return { lines, total: lines.reduce((a, l) => a + l.amount, 0) };
}

export interface EconomyInput {
  score: number;
  target: number;
  handsLeft: number;
  discardsLeft: number;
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
  /** Desglose del cobro (vacío si no se aprobó). */
  payout: PayoutLine[];
}

export function monthEconomy(input: EconomyInput): EconomyResult {
  const B = BALANCE;
  let { money, debt } = input;
  const approved = input.score >= input.target;

  if (approved) {
    const { lines, total: utilidad } = monthPayout(input);
    const pay = Math.min(debt, utilidad);
    debt -= pay;
    money += utilidad - pay;
    return { approved, utilidad, multa: 0, money, debt, clausura: debt > B.clausuraDebt, payout: lines };
  }

  const short = (input.target - input.score) / input.target;
  const multa = B.multaBase + Math.floor(short / B.multaShortStep + EPS) * B.multaPerShortStep;
  money -= multa;
  if (money < 0) {
    debt += -money;
    money = 0;
  }
  return { approved, utilidad: 0, multa, money, debt, clausura: debt > B.clausuraDebt || input.isFinalBoss, payout: [] };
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
  const eco = monthEconomy({
    score: state.score,
    target: state.target,
    handsLeft: state.handsLeft,
    discardsLeft: state.discardsLeft,
    ...ctx,
  });
  return { ...eco, carry, jokers: onMonthEnd(state.jokers, { approved: eco.approved }) };
}
