import { BALANCE } from '../data/balance';
import { TX_TEMPLATES, type TxKind } from '../data/transactions';
import { makeCard, type Card, type Side } from './cards';
import type { Rng } from './rng';

export interface Transaction {
  id: string;
  kind: TxKind;
  cards: Card[];
  /** En cobranzas: la venta que se está cobrando. */
  linkTx?: string;
}

/** Carta de IVA: de 1 a 3 para que la suma no estorbe (al 16 %: ⌈base ÷ 10⌉; al 18 % sube un escalón antes). */
export function ivaOf(base: number, rate: number = BALANCE.ivaRate): number {
  const raw = Math.ceil((base * rate) / BALANCE.ivaCardDivisor - 1e-9);
  return Math.min(BALANCE.ivaCardMax, Math.max(BALANCE.ivaCardMin, raw));
}

/** Suma de montos de un lado. Ignora cartas sin lado (cuenta puente). */
export function sumSide(cards: readonly Card[], side: Side): number {
  return cards.reduce((acc, c) => (c.side === side ? acc + c.amount : acc), 0);
}

export function buildTransaction(
  kind: TxKind,
  id: string,
  base: number,
  opts: { linkTx?: string; ivaRate?: number } = {},
): Transaction {
  const tpl = TX_TEMPLATES[kind];
  const iva = tpl.withIva ? ivaOf(base, opts.ivaRate) : 0;
  const parts = { base, iva, total: base + iva };
  const cards = tpl.lines.map((line, i) =>
    makeCard(`${id}-${i}`, line.account, line.side, parts[line.part], {
      txId: id,
      txKind: kind,
      ...(opts.linkTx ? { linkTx: opts.linkTx } : {}),
    }),
  );
  return { id, kind, cards, ...(opts.linkTx ? { linkTx: opts.linkTx } : {}) };
}

/** Monto redondo: al múltiplo de `amountStep` más cercano, entre `amountStep` y `amountBaseMax` (5 a 30). */
export function roundAmount(n: number): number {
  const step = BALANCE.amountStep;
  return Math.min(BALANCE.amountBaseMax, Math.max(step, Math.round(n / step) * step));
}

export function randomTransaction(rng: Rng, kind: TxKind, id: string, opts: { ivaRate?: number } = {}): Transaction {
  const [min, max] = TX_TEMPLATES[kind].baseRange;
  const step = BALANCE.amountStep;
  return buildTransaction(kind, id, rng.int(Math.ceil(min / step), Math.floor(max / step)) * step, opts);
}
