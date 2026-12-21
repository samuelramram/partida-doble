// Efectos de las reformas fiscales del ejercicio (GDD §6.4).
import { BALANCE } from '../data/balance';
import { bossForMonth, type BossId } from '../data/bosses';
import type { PolizaId } from '../data/polizas';
import { REFORMS, REFORM_IDS, type ReformId } from '../data/reforms';
import type { Rng } from './rng';

/** Bonos de puntaje que no vienen de comodines (reformas). */
export interface ScoreBonuses {
  ivaChips?: number;
  polizaChips?: Partial<Record<PolizaId, number>>;
}

export function rollReforms(rng: Rng): ReformId[] {
  const [min, max] = BALANCE.reformsPerEjercicio;
  return rng.shuffle(REFORM_IDS).slice(0, rng.int(min, max));
}

export function reformIvaRate(reforms: readonly ReformId[]): number {
  return reforms.reduce<number>((rate, id) => REFORMS[id].ivaRate ?? rate, BALANCE.ivaRate);
}

export function reformBonuses(reforms: readonly ReformId[]): ScoreBonuses {
  const out: ScoreBonuses = { ivaChips: 0, polizaChips: {} };
  for (const id of reforms) {
    const r = REFORMS[id];
    out.ivaChips! += r.ivaChips ?? 0;
    for (const [p, n] of Object.entries(r.polizaChips ?? {})) {
      const k = p as PolizaId;
      out.polizaChips![k] = (out.polizaChips![k] ?? 0) + (n ?? 0);
    }
  }
  return out;
}

export function bossForRun(mes: number, reforms: readonly ReformId[]): BossId | null {
  if (reforms.some((id) => REFORMS[id].noBossMonths?.includes(mes))) return null;
  return bossForMonth(mes);
}
