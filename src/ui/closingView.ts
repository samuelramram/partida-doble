// Pantalla del cierre (GDD §7.2.2): comodines, meta, la póliza con cuadre en vivo y la mano.
import { isPuente, type Card } from '../core/cards';
import { handFolioColors } from '../core/folios';
import { peekCards, previewHand, type ClosingState, type HandPreview } from '../core/closing';
import type { RunState } from '../core/run';
import { ACCOUNTS } from '../data/accounts';
import { BALANCE } from '../data/balance';
import { BOSSES } from '../data/bosses';
import { POLIZA_BY_ID, type PolizaId } from '../data/polizas';
import { closers } from '../core/assist';
import { polizaShape, polizaStats } from '../core/scoring';
import { cardView } from './cardView';
import { cobroSection } from './cobroView';
import { esc } from './html';
import { jokersRow, topbar } from './chrome';

/** Selección actual de cartas (estado de UI, no se guarda). */
export const selection = new Set<string>();

export function pruneSelection(closing: ClosingState | null): void {
  const inHand = new Set(closing?.hand.map((c) => c.id) ?? []);
  for (const id of [...selection]) if (!inHand.has(id)) selection.delete(id);
}

function ledgerRows(cards: Card[], preview: HandPreview, side: 'C' | 'A'): string {
  const puente = preview.eval.ok ? preview.eval.puente : undefined;
  const rows = cards
    .filter((c) => c.side === side)
    .map((c) => `<li><span>${esc(ACCOUNTS[c.account].name)}</span><span class="monto">${c.amount}</span></li>`);
  const puenteCard = cards.find(isPuente);
  if (puenteCard && puente && puente.side === side) {
    rows.push(`<li><span>${esc(ACCOUNTS.cuentaPuente.name)}</span><span class="monto">${puente.amount}</span></li>`);
  }
  return rows.join('');
}

function sideSum(cards: Card[], preview: HandPreview, side: 'C' | 'A'): number {
  const base = cards.filter((c) => c.side === side).reduce((a, c) => a + c.amount, 0);
  const p = preview.eval.ok ? preview.eval.puente : undefined;
  return base + (p && p.side === side ? p.amount : 0);
}

/** "Póliza de ventas ×3 · +15 fichas" con los niveles de Capacitación. */
function tipoLine(id: PolizaId, closing: ClosingState, enCamino: boolean): string {
  const st = polizaStats(id, closing.polizaLevels);
  const lvl = (closing.polizaLevels[id] ?? 0) + 1;
  return `<div class="tipo">${enCamino ? '<span class="camino">Vas armando</span> ' : ''}${esc(POLIZA_BY_ID[id].name)}
    <span class="mult">×${st.mult}</span> <span class="fichas">+${st.chips} fichas${lvl > 1 ? `, nivel ${lvl}` : ''}</span></div>`;
}

function dictamen(run: RunState, closing: ClosingState, preview: HandPreview, count: number): string {
  if (closing.status !== 'jugando') {
    const ok = closing.status === 'aprobado';
    return `
      <div class="sello ${ok ? 'aprobado' : 'descuadra'} nuevo">${ok ? 'APROBADO' : 'NO SE LLEGÓ'}</div>
      <div class="nota">${
        ok
          ? `Cuadraste ${closing.score} de ${closing.target}.`
          : `Te quedaste en ${closing.score} de ${closing.target}. Toca multa.`
      }</div>
      <button type="button" class="btn primario" data-action="end-month">Cerrar el mes</button>`;
  }
  if (count === 0) {
    const last = closing.history[closing.history.length - 1];
    const lastLine = last
      ? `<div class="nota">Última póliza: ${
          last.score.poliza ? `${esc(POLIZA_BY_ID[last.score.poliza].name)}, ${last.score.points} puntos` : 'no puntuó'
        }.</div>`
      : '';
    return `<div class="sello espera">Sin movimientos</div>
      <div class="nota">Selecciona de ${BALANCE.playMin} a ${BALANCE.playMax} cartas. La póliza vale si cargos = abonos.</div>
      ${lastLine}`;
  }
  const ev = preview.eval;
  const sel = closing.hand.filter((c) => selection.has(c.id));
  const shape = polizaShape(sel);
  if (!ev.ok && ev.error === 'dosPuentes') {
    return `<div class="sello espera">Incompleta</div><div class="nota">Solo una cuenta puente por póliza.</div>`;
  }
  if (!ev.ok || !ev.balanced) {
    const c = sel.filter((k) => k.side === 'C').reduce((a, k) => a + k.amount, 0);
    const a = sel.filter((k) => k.side === 'A').reduce((acc, k) => acc + k.amount, 0);
    const falta = Math.abs(c - a);
    const lado = c > a ? 'abono' : 'cargo';
    const conPuente = sel.some(isPuente);
    const sello = !ev.ok
      ? `<div class="sello espera">${count < BALANCE.playMin ? 'Incompleta' : 'Sobran cartas'}</div>`
      : `<div class="sello descuadra nuevo">DESCUADRA ${falta}</div>`;
    const hints = closing.hideAmounts ? [] : closers(closing.hand, sel.map((k) => k.id), closing.puenteCap);
    const faltaLine =
      falta === 0
        ? 'Cargos y abonos ya están iguales.'
        : `Falta <b>${falta}</b> de ${lado} para cuadrar${conPuente ? ` (la cuenta puente absorbe hasta ${closing.puenteCap})` : ''}.${
            hints.length ? ' Las cartas marcadas con <b>cuadra</b> la cierran.' : ''
          }`;
    const cuenta = !ev.ok ? `Van ${count}; se juegan de ${BALANCE.playMin} a ${BALANCE.playMax}.` : 'Si la juegas así vale 0 y entra una Diferencia por aclarar a tu mazo.';
    return `${sello}
      ${shape ? tipoLine(shape, closing, true) : ''}
      <div class="falta">${faltaLine}</div>
      <div class="nota">${esc(cuenta)}</div>`;
  }
  const s = preview.score;
  const notes: string[] = [];
  if (ev.puente && ev.puente.amount > 0) {
    notes.push(`La cuenta puente absorbe ${ev.puente.amount}: deja una Partida por aclarar.`);
  }
  const aviso = preview.annulled
    ? `<div class="aviso">${esc(preview.annulled)}. La póliza vale 0.</div>`
    : preview.halved
      ? `<div class="aviso">${esc(preview.halved)}.</div>`
      : '';
  const formula = preview.annulled
    ? ''
    : `<div class="formula">(${s.sumCargos} + ${s.chips}) × ${Number(s.mult.toFixed(2))}${preview.halved ? ' ÷ 2' : ''} = <b>${s.points}</b></div>`;
  void run;
  return `
    <div class="sello cuadra nuevo">CUADRA</div>
    ${s.poliza ? tipoLine(s.poliza, closing, false) : ''}
    ${formula}
    ${aviso}
    ${notes.map((n) => `<div class="nota">${esc(n)}</div>`).join('')}`;
}

