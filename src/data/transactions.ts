// Plantillas de transacción de la planta (GDD §4). Los montos son "miles".
import type { AccountId } from './accounts';

export const TX_KINDS = [
  'compra',
  'venta',
  'merma',
  'nomina',
  'mantenimiento',
  'cobranza',
  'pago',
] as const;

export type TxKind = (typeof TX_KINDS)[number];

/**
 * Cómo se arma cada línea a partir del monto base de la transacción:
 * - base: el monto base
 * - iva: IVA del base
 * - total: base + IVA (o el base, si la plantilla no lleva IVA)
 */
export type LinePart = 'base' | 'iva' | 'total';

export interface TxTemplate {
  name: string;
  withIva: boolean;
  /** Rango del monto base al generar al azar; se redondea a múltiplos de `amountStep` (5 a 30). */
  baseRange: readonly [number, number];
  lines: readonly { account: AccountId; side: 'C' | 'A'; part: LinePart }[];
}

export const TX_TEMPLATES: Record<TxKind, TxTemplate> = {
  compra: {
    name: 'Compra de cartón',
    withIva: true,
    baseRange: [5, 30],
    lines: [
      { account: 'inventarioMP', side: 'C', part: 'base' },
      { account: 'ivaAcreditable', side: 'C', part: 'iva' },
      { account: 'proveedores', side: 'A', part: 'total' },
    ],
  },
  venta: {
    name: 'Embarque de pedido',
    withIva: true,
    baseRange: [10, 30],
    lines: [
      { account: 'clientes', side: 'C', part: 'total' },
      { account: 'ventas', side: 'A', part: 'base' },
      { account: 'ivaTrasladado', side: 'A', part: 'iva' },
    ],
  },
  merma: {
    name: 'Merma',
    withIva: false,
    baseRange: [5, 10],
    lines: [
      { account: 'costoMerma', side: 'C', part: 'total' },
      { account: 'inventarioMP', side: 'A', part: 'total' },
    ],
  },
  nomina: {
    name: 'Nómina de operadores',
    withIva: false,
    baseRange: [5, 15],
    lines: [
      { account: 'sueldos', side: 'C', part: 'total' },
      { account: 'bancos', side: 'A', part: 'total' },
    ],
  },
  mantenimiento: {
    name: 'Reparación de falla',
    withIva: false,
    baseRange: [5, 10],
    lines: [
      { account: 'mantenimiento', side: 'C', part: 'total' },
      { account: 'bancos', side: 'A', part: 'total' },
    ],
  },
  cobranza: {
    name: 'Cobranza',
    withIva: false,
    baseRange: [10, 30],
    lines: [
      { account: 'bancos', side: 'C', part: 'total' },
      { account: 'clientes', side: 'A', part: 'total' },
    ],
  },
  pago: {
    name: 'Pago a proveedor',
    withIva: false,
    baseRange: [5, 30],
    lines: [
      { account: 'proveedores', side: 'C', part: 'total' },
      { account: 'bancos', side: 'A', part: 'total' },
    ],
  },
};
