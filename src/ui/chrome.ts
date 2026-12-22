// Partes comunes de las pantallas: barra superior y fila de comodines.
import type { JokerInstance } from '../core/jokers';
import type { RunState } from '../core/run';
import { BALANCE } from '../data/balance';
import { BOSSES } from '../data/bosses';
import { JOKERS } from '../data/jokers';
import { MESES } from '../data/months';
import { REFORMS } from '../data/reforms';
import { esc, money } from './html';
import { phaseBar, type View } from './phaseBar';

export { MESES };

/** El ejercicio 1 es 2027 (GDD §6.1). */
export function anio(ejercicio: number): number {
  return 2026 + ejercicio;
}

/** Barra superior; en tienda, planta y cierre lleva debajo la barra de fases (`view` = qué pantalla se ve). */
export function topbar(run: RunState, view?: View): string {
  const boss = run.closing?.boss ? BOSSES[run.closing.boss] : null;
  return `
    <header class="topbar">
      <span class="periodo">${run.phase === 'tienda' ? 'Tienda, rumbo a' : run.phase === 'planta' ? 'Producción de' : 'Cierre de'} ${MESES[run.mes - 1]} ${anio(run.ejercicio)}</span>
      <span class="dato">Mes <b>${run.mes}</b> de 12</span>
      ${boss ? `<span class="jefe" title="${esc(boss.text)}">${esc(boss.name)}</span>` : ''}
      <span class="spacer"></span>
      <span class="reformas" title="${esc(run.reforms.map((r) => REFORMS[r].text).join(' '))}">
        Reforma: ${esc(run.reforms.map((r) => REFORMS[r].name).join(', '))}
      </span>
      <span class="dato">Utilidad <b>${money(run.wallet.money)}</b></span>
      <span class="dato">Deuda <b>${money(run.debt)}</b></span>
      <button type="button" class="btn chico menu-btn" data-action="open-menu" title="Copiar, pegar, exportar o empezar una nueva partida">Menú</button>
    </header>
    ${run.phase === 'tienda' || run.phase === 'planta' || run.phase === 'cierre' ? phaseBar(run, view ?? run.phase) : ''}`;
}

export function jokerCounter(j: JokerInstance): string {
  const def = JOKERS[j.id];
  if (!def.grows || j.counter === 0) return '';
  const e = def.effect;
  if (e?.type === 'xMultPerCounter') return `×${Number((1 + e.per * j.counter).toFixed(2))}`;
  if (e?.type === 'chipsPerCounter') return `+${e.per * j.counter}`;
  if (e?.type === 'multPerCounter') return `+${e.per * j.counter} mult`;
  return String(j.counter);
}

export function jokersRow(jokers: readonly JokerInstance[], active: Set<string> = new Set()): string {
  const slots = [];
  for (let i = 0; i < BALANCE.jokerSlots; i++) {
    const j = jokers[i];
    if (!j) {
      slots.push('<div class="comodin vacio">Puesto vacante</div>');
      continue;
    }
    const def = JOKERS[j.id];
    const counter = jokerCounter(j);
    slots.push(`
      <div class="comodin ${active.has(j.uid) ? 'activo' : ''}" data-joker="${esc(j.uid)}">
        <h4>${esc(def.name)}</h4>
        <p>${esc(def.text)}</p>
        ${counter ? `<span class="contador">${esc(counter)}</span>` : ''}
      </div>`);
  }
  return `<div class="comodines" aria-label="Comodines (se aplican de izquierda a derecha)">${slots.join('')}</div>`;
}
