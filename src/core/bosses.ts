// Reglas de los jefes trimestrales (GDD §5.6, §11.3).
import { BALANCE } from '../data/balance';
import { BOSSES, type BossId } from '../data/bosses';
import { isPuente, type Card } from './cards';

const IVA = new Set(['ivaAcreditable', 'ivaTrasladado']);

/** Motivo por el que la mano rompe la regla del jefe, o null si pasa. El efecto lo define el jefe. */
export function checkBossRule(boss: BossId | null, cards: readonly Card[]): string | null {
  if (!boss) return null;
  const def = BOSSES[boss];
  switch (def.rule) {
    case 'ivaConContraparte': {
      const huerfana = cards.some(
        (c) => IVA.has(c.account) && !cards.some((o) => o !== c && o.txId && o.txId === c.txId),
      );
      return huerfana ? 'El SAT encontró un IVA sin otra carta de su folio' : null;
    }
    case 'requiereSueldos':
      return cards.some((c) => c.account === 'sueldos') ? null : 'El IMSS pide Sueldos: la mano vale la mitad';
    case 'auditor':
      if (cards.some(isPuente)) return 'El auditor no acepta cuentas puente';
      return new Set(cards.map((c) => c.account)).size >= (def.minAccounts ?? 3)
        ? null
        : 'El auditor pide 3 o más cuentas distintas';
    default:
      return null;
  }
}

export function bossTarget(baseTarget: number, boss: BossId | null): number {
  return boss ? Math.round(baseTarget * BALANCE.bossTargetMult[boss]) : baseTarget;
}