export function closingView(run: RunState): string {
  const closing = run.closing!;
  const ids = closing.hand.filter((c) => selection.has(c.id)).map((c) => c.id);
  const selected = closing.hand.filter((c) => selection.has(c.id));
  const preview = previewHand(closing, ids);
  const cuadran = new Set(
    !closing.hideAmounts && !(preview.eval.ok && preview.eval.balanced) ? closers(closing.hand, ids, closing.puenteCap) : [],
  );
  const triggered = new Set(preview.eval.ok && preview.eval.balanced ? preview.score.triggered : []);
  const pct = Math.min(100, Math.round((100 * closing.score) / closing.target));
  const playing = closing.status === 'jugando';
  const canPlay = playing && preview.eval.ok;
  const canDiscard = playing && closing.discardsLeft > 0 && ids.length >= 1 && ids.length <= BALANCE.discardMax;
  const peek = peekCards(closing);
  const folios = closing.folios ?? {};
  const handColors = handFolioColors(closing.hand, folios);
  const folioFor = (tx?: string) => (tx && folios[tx] ? { ...folios[tx], color: handColors[tx] } : undefined);
  const boss = closing.boss ? BOSSES[closing.boss] : null;

  return `
    ${topbar(run)}
    <section class="fila-sup">
      ${jokersRow(closing.jokers, triggered)}
      <div class="meta" aria-label="Meta del mes">
        <div class="numeros">
          <span class="puntos">${closing.score}</span>
          <span class="objetivo">de ${closing.target}</span>
        </div>
        <div class="barra ${closing.score >= closing.target ? 'lograda' : ''}"><span style="width:${pct}%"></span></div>
        ${boss ? `<div class="nota" title="${esc(boss.text)}">${esc(boss.text)}</div>` : ''}
      </div>
    </section>
${
  closing.status === 'aprobado'
    ? cobroSection(run, closing)
    : `
    <section class="poliza" aria-label="Póliza en captura">
      <div class="col debe">
        <div class="col-titulo"><span>Cargos</span><span>Debe</span></div>
        <ul>${ledgerRows(selected, preview, 'C') || '<li class="vacia">—</li>'}</ul>
        <div class="suma"><span>Suma</span><span class="monto">${sideSum(selected, preview, 'C')}</span></div>
      </div>
      <div class="col haber">
        <div class="col-titulo"><span>Abonos</span><span>Haber</span></div>
        <ul>${ledgerRows(selected, preview, 'A') || '<li class="vacia">—</li>'}</ul>
        <div class="suma"><span>Suma</span><span class="monto">${sideSum(selected, preview, 'A')}</span></div>
      </div>
      <div class="dictamen" aria-live="polite">${dictamen(run, closing, preview, ids.length)}</div>
    </section>

    <section class="mano" aria-label="Tu mano">
      ${closing.hand
        .map((c, i) =>
          cardView(c, {
            selected: selection.has(c.id),
            hidden: closing.hideAmounts && !selection.has(c.id),
            key: i + 1,
            folio: folioFor(c.txId),
            closes: cuadran.has(c.id),
          }),
        )
        .join('')}
    </section>

    <section class="acciones">
      <button type="button" class="btn primario" data-action="play" ${canPlay ? '' : 'disabled'}>Jugar póliza</button>
      <button type="button" class="btn" data-action="discard" ${canDiscard ? '' : 'disabled'}>Descartar</button>
      <div class="contadores">
        <span>Manos <b>${closing.handsLeft}</b></span>
        <span>Descartes <b>${closing.discardsLeft}</b></span>
        <span>Mazo <b>${closing.drawPile.length}</b></span>
      </div>
      ${
        peek.length
          ? `<div class="peek">Siguen:${peek
              .map((c) => `<span>${esc(ACCOUNTS[c.account].name)} ${c.side ?? ''} ${isPuente(c) ? '±' : c.amount}</span>`)
              .join('')}</div>`
          : ''
      }
      <div class="spacer"></div>
      <button type="button" class="btn chico" data-action="plant-peek" title="Ver la planta (no corre durante el cierre)">Ver planta</button>
      <div class="ayuda">Teclas: 1 a 8 seleccionan, Enter juega, D descarta, Esc limpia, ? ayuda</div>
      <button type="button" class="btn chico ayuda-btn" data-action="help-polizas" title="Tipos de póliza" aria-label="Tipos de póliza">?</button>
    </section>`
}`;
}
