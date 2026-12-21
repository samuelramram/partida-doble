// Estados financieros del ejercicio (GDD §6.4, §7.2.4): tabla de meses, dictamen del auditor y récord.
import { ejercicioReport, type Dictamen } from '../core/report';
import type { RunState } from '../core/run';
import { BOSSES } from '../data/bosses';
import { REFORMS } from '../data/reforms';
import { anio, MESES } from './chrome';
import { esc, money } from './html';
import { partidaMenu } from './partidaMenu';

const DICTAMEN: Record<Dictamen, { sello: string; texto: string; clase: string }> = {
  limpio: {
    sello: 'SIN SALVEDADES',
    texto: 'Los 12 cierres aprobados. El auditor firma sin una sola nota al pie.',
    clase: 'aprobado',
  },
  salvedades: {
    sello: 'CON SALVEDADES',
    texto: 'Llegaste a diciembre, pero hubo meses que no cuadraron. El auditor firma… con notas.',
    clase: 'cuadra',
  },
  negativa: {
    sello: 'OPINIÓN NEGATIVA',
    texto: 'Clausura. Las deudas pasaron el límite y el ejercicio se cerró antes de tiempo.',
    clase: 'descuadra',
  },
};

export function endView(run: RunState): string {
  const report = ejercicioReport(run.history);
  const d = DICTAMEN[report.dictamen];
  const rows = run.monthLog
    .map(
      (m) => `<tr>
        <td>${esc(MESES[m.mes - 1])}</td>
        <td>${m.boss ? esc(BOSSES[m.boss].name) : ''}</td>
        <td class="num">${m.target}</td>
        <td class="num">${m.score}</td>
        <td class="${m.approved ? 'ok' : 'mal'}">${m.approved ? 'Aprobado' : 'Multa'}</td>
      </tr>`,
    )
    .join('');
  const total = run.monthLog.reduce((a, m) => a + m.score, 0);
  const best = report.best;

  return `
    <header class="topbar">
      <span class="periodo">Estados financieros ${anio(run.ejercicio)}</span>
      <span class="dato">Reforma: <b>${esc(run.reforms.map((r) => REFORMS[r].name).join(', '))}</b></span>
      <span class="spacer"></span>
      <span class="dato">Semilla <b>${run.seed}</b></span>
    </header>
    <section class="estados">
      <table class="tabla mayor">
        <thead><tr><th>Mes</th><th>Jefe</th><th class="num">Meta</th><th class="num">Cuadre</th><th>Resultado</th></tr></thead>
        <tbody>${rows}</tbody>
        <tfoot><tr><td colspan="3">Total del ejercicio</td><td class="num"><span class="total">${total}</span></td><td></td></tr></tfoot>
      </table>
      <div class="dictamen-final">
        <span class="sello ${d.clase} nuevo">${d.sello}</span>
        <p>${esc(d.texto)}</p>
        <p>Meses aprobados: <b>${report.current.mesesAprobados}</b> de ${report.current.mesAlcanzado}.
        Deuda al cierre: <b>${money(run.debt)}</b>.</p>
        <p>${
          report.isRecord
            ? '<b>Nuevo récord.</b> Es tu mejor ejercicio hasta ahora.'
            : `Récord: ejercicio ${anio(best.ejercicio)}, ${best.mesesAprobados} meses aprobados, ${best.puntosTotales} puntos.`
        }</p>
        ${run.phase === 'clausura' ? '<p>El siguiente ejercicio arranca con menos capital.</p>' : ''}
        <button type="button" class="btn primario" data-action="next-ejercicio">Empezar ejercicio ${anio(run.ejercicio + 1)}</button>
      </div>
    </section>
    <footer class="pie">${partidaMenu()}</footer>`;
}
