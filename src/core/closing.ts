// Flujo del cierre mensual (GDD §5.1, §5.3). Funciones puras: cada acción regresa un estado nuevo.
import { assignFolios, type Folio } from './folios';
import { biasedShuffle, drawBalanced } from './deck';
import { BALANCE } from '../data/balance';
import type { Card } from './cards';
import { evaluateHand, handConsequences, type HandEval } from './hand';
import { closingMods, onHandPlayed, type JokerInstance } from './jokers';
import { Rng } from './rng';
import { scoreHand, type HandScore } from './scoring';
import type { PolizaId } from '../data/polizas';
import { BOSSES, type BossId } from '../data/bosses';
import { checkBossRule } from './bosses';
import type { ScoreBonuses } from './reforms';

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
  /** Robo con lados parejos (ningún lado pasa de BALANCE.handSideMax). false solo en pruebas con orden fijo. */
  balancedDraw?: boolean;
  hand: Card[];
  /** Cartas jugadas este mes (en su forma original). */
  played: Card[];
  discarded: Card[];
  /** Partidas/Diferencias por aclarar generadas este mes (van a meses siguientes). */
  newAclarar: Card[];
  history: PlayedHand[];
  status: ClosingStatus;
  /** Comodines activos, en orden (el orden importa). */
  jokers: JokerInstance[];
  /** $ disponible (para comodines como Caja chica). */
  money: number;
  polizaLevels: Partial<Record<PolizaId, number>>;
  /** Cartas por aclarar que el Becario sacó del mazo este mes. */
  clearedByBecario: Card[];
  /** Cuántas cartas del mazo se pueden ver (Software de contabilidad). */
  peek: number;
  boss: BossId | null;
  /** Folio y color de cada transacción del mes (por txId). Puede faltar en guardados viejos. */
  folios: Record<string, Folio>;
  bonuses: ScoreBonuses;
  /** El Dueño: la UI oculta los montos hasta seleccionar. */
  hideAmounts: boolean;
  /** Licenciado fiscalista: la primera mano ignora la regla del jefe. */
  ignoreBossFirstHand: boolean;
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
  jokers?: readonly JokerInstance[];
  money?: number;
  polizaLevels?: Partial<Record<PolizaId, number>>;
  boss?: BossId | null;
  bonuses?: ScoreBonuses;
  /** false solo para pruebas/tutorial: respeta el orden dado. */
  shuffle?: boolean;
}

function refill(state: ClosingState): void {
  const need = Math.max(0, BALANCE.handSize - state.hand.length);
  if (state.balancedDraw === false) {
    state.hand.push(...state.drawPile.splice(0, need));
    return;
  }
  const r = drawBalanced(state.hand, state.drawPile, need);
  state.hand = r.hand;
  state.drawPile = r.pile;
}

function updateStatus(state: ClosingState): void {
  if (state.score >= state.target) state.status = 'aprobado';
  else if (state.handsLeft <= 0 || state.hand.length < BALANCE.playMin) state.status = 'agotado';
}

