// Pantalla de cobro al aprobar el mes (estilo Balatro): el desglose de la utilidad, línea por línea.
import type { ClosingState } from '../core/closing';
import { monthPayout } from '../core/monthEnd';
import type { RunState } from '../core/run';
import { BALANCE } from '../data/balance';
import { MESES } from './chrome';
import { esc, money } from './html';

/** "3 × $1" cuando la línea paga por unidad; vacío si es un monto fijo o con tope. */
function detalle(qty: number | undefined, unit: number, amount: number): string {
  if (!qty) return '';
  if (qty * unit !== amount) return `${qty} × ${money(unit)}, tope ${money(amount)}`;
  return `${qty} × ${money(unit)}`;
}

export function cobroSection(run: RunState, closing: ClosingState): string {
  const { lines, total } = monthPayout({
    score: closing.score,
    target: closing.target,
    handsLeft: closing.handsLeft,
    discardsLeft: closing.discardsLeft,
    money: run.wallet.money,
  });
  const unit: Record<string, number> = {
    manos: BALANCE.utilidadPerHandLeft,
    descartes: BALANCE.utilidadPerDiscardLeft,
    excedente: BALANCE.utilidadPerExcessStep,
    intereses: 1,
  };
  const abono = Math.min(run.debt, total);
  const rows = lines
    .map(
      (l, i) => `<li style="--i:${i}">
        <span class="concepto">${esc(l.label)}</span>
        <span class="detalle">${esc(detalle(l.qty, unit[l.key] ?? 0, l.amount))}</span>
        <span class="importe">+${money(l.amount)}</span></li>`,
    )
    .join('');
  const n = lines.length;
  return `
    <section class="cobro" aria-label="Cobro del mes">
      <div class="cobro-hoja">
        <div class="sello aprobado nuevo">APROBADO</div>
        <h2>Cobro de ${MESES[run.mes - 1]}</h2>
        <p class="nota">Cuadraste ${closing.score} de ${closing.target}.</p>
        <ul class="cobro-lineas">${rows}</ul>
        ${
          abono > 0
            ? `<div class="cobro-deuda" style="--i:${n}"><span>Abono a la deuda</span><span class="importe">−${money(abono)}</span></div>`
            : ''
        }
        <div class="cobro-total" style="--i:${n + 1}"><span>Total a tu cartera</span><span class="importe">${money(total - abono)}</span></div>
        <button type="button" class="btn primario" data-action="end-month">Cobrar ${money(total - abono)}</button>
      </div>
    </section>`;
}
