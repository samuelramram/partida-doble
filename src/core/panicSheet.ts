// Modo pánico (GDD §7.3): el estado real del juego visto como hoja de cálculo. Puro, sin DOM.
import { isPuente, type Card } from './cards';
import type { RunState } from './run';
import { ACCOUNTS } from '../data/accounts';
import { BOSSES } from '../data/bosses';
import { JOKERS } from '../data/jokers';
import { MESES, MESES_CORTO } from '../data/months';
import { MACHINES } from '../data/machines';
import { machineStatus, STATE_TEXT } from './plant/view';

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

const NA = '#N/D';

/** Título de la pestaña: `Conciliación_dic.xlsx`, con `(n)` adelante si hay pendientes. */
export function panicTitle(mes: number, pending = 0): string {
  const base = `Conciliación_${MESES_CORTO[mes - 1]}.xlsx`;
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
      c(MESES[m.mes - 1]),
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

function produccion(run: RunState): Sheet {
  const { orders, layout } = run.plant;
  const rows: SheetCell[][] = [header('Pedido', 'Cliente', 'Lotes', 'Embarcados', 'Faltan', 'Avance')];
  if (!orders.length) rows.push([c('Sin pedidos este mes')]);
  orders.forEach((o, i) => {
    const r = i + 2;
    rows.push([
      c(o.id),
      c(o.client),
      c(o.lotes),
      c(o.shipped),
      c(o.lotes - o.shipped, { f: `=C${r}-D${r}` }),
      c(`${Math.floor((o.shipped / o.lotes) * 100)} %`, { f: `=D${r}/C${r}` }),
    ]);
  });
  if (orders.length) {
    const last = orders.length + 1;
    const sum = (k: 'lotes' | 'shipped') => orders.reduce((a, o) => a + o[k], 0);
    rows.push([
      c('Total', { bold: true }),
      c(''),
      c(sum('lotes'), { f: `=SUMA(C2:C${last})`, bold: true }),
      c(sum('shipped'), { f: `=SUMA(D2:D${last})`, bold: true }),
      c(sum('lotes') - sum('shipped'), { f: `=SUMA(E2:E${last})`, bold: true }),
    ]);
  }
  rows.push([]);
  rows.push(header('Máquina', 'Estado', 'Operador', 'Entrada', 'Salida'));
  const machines = [...layout.machines].sort((a, b) => a.x - b.x || a.y - b.y);
  for (const m of machines) {
    const st = machineStatus(run.plant, m.uid);
    const def = MACHINES[m.kind];
    rows.push([c(def.name), c(STATE_TEXT[st.state]), c(def.needsOperator ? (st.operator ?? 'Vacante') : ''), c(st.in), c(st.out)]);
  }
  return { name: 'Producción', rows };
}

export function panicSheets(run: RunState): Sheet[] {
  return [conciliacion(run), produccion(run), resumen(run), personal(run)];
}
