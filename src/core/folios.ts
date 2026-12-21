// Folios de transacción: una etiqueta corta por transacción (C-07, V-03…) y un color de borde
// compartido por sus cartas hermanas, para reconocerlas en la mano.
import { BALANCE } from '../data/balance';
import { TX_KINDS, TX_TEMPLATES, type TxKind } from '../data/transactions';
import type { Card } from './cards';

const PREFIX: Record<TxKind, string> = {
  compra: 'C',
  venta: 'V',
  merma: 'M',
  nomina: 'N',
  mantenimiento: 'MT',
  cobranza: 'CB',
  pago: 'P',
};

export interface Folio {
  label: string;
  /** Índice de color, de 0 a BALANCE.folioColors − 1. */
  color: number;
}

export function folioPrefix(kind: TxKind): string {
  return PREFIX[kind];
}

/** Folios por txId, numerados por tipo en el orden en que aparecen las transacciones. */
export function assignFolios(cards: readonly Card[]): Record<string, Folio> {
  const out: Record<string, Folio> = {};
  const count: Record<string, number> = {};
  let n = 0;
  for (const c of cards) {
    if (!c.txId || out[c.txId]) continue;
    const p = c.txKind ? PREFIX[c.txKind] : 'T';
    count[p] = (count[p] ?? 0) + 1;
    out[c.txId] = { label: `${p}-${String(count[p]).padStart(2, '0')}`, color: n++ % BALANCE.folioColors };
  }
  return out;
}

/**
 * Color de cada transacción presente en la mano, sin repetir: la que tenga folio más viejo se queda con su color
 * propio; si ya lo usa otra, toma el siguiente libre. Con ≤ folioColors transacciones en la mano, nunca choca.
 */
export function handFolioColors(hand: readonly Card[], folios: Record<string, Folio>): Record<string, number> {
  const ids = [...new Set(hand.map((c) => c.txId).filter((id): id is string => !!id && !!folios[id]))];
  const order = Object.keys(folios);
  ids.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const used = new Set<number>();
  const out: Record<string, number> = {};
  for (const id of ids) {
    let c = folios[id].color;
    for (let k = 0; k < BALANCE.folioColors && used.has(c); k++) c = (c + 1) % BALANCE.folioColors;
    used.add(c);
    out[id] = c;
  }
  return out;
}

/**
 * Tipo de una transacción a partir de sus cartas (para guardados viejos, sin txKind): el único tipo cuya plantilla
 * trae todas esas cuentas con ese lado. Una cobranza se reconoce por su liga a la venta. Si encaja en varios, undefined.
 */
export function inferTxKind(cards: readonly Card[]): TxKind | undefined {
  if (cards.some((c) => c.linkTx)) return 'cobranza';
  const fits = TX_KINDS.filter((kind) =>
    cards.every((c) => TX_TEMPLATES[kind].lines.some((l) => l.account === c.account && l.side === c.side)),
  );
  return fits.length === 1 ? fits[0] : undefined;
}

/** Pone txKind a las cartas que no lo traen, deduciéndolo por transacción (todas las hermanas juntas). */
export function withInferredKinds(groups: readonly (readonly Card[])[]): Card[][] {
  const byTx = new Map<string, Card[]>();
  for (const c of groups.flat()) if (c.txId && !c.txKind) byTx.set(c.txId, [...(byTx.get(c.txId) ?? []), c]);
  const kinds = new Map([...byTx].map(([id, cards]) => [id, inferTxKind(cards)]));
  return groups.map((cards) =>
    cards.map((c) => {
      const k = c.txId && !c.txKind ? kinds.get(c.txId) : undefined;
      return k ? { ...c, txKind: k } : { ...c };
    }),
  );
}
