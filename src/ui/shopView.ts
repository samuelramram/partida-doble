// Tienda entre meses (GDD §5.5): comodines, Capacitación, cartas permanentes, depuración y tus comodines.
import { isPendiente, isPuente, type Card } from '../core/cards';
import { bossTarget } from '../core/bosses';
import { bossForRun } from '../core/reforms';
import type { RunState } from '../core/run';
import { ACCOUNTS } from '../data/accounts';
import { BALANCE, monthTarget, PLANT } from '../data/balance';
import { MACHINES, MACHINE_KINDS } from '../data/machines';
import { BOSSES } from '../data/bosses';
import { JOKERS } from '../data/jokers';
import { POLIZAS } from '../data/polizas';
import { SHOP_CARDS } from '../data/shopCards';
import { jokerCounter, MESES, topbar } from './chrome';
import { esc, money } from './html';
import { partidaMenu } from './partidaMenu';

function resumen(run: RunState): string {
  const m = run.lastMonth;
  if (!m) {
    return `<section class="resumen"><span class="sello espera">Tienda de arranque</span>
      <p>Antes del primer cierre: elige tu comodín gratis y arma tu equipo con ${money(run.wallet.money)}.</p></section>`;
  }
  return `
    <section class="resumen">
      <span class="sello ${m.approved ? 'aprobado' : 'descuadra'}">${m.approved ? 'APROBADO' : 'MULTA'}</span>
      <p>Cierre de ${MESES[m.mes - 1]}: ${m.score} de ${m.target}.
      ${m.approved ? `Utilidad ${money(m.utilidad)}.` : `Multa ${money(m.multa)}.`}
      ${run.debt > 0 ? `Deuda acumulada ${money(run.debt)}; la clausura llega arriba de ${money(BALANCE.clausuraDebt)}.` : ''}</p>
    </section>`;
}

function cardLine(c: Card): string {
  const amount = isPuente(c) ? '±' : c.amount;
  const side = isPuente(c) ? 'puente' : c.side === 'C' ? 'cargo' : 'abono';
  const tag = isPendiente(c) ? ' (pendiente)' : c.origin === 'aclarar' ? ' (por aclarar)' : '';
  return `${esc(isPuente(c) ? 'Cuenta puente' : ACCOUNTS[c.account].name)}, ${side} ${amount}${tag}`;
}

