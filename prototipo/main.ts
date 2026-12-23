// PROTOTIPO DESECHABLE: pantalla de la planta por semanas.
import './style.css';
import { OPERATOR_NAMES } from '../src/data/people';
import * as G from './game';

const CELL = 52;
const SAVE = 'partida-doble-prototipo-planta';
const BEST = `${SAVE}-record`;
const METAS = { ganado: 80, tiempo: 6, mazo: 240 };
const COLOR: Record<G.Caja, string> = { exhibidor: '#1b7f79', recta: '#b5530f', fondo: '#5a3e8a' };
const INK = { g: '#1e2a33', s: '#56636b', f: '#fbfcf8', r: '#c9d6c5', b: '#dfe6da', ok: '#2f6b3a', w: '#8f5c10', bad: '#b3261e', sel: '#1f4e8c' };
const ESTADO: Record<G.Estado, [string, string]> = {
  trabajando: ['Trabajando', INK.ok], sinOperador: ['Sin operador', INK.w], espera: ['Esperando', INK.s], llena: ['Salida llena', INK.s],
  sinRuta: ['Sin salida', INK.bad], apagada: ['Apagada', INK.s], moviendo: ['Acomodando', INK.w],
};
const $ = <T extends HTMLElement>(q: string) => document.querySelector<T>(q)!;

let g: G.Game;
let speed = 0;
let acc = 0;
let last = Date.now();
let sel: { t: 'm' | 'b'; id: string } | null = null;
let placing: { kind: G.Kind; stock: number | null } | null = null;
let mouse: [number, number] | null = null;
let drag: { t: 'move' | 'link'; id: string; dx: number; dy: number; moved: boolean } | null = null;
let chosen: number[] = [];
let mejora: G.Mejora | null = null;
let floats: { x: number; y: number; text: string; color: string; at: number }[] = [];
let power = 0;
let powerKey = '';

$('#app').innerHTML = `
  <div class="top">
    <span class="fecha" id="fecha"></span><span class="money" id="money"></span>
    <span class="vel" id="vel">${['Pausa', '×1', '×2', '×3'].map((t, i) => `<button data-speed="${i}">${t}</button>`).join('')}</span>
    <span class="sp"></span>
    <span class="meta" id="m1"></span><span class="meta" id="m2"></span><span class="meta" id="m3"></span>
    <button data-act="ayuda">Ayuda</button><button data-act="nuevo">Empezar de nuevo</button>
  </div>
  <div class="main">
    <div><canvas id="nave" aria-label="Nave de la planta"></canvas><div class="strip" id="strip"></div></div>
    <div class="panel" id="panel"></div>
  </div>
  <dialog id="dlg"></dialog>`;
const canvas = $<HTMLCanvasElement>('#nave');
const dpr = Math.min(2, devicePixelRatio || 1);
canvas.width = G.W * CELL * dpr; canvas.height = G.H * CELL * dpr;
canvas.style.width = `${G.W * CELL}px`; canvas.style.height = `${G.H * CELL}px`;
const ctx = canvas.getContext('2d')!;
ctx.scale(dpr, dpr);
const FONT = getComputedStyle(document.body).fontFamily;

// ---------- partida ----------
function save(): void { try { localStorage.setItem(SAVE, JSON.stringify(g)); } catch { /* sin espacio o modo privado: se juega igual */ } }
function load(): G.Game | null {
  try { const s = JSON.parse(localStorage.getItem(SAVE) ?? 'null') as G.Game | null; return s?.v === 1 ? s : null; } catch { return null; }
}
function start(): void {
  g = G.newGame(Math.floor(Math.random() * 1e9));
  sel = null; placing = null; drag = null; chosen = []; mejora = null; floats = []; acc = 0; powerKey = '';
  setSpeed(1); save(); paint();
}
function setSpeed(s: number): void { speed = s; last = Date.now(); document.querySelectorAll<HTMLElement>('[data-speed]').forEach((b) => b.classList.toggle('on', Number(b.dataset.speed) === s)); if (g) save(); }
function act(fn: () => string | void): void {
  try { const m = fn(); if (m) toast(m); } catch (e) { toast((e as Error).message); }
  save(); paint();
}
let toastT = 0;
function toast(text: string): void {
  document.querySelector('.toast')?.remove();
  const d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.textContent = text; document.body.append(d);
  clearTimeout(toastT); toastT = window.setTimeout(() => d.remove(), 3200);
}

