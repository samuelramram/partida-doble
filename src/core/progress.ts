// Avance de la planta para la pestaña del navegador y el resumen de "Mientras no estabas…". Puro, sin DOM.
import { PLANT } from '../data/balance';
import { MESES } from '../data/months';
import type { AdvanceReport, Plant } from './plant/plant';
import type { RunState } from './run';

export const GAME_TITLE = 'Partida Doble';

export interface PlantProgress {
  done: number;
  total: number;
  /** Porcentaje entero, redondeado hacia abajo (100 solo cuando ya se embarcó todo). */
  pct: number;
}

export function plantProgress(plant: Plant): PlantProgress {
  const total = plant.orders.reduce((a, o) => a + o.lotes, 0);
  const done = plant.orders.reduce((a, o) => a + o.shipped, 0);
  return { done, total, pct: total ? Math.floor((done / total) * 100) : 0 };
}

/** Cosas que esperan al jugador (por ahora, el cierre listo). */
export function pendingCount(run: RunState): number {
  return run.phase === 'cierre' ? 1 : 0;
}

/** Título normal de la pestaña: `63 % · Partida Doble` en planta, `🔴 1 · Partida Doble` con pendientes. */
export function tabTitle(run: RunState): string {
  const pending = pendingCount(run);
  if (pending > 0) return `🔴 ${pending} · ${GAME_TITLE}`;
  if (run.phase === 'planta') return `${plantProgress(run.plant).pct} % · ${GAME_TITLE}`;
  return GAME_TITLE;
}

export function formatDuration(seconds: number): string {
  const min = Math.floor(seconds / 60);
  if (min < 1) return 'menos de 1 min';
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function mergeReports(a: AdvanceReport, b: AdvanceReport): AdvanceReport {
  return {
    ticks: a.ticks + b.ticks,
    lotes: a.lotes + b.lotes,
    compras: a.compras + b.compras,
    mermas: a.mermas + b.mermas,
    completed: [...a.completed, ...b.completed],
  };
}

export interface AwaySummary {
  title: string;
  lines: string[];
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** Lo que pasó en la planta mientras no veías; null si fue un ratito. */
export function awaySummary(report: AdvanceReport, before: RunState, after: RunState): AwaySummary | null {
  if (report.ticks < PLANT.awaySummaryMinTicks) return null;
  const lines: string[] = [];
  if (report.ticks >= PLANT.offlineCapTicks) {
    lines.push(`Solo cuentan ${PLANT.offlineCapTicks / 3600} h fuera; lo demás la planta estuvo parada.`);
  }
  if (report.lotes > 0) {
    lines.push(
      `Se embarcaron ${report.lotes} ${plural(report.lotes, 'lote', 'lotes')} (${(report.lotes * 1000).toLocaleString('en-US')} cajas).`,
    );
  } else if (after.phase === 'planta') {
    lines.push('La planta no embarcó nada: revisa operadores y bandas.');
  }
  for (const o of report.completed) lines.push(`Pedido de ${o.client} completo.`);
  if (report.mermas > 0) lines.push(`Se ${plural(report.mermas, 'mermó 1 lote', `mermaron ${report.mermas} lotes`)}.`);
  if (report.compras > 0) {
    lines.push(`El almacén compró cartón ${report.compras} ${plural(report.compras, 'vez', 'veces')}.`);
  }
  if (before.phase === 'planta' && after.phase === 'cierre') {
    lines.push(`Ya se embarcó todo: te espera el cierre de ${MESES[after.mes - 1]}.`);
  }
  return { title: `Mientras no estabas (${formatDuration(report.ticks)})…`, lines };
}
