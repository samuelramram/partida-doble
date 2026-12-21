// Reformas fiscales del ejercicio (GDD §6.4). Fase 1: pool de 3.
import type { PolizaId } from './polizas';

export const REFORM_IDS = ['iva18', 'deduccion', 'electoral'] as const;
export type ReformId = (typeof REFORM_IDS)[number];

export interface ReformDef {
  name: string;
  text: string;
  ivaRate?: number;
  /** Fichas extra por cada carta de IVA en una mano válida. */
  ivaChips?: number;
  polizaChips?: Partial<Record<PolizaId, number>>;
  /** Meses en que no sale jefe. */
  noBossMonths?: readonly number[];
}

export const REFORMS: Record<ReformId, ReformDef> = {
  iva18: {
    name: 'IVA al 18 %',
    text: 'El IVA sube al 18 %: cuesta más cuadrar, pero cada carta de IVA da +5 fichas.',
    ivaRate: 0.18,
    ivaChips: 5,
  },
  deduccion: {
    name: 'Deducción inmediata',
    text: 'Las pólizas de compras dan +20 fichas.',
    polizaChips: { compras: 20 },
  },
  electoral: {
    name: 'Año electoral',
    text: 'El SAT anda relajado: no hay jefe en el mes 3.',
    noBossMonths: [3],
  },
};
