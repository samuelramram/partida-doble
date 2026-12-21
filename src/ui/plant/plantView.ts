// Vista provisional de la planta (bloque 9): avance de pedidos. La planta en Canvas llega en los bloques 13–14.
import { openLotes } from '../../core/plant/orders';
import type { RunState } from '../../core/run';
import { topbar } from '../chrome';
import { esc } from '../html';
import { partidaMenu } from '../partidaMenu';

export function plantView(run: RunState): string {
  const { orders } = run.plant;
  const total = orders.reduce((a, o) => a + o.lotes, 0);
  const left = openLotes(orders);
  const rows = orders
    .map(
      (o) => `<tr><td>${esc(o.client)}</td><td class="num">${o.shipped} / ${o.lotes} lotes</td>
        <td class="${o.shipped === o.lotes ? 'ok' : ''}">${o.shipped === o.lotes ? 'Embarcado' : 'En proceso'}</td></tr>`,
    )
    .join('');
  return `
    ${topbar(run)}
    <section class="pantalla">
      <h2>Planta produciendo</h2>
      <p>Faltan <b>${left}</b> de ${total} lotes. Al embarcar el último pedido empieza el cierre del mes.</p>
      <table class="tabla" style="max-width:640px">${rows}</table>
    </section>
    <footer class="pie">${partidaMenu()}</footer>`;
}
