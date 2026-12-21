// Puntaje de una mano (GDD §5.2): (Σ cargos + fichas) × mult; cuenta solo la póliza de mayor rango.
import type { AccountId } from '../data/accounts';
import { POLIZA_BY_ID, POLIZA_IDS, type PolizaId } from '../data/polizas';
import { isPuente, type Card, type Side } from './cards';
import type { HandEval } from './hand';

export interface HandScore {
  poliza: PolizaId | null;
  sumCargos: number;
  chips: number;
  mult: number;
  points: number;
}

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

/** Todas las pólizas que cumple la mano (vacío si no cuadra), de menor a mayor rango. */
export function detectPolizas(ev: HandEval): PolizaId[] {
  if (!ev.ok || !ev.balanced) return [];
  return POLIZA_IDS.filter((id) => CHECKS[id](ev.cards));
}

export function scoreHand(ev: HandEval): HandScore {
  const found = detectPolizas(ev);
  if (!ev.ok || found.length === 0) {
    return { poliza: null, sumCargos: ev.ok ? ev.sumC : 0, chips: 0, mult: 0, points: 0 };
  }
  const best = POLIZA_BY_ID[found[found.length - 1]];
  return {
    poliza: best.id,
    sumCargos: ev.sumC,
    chips: best.chips,
    mult: best.mult,
    points: (ev.sumC + best.chips) * best.mult,
  };
}