function advance(): void {
  const now = Date.now();
  const dt = Math.min(15 * 60_000, now - last); last = now;
  // sin pendientes y con pedidos por elegir, el reloj espera: pensarle no cuesta días
  if (!speed || g.done || (G.allShipped(g) && G.canPick(g))) return;
  acc += (dt / 1000) * speed;
  let changed = false;
  while (acc >= 1 && !g.done) {
    acc--;
    for (const f of G.step(g)) {
      changed = true;
      const m = f.at ? g.machines.find((x) => x.id === f.at) : null;
      const x = m ? (m.x + G.KINDS[m.kind].w / 2) * CELL : 90, y = m ? m.y * CELL + 12 : 30;
      if (f.type === 'pago') floats.push({ x, y, text: `+$${f.n}`, color: INK.ok, at: performance.now() });
      if (f.type === 'merma') floats.push({ x, y, text: 'Merma', color: INK.bad, at: performance.now() });
      if (f.type === 'tarde') floats.push({ x, y: y + 22, text: 'Tarde', color: INK.bad, at: performance.now() });
      if (f.type === 'credito') toast(`Pagaron un crédito: +$${f.n}`);
      if (f.type === 'listo') { save(); paint(); finish(); }
    }
  }
  if (changed || g.tick % 30 === 0) save();
  paint();
}

