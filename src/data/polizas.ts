// Tipos de póliza: los "pokers" del cierre (GDD §5.2). Ordenados de menor a mayor rango.

export const POLIZA_IDS = ['simple', 'egresos', 'ingresos', 'compras', 'ventas', 'ciclo', 'perfecta'] as const;
export type PolizaId = (typeof POLIZA_IDS)[number];

import type { AccountId } from './accounts';

export interface PolizaExampleLine {
  account: AccountId;
  side: 'C' | 'A';
  amount: number;
  /** Transacción de la carta; `link`: la venta que cobra (para Ciclo completo). */
  tx?: string;
  link?: string;
}

export interface PolizaDef {
  id: PolizaId;
  name: string;
  /** Qué tiene que llevar (texto para la ayuda). */
  rule: string;
  /** Una póliza que cuadra y cumple el tipo. */
  example: readonly PolizaExampleLine[];
  chips: number;
  mult: number;
  /** Capacitación (§11.2): lo que suma cada nivel extra. */
  levelChips: number;
  levelMult: number;
}

export const POLIZAS: readonly PolizaDef[] = [
  {
    id: 'simple',
    name: 'Asiento simple',
    rule: 'Cualquier póliza que cuadre.',
    example: [
      { account: 'inventarioMP', side: 'C', amount: 8 },
      { account: 'capitalSocial', side: 'A', amount: 8 },
    ],
    chips: 0, mult: 1, levelChips: 10, levelMult: 1,
  },
  {
    id: 'egresos',
    name: 'Póliza de egresos',
    rule: 'Sale dinero: lleva Bancos en abono.',
    example: [
      { account: 'sueldos', side: 'C', amount: 9 },
      { account: 'bancos', side: 'A', amount: 9 },
    ],
    chips: 5, mult: 2, levelChips: 15, levelMult: 2,
  },
  {
    id: 'ingresos',
    name: 'Póliza de ingresos',
    rule: 'Entra dinero: lleva Bancos en cargo.',
    example: [
      { account: 'bancos', side: 'C', amount: 12 },
      { account: 'clientes', side: 'A', amount: 12 },
    ],
    chips: 5, mult: 2, levelChips: 15, levelMult: 2,
  },
  {
    id: 'compras',
    name: 'Póliza de compras',
    rule: 'Inventario MP en cargo, IVA acreditable en cargo y Proveedores en abono.',
    example: [
      { account: 'inventarioMP', side: 'C', amount: 20 },
      { account: 'ivaAcreditable', side: 'C', amount: 3 },
      { account: 'proveedores', side: 'A', amount: 23 },
    ],
    chips: 10, mult: 3, levelChips: 20, levelMult: 2,
  },
  {
    id: 'ventas',
    name: 'Póliza de ventas',
    rule: 'Clientes en cargo, Ventas en abono e IVA trasladado en abono.',
    example: [
      { account: 'clientes', side: 'C', amount: 23 },
      { account: 'ventas', side: 'A', amount: 20 },
      { account: 'ivaTrasladado', side: 'A', amount: 3 },
    ],
    chips: 15, mult: 3, levelChips: 20, levelMult: 2,
  },
  {
    id: 'ciclo',
    name: 'Ciclo completo',
    rule: 'Una venta y la cobranza de esa misma venta en la misma póliza.',
    example: [
      { account: 'clientes', side: 'C', amount: 23, tx: 'v' },
      { account: 'ventas', side: 'A', amount: 20, tx: 'v' },
      { account: 'ivaTrasladado', side: 'A', amount: 3, tx: 'v' },
      { account: 'bancos', side: 'C', amount: 23, tx: 'c', link: 'v' },
      { account: 'clientes', side: 'A', amount: 23, tx: 'c', link: 'v' },
    ],
    chips: 25, mult: 5, levelChips: 25, levelMult: 2,
  },
  {
    id: 'perfecta',
    name: 'Póliza perfecta',
    rule: '6 cartas de 6 cuentas distintas, sin cuenta puente.',
    example: [
      { account: 'inventarioMP', side: 'C', amount: 10 },
      { account: 'ivaAcreditable', side: 'C', amount: 2 },
      { account: 'sueldos', side: 'C', amount: 5 },
      { account: 'proveedores', side: 'A', amount: 12 },
      { account: 'bancos', side: 'A', amount: 3 },
      { account: 'capitalSocial', side: 'A', amount: 2 },
    ],
    chips: 40, mult: 8, levelChips: 30, levelMult: 3,
  },
];

export const POLIZA_BY_ID: Record<PolizaId, PolizaDef> = Object.fromEntries(
  POLIZAS.map((p) => [p.id, p]),
) as Record<PolizaId, PolizaDef>;