export function shopView(run: RunState): string {
  const shop = run.shop!;
  const w = run.wallet;
  const full = w.jokers.length >= BALANCE.jokerSlots;
  const starter = shop.starterPicks ?? [];
  const can = (price: number) => w.money >= price;

  const offers = shop.jokerOffers
    .map((o, i) => {
      const def = JOKERS[o.id];
      const btn = o.sold
        ? '<span class="vendido">Contratado</span>'
        : `<button type="button" class="btn chico" data-action="buy-joker" data-arg="${i}" ${
            can(o.price) && !full ? '' : 'disabled'
          }>Contratar ${money(o.price)}</button>`;
      return `<div class="oferta ${o.sold ? 'hecha' : ''}">
        <h4>${esc(def.name)}${def.rarity === 'rara' ? ' <small>rara</small>' : ''}</h4>
        <p>${esc(def.text)}</p>${btn}</div>`;
    })
    .join('');

  const reward = shop.bossReward
    ? `<div class="oferta premio">
        <h4>Premio por vencer al jefe: ${esc(JOKERS[shop.bossReward].name)}</h4>
        <p>${esc(JOKERS[shop.bossReward].text)}</p>
        <button type="button" class="btn chico" data-action="claim-boss" ${full ? 'disabled' : ''}>Tomar gratis</button>
      </div>`
    : '';

  const capacitacion = POLIZAS.map((p) => {
    const lvl = w.polizaLevels[p.id] ?? 0;
    return `<tr>
      <td>${esc(p.name)}</td>
      <td class="num">${lvl ? `nivel ${lvl + 1}` : 'nivel 1'}</td>
      <td class="num">+${p.levelChips} fichas, +${p.levelMult} mult</td>
      <td><button type="button" class="btn chico" data-action="capacitar" data-arg="${p.id}" ${
        can(BALANCE.capacitacionPrice) ? '' : 'disabled'
      }>Capacitar</button></td></tr>`;
  }).join('');

  const cardOffers = shop.cardOffers
    .map((o, i) => {
      const def = SHOP_CARDS[o.key];
      return `<li><span>${esc(def.name)}: ${def.side === null ? 'cuenta puente' : `${esc(ACCOUNTS[def.account].name)} ${def.side} ${def.amount}`}</span>
        ${
          o.sold
            ? '<span class="vendido">Comprada</span>'
            : `<button type="button" class="btn chico" data-action="buy-card" data-arg="${i}" ${can(def.price) ? '' : 'disabled'}>Comprar ${money(def.price)}</button>`
        }</li>`;
    })
    .join('');

  const depurables = [...w.carry, ...w.baseDeck]
    .map(
      (c) => `<li><span>${cardLine(c)}</span>
        <button type="button" class="btn chico" data-action="depurar" data-arg="${esc(c.id)}" ${
          can(BALANCE.depuracionPrice) ? '' : 'disabled'
        }>Depurar</button></li>`,
    )
    .join('');

  const stock = run.plant.stock.length;
  const libres = run.plant.operators.filter((o) => !o.machine).length;
  const machineOffers = MACHINE_KINDS.map((k) => {
    const st = PLANT.machines[k];
    return `<li><span>${esc(MACHINES[k].name)} <small>${MACHINES[k].w}×${MACHINES[k].h}, ${st.cycle} s por lote</small></span>
      <button type="button" class="btn chico" data-action="buy-machine" data-arg="${k}" ${can(st.price) ? '' : 'disabled'}>Comprar ${money(st.price)}</button></li>`;
  }).join('');
  const planta = `
      <div class="bloque">
        <h3>Planta</h3>
        <ul class="lista">${machineOffers}</ul>
        <p class="nota">Llegan a "Por colocar"; las acomodas en la nave.</p>
        <ul class="lista"><li><span>Operador <small>${run.plant.operators.length} en nómina${libres ? `, ${libres} sin máquina` : ''}</small></span>
          <button type="button" class="btn chico" data-action="hire-operator" ${can(PLANT.operatorPrice) ? '' : 'disabled'}>Contratar ${money(PLANT.operatorPrice)}</button></li></ul>
        <button type="button" class="btn chico" data-action="plant-peek">Ver planta${stock ? ` (${stock} por colocar)` : ''}</button>
      </div>`;

  const mine = w.jokers
    .map((j, i) => {
      const def = JOKERS[j.id];
      const counter = jokerCounter(j);
      return `<div class="comodin">
        <h4>${esc(def.name)}</h4><p>${esc(def.text)}</p>
        ${counter ? `<span class="contador">${esc(counter)}</span>` : ''}
        <div class="mover">
          <button type="button" class="btn mini" data-action="move-joker" data-arg="${esc(j.uid)}" data-dir="-1" ${i === 0 ? 'disabled' : ''} aria-label="Mover a la izquierda">◀</button>
          <button type="button" class="btn mini" data-action="move-joker" data-arg="${esc(j.uid)}" data-dir="1" ${i === w.jokers.length - 1 ? 'disabled' : ''} aria-label="Mover a la derecha">▶</button>
          <button type="button" class="btn mini" data-action="sell-joker" data-arg="${esc(j.uid)}">Liquidar ${money(Math.floor(def.price * BALANCE.sellRatio))}</button>
        </div></div>`;
    })
    .concat(Array.from({ length: BALANCE.jokerSlots - w.jokers.length }, () => '<div class="comodin vacio">Puesto vacante</div>'))
    .join('');

  const boss = bossForRun(run.mes, run.reforms);
  const target = bossTarget(monthTarget(run.mes, run.ejercicio), boss);

  return `
    ${topbar(run)}
    ${resumen(run)}
    <section class="tienda">
      <div class="bloque">
        ${
          starter.length
            ? `<h3>Comodín de arranque: elige 1 gratis</h3>
               ${starter
                 .map(
                   (id) => `<div class="oferta premio"><h4>${esc(JOKERS[id].name)}</h4><p>${esc(JOKERS[id].text)}</p>
                     <button type="button" class="btn chico" data-action="claim-starter" data-arg="${id}">Elegir</button></div>`,
                 )
                 .join('')}
               <p class="nota">Al elegir se abren las demás ofertas de personal.</p>`
            : `<h3>Personal y políticas</h3>
               ${reward}${offers || '<p class="nota">Ya tienes a todos los disponibles.</p>'}
               <button type="button" class="btn chico" data-action="reroll" ${can(shop.rerollCost) ? '' : 'disabled'}>Otras opciones ${money(shop.rerollCost)}</button>`
        }
      </div>
      <div class="bloque">
        <h3>Capacitación, ${money(BALANCE.capacitacionPrice)} por curso</h3>
        <table class="tabla">${capacitacion}</table>
      </div>
      <div class="bloque">
        <h3>Cartas para el mazo base</h3>
        <ul class="lista">${cardOffers}</ul>
        <h3>Depuración de cuentas, ${money(BALANCE.depuracionPrice)}</h3>
        <ul class="lista scroll">${depurables}</ul>
      </div>
      ${planta}
    </section>
    <section class="comodines mios" aria-label="Tus comodines (se aplican de izquierda a derecha)">${mine}</section>
    <footer class="pie">
      ${partidaMenu()}
      <span class="spacer"></span>
      <span class="siguiente">Meta de ${MESES[run.mes - 1]}: <b>${target}</b>${
        boss ? `. Jefe: <b title="${esc(BOSSES[boss].text)}">${esc(BOSSES[boss].name)}</b>` : ''
      }</span>
      <button type="button" class="btn primario" data-action="leave-shop">Arrancar producción de ${MESES[run.mes - 1]}</button>
    </footer>`;
}