// ---------- panel ----------
const plural = (n: number, s: string) => `${n} ${s}${n === 1 ? '' : 's'}`;
const cartas = (t: G.Trato) => G.foliosOf(t).join(', ');
function offerHtml(o: G.Offer, i: number, live: boolean): string {
  const t = G.TRATOS[o.trato], c = G.CAJAS[o.caja];
  const days = o.days + (g.mejoras.includes('comida') || mejora === 'comida' ? 2 : 0);
  return `<button class="offer ${live && chosen.includes(i) ? 'on' : ''}" style="--c:${COLOR[o.caja]}" ${live ? `data-offer="${i}" aria-pressed="${chosen.includes(i)}"` : 'disabled'}>
    <span class="t"><span>${plural(o.lotes, 'lote')} de ${c.name.toLowerCase()}</span><span class="pay">$${o.pay}</span></span>
    <span class="cl">${o.client}</span>
    <span class="d"><b>${t.name}</b>, entrega en ${days} días</span><span class="k">${t.text}</span><span class="k">${c.text}</span><span class="k">Cartas: ${cartas(o.trato)}</span></button>`;
}
function weekHtml(): string {
  const w = g.next;
  if (!w) return '<section><h2>Última semana</h2><p class="muted">Ya no llegan más pedidos. Embarca lo que falta para cerrar el mes.</p></section>';
  const live = G.canPick(g);
  const head = live ? `<h2>Semana ${g.week + 1}: elige 2 pedidos y 1 mejora</h2>`
    : `<h2>Lo que viene en la semana ${g.week + 1}</h2><p class="muted">Llega en <span id="llega"></span>, o antes si embarcas todo lo pendiente. Ve preparando la nave.</p>`;
  return `<section>${head}<div class="offers">${w.offers.map((o, i) => offerHtml(o, i, live)).join('')}</div>
    <div class="mejoras">${w.mejoras.map((m) => `<button class="mejora ${live && mejora === m ? 'on' : ''}" ${live ? `data-mejora="${m}" aria-pressed="${mejora === m}"` : 'disabled'}><b>${G.MEJORAS[m].name}</b><span>${G.MEJORAS[m].text}</span></button>`).join('')}</div>
    ${live ? `<button class="primary" data-act="empezar" ${chosen.length === 2 && mejora ? '' : 'disabled'}>Empezar semana ${g.week + 1}</button>` : ''}</section>`;
}
function ordersHtml(): string {
  const open = g.orders.filter((o) => o.doneAt === null);
  if (!open.length) return '';
  return `<section><h2>Pedidos en curso</h2>${open.map((o, i) => `<div class="order" style="--c:${COLOR[o.caja]}">
    <span><b>${G.CAJAS[o.caja].name}</b> para ${o.client}</span><span>${i ? `<button data-first="${o.id}">Surtir primero</button>` : '<b>Va primero</b>'}</span>
    <span><span data-ship="${o.id}"></span> de ${o.lotes} lotes, <span data-due="${o.id}"></span></span><span class="good">$${o.pay}${o.trato === 'credito' ? ' a crédito' : ''}</span>
    <div class="bar"><i data-bar="${o.id}"></i></div></div>`).join('')}</section>`;
}
function alertHtml(): string {
  const cajas = new Set(g.orders.filter((o) => o.doneAt === null).map((o) => o.caja));
  const no = [...cajas].find((c) => !G.hasRoute(g, c));
  if (no === 'exhibidor') return '<span class="bad">Los exhibidores no tienen ruta: jala el triángulo de la Suajadora hasta Embarque.</span>';
  if (no) return `<span class="bad">No hay ruta completa para ${G.CAJAS[no].name.toLowerCase()}: revisa tus bandas.</span>`;
  const c = G.crew(g);
  if (c.need > g.ops) return `<span class="warn">Te faltan operadores (${c.need - g.ops}). Contrata, o pega dos máquinas iguales para que compartan uno.</span>`;
  const stuck = cuello();
  if (stuck) return `<span class="warn">Se está juntando material en ${stuck.name}: ahí está tu cuello de botella.</span>`;
  return '<span class="muted">Arrastra una máquina para moverla. Jala su triángulo hasta otra para conectarlas.</span>';
}
/** Tipo de máquina con más material esperando, si de plano ya no le cabe. */
function cuello(): { kind: G.Kind; name: string } | null {
  if (g.arrive - g.tick > G.WEEK - G.DAY * 2) return null; // recién llegados los pedidos siempre se amontona tantito
  let best: G.Kind | null = null, n = 0.74;
  for (const k of ['impresora', 'suajadora', 'pegadora'] as G.Kind[]) {
    const ms = g.machines.filter((m) => m.kind === k);
    const f = ms.reduce((a, m) => a + m.in.length, 0) / (ms.length * G.BUF);
    if (f >= n) { n = f; best = k; } // si empatan, la de más adelante es la que frena a las otras
  }
  return best && { kind: best, name: best === 'impresora' ? 'la Impresora' : best === 'suajadora' ? 'la Suajadora' : 'la Pegadora' };
}
function stripHtml(): string {
  if (sel?.t === 'm') {
    const m = g.machines.find((x) => x.id === sel!.id);
    if (m) {
      const k = G.KINDS[m.kind];
      const only = g.machines.filter((x) => x.kind === m.kind).length < 2;
      const cy = k.op ? `Un lote cada ${G.cycleOf(g, m, 'recta')} s, merma ${Math.round(G.mermaOf(g, m) * 1000) / 10} %` : m.kind === 'almacen' ? 'Manda el cartón de cada pedido, en el orden de tu lista.' : 'Aquí se entregan y se cobran los pedidos.';
      return `<div class="row"><b>${k.name}${m.usada ? ' de remate' : ''}</b><span class="muted">${cy}</span><span class="sp"></span></div><div class="row">
        ${k.op ? `${(Object.keys(G.RITMOS) as G.Ritmo[]).map((r) => `<button data-ritmo="${r}" class="${m.ritmo === r ? 'on' : ''}">${G.RITMOS[r].name}</button>`).join('')}<button data-act="off">${m.off ? 'Prender' : 'Apagar'}</button>` : ''}
        <button data-act="vender" ${only ? 'disabled title="Es la única que tienes"' : ''}>Vender por $${G.sellValue(m)}</button><button data-act="soltar">Cerrar</button></div>`;
    }
  }
  if (sel?.t === 'b' && g.belts.some((b) => b.id === sel!.id)) return '<div class="row"><b>Banda</b><button data-act="quitar">Quitar banda</button><button data-act="soltar">Cerrar</button></div>';
  const a = G.AREAS[g.area + 1];
  return `<div class="row shop">${g.stock.map((s, i) => `<button class="primary ${placing?.stock === i ? 'sel' : ''}" data-stock="${i}">Colocar ${G.KINDS[s.kind].name.toLowerCase()} de remate</button>`).join('')}
    ${(['impresora', 'suajadora', 'pegadora', 'almacen', 'embarque'] as G.Kind[]).map((k) => `<button data-buy="${k}" class="${placing?.kind === k && placing.stock === null ? 'sel' : ''}" ${g.money < G.KINDS[k].price ? 'disabled' : ''}>${G.KINDS[k].name} $${G.KINDS[k].price}</button>`).join('')}
    <button data-act="contratar" ${g.money < G.OP_PRICE ? 'disabled' : ''}>Operador $${G.OP_PRICE}</button>
    ${a ? `<button data-act="ampliar" ${g.money < a.price ? 'disabled' : ''}>Ampliar nave $${a.price}</button>` : ''}</div>
    <div class="row">${placing ? '<b>Haz clic en la nave para colocarla. Esc cancela.</b>' : alertHtml()}</div>`;
}
const cache: Record<string, string> = {};
function html(id: string, h: string): void { if (cache[id] !== h) { cache[id] = h; $(id).innerHTML = h; } }
function text(el: Element | null, t: string): void { if (el && el.textContent !== t) el.textContent = t; }
const dias = (t: number) => (t < G.DAY ? `${Math.max(1, Math.round((t / G.DAY) * 24))} h` : plural(Math.round(t / G.DAY), 'día'));

