// Pantalla de la planta (bloque 13): la nave en Canvas a la izquierda y el panel de pedidos a la derecha.
// El canvas se monta una vez (plantCanvas.ts); cada tick solo se repinta el panel.
import { openLotes } from '../../core/plant/orders';
import { machineStatus } from '../../core/plant/view';
import { PLANT } from '../../data/balance';
import type { RunState } from '../../core/run';
import { ITEM_NAMES, ITEMS, MACHINES } from '../../data/machines';
import { topbar } from '../chrome';
import { esc } from '../html';
import { partidaMenu } from '../partidaMenu';
import { CANVAS_H, CANVAS_W, ITEM_COLORS, STATE_TEXT } from './plantCanvas';
import type { PlantSelection } from './plantEditor';

/** `back`: texto del botón para regresar a la tienda o al cierre cuando solo estás viendo la planta. */
export function plantView(run: RunState, back: string | null = null): string {
  const foot = back
    ? `${partidaMenu()}<span class="spacer"></span>
       <span class="siguiente">${run.phase === 'cierre' ? 'La planta espera el cierre: no corre hasta el siguiente mes.' : 'La planta arranca al salir de la tienda.'}</span>
       <button type="button" class="btn primario" data-action="plant-back">${esc(back)}</button>`
    : partidaMenu();
  return `
    ${topbar(run)}
    <section class="planta">
      <canvas id="nave" width="${CANVAS_W}" height="${CANVAS_H}" role="img"
        aria-label="Plano de la planta: máquinas y bandas"></canvas>
      <aside class="planta-panel" id="planta-panel">${plantPanel(run, null, null)}</aside>
    </section>
    <footer class="pie">${foot}</footer>`;
}

export function plantPanel(run: RunState, sel: PlantSelection, placing: number | null): string {
  if (placing !== null) return placingPanel(run, placing);
  if (sel?.type === 'machine' && run.plant.layout.machines.some((m) => m.uid === sel.uid)) return machinePanel(run, sel.uid);
  if (sel?.type === 'belt' && run.plant.layout.belts.some((b) => b.uid === sel.uid)) return beltPanel(run, sel.uid);
  return ordersPanel(run);
}

const back = '<button type="button" class="btn chico volver" data-action="plant-deselect">← Pedidos</button>';

function placingPanel(run: RunState, index: number): string {
  const def = MACHINES[run.plant.stock[index]];
  return `
    <h3>Colocar ${esc(def.name)}</h3>
    <p>Mueve el cursor sobre la nave y haz clic donde la quieras. La sombra se pone verde si cabe.</p>
    <p class="nota">Ocupa ${def.w} × ${def.h} celdas.</p>
    <button type="button" class="btn chico" data-action="plant-cancel">Cancelar (Esc)</button>`;
}

