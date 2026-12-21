// Tipos de póliza: los "pokers" del cierre (GDD §5.2). Ordenados de menor a mayor rango.

export const POLIZA_IDS = ['simple', 'egresos', 'ingresos', 'compras', 'ventas', 'ciclo', 'perfecta'] as const;
export type PolizaId = (typeof POLIZA_IDS)[number];

export interface PolizaDef {
  id: PolizaId;
  name: string;
  chips: number;
  mult: number;
}

export const POLIZAS: readonly PolizaDef[] = [
  { id: 'simple', name: 'Asiento simple', chips: 0, mult: 1 },
  { id: 'egresos', name: 'Póliza de egresos', chips: 5, mult: 2 },
  { id: 'ingresos', name: 'Póliza de ingresos', chips: 5, mult: 2 },
  { id: 'compras', name: 'Póliza de compras', chips: 10, mult: 3 },
  { id: 'ventas', name: 'Póliza de ventas', chips: 15, mult: 3 },
  { id: 'ciclo', name: 'Ciclo completo', chips: 25, mult: 5 },
  { id: 'perfecta', name: 'Póliza perfecta', chips: 40, mult: 8 },
];

export const POLIZA_BY_ID: Record<PolizaId, PolizaDef> = Object.fromEntries(
  POLIZAS.map((p) => [p.id, p]),
) as Record<PolizaId, PolizaDef>;