function paint(): void {
  text($('#fecha'), `Día ${Math.floor(g.tick / G.DAY) + 1}, semana ${Math.max(1, g.week)} de ${G.WEEKS}`);
  text($('#money'), `Caja $${g.money}`);
  const done = g.orders.filter((o) => o.doneAt !== null), ok = done.filter((o) => !o.late).length;
  html('#m1', `Ganado <b>$${g.earned}</b> de $${METAS.ganado}`); $('#m1').classList.toggle('ok', g.earned >= METAS.ganado);
  html('#m2', `A tiempo <b>${ok}</b> de ${METAS.tiempo}`); $('#m2').classList.toggle('ok', ok >= METAS.tiempo);
  const k = JSON.stringify([g.orders.map((o) => [o.id, o.late]), g.merma, g.ops, g.seed]);
  if (k !== powerKey) { powerKey = k; power = g.orders.length ? G.deckPower(G.deckOf(g), 60) : 0; }
  html('#m3', `Mazo <b>${power}</b> de ${METAS.mazo}`); $('#m3').classList.toggle('ok', power >= METAS.mazo);
  $('#m3').title = 'Puntos promedio que saca un bot en el cierre con las cartas que llevas, sin comodines';
  html('#panel', G.canPick(g) ? weekHtml() + ordersHtml() : ordersHtml() + weekHtml());
  html('#strip', stripHtml());
  text(document.querySelector('#llega'), dias(g.arrive - g.tick));
  for (const o of g.orders) {
    if (o.doneAt !== null) continue;
    text(document.querySelector(`[data-ship="${o.id}"]`), String(o.shipped));
    const b = document.querySelector<HTMLElement>(`[data-bar="${o.id}"]`); if (b) b.style.width = `${(o.shipped / o.lotes) * 100}%`;
    const d = document.querySelector(`[data-due="${o.id}"]`), left = o.due - g.tick;
    text(d, left >= 0 ? `quedan ${dias(left)}` : 'ya va tarde: te pagan la mitad');
    if (d) d.className = left < 0 ? 'bad' : left < G.DAY * 2 ? 'warn' : '';
  }
}

document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!b || b.disabled) return;
  const d = b.dataset;
  if (d.speed) return setSpeed(Number(d.speed));
  if (d.offer) { const i = Number(d.offer); chosen = chosen.includes(i) ? chosen.filter((x) => x !== i) : [...chosen, i].slice(-2); return paint(); }
  if (d.mejora) { mejora = d.mejora as G.Mejora; return paint(); }
  if (d.first) return act(() => G.prioritize(g, Number(d.first)));
  if (d.buy) { placing = placing?.kind === d.buy && placing.stock === null ? null : { kind: d.buy as G.Kind, stock: null }; return paint(); }
  if (d.stock) { const i = Number(d.stock); placing = { kind: g.stock[i].kind, stock: i }; return paint(); }
  if (d.ritmo) return act(() => { G.byId(g, sel!.id).ritmo = d.ritmo as G.Ritmo; });
  switch (d.act) {
    case 'empezar': return act(() => { G.pickWeek(g, chosen, mejora!); chosen = []; mejora = null; last = Date.now(); });
    case 'contratar': return act(() => G.hire(g));
    case 'ampliar': return act(() => G.expand(g));
    case 'off': return act(() => { const m = G.byId(g, sel!.id); m.off = !m.off; });
    case 'vender': return act(() => { G.sell(g, sel!.id); sel = null; });
    case 'quitar': return act(() => { G.unlink(g, sel!.id); sel = null; });
    case 'soltar': sel = null; return paint();
    case 'ayuda': return help();
    case 'nuevo': if (!g.done && g.orders.length) return dialog('<h1>¿Tiras este mes y empiezas otro?</h1><p>Se pierde lo que llevas.</p><div class="row"><button class="primary" data-act="tirar">Empezar de nuevo</button><button data-act="cerrar">Seguir con este mes</button></div>');
      $<HTMLDialogElement>('#dlg').close(); return start();
    case 'tirar': $<HTMLDialogElement>('#dlg').close(); return start();
    case 'cerrar': return $<HTMLDialogElement>('#dlg').close();
    case 'copiar': navigator.clipboard.writeText(resumen()).then(() => toast('Resumen copiado'), () => toast(resumen()));
  }
});
document.addEventListener('keydown', (e) => {
  if ($<HTMLDialogElement>('#dlg').open) return;
  if (e.key === 'Escape') { placing = null; sel = null; drag = null; paint(); }
  if (e.key === ' ') { e.preventDefault(); setSpeed(speed ? 0 : 1); }
  if ('0123'.includes(e.key) && e.key.length === 1) setSpeed(Number(e.key));
  if (e.key === 'Delete' && sel?.t === 'b') act(() => { G.unlink(g, sel!.id); sel = null; });
});

