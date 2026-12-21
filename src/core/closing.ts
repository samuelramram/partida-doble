// Flujo del cierre mensual (GDD §5.1, §5.3). Funciones puras: cada acción regresa un estado nuevo.
import { BALANCE } from '../data/balance';
import type { Card } from './cards';
import { evaluateHand, handConsequences, type HandEval } from './hand';
import { Rng } from './rng';
import { scoreHand, type HandScore } from './scoring';

export type ClosingStatus = 'jugando' | 'aprobado' | 'agotado';

export interface PlayedHand {
  cardIds: string[];
  score: HandScore;
}

/** Estado serializable del cierre de un mes. */
export interface ClosingState {
  target: number;
  score: number;
  handsLeft: number;
  discardsLeft: number;
  puenteCap: number;
  drawPile: Card[];
  hand: Card[];
  /** Cartas jugadas este mes (en su forma original). */
  played: Card[];
  discarded: Card[];
  /** Partidas/Diferencias por aclarar generadas este mes (van a meses siguientes). */
  newAclarar: Card[];
  history: PlayedHand[];
  status: ClosingStatus;
  rngState: number;
  /** Prefijo para ids de cartas nuevas (ej. "e1m3"). */
  idPrefix: string;
  nextId: number;
}

export interface StartClosingOpts {
  cards: readonly Card[];
  target: number;
  rngState: number;
  idPrefix: string;
  hands?: number;
  discards?: number;
  puenteCap?: number;
  /** false solo para pruebas/tutorial: respeta el orden dado. */
  shuffle?: boolean;
}

function refill(state: ClosingState): void {
  const need = Math.max(0, BALANCE.handSize - state.hand.length);
  state.hand.push(...state.drawPile.splice(0, need));
}

function updateStatus(state: ClosingState): void {
  if (state.score >= state.target) state.status = 'aprobado';
  else if (state.handsLeft <= 0 || state.hand.length < BALANCE.playMin) state.status = 'agotado';
}

export function startClosing(opts: StartClosingOpts): ClosingState {
  const rng = new Rng(0);
  rng.state = opts.rngState;
  const deck = opts.shuffle === false ? [...opts.cards] : rng.shuffle(opts.cards);
  const state: ClosingState = {
    target: opts.target,
    score: 0,
    handsLeft: opts.hands ?? BALANCE.handsPerMonth,
    discardsLeft: opts.discards ?? BALANCE.discardsPerMonth,
    puenteCap: opts.puenteCap ?? BALANCE.puenteCap,
    drawPile: deck,
    hand: [],
    played: [],
    discarded: [],
    newAclarar: [],
    history: [],
    status: 'jugando',
    rngState: rng.state,
    idPrefix: opts.idPrefix,
    nextId: 1,
  };
  refill(state);
  updateStatus(state);
  return state;
}

function clone(s: ClosingState): ClosingState {
  return structuredClone(s);
}

/** Saca de la mano las cartas pedidas; truena si alguna no está o se repite. */
function takeFromHand(state: ClosingState, ids: readonly string[]): Card[] {
  if (new Set(ids).size !== ids.length) throw new Error('Carta repetida en la selección');
  return ids.map((id) => {
    const i = state.hand.findIndex((c) => c.id === id);
    if (i < 0) throw new Error(`La carta ${id} no está en la mano`);
    return state.hand.splice(i, 1)[0];
  });
}

export interface PlayResult {
  state: ClosingState;
  eval: HandEval;
  score: HandScore;
}

export function playHand(prev: ClosingState, ids: readonly string[]): PlayResult {
  if (prev.status !== 'jugando') throw new Error('El cierre del mes ya terminó');
  const state = clone(prev);
  const cards = takeFromHand(state, ids);
  const ev = evaluateHand(cards, state.puenteCap);
  if (!ev.ok) throw new Error(`Mano no jugable: ${ev.error}`);

  const score = scoreHand(ev);
  const newId = () => `${state.idPrefix}-x${state.nextId++}`;
  state.newAclarar.push(...handConsequences(ev, newId));
  state.played.push(...cards);
  state.history.push({ cardIds: [...ids], score });
  state.score += score.points;
  state.handsLeft -= 1;
  refill(state);
  updateStatus(state);
  return { state, eval: ev, score };
}

export function discard(prev: ClosingState, ids: readonly string[]): ClosingState {
  if (prev.status !== 'jugando') throw new Error('El cierre del mes ya terminó');
  if (prev.discardsLeft <= 0) throw new Error('Ya no quedan descartes');
  if (ids.length < 1 || ids.length > BALANCE.discardMax) throw new Error('Número de cartas a descartar inválido');
  const state = clone(prev);
  const cards = takeFromHand(state, ids);
  state.discarded.push(...cards);
  state.discardsLeft -= 1;
  refill(state);
  updateStatus(state);
  return state;
}
