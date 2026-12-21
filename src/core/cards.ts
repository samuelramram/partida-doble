import type { AccountId } from '../data/accounts';
import { BALANCE } from '../data/balance';
import type { TxKind } from '../data/transactions';

/** C = cargo, A = abono. */
export type Side = 'C' | 'A';

/**
 * De dónde salió la carta:
 * - mes: movimiento generado este mes (o arrastrado como Pendiente).
 * - base: mazo base permanente (regresa cada mes aunque se juegue).
 * - aclarar: Partida/Diferencia por aclarar; persiste hasta jugarse.
 */
export type CardOrigin = 'mes' | 'base' | 'aclarar';

export interface Card {
  id: string;
  account: AccountId;
  /** null solo en la cuenta puente: toma el lado que haga falta. */
  side: Side | null;
  /** 0 en la cuenta puente: toma el monto que haga falta (con tope). */
  amount: number;
  origin: CardOrigin;
  /** Transacción que la generó (solo origin 'mes'). */
  txId?: string;
  /** Tipo de la transacción (para su folio: C-07, V-03…). */
  txKind?: TxKind;
  /** En cobranzas: la venta que cobra (para "Ciclo completo"). */
  linkTx?: string;
  /** Meses que lleva arrastrándose. Si existe, la carta es Pendiente. */
  pendingAge?: number;
}

export function makeCard(
  id: string,
  account: AccountId,
  side: Side,
  amount: number,
  extra: Partial<Pick<Card, 'origin' | 'txId' | 'txKind' | 'linkTx'>> = {},
): Card {
  return { id, account, side, amount, origin: extra.origin ?? 'mes', ...extra };
}

export function makePuente(id: string): Card {
  return { id, account: 'cuentaPuente', side: null, amount: 0, origin: 'base' };
}

export function isPuente(card: Card): boolean {
  return card.account === 'cuentaPuente';
}

export function isPendiente(card: Card): boolean {
  return card.pendingAge !== undefined;
}

/** Monto "feo" para cartas por aclarar: el primo más chico ≥ n dentro de la tabla. */
export function uglyAmount(n: number): number {
  const primes = BALANCE.uglyPrimes;
  return primes.find((p) => p >= n) ?? primes[primes.length - 1];
}