function dialog(h: string): void { const d = $<HTMLDialogElement>('#dlg'); d.innerHTML = h; if (!d.open) d.showModal(); }
function help(): void {
  const was = speed; setSpeed(0);
  dialog(`<h1>Tienes 4 semanas para sacar el mes</h1>
    <ul><li>Cada semana <b>eliges 2 pedidos y 1 mejora</b>. Fíjate en el pago, el plazo, la ruta y las cartas que dejan en tu mazo.</li>
    <li>Con lo que cobras compras máquinas, contratas gente o amplías la nave.</li>
    <li><b>Jala el triángulo</b> de una máquina hasta otra para poner una banda. Las bandas no se cruzan.</li>
    <li>El <b>exhibidor</b> no se pega: necesita banda directa de Suajadora a Embarque.</li>
    <li><b>Dos máquinas iguales pegadas</b> comparten operador.</li>
    <li>Haz clic en una máquina para <b>forzarla</b>: va más rápido y tira el triple de merma.</li>
    <li>Entregar tarde paga la mitad y mete una Nota de Crédito al mazo.</li></ul>
    <p>Busca las tres metas de arriba: ganado, a tiempo y fuerza del mazo. Cada una jala para su lado.</p>
    <p class="muted">Espacio pausa. Las teclas 1, 2 y 3 cambian la velocidad. Se guarda solo.</p><button class="primary" data-act="cerrar">A chambear</button>`);
  $('#dlg').addEventListener('close', () => setSpeed(was || 1), { once: true });
}
const stats = () => ({ ganado: g.earned, tiempo: g.orders.filter((o) => o.doneAt !== null && !o.late).length, mazo: power,
  merma: Object.values(g.merma).reduce((a, x) => a + x!, 0), dias: Math.ceil(g.tick / G.DAY) });
function resumen(): string {
  const s = stats();
  return `Prototipo de planta: ganado $${s.ganado}, a tiempo ${s.tiempo} de ${g.orders.length}, mazo ${s.mazo}, merma ${s.merma}, ${s.dias} días, ${g.machines.length} máquinas, ${g.edits} cambios a la línea, mejoras: ${g.mejoras.map((m) => G.MEJORAS[m].name).join(', ')}. Semilla ${g.seed}.`;
}
function finish(): void {
  const s = stats();
  const n = [s.ganado >= METAS.ganado, s.tiempo >= METAS.tiempo, s.mazo >= METAS.mazo];
  const hit = n.filter(Boolean).length;
  let best = 0; try { best = Number(localStorage.getItem(BEST) ?? 0); if (hit > best) localStorage.setItem(BEST, String(hit)); } catch { /* sin récord */ }
  const row = (t: string, v: string, meta: string, ok: boolean) => `<tr><td>${t}</td><td>${v}</td><td class="${ok ? 'good' : 'muted'}">${ok ? 'Meta lograda' : `Faltó: la meta era ${meta}`}</td></tr>`;
  dialog(`<h1>${['Sacaste el mes, pero de panzazo', 'Una de tres metas', 'Dos de tres metas: ya casi', 'Las tres metas. Pide aumento'][hit]}</h1>
    <table class="res">${row('Ganado', `$${s.ganado}`, `$${METAS.ganado}`, n[0])}${row('Pedidos a tiempo', `${s.tiempo} de ${g.orders.length}`, String(METAS.tiempo), n[1])}${row('Fuerza del mazo', String(s.mazo), String(METAS.mazo), n[2])}
    <tr><td>Merma</td><td>${plural(s.merma, 'lote')}</td><td class="muted">Cada uno es un folio débil en tu mazo</td></tr><tr><td>Duración</td><td>${plural(s.dias, 'día')}</td><td class="muted">Tu récord: ${Math.max(best, hit)} de 3 metas</td></tr></table>
    <div class="row"><button class="primary" data-act="nuevo">Jugar otro mes</button><button data-act="copiar">Copiar resumen</button><button data-act="cerrar">Ver la planta</button></div>`);
}

