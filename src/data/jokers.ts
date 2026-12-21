// Comodines ("Políticas y personal"), GDD §5.4 y §11.2. Datos puros; la lógica vive en core/jokers.ts.
import type { AccountId } from './accounts';
import type { PolizaId } from './polizas';

export const JOKER_IDS = [
  // Los 8 de GDD §5.4
  'auxiliar',
  'contralor',
  'cfdi',
  'proveedor',
  'cobrador',
  'becario',
  'software',
  'fiscalista',
  // Escalables (§11.2)
  'godin20',
  'archivero',
  'contadorGeneral',
  'ceroDiferencias',
  'cajaChica',
  'conciliacion',
] as const;

export type JokerId = (typeof JOKER_IDS)[number];
export type Rarity = 'comun' | 'rara';

/** Efecto sobre el puntaje de una mano válida. `counter` es el contador del comodín. */
export type JokerEffect =
  | { type: 'xMultSinPuente'; x: number }
  | { type: 'xMultPoliza'; polizas: readonly PolizaId[]; x: number }
  | { type: 'chipsPerCard'; accounts: readonly AccountId[]; side?: 'C' | 'A'; chips: number }
  | { type: 'xMultBancosAmbos'; x: number }
  | { type: 'multPerMoney'; per: number }
  | { type: 'xMult'; x: number }
  | { type: 'xMultPerCounter'; per: number } // × (1 + per·counter)
  | { type: 'chipsPerCounter'; per: number }
  | { type: 'multPerCounter'; per: number };

/** Qué hace crecer el contador. */
export type JokerGrowth = 'manoValida' | 'polizaVentas' | 'mesAprobado';

export interface JokerUtility {
  extraDiscards?: number;
  peek?: number;
  clearAclarar?: number;
  ignoreBossFirstHand?: boolean;
}

export interface JokerDef {
  name: string;
  text: string;
  rarity: Rarity;
  price: number;
  effect?: JokerEffect;
  grows?: JokerGrowth;
  destroyOn?: 'descuadre';
  utility?: JokerUtility;
}

export const JOKERS: Record<JokerId, JokerDef> = {
  auxiliar: {
    name: 'Auxiliar meticuloso',
    text: '×1.5 mult si la mano cuadra sin cuenta puente.',
    rarity: 'comun',
    price: 5,
    effect: { type: 'xMultSinPuente', x: 1.5 },
  },
  contralor: {
    name: 'Contralor',
    text: '+1 descarte por mes.',
    rarity: 'comun',
    price: 4,
    utility: { extraDiscards: 1 },
  },
  cfdi: {
    name: 'CFDI 4.0 al día',
    text: 'Cada carta de IVA en la mano da +10 fichas.',
    rarity: 'comun',
    price: 4,
    effect: { type: 'chipsPerCard', accounts: ['ivaAcreditable', 'ivaTrasladado'], chips: 10 },
  },
  proveedor: {
    name: 'Proveedor de confianza',
    text: 'Las pólizas de compras dan ×2 mult extra.',
    rarity: 'comun',
    price: 5,
    effect: { type: 'xMultPoliza', polizas: ['compras'], x: 2 },
  },
  cobrador: {
    name: 'Cobrador implacable',
    text: 'Cada carta de Bancos en cargo da +15 fichas.',
    rarity: 'comun',
    price: 4,
    effect: { type: 'chipsPerCard', accounts: ['bancos'], side: 'C', chips: 15 },
  },
  becario: {
    name: 'Becario',
    text: 'Al inicio del cierre aclara 1 carta por aclarar (la saca del mazo).',
    rarity: 'comun',
    price: 3,
    utility: { clearAclarar: 1 },
  },
  software: {
    name: 'Software de contabilidad',
    text: 'Ves las 3 siguientes cartas del mazo.',
    rarity: 'comun',
    price: 4,
    utility: { peek: 3 },
  },
  fiscalista: {
    name: 'Licenciado fiscalista',
    text: 'Ignora la regla del jefe en la primera mano.',
    rarity: 'rara',
    price: 6,
    utility: { ignoreBossFirstHand: true },
  },
  godin20: {
    name: 'Godín de 20 años',
    text: 'Gana ×0.25 mult por cada mes aprobado (empieza en ×1).',
    rarity: 'rara',
    price: 7,
    effect: { type: 'xMultPerCounter', per: 0.25 },
    grows: 'mesAprobado',
  },
  archivero: {
    name: 'Archivero',
    text: 'Gana +3 fichas por cada mano válida que juegues.',
    rarity: 'comun',
    price: 5,
    effect: { type: 'chipsPerCounter', per: 3 },
    grows: 'manoValida',
  },
  contadorGeneral: {
    name: 'Contador general',
    text: 'Gana +1 mult por cada póliza de ventas o ciclo completo que juegues.',
    rarity: 'comun',
    price: 5,
    effect: { type: 'multPerCounter', per: 1 },
    grows: 'polizaVentas',
  },
  ceroDiferencias: {
    name: 'Política de cero diferencias',
    text: '×2 mult. Se destruye si juegas una mano descuadrada.',
    rarity: 'rara',
    price: 6,
    effect: { type: 'xMult', x: 2 },
    destroyOn: 'descuadre',
  },
  cajaChica: {
    name: 'Caja chica',
    text: '+1 mult por cada $2 que tengas.',
    rarity: 'comun',
    price: 5,
    effect: { type: 'multPerMoney', per: 2 },
  },
  conciliacion: {
    name: 'Conciliación bancaria',
    text: '×3 mult si la mano tiene Bancos en cargo y en abono.',
    rarity: 'rara',
    price: 6,
    effect: { type: 'xMultBancosAmbos', x: 3 },
  },
};
