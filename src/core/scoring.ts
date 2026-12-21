// Puntaje de una mano (GDD §5.2, §11.2):
// (Σ cargos + fichas) × mult; cuenta solo la póliza de mayor rango; luego niveles y comodines en orden.
import type { AccountId } from '../data/accounts';
import { POLIZA_BY_ID, POLIZA_IDS, type PolizaId } from '../data/polizas';
import { isPuente, type Card, type Side } from './cards';
import type { HandEval } from './hand';
import { applyJoker, type JokerInstance, type Tally } from './jokers';
import type { ScoreBonuses } from './reforms';

export interface ScoreCtx {
  jokers: readonly JokerInstance[];
  money: number;
  /** Niveles extra por Capacitación (0 si no aparece). */
  polizaLevels?: Partial<Record<PolizaId, number>>;
  /** Bonos de reformas fiscales; se aplican antes que los comodines. */
  bonuses?: ScoreBonuses;
}

export interface HandScore {
  poliza: PolizaId | null;
  sumCargos: number;
  /** Fichas extra (póliza + niveles + comodines), sin contar Σ cargos. */
  chips: number;
  /** Multiplicador final. */
  mult: number;
  points: number;
  /** uid de los comodines que hicieron algo. */
  triggered: string[];
}

const NO_CTX: ScoreCtx = { jokers: [], money: 0 };

const has = (cards: readonly Card[], account: AccountId, side: Side) =>
  cards.some((c) => c.account === account && c.side === side);

const isVentas = (cards: readonly Card[]) =>
  has(cards, 'clientes', 'C') && has(cards, 'ventas', 'A') && has(cards, 'ivaTrasladado', 'A');

/** Hay una venta en la mano y la cobranza ligada a esa misma venta. */
function isCiclo(cards: readonly Card[]): boolean {
  if (!isVentas(cards)) return false;
  const ventaTx = new Set(cards.filter((c) => c.account === 'ventas' && c.side === 'A').map((c) => c.txId));
  const cobrado = (account: AccountId, side: Side) =>
    cards.some((c) => c.account === account && c.side === side && c.linkTx && ventaTx.has(c.linkTx));
  return cobrado('bancos', 'C') && cobrado('clientes', 'A');
}

const CHECKS: Record<PolizaId, (cards: readonly Card[]) => boolean> = {
  simple: () => true,
  egresos: (cs) => has(cs, 'bancos', 'A'),
  ingresos: (cs) => has(cs, 'bancos', 'C'),
  compras: (cs) => has(cs, 'inventarioMP', 'C') && has(cs, 'ivaAcreditable', 'C') && has(cs, 'proveedores', 'A'),
  ventas: isVentas,
  ciclo: isCiclo,
  perfecta: (cs) =>
    cs.length === 6 && !cs.some(isPuente) && new Set(cs.map((c) => c.account)).size === 6,
};

/** La póliza de mayor rango que forman las cartas, aunque todavía no cuadren (para la ayuda en vivo). */
export function polizaShape(cards: readonly Card[]): PolizaId | null {
  if (cards.length === 0) return null;
  for (let i = POLIZA_IDS.length - 1; i >= 0; i--) if (CHECKS[POLIZA_IDS[i]](cards)) return POLIZA_IDS[i];
  return null;
}

/** Fichas y mult base de un tipo de póliza con sus niveles de Capacitación (sin comodines). */
export function polizaStats(id: PolizaId, levels: Partial<Record<PolizaId, number>> = {}): { chips: number; mult: number } {
  const def = POLIZA_BY_ID[id];
  const lvl = levels[id] ?? 0;
  return { chips: def.chips + lvl * def.levelChips, mult: def.mult + lvl * def.levelMult };
}

/** Todas las pólizas que cumple la mano (vacío si no cuadra), de menor a mayor rango. */
export function detectPolizas(ev: HandEval): PolizaId[] {
  if (!ev.ok || !ev.balanced) return [];
  return POLIZA_IDS.filter((id) => CHECKS[id](ev.cards));
}

export function scoreHand(ev: HandEval, ctx: ScoreCtx = NO_CTX): HandScore {
  const found = detectPolizas(ev);
  if (!ev.ok || found.length === 0) {
    return { poliza: null, sumCargos: ev.ok ? ev.sumC : 0, chips: 0, mult: 0, points: 0, triggered: [] };
  }
  const def = POLIZA_BY_ID[found[found.length - 1]];
  const level = ctx.polizaLevels?.[def.id] ?? 0;
  const tally: Tally = {
    chips: def.chips + level * def.levelChips,
    mult: def.mult + level * def.levelMult,
  };
  const b = ctx.bonuses;
  if (b) {
    const ivaCards = ev.cards.filter((c) => c.account === 'ivaAcreditable' || c.account === 'ivaTrasladado').length;
    tally.chips += ivaCards * (b.ivaChips ?? 0) + (b.polizaChips?.[def.id] ?? 0);
  }
  const triggered: string[] = [];
  for (const j of ctx.jokers) {
    if (applyJoker(j, { cards: ev.cards, poliza: def.id, money: ctx.money }, tally)) triggered.push(j.uid);
  }
  return {
    poliza: def.id,
    sumCargos: ev.sumC,
    chips: tally.chips,
    mult: tally.mult,
    points: Math.floor((ev.sumC + tally.chips) * tally.mult),
    triggered,
  };
}
