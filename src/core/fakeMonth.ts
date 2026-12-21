// Generador falso de transacciones del mes (Fase 1: todavía no hay planta).
import { BALANCE } from '../data/balance';
import { TX_KINDS, type TxKind } from '../data/transactions';
import type { Card } from './cards';
import type { Rng } from './rng';
import { buildTransaction, randomTransaction, sumSide, type Transaction } from './transactions';

export interface MonthRef {
  ejercicio: number;
  mes: number;
}

export function txCountRange(mes: number): [number, number] {
  const min = BALANCE.fakeTxBase + Math.floor((mes - 1) / BALANCE.fakeTxGrowthEveryMonths);
  return [min, min + BALANCE.fakeTxSpread];
}

function weightedKind(rng: Rng): TxKind {
  const total = TX_KINDS.reduce((acc, k) => acc + BALANCE.fakeTxWeights[k], 0);
  let roll = rng.next() * total;
  for (const k of TX_KINDS) {
    roll -= BALANCE.fakeTxWeights[k];
    if (roll < 0) return k;
  }
  return TX_KINDS[TX_KINDS.length - 1];
}

export function generateFakeMonth(
  rng: Rng,
  ref: MonthRef,
  extra: Partial<Record<TxKind, number>> = {},
  opts: { ivaRate?: number } = {},
): Transaction[] {
  const [min, max] = txCountRange(ref.mes);
  const count = rng.int(min, max);
  const kinds: TxKind[] = [...BALANCE.fakeTxGuaranteed];
  while (kinds.length < count) kinds.push(weightedKind(rng));
  for (const k of TX_KINDS) for (let n = 0; n < (extra[k] ?? 0); n++) kinds.push(k);
  const ordered = rng.shuffle(kinds);

  const txs: Transaction[] = [];
  const uncollected: Transaction[] = [];
  ordered.forEach((kind, i) => {
    const id = `e${ref.ejercicio}m${ref.mes}t${i}`;
    if (kind === 'cobranza' && uncollected.length > 0 && rng.next() < BALANCE.cobranzaLinkChance) {
      const venta = uncollected.splice(rng.int(0, uncollected.length - 1), 1)[0];
      txs.push(buildTransaction('cobranza', id, sumSide(venta.cards, 'C'), { linkTx: venta.id }));
      return;
    }
    const tx = randomTransaction(rng, kind, id, opts);
    if (kind === 'venta') uncollected.push(tx);
    txs.push(tx);
  });
  return txs;
}

export function monthCards(txs: readonly Transaction[]): Card[] {
  return txs.flatMap((t) => t.cards);
}
