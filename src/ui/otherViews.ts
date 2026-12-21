// Pantallas provisionales fuera del cierre (la tienda completa y los estados financieros llegan en el bloque 15).
import type { RunState } from '../core/run';
import { anio, jokersRow, MESES, topbar } from './chrome';
import { money } from './html';

function lastMonthLine(run: RunState): string {
  const m = run.lastMonth;
  if (!m) return '';
  return m.approved
    ? `<p>Cierre de ${MESES[m.mes - 1]} aprobado: ${m.score} de ${m.target}. Utilidad ${money(m.utilidad)}.</p>`
    : `<p>Cierre de ${MESES[m.mes - 1]} no aprobado: ${m.score} de ${m.target}. Multa ${money(m.multa)}.</p>`;
}

export function shopPlaceholderView(run: RunState): string {
  return `
    ${topbar(run)}
    <section class="fila-sup">${jokersRow(run.wallet.jokers)}</section>
    <section class="pantalla">
      <h2>Tienda de ${MESES[run.mes - 1]}</h2>
      ${lastMonthLine(run)}
      <p>La tienda completa llega pronto. Por ahora puedes pasar directo al cierre.</p>
      <button type="button" class="btn primario" data-action="leave-shop">Ir al cierre de ${MESES[run.mes - 1]}</button>
    </section>`;
}

export function endEjercicioView(run: RunState): string {
  const rec = run.history[run.history.length - 1];
  const clausura = run.phase === 'clausura';
  return `
    ${topbar(run)}
    <section class="pantalla">
      <h2>${clausura ? 'Clausura' : `Ejercicio ${anio(run.ejercicio)} cerrado`}</h2>
      ${lastMonthLine(run)}
      <p>${
        clausura
          ? `Las deudas pasaron el límite y te clausuraron en ${MESES[rec.mesAlcanzado - 1]}. El siguiente ejercicio arranca con menos capital.`
          : 'Sobreviviste los 12 cierres. El Dueño ya no tiene de qué quejarse, por ahora.'
      }</p>
      <p>Meses aprobados: ${rec.mesesAprobados} de ${rec.mesAlcanzado}. Puntos del ejercicio: ${rec.puntosTotales}.</p>
      <button type="button" class="btn primario" data-action="next-ejercicio">Empezar ejercicio ${anio(run.ejercicio + 1)}</button>
    </section>`;
}
