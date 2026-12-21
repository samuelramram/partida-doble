// Pantalla de la planta (bloque 13): la nave en Canvas a la izquierda y el panel de pedidos a la derecha.
// El canvas se monta una vez (plantCanvas.ts); cada tick solo se repinta el panel.
import { openLotes } from '../../core/plant/orders';
import type { RunState } from '../../core/run';
import { ITEM_NAMES, ITEMS, MACHINES } from '../../data/machines';
import { topbar } from '../chrome';
import { esc } from '../html';
import { partidaMenu } from '../partidaMenu';
import { CANVAS_H, CANVAS_W, ITEM_COLORS } from './plantCanvas';

export function plantView(run: RunState): string {
  return `
    ${topbar(run)}
    <section class="planta">
      <canvas id="nave" width="${CANVAS_W}" height="${CANVAS_H}" role="img"
        aria-label="Plano de la planta: máquinas y bandas"></canvas>
      <aside class="planta-panel" id="planta-panel">${plantPanel(run)}</aside>
    </section>
    <footer class="pie">${partidaMenu()}</footer>`;
}

export function plantPanel(run: RunState): string {
  const { orders, operators, layout } = run.plant;
  const total = orders.reduce((a, o) => a + o.lotes, 0);
  const done = orders.reduce((a, o) => a + o.shipped, 0);
  const left = openLotes(orders);
  const pct = total ? Math.round((100 * done) / total) : 0;

  const pedidos = orders.length
    ? orders
        .map((o) => {
          const p = Math.round((100 * o.shipped) / o.lotes);
          const listo = o.shipped === o.lotes;
          return `
          <li class="pedido ${listo ? 'listo' : ''}">
            <div class="pedido-fila"><span>${esc(o.client)}</span><b>${o.shipped} / ${o.lotes}</b></div>
            <div class="barra"><span style="width:${p}%"></span></div>
          </li>`;
        })
        .join('')
    : '<li class="vacio">Sin pedidos: la planta espera el siguiente mes.</li>';

  const machineName = (uid: string | null) => {
    const m = uid ? layout.machines.find((x) => x.uid === uid) : undefined;
    return m ? MACHINES[m.kind].name : 'Sin asignar';
  };
  const ops = operators
    .map(
      (o) =>
        `<li><span>${esc(o.name)}</span><span class="${o.machine ? '' : 'libre'}">${esc(machineName(o.machine))}</span></li>`,
    )
    .join('');

  const legend = ITEMS.map(
    (i) => `<li><span class="muestra" style="background:${ITEM_COLORS[i]}"></span>${esc(ITEM_NAMES[i])}</li>`,
  ).join('');

  return `
    <h3>Pedidos del mes</h3>
    <p class="avance-total">${
      orders.length
        ? `<b>${done}</b> de ${total} lotes embarcados · faltan <b>${left}</b>`
        : 'Sin pedidos'
    }</p>
    <div class="barra total"><span style="width:${pct}%"></span></div>
    <ul class="pedidos">${pedidos}</ul>
    <p class="nota">Al embarcar el último lote empieza el cierre del mes. 1 lote = 1,000 cajas.</p>
    <h3>Operadores</h3>
    <ul class="operadores">${ops}</ul>
    <h3>En las bandas</h3>
    <ul class="leyenda">${legend}</ul>`;
}
