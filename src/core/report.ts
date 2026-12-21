// Estados financieros del ejercicio (GDD §6.4): dictamen del auditor y récord.
import type { EjercicioRecord } from './run';

export type Dictamen = 'limpio' | 'salvedades' | 'negativa';

export function dictamenOf(r: EjercicioRecord): Dictamen {
  if (r.endedBy === 'clausura') return 'negativa';
  return r.mesesAprobados === 12 ? 'limpio' : 'salvedades';
}

/** Orden de "mejor ejercicio": terminarlo, luego meses aprobados, luego puntos. */
function rank(r: EjercicioRecord): [number, number, number] {
  return [r.endedBy === 'completo' ? 1 : 0, r.mesesAprobados, r.puntosTotales];
}

function better(a: EjercicioRecord, b: EjercicioRecord): boolean {
  const [x, y] = [rank(a), rank(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

export interface EjercicioReport {
  current: EjercicioRecord;
  dictamen: Dictamen;
  best: EjercicioRecord;
  isRecord: boolean;
}

export function ejercicioReport(history: readonly EjercicioRecord[]): EjercicioReport {
  if (history.length === 0) throw new Error('No hay ejercicios cerrados');
  const current = history[history.length - 1];
  const previous = history.slice(0, -1);
  const prevBest = previous.reduce<EjercicioRecord | null>((b, r) => (!b || better(r, b) ? r : b), null);
  const isRecord = !prevBest || better(current, prevBest);
  return { current, dictamen: dictamenOf(current), best: isRecord ? current : prevBest!, isRecord };
}
