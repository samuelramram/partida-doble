// Modo pánico (GDD §7.3): F9 o Esc dos veces cambia al instante a una hoja de cálculo con datos reales.
import { panicSheets, panicTitle, type Sheet, type SheetCell } from '../../core/panicSheet';
import { esc } from '../html';
import { pendingCount, tabTitle } from '../../core/progress';
import type { RunState } from '../../core/run';
import { getRun } from '../store';
import './panic.css';

const COLS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const MIN_ROWS = 40;
const DOUBLE_ESC_MS = 450;

const ICON_GAME =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='3' fill='%23e6ede3'/%3E%3Cpath d='M6 9h20M16 9v17' stroke='%231e2a33' stroke-width='3'/%3E%3Ctext x='10' y='22' font-size='9' font-family='Arial' font-weight='700' fill='%231f4e8c' text-anchor='middle'%3EC%3C/text%3E%3Ctext x='22' y='22' font-size='9' font-family='Arial' font-weight='700' fill='%23b3261e' text-anchor='middle'%3EA%3C/text%3E%3C/svg%3E";
const ICON_SHEET =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='3' fill='%231d6b40'/%3E%3Cpath d='M6 8h20v17H6zM6 14h20M6 20h20M14 8v17' fill='none' stroke='%23fff' stroke-width='2'/%3E%3C/svg%3E";

let on = false;
let sheets: Sheet[] = [];
let tab = 0;
let sel = { r: 0, c: 0 };
let lastEsc = 0;
let root: HTMLDivElement | null = null;
const leaveListeners: Array<() => void> = [];

export function isPanic(): boolean {
  return on;
}

function setFavicon(href: string): void {
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  link.href = href;
}

export function initFavicon(): void {
  setFavicon(ICON_GAME);
}

const cellAt = (r: number, c: number): SheetCell | undefined => sheets[tab]?.rows[r]?.[c];
const addr = (r: number, c: number) => `${COLS[c]}${r + 1}`;

function colWidths(sheet: Sheet): number[] {
  return COLS.map((_, c) => {
    const longest = Math.max(0, ...sheet.rows.map((row) => String(row[c]?.v ?? '').length));
    return Math.min(380, Math.max(72, longest * 7 + 18));
  });
}

function gridHtml(): string {
  const sheet = sheets[tab];
  const widths = colWidths(sheet);
  const nRows = Math.max(MIN_ROWS, sheet.rows.length + 5);
  const head = `<tr><th class="esquina"></th>${COLS.map(
    (l, c) => `<th class="${c === sel.c ? 'act' : ''}" style="width:${widths[c]}px">${l}</th>`,
  ).join('')}</tr>`;
  let body = '';
  for (let r = 0; r < nRows; r++) {
    let tds = '';
    for (let c = 0; c < COLS.length; c++) {
      const cell = cellAt(r, c);
      const cls = [
        typeof cell?.v === 'number' ? 'n' : '',
        cell?.bold ? 'b' : '',
        typeof cell?.v === 'number' && cell.v < 0 ? 'neg' : '',
        r === sel.r && c === sel.c ? 'sel' : '',
      ]
        .filter(Boolean)
        .join(' ');
      tds += `<td data-r="${r}" data-c="${c}"${cls ? ` class="${cls}"` : ''}>${esc(String(cell?.v ?? ''))}</td>`;
    }
    body += `<tr><th class="${r === sel.r ? 'act' : ''}">${r + 1}</th>${tds}</tr>`;
  }
  return `<table class="xl-grid">${head}${body}</table>`;
}

function statusText(): string {
  const cell = cellAt(sel.r, sel.c);
  return typeof cell?.v === 'number' ? `Suma: ${cell.v.toLocaleString('es-MX')}` : '';
}

