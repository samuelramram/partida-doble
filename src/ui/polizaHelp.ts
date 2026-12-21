// Ayuda "?" del cierre: los 7 tipos de póliza con lo que llevan, un ejemplo y lo que dan.
import { polizaStats } from '../core/scoring';
import { ACCOUNTS } from '../data/accounts';
import { POLIZAS, type PolizaId } from '../data/polizas';
import { openDialog } from './dialog';
import { esc } from './html';

export function openPolizaHelp(levels: Partial<Record<PolizaId, number>>, current: PolizaId | null): void {
  const rows = [...POLIZAS]
    .reverse()
    .map((p) => {
      const st = polizaStats(p.id, levels);
      const lvl = (levels[p.id] ?? 0) + 1;
      const ejemplo = p.example
        .map(
          (e) =>
            `<span class="mini ${e.side === 'C' ? 'c' : 'a'}">${esc(ACCOUNTS[e.account].name)} <b>${e.side} ${e.amount}</b></span>`,
        )
        .join('');
      return `<tr class="${p.id === current ? 'actual' : ''}">
        <td><b>${esc(p.name)}</b>${lvl > 1 ? `<br><small>nivel ${lvl}</small>` : ''}</td>
        <td>${esc(p.rule)}</td>
        <td><div class="ejemplo">${ejemplo}</div></td>
        <td class="num"><b>+${st.chips}</b> fichas<br><b>×${st.mult}</b></td>
        <td class="num">+${p.levelChips} / +${p.levelMult}</td>
      </tr>`;
    })
    .join('');
  openDialog(
    `<h3>Tipos de póliza</h3>
    <p class="nota">Puntos = (Σ cargos + fichas) × mult. Si tu póliza cumple varios tipos, cuenta solo el de más arriba. Los comodines se aplican después, de izquierda a derecha.</p>
    <table class="tabla ayuda-polizas">
      <thead><tr><th>Tipo</th><th>Qué lleva</th><th>Ejemplo que cuadra</th><th class="num">Da</th><th class="num">Por nivel</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <form method="dialog"><button class="btn primario">Entendido</button></form>`,
    'ancho',
  );
}