function machinePanel(run: RunState, uid: string): string {
  const { layout, operators } = run.plant;
  const m = layout.machines.find((x) => x.uid === uid)!;
  const def = MACHINES[m.kind];
  const stats = PLANT.machines[m.kind];
  const st = machineStatus(run.plant, uid);
  const nameOf = (id: string) => MACHINES[layout.machines.find((x) => x.uid === id)!.kind].name;

  const opRow = def.needsOperator
    ? `<label class="campo">Operador
        <select data-plant-op="${esc(uid)}">
          <option value="">— Sin operador —</option>
          ${operators
            .map((o) => {
              const where = o.machine && o.machine !== uid ? ` (ahora en ${nameOf(o.machine)})` : o.machine ? '' : ' (libre)';
              return `<option value="${esc(o.id)}" ${o.machine === uid ? 'selected' : ''}>${esc(o.name + where)}</option>`;
            })
            .join('')}
        </select></label>`
    : '<p class="nota">No necesita operador.</p>';

  const belts = layout.belts.filter((b) => b.from === uid || b.to === uid);
  const beltRows = belts.length
    ? belts
        .map((b) => {
          const out = b.from === uid;
          return `<li><span>${out ? 'Manda a' : 'Recibe de'} <b>${esc(nameOf(out ? b.to : b.from))}</b> · ${b.path.length} ${b.path.length === 1 ? 'celda' : 'celdas'}</span>
            <button type="button" class="btn chico" data-action="plant-unbelt" data-arg="${esc(b.uid)}">Quitar</button></li>`;
        })
        .join('')
    : '<li class="vacio">Sin bandas: no recibe ni manda nada.</li>';

  return `
    ${back}
    <h3>${esc(def.name)}</h3>
    <p>${esc(def.text)}</p>
    <p class="estado-maquina estado-${st.state}">${esc(STATE_TEXT[st.state])}</p>
    <table class="tabla">
      <tr><td>Ciclo por lote</td><td class="num">${stats.cycle} s</td></tr>
      <tr><td>Merma</td><td class="num">${Math.round(stats.merma * 100)} %</td></tr>
      ${def.input ? `<tr><td>Recibe</td><td class="num">${esc(ITEM_NAMES[def.input])}</td></tr>` : ''}
      ${def.output ? `<tr><td>Entrega</td><td class="num">${esc(ITEM_NAMES[def.output])}</td></tr>` : ''}
    </table>
    ${opRow}
    <h3>Bandas</h3>
    <ul class="bandas">${beltRows}</ul>
    <p class="nota">Arrastra la máquina para moverla. Para conectarla, jala el triángulo de su salida hasta otra máquina.</p>
    ${
      layout.machines.filter((x) => x.kind === m.kind).length > 1
        ? `<button type="button" class="btn chico" data-action="plant-store" data-arg="${esc(uid)}">Guardar en bodega</button>`
        : `<button type="button" class="btn chico" disabled>Guardar en bodega</button>
           <p class="nota">Es tu única ${esc(def.name)}: si la guardas, la línea se para. Compra otra en la tienda para poder cambiarla.</p>`
    }`;
}

function beltPanel(run: RunState, uid: string): string {
  const { layout } = run.plant;
  const b = layout.belts.find((x) => x.uid === uid)!;
  const nameOf = (id: string) => MACHINES[layout.machines.find((x) => x.uid === id)!.kind].name;
  const cells = Math.max(1, b.path.length);
  const enCamino = run.plant.runtime.belts[uid]?.lotes.length ?? 0;
  return `
    ${back}
    <h3>Banda</h3>
    <p>De <b>${esc(nameOf(b.from))}</b> a <b>${esc(nameOf(b.to))}</b>.</p>
    <table class="tabla">
      <tr><td>Largo</td><td class="num">${b.path.length} ${b.path.length === 1 ? 'celda' : 'celdas'}</td></tr>
      <tr><td>Tránsito por lote</td><td class="num">${cells * PLANT.beltTicksPerCell} s</td></tr>
      <tr><td>Lotes en camino</td><td class="num">${enCamino}</td></tr>
    </table>
    <p class="nota">Entre más larga, más tarda cada lote en llegar.</p>
    <button type="button" class="btn chico" data-action="plant-unbelt" data-arg="${esc(uid)}">Quitar banda</button>`;
}

function ordersPanel(run: RunState): string {
  const { orders, operators, layout, stock } = run.plant;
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

  const porColocar = stock.length
    ? `<h3>Por colocar</h3>
       <ul class="stock">${stock
         .map(
           (k, i) =>
             `<li><span>${esc(MACHINES[k].name)}</span><button type="button" class="btn chico primario" data-action="plant-place" data-arg="${i}">Colocar</button></li>`,
         )
         .join('')}</ul>`
    : '';

  return `
    ${porColocar}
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
    <ul class="leyenda">${legend}</ul>
    <p class="nota">Haz clic en una máquina o banda para verla y editarla.</p>`;
}
