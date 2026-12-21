// Libro de la planta (GDD §4): lo que pasó en piso durante el mes se vuelve transacciones (y cartas).
// La operación no gasta $ (GDD §11.5): solo genera movimientos para el cierre.
import { PLANT } from '../../data/balance';
import { MACHINE_KINDS, type MachineKind } from '../../data/machines';
import type { TxKind } from '../../data/transactions';
import type { MonthRef } from '../fakeMonth';
import { buildTransaction, roundAmount, sumSide, type Transaction } from '../transactions';

export interface MonthActivity {
  /** Lotes de cartón de cada compra del almacén. */
  compras: number[];
  /** Pedidos completados, en orden. */
  ventas: { orderId: string; base: number }[];
  /** Lotes mermados por tipo de máquina. */
  merma: Partial<Record<MachineKind, number>>;
  /** Operadores en nómina al cerrar el mes. */
  operadores: number;
}

export function emptyActivity(): MonthActivity {
  return { compras: [], ventas: [], merma: {}, operadores: 0 };
}

/** Parte un monto en pedazos que no pasen del tope. */
function chunks(total: number): number[] {
  const out: number[] = [];
  for (let left = total; left > 0; left -= PLANT.txChunkMax) out.push(Math.min(left, PLANT.txChunkMax));
  return out;
}

export function plantMonthTransactions(
  act: MonthActivity,
  ref: MonthRef,
  opts: { ivaRate?: number; extra?: Partial<Record<TxKind, number>> } = {},
): Transaction[] {
  const txs: Transaction[] = [];
  // Pagos y cobranzas llevan el total exacto de su compra o venta; lo demás va en montos redondos (5 a 30).
  const add = (kind: TxKind, base: number, linkTx?: string): Transaction => {
    const amount = kind === 'pago' || kind === 'cobranza' ? base : roundAmount(base);
    const tx = buildTransaction(kind, `e${ref.ejercicio}m${ref.mes}t${txs.length}`, amount, {
      ivaRate: opts.ivaRate,
      ...(linkTx ? { linkTx } : {}),
    });
    txs.push(tx);
    return tx;
  };

  const compras = act.compras.map((lotes) => add('compra', lotes * PLANT.cartonPorLote));
  compras.slice(0, -1).forEach((c) => add('pago', sumSide(c.cards, 'C')));

  const ventas = act.ventas.map((v) => add('venta', v.base));
  ventas.slice(0, -1).forEach((v) => add('cobranza', sumSide(v.cards, 'C'), v.id));

  for (const kind of MACHINE_KINDS) {
    const n = act.merma[kind] ?? 0;
    if (n > 0) chunks(n * PLANT.mermaCosto[kind]).forEach((base) => add('merma', base));
  }

  const nominas = act.operadores > 0 ? PLANT.nominasPorMes + (opts.extra?.nomina ?? 0) : 0;
  for (let i = 0; i < nominas; i++) chunks(act.operadores * PLANT.sueldoOperador).forEach((base) => add('nomina', base));

  return txs;
}
