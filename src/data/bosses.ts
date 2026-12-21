// Jefes trimestrales (GDD §5.6). En Fase 1 el calendario es fijo.
import { BALANCE } from './balance';
import type { TxKind } from './transactions';

/** "+30 %" a partir de BALANCE.bossTargetMult. */
const pct = (b: 'sat' | 'imss' | 'auditor'): string => `+${Math.round((BALANCE.bossTargetMult[b] - 1) * 100)} %`;

export const BOSS_IDS = ['sat', 'imss', 'auditor', 'dueno'] as const;
export type BossId = (typeof BOSS_IDS)[number];

/** Regla que puede anular una mano. */
export type BossRule = 'ivaConContraparte' | 'requiereSueldos' | 'auditor';

export interface BossDef {
  name: string;
  text: string;
  rule?: BossRule;
  /** Qué pasa si una mano rompe la regla: se anula (default) o vale la mitad. */
  ruleEffect?: 'anula' | 'mitad';
  /** Transacciones extra que trae el mes del jefe. */
  extraTx?: Partial<Record<TxKind, number>>;
  /** Los montos de las cartas se ven hasta seleccionarlas (lo aplica la UI). */
  hideAmounts?: boolean;
  /** Mínimo de cuentas distintas por mano (Auditor). */
  minAccounts?: number;
}

export const BOSSES: Record<BossId, BossDef> = {
  sat: {
    name: 'SAT – Vigilancia profunda',
    text: `Meta ${pct('sat')}. Cada IVA necesita otra carta de su mismo folio en la mano; si no, la mano se anula.`,
    rule: 'ivaConContraparte',
  },
  imss: {
    name: 'IMSS – Revisión de SBC',
    text: `Meta ${pct('imss')}. Las manos sin Sueldos valen la mitad. Este mes hay 3 nóminas extra.`,
    rule: 'requiereSueldos',
    ruleEffect: 'mitad',
    extraTx: { nomina: 3 },
  },
  auditor: {
    name: 'Auditor externo',
    text: `Meta ${pct('auditor')}. Solo valen manos con 3 o más cuentas distintas. Cuentas puente prohibidas.`,
    rule: 'auditor',
    minAccounts: 3,
  },
  dueno: {
    name: 'El Dueño',
    text: `Meta ×${BALANCE.bossTargetMult.dueno} y los montos de las cartas no se ven hasta que las seleccionas.`,
    hideAmounts: true,
  },
};

const CALENDAR: Partial<Record<number, BossId>> = { 3: 'sat', 6: 'imss', 9: 'auditor', 12: 'dueno' };

export function bossForMonth(mes: number): BossId | null {
  return CALENDAR[mes] ?? null;
}