// ---------- nave ----------
const px = (c: number) => c * CELL;
const port = (m: G.Machine): [number, number] => [px(m.x + G.KINDS[m.kind].w), px(m.y + G.KINDS[m.kind].h / 2)];
function edge(c: [number, number], m: G.Machine): [number, number] {
  const S = G.cells(m.kind, m.x, m.y);
  for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) if (S.some(([x, y]) => x === c[0] + dx && y === c[1] + dy)) return [px(c[0] + 0.5 + dx / 2), px(c[1] + 0.5 + dy / 2)];
  return [px(c[0] + 0.5), px(c[1] + 0.5)];
}
function points(b: G.Belt): [number, number][] {
  const f = G.byId(g, b.from), t = G.byId(g, b.to);
  if (!b.path.length) {
    for (const c of G.cells(f.kind, f.x, f.y)) for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]])
      if (G.cells(t.kind, t.x, t.y).some(([x, y]) => x === c[0] + dx && y === c[1] + dy)) {
        const X = px(c[0] + 0.5 + dx / 2), Y = px(c[1] + 0.5 + dy / 2);
        return [[X - dx * 9, Y - dy * 9], [X + dx * 9, Y + dy * 9]];
      }
  }
  return [edge(b.path[0], f), ...b.path.map(([x, y]): [number, number] => [px(x + 0.5), px(y + 0.5)]), edge(b.path[b.path.length - 1], t)];
}
function along(p: [number, number][], f: number): [number, number] {
  const L = p.slice(1).map((q, i) => Math.hypot(q[0] - p[i][0], q[1] - p[i][1]));
  let left = Math.max(0, Math.min(1, f)) * L.reduce((a, b) => a + b, 0);
  for (let i = 0; i < L.length; i++) {
    if (left <= L[i]) { const k = L[i] ? left / L[i] : 0; return [p[i][0] + (p[i + 1][0] - p[i][0]) * k, p[i][1] + (p[i + 1][1] - p[i][1]) * k]; }
    left -= L[i];
  }
  return p[p.length - 1];
}
/** Cada caja lleva color y forma: triángulo exhibidor, cuadro recta, rombo fondo. */
function lote(x: number, y: number, c: G.Caja, r: number): void {
  ctx.beginPath();
  if (c === 'exhibidor') { ctx.moveTo(x, y - r); ctx.lineTo(x + r, y + r * 0.8); ctx.lineTo(x - r, y + r * 0.8); }
  else if (c === 'recta') ctx.rect(x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6);
  else { ctx.moveTo(x, y - r * 1.1); ctx.lineTo(x + r * 1.1, y); ctx.lineTo(x, y + r * 1.1); ctx.lineTo(x - r * 1.1, y); }
  ctx.closePath(); ctx.fillStyle = COLOR[c]; ctx.fill(); ctx.strokeStyle = INK.f; ctx.lineWidth = 1; ctx.stroke();
}
function draw(now: number): void {
  requestAnimationFrame(draw);
  if (document.hidden || !g) return;
  const frac = speed ? Math.min(1, acc + ((Date.now() - last) / 1000) * speed) : acc;
  const A = G.AREAS[g.area];
  ctx.fillStyle = '#d5ddd2'; ctx.fillRect(0, 0, px(G.W), px(G.H));
  ctx.strokeStyle = '#c3cdbf'; ctx.lineWidth = 1; ctx.beginPath();
  for (let i = -px(G.H); i < px(G.W); i += 14) { ctx.moveTo(i, px(G.H)); ctx.lineTo(i + px(G.H), 0); } ctx.stroke();
  ctx.fillStyle = INK.f; ctx.fillRect(0, 0, px(A.w), px(A.h));
  ctx.strokeStyle = INK.r; ctx.beginPath();
  for (let x = 1; x < A.w; x++) { ctx.moveTo(px(x) + .5, 0); ctx.lineTo(px(x) + .5, px(A.h)); }
  for (let y = 1; y < A.h; y++) { ctx.moveTo(0, px(y) + .5); ctx.lineTo(px(A.w), px(y) + .5); } ctx.stroke();
  ctx.strokeStyle = INK.g; ctx.lineWidth = 2; ctx.strokeRect(1, 1, px(A.w) - 2, px(A.h) - 2);

  const crew = G.crew(g);
  for (const b of g.belts) belt(b, frac);
  const neck = cuello()?.kind;
  g.machines.forEach((m) => machine(m, crew, frac, m.kind === neck));
  for (const [a, b] of crew.pairs) { // célula: una grapa une a las dos máquinas
    const A1 = G.byId(g, a), B = G.byId(g, b);
    for (const c of G.cells(A1.kind, A1.x, A1.y)) { const hit = ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const).find(([dx, dy]) => G.cells(B.kind, B.x, B.y).some(([x, y]) => x === c[0] + dx && y === c[1] + dy));
      if (hit) { const X = px(c[0] + .5 + hit[0] / 2), Y = px(c[1] + .5 + hit[1] / 2); ctx.fillStyle = INK.ok; ctx.fillRect(X - (hit[0] ? 7 : 12), Y - (hit[0] ? 12 : 7), hit[0] ? 14 : 24, hit[0] ? 24 : 14); break; } }
  }
  for (const m of g.machines) if (m.kind !== 'embarque') { const [x, y] = port(m); ctx.fillStyle = INK.sel; ctx.beginPath(); ctx.moveTo(x - 6, y - 9); ctx.lineTo(x + 7, y); ctx.lineTo(x - 6, y + 9); ctx.closePath(); ctx.fill(); }

  if (sel?.t === 'm') { const m = g.machines.find((x) => x.id === sel!.id); if (m) box(m.kind, m.x, m.y, INK.sel); }
  if (mouse && placing) ghost(placing.kind, mouse, G.fits(g, placing.kind, ...snap(placing.kind, mouse)));
  if (mouse && drag?.t === 'move' && drag.moved) { const m = G.byId(g, drag.id), [x, y] = dragCell(); ghost(m.kind, null, G.fits(g, m.kind, x, y, m.id), [x, y]); }
  if (mouse && drag?.t === 'link') {
    const from = G.byId(g, drag.id), t = machineAt(mouse), ok = !!t && t !== from && G.embona(from.kind, t.kind);
    for (const m of g.machines) if (m !== from && G.embona(from.kind, m.kind)) box(m.kind, m.x, m.y, INK.ok);
    const [x, y] = port(from); ctx.strokeStyle = ok ? INK.ok : INK.g; ctx.lineWidth = 3; ctx.setLineDash([7, 5]); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(...mouse); ctx.stroke(); ctx.setLineDash([]);
  }
  floats = floats.filter((f) => now - f.at < 1400);
  for (const f of floats) { const k = (now - f.at) / 1400; ctx.globalAlpha = 1 - k * k; ctx.font = `700 18px ${FONT}`; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = INK.f; ctx.strokeText(f.text, f.x, f.y - k * 26); ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y - k * 26); }
  ctx.globalAlpha = 1; ctx.textAlign = 'left';
}
function box(k: G.Kind, x: number, y: number, c: string): void { ctx.strokeStyle = c; ctx.lineWidth = 3; ctx.strokeRect(px(x) + 2, px(y) + 2, px(G.KINDS[k].w) - 4, px(G.KINDS[k].h) - 4); }
function ghost(k: G.Kind, at: [number, number] | null, ok: boolean, cell?: [number, number]): void {
  const [x, y] = cell ?? snap(k, at!);
  ctx.fillStyle = ok ? 'rgba(47,107,58,.25)' : 'rgba(179,38,30,.25)'; ctx.fillRect(px(x), px(y), px(G.KINDS[k].w), px(G.KINDS[k].h)); box(k, x, y, ok ? INK.ok : INK.bad);
}
function belt(b: G.Belt, frac: number): void {
  const p = points(b), on = sel?.t === 'b' && sel.id === b.id;
  const line = (w: number, c: string) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(...p[0]); p.slice(1).forEach((q) => ctx.lineTo(...q)); ctx.stroke(); };
  line(22, on ? INK.sel : INK.s); line(18, INK.b);
  ctx.strokeStyle = INK.s; ctx.lineWidth = 1.5;
  for (let i = 1; i < p.length - 1; i++) { const a = Math.atan2(p[i + 1][1] - p[i][1], p[i + 1][0] - p[i][0]); ctx.beginPath(); ctx.moveTo(p[i][0] - Math.cos(a - .7) * 6, p[i][1] - Math.sin(a - .7) * 6); ctx.lineTo(...p[i]); ctx.lineTo(p[i][0] - Math.cos(a + .7) * 6, p[i][1] - Math.sin(a + .7) * 6); ctx.stroke(); }
  const T = Math.max(1, b.path.length) * G.BELT;
  b.lots.forEach((x, i) => { const f = Math.min(1 - i / Math.max(1, b.path.length), 1 - Math.max(0, x.t - (x.t ? frac : 0)) / T); const [X, Y] = along(p, f); lote(X, Y, x.l.c, 8); });
}
function machine(m: G.Machine, crew: ReturnType<typeof G.crew>, frac: number, neck: boolean): void {
  const k = G.KINDS[m.kind], x = px(m.x) + 4, y = px(m.y) + 4, w = px(k.w) - 8, h = px(k.h) - 8, tall = k.h > 1;
  const e = G.estado(g, m, crew.on), [txt, col] = k.op || e === 'sinRuta' ? ESTADO[e] : m.kind === 'almacen' ? ['Cartón', INK.s] : ['Entregas', INK.s];
  // forzada, tiembla tantito
  const j = e === 'trabajando' && m.ritmo === 'forzado' && speed && !matchMedia('(prefers-reduced-motion: reduce)').matches ? Math.sin(performance.now() / 28) * 0.8 : 0;
  ctx.save(); ctx.translate(j, 0);
  ctx.fillStyle = m.off ? '#e9ece6' : INK.f; ctx.fillRect(x, y, w, h); ctx.strokeStyle = neck ? INK.w : INK.g; ctx.lineWidth = neck ? 3 : 1.5; ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = col; ctx.fillRect(x, y, 5, h);
  ctx.textBaseline = 'top'; ctx.fillStyle = INK.g; ctx.font = `700 13px ${FONT}`; ctx.fillText(k.name, x + 10, y + 5, w - 14);
  const nw = Math.min(ctx.measureText(k.name).width, w - 14);
  ctx.font = `600 11px ${FONT}`; ctx.fillStyle = col;
  if (tall) {
    ctx.fillText(txt, x + 10, y + 22, w - 16);
    if (k.op) { const i = g.machines.filter((z) => crew.on.has(z.id)).indexOf(m); const mate = crew.pairs.find((q) => q[1] === m.id); const li = mate ? g.machines.filter((z) => crew.on.has(z.id)).findIndex((z) => z.id === mate[0]) : i; ctx.fillStyle = INK.s; if (li >= 0) ctx.fillText(OPERATOR_NAMES[li % OPERATOR_NAMES.length], x + 10, y + 37, w - 16); }
  } else ctx.fillText(txt, x + 16 + nw, y + 7, w - nw - 20);
  if (m.ritmo !== 'normal') { ctx.textAlign = 'right'; ctx.fillStyle = m.ritmo === 'forzado' ? INK.bad : INK.sel; ctx.fillText(m.ritmo === 'forzado' ? 'Forzada' : 'Con cuidado', x + w - 5, tall ? y + 52 : y + 20); ctx.textAlign = 'left'; }
  const by = y + h - 7;
  if (k.op) {
    m.in.forEach((l, i) => lote(x + 15 + i * 12, by - 9, l.c, 5));
    m.out.slice(-6).forEach((l, i) => lote(x + w - 9 - i * 12, by - 9, l.c, 5));
    if (m.cur) { ctx.fillStyle = INK.r; ctx.fillRect(x + 9, by, w - 14, 4); ctx.fillStyle = COLOR[m.cur.c]; ctx.fillRect(x + 9, by, (w - 14) * Math.min(1, (m.t + (e === 'trabajando' ? frac : 0)) / m.cyc), 4); }
  }
  ctx.restore();
}
const machineAt = ([x, y]: [number, number]) => g.machines.find((m) => x >= px(m.x) && y >= px(m.y) && x < px(m.x + G.KINDS[m.kind].w) && y < px(m.y + G.KINDS[m.kind].h));
const snap = (k: G.Kind, [x, y]: [number, number]): [number, number] => [Math.round(x / CELL - G.KINDS[k].w / 2), Math.round(y / CELL - G.KINDS[k].h / 2)];
const dragCell = (): [number, number] => [Math.round((mouse![0] - drag!.dx) / CELL), Math.round((mouse![1] - drag!.dy) / CELL)];
const pos = (e: PointerEvent): [number, number] => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const portAt = (p: [number, number]) => g.machines.find((m) => m.kind !== 'embarque' && Math.hypot(port(m)[0] - p[0], port(m)[1] - p[1]) < 15);