export function startClosing(opts: StartClosingOpts): ClosingState {
  const rng = new Rng(0);
  rng.state = opts.rngState;
  const jokers = structuredClone([...(opts.jokers ?? [])]);
  const mods = closingMods(jokers);

  // Becario: saca del mazo las primeras cartas por aclarar.
  const cards = [...opts.cards];
  const clearedByBecario: Card[] = [];
  for (let n = 0; n < mods.clearAclarar; n++) {
    const i = cards.findIndex((c) => c.origin === 'aclarar');
    if (i < 0) break;
    clearedByBecario.push(cards.splice(i, 1)[0]);
  }

  const deck = opts.shuffle === false ? cards : biasedShuffle(rng, cards);
  const state: ClosingState = {
    target: opts.target,
    score: 0,
    handsLeft: opts.hands ?? BALANCE.handsPerMonth,
    discardsLeft: (opts.discards ?? BALANCE.discardsPerMonth) + mods.extraDiscards,
    puenteCap: opts.puenteCap ?? BALANCE.puenteCap,
    drawPile: deck,
    hand: [],
    played: [],
    discarded: [],
    newAclarar: [],
    history: [],
    status: 'jugando',
    jokers,
    money: opts.money ?? 0,
    polizaLevels: { ...(opts.polizaLevels ?? {}) },
    clearedByBecario,
    peek: mods.peek,
    boss: opts.boss ?? null,
    folios: assignFolios(cards),
    bonuses: opts.bonuses ?? {},
    hideAmounts: opts.boss ? BOSSES[opts.boss].hideAmounts ?? false : false,
    ignoreBossFirstHand: mods.ignoreBossFirstHand,
    rngState: rng.state,
    idPrefix: opts.idPrefix,
    nextId: 1,
    balancedDraw: opts.shuffle !== false,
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
  /** Motivo si el jefe anuló la mano. */
  annulled: string | null;
  /** Motivo si el jefe dejó la mano a la mitad (IMSS). */
  halved: string | null;
}

const ZERO_SCORE: HandScore = { poliza: null, sumCargos: 0, chips: 0, mult: 0, points: 0, triggered: [] };

interface Judgement {
  score: HandScore;
  annulled: string | null;
  halved: string | null;
}

/** Puntaje de una mano válida con jefes, comodines, niveles y reformas. */
function judge(state: ClosingState, cards: readonly Card[], ev: HandEval & { ok: true }): Judgement {
  const skipBoss = state.ignoreBossFirstHand && state.history.length === 0;
  const violation = skipBoss ? null : checkBossRule(state.boss, cards);
  const halfRule = state.boss !== null && BOSSES[state.boss].ruleEffect === 'mitad';
  const annulled = halfRule ? null : violation;
  const halved = halfRule ? violation : null;
  let score = annulled
    ? { ...ZERO_SCORE, sumCargos: ev.sumC }
    : scoreHand(ev, {
        jokers: state.jokers,
        money: state.money,
        polizaLevels: state.polizaLevels,
        bonuses: state.bonuses,
      });
  if (halved) score = { ...score, points: Math.floor(score.points / 2) };
  return { score, annulled, halved };
}

export interface HandPreview extends Judgement {
  eval: HandEval;
}

/** Cómo puntuaría una selección, sin jugarla (para la UI). No muta. */
export function previewHand(state: ClosingState, ids: readonly string[]): HandPreview {
  const cards = ids.map((id) => state.hand.find((c) => c.id === id)).filter((c): c is Card => !!c);
  const ev = evaluateHand(cards, state.puenteCap);
  if (!ev.ok) return { eval: ev, score: ZERO_SCORE, annulled: null, halved: null };
  return { eval: ev, ...judge(state, cards, ev) };
}

export function playHand(prev: ClosingState, ids: readonly string[]): PlayResult {
  if (prev.status !== 'jugando') throw new Error('El cierre del mes ya terminó');
  const state = clone(prev);
  const cards = takeFromHand(state, ids);
  const ev = evaluateHand(cards, state.puenteCap);
  if (!ev.ok) throw new Error(`Mano no jugable: ${ev.error}`);

  const { score, annulled, halved } = judge(state, cards, ev);
  state.jokers = onHandPlayed(state.jokers, { balanced: ev.balanced, poliza: score.poliza });

  const newId = () => `${state.idPrefix}-x${state.nextId++}`;
  if (!annulled) state.newAclarar.push(...handConsequences(ev, newId));
  state.played.push(...cards);
  state.history.push({ cardIds: [...ids], score });
  state.score += score.points;
  state.handsLeft -= 1;
  refill(state);
  updateStatus(state);
  return { state, eval: ev, score, annulled, halved };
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

/** Cartas del mazo que el jugador puede ver (Software de contabilidad). */
export function peekCards(state: ClosingState): Card[] {
  return state.drawPile.slice(0, state.peek);
}
