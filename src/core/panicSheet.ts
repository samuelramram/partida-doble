// Modo pánico (GDD §7.3): el estado real del juego visto como hoja de cálculo. Puro, sin DOM.
import { isPuente, type Card } from './cards';
import type { RunState } from './run';
import { ACCOUNTS } from '../data/accounts';
import { BOSSES } from '../data/bosses';
import { JOKERS } from '../data/jokers';

export interface SheetCell {
  v: string | number;
  /** Fórmula que se ve en la barra de fórmulas. */
  f?: string;
  bold?: boolean;
}

export interface Sheet {
  name: string;
  rows: SheetCell[][];
}

const MES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MES_LARGO = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];
const NA = '#N/D';

/** Título de la pestaña: `Conciliación_dic.xlsx`, con `(n)` adelante si hay pendientes. */
export function panicTitle(mes: number, pending = 0): string {
  const base = `Conciliación_${MES_CORTO[mes - 1]}.xlsx`;
  return pending > 0 ? `(${pending}) ${base}` : base;
}

const c = (v: string | number, extra: Omit<SheetCell, 'v'> = {}): SheetCell => ({ v, ...extra });
const header = (...labels: string[]) => labels.map((l) => c(l, { bold: true }));

function reference(card: Card): string {
  if (isPuente(card)) return 'Por aplicar';
  if (card.origin === 'aclarar') return 'Por aclarar';
  return card.txId ?? 'Saldo inicial';
}

function conciliacion(run: RunState): Sheet {
  const closing = run.closing;
  const cards = closing ? closing.hand : [...run.wallet.carry, ...run.wallet.baseDeck];
  const hide = closing?.hideAmounts ?? false;
  const rows: SheetCell[][] = [header('Cuenta', 'Cargo', 'Abono', 'Referencia')];
  for (const card of cards) {
    const amt = (side: 'C' | 'A') => (card.side !== side ? c('') : c(hide ? NA : card.amount));
    rows.push([c(ACCOUNTS[card.account].name), amt('C'), amt('A'), c(reference(card))]);
  }
  const last = cards.length + 1;
  const sum = (side: 'C' | 'A') => cards.filter((k) => k.side === side).reduce((a, k) => a + k.amount, 0);
  const t = last + 2; // renglón de Totales (después de uno en blanco)
  rows.push([]);
  rows.push([
    c('Totales', { bold: true }),
    c(hide ? NA : sum('C'), { f: `=SUMA(B2:B${last})`, bold: true }),
    c(hide ? NA : sum('A'), { f: `=SUMA(C2:C${last})`, bold: true }),
  ]);
  rows.push([c('Diferencia'), c(hide ? NA : sum('C') - sum('A'), { f: `=B${t}-C${t}` })]);
  if (closing) {
    rows.push([]);
    rows.push([c('Meta'), c(closing.target)]);
    rows.push([c('Avance'), c(closing.score)]);
    rows.push([c('Manos'), c(closing.handsLeft), c('Descartes'), c(closing.discardsLeft)]);
  }
  return { name: 'Conciliación', rows };
}

function resumen(run: RunState): Sheet {
  const rows: SheetCell[][] = [header('Mes', 'Meta', 'Real', 'Variación', 'Estatus', 'Observaciones')];
  run.monthLog.forEach((m, i) => {
    const r = i + 2;
    rows.push([
      c(MES_LARGO[m.mes - 1]),
      c(m.target),
      c(m.score),
      c(m.score - m.target, { f: `=C${r}-B${r}` }),
      c(m.approved ? 'Aprobado' : 'Multa'),
      c(m.boss ? BOSSES[m.boss].name : ''),
    ]);
  });
  rows.push([]);
  rows.push([c('Utilidad', { bold: true }), c(run.wallet.money)]);
  rows.push([c('Deuda', { bold: true }), c(run.debt)]);
  return { name: 'Resumen', rows };
}

function personal(run: RunState): Sheet {
  const rows: SheetCell[][] = [header('Nombre', 'Función', 'Indicador')];
  for (const j of run.wallet.jokers) {
    const def = JOKERS[j.id];
    rows.push([c(def.name), c(def.text), c(def.grows ? j.counter : '')]);
  }
  return { name: 'Personal', rows };
}

export function panicSheets(run: RunState): Sheet[] {
  return [conciliacion(run), resumen(run), personal(run)];
}