canvas.addEventListener('pointerdown', (e) => {
  if (e.button || g.done) return;
  const p = (mouse = pos(e));
  if (placing) {
    const pl = placing, [x, y] = snap(pl.kind, p);
    return act(() => { const id = pl.stock !== null ? G.placeStock(g, pl.stock, x, y) : G.buy(g, pl.kind, x, y); placing = null; sel = null; void id; return 'Ahora conéctala: jala los triángulos.'; });
  }
  canvas.setPointerCapture(e.pointerId);
  const q = portAt(p);
  if (q) { drag = { t: 'link', id: q.id, dx: 0, dy: 0, moved: true }; return; }
  const m = machineAt(p);
  if (m) { sel = { t: 'm', id: m.id }; drag = { t: 'move', id: m.id, dx: p[0] - px(m.x), dy: p[1] - px(m.y), moved: false }; return paint(); }
  const b = g.belts.find((z) => { const P = points(z); return P.slice(1).some((s, i) => { const [ax, ay] = P[i], dx = s[0] - ax, dy = s[1] - ay, L = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / L)); return Math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy) < 12; }); });
  sel = b ? { t: 'b', id: b.id } : null; paint();
});
canvas.addEventListener('pointermove', (e) => {
  const p = pos(e);
  if (drag?.t === 'move' && !drag.moved) { const m = G.byId(g, drag.id); if (Math.hypot(p[0] - drag.dx - px(m.x), p[1] - drag.dy - px(m.y)) > 8) drag.moved = true; }
  mouse = p;
  canvas.style.cursor = placing ? 'copy' : portAt(p) ? 'crosshair' : machineAt(p) ? 'grab' : 'default';
});
canvas.addEventListener('pointerup', (e) => {
  mouse = pos(e); const d = drag; if (!d) return;
  if (d.t === 'link') { const t = machineAt(mouse); drag = null; if (t && t.id !== d.id) act(() => { G.link(g, d.id, t.id); }); return; }
  const [x, y] = dragCell(); drag = null;
  if (d.moved) act(() => { sel = null; const n = G.move(g, d.id, x, y); return n ? `${plural(n, 'banda')} sin paso: vuelve a conectar.` : undefined; });
});
canvas.addEventListener('pointercancel', () => { drag = null; });
canvas.addEventListener('pointerleave', () => { if (!drag) mouse = null; });

addEventListener('pagehide', save);
const saved = load();
if (saved) { g = saved; setSpeed(0); paint(); if (g.done) finish(); else toast('Tu mes sigue donde lo dejaste, en pausa.'); } else { start(); help(); }
setInterval(advance, 100);
requestAnimationFrame(draw);
// Para las pruebas automáticas del prototipo.
Object.assign(window, { proto: { get g() { return g; }, set g(v: G.Game) { g = v; paint(); }, G, paint } });