function render(): void {
  if (!root) return;
  const cell = cellAt(sel.r, sel.c);
  root.innerHTML = `
    <div class="xl-menu">${['Archivo', 'Inicio', 'Insertar', 'Diseño de página', 'Fórmulas', 'Datos', 'Revisar', 'Vista']
      .map((m, i) => `<span class="${i === 1 ? 'act' : ''}">${m}</span>`)
      .join('')}</div>
    <div class="xl-tools">
      <span class="caja">Calibri</span><span class="caja chica">11</span>
      <b>N</b><i>K</i><u>S</u><span class="sep"></span>
      <span>$</span><span>%</span><span>000</span><span class="sep"></span>
      <span>Σ Autosuma</span><span>Ordenar y filtrar</span>
    </div>
    <div class="xl-formula">
      <span class="nombre">${addr(sel.r, sel.c)}</span>
      <span class="fx">fx</span>
      <span class="contenido">${esc(String(cell?.f ?? cell?.v ?? ''))}</span>
    </div>
    <div class="xl-hoja">${gridHtml()}</div>
    <div class="xl-tabs">
      ${sheets.map((s, i) => `<button type="button" data-tab="${i}" class="${i === tab ? 'act' : ''}">${esc(s.name)}</button>`).join('')}
      <span class="mas">+</span>
    </div>
    <div class="xl-status"><span>Listo</span><span>${statusText()}</span></div>`;
}

function enter(): void {
  const run = getRun();
  sheets = panicSheets(run);
  tab = Math.min(tab, sheets.length - 1);
  if (!root) {
    root = document.createElement('div');
    root.id = 'panico';
    root.addEventListener('click', onClick);
    document.body.appendChild(root);
  }
  render();
  root.hidden = false;
  document.body.classList.add('en-panico');
  document.title = panicTitle(run.mes, pendingCount(run));
  setFavicon(ICON_SHEET);
  on = true;
}

function leave(): void {
  if (root) root.hidden = true;
  document.body.classList.remove('en-panico');
  document.title = tabTitle(getRun());
  setFavicon(ICON_GAME);
  on = false;
  for (const fn of leaveListeners) fn();
}

/** Para avisos que no deben salir con el jefe viendo: se disparan al salir del pánico. */
export function onPanicLeave(fn: () => void): void {
  leaveListeners.push(fn);
}

/** Título de la pestaña y, si está el pánico puesto, la hoja con datos frescos (la planta sigue corriendo). */
export function refreshTitleAndPanic(run: RunState): void {
  if (!on) {
    document.title = tabTitle(run);
    return;
  }
  document.title = panicTitle(run.mes, pendingCount(run));
  sheets = panicSheets(run);
  tab = Math.min(tab, sheets.length - 1);
  const hoja = root?.querySelector<HTMLElement>('.xl-hoja');
  const [top, left] = [hoja?.scrollTop ?? 0, hoja?.scrollLeft ?? 0];
  render();
  const nueva = root?.querySelector<HTMLElement>('.xl-hoja');
  if (nueva) {
    nueva.scrollTop = top;
    nueva.scrollLeft = left;
  }
}

export function togglePanic(): void {
  if (on) leave();
  else enter();
}

function onClick(e: MouseEvent): void {
  const t = e.target as HTMLElement;
  const tabBtn = t.closest<HTMLElement>('[data-tab]');
  if (tabBtn) {
    tab = Number(tabBtn.dataset.tab);
    sel = { r: 0, c: 0 };
    return render();
  }
  const td = t.closest<HTMLElement>('td[data-r]');
  if (td) {
    sel = { r: Number(td.dataset.r), c: Number(td.dataset.c) };
    render();
  }
}

const MOVES: Record<string, [number, number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
  Enter: [1, 0],
  Tab: [0, 1],
};

/** Escucha en fase de captura: decide el pánico antes que cualquier otra tecla del juego. */
export function installPanicKeys(): void {
  document.addEventListener(
    'keydown',
    (e) => {
      let toggle = false;
      if (e.key === 'F9') toggle = true;
      else if (e.key === 'Escape') {
        const now = performance.now();
        toggle = now - lastEsc < DOUBLE_ESC_MS;
        lastEsc = toggle ? 0 : now;
      }
      if (toggle) {
        e.preventDefault();
        e.stopImmediatePropagation();
        togglePanic();
        return;
      }
      if (!on) return;
      // En pánico ninguna tecla llega al juego; las flechas mueven la celda como en una hoja de verdad.
      e.stopImmediatePropagation();
      const mv = MOVES[e.key];
      if (mv) {
        e.preventDefault();
        sel = { r: Math.max(0, sel.r + mv[0]), c: Math.min(COLS.length - 1, Math.max(0, sel.c + mv[1])) };
        render();
        root?.querySelector('td.sel')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    },
    true,
  );
}
