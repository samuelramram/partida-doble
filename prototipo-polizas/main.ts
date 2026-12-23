// PROTOTIPO DESECHABLE: pantalla del tower defense con una póliza entre días.
import './style.css';
import * as G from './game';
import * as P from './polizas';
import { ACCOUNTS } from '../src/data/accounts';
import { POLIZAS, POLIZA_BY_ID } from '../src/data/polizas';

const CELL = 52, SAVE = 'partida-doble-prototipo-polizas', BEST = `${SAVE}-record`;
const INK = { g: '#1e2a33', s: '#56636b', f: '#fbfcf8', r: '#c9d6c5', b: '#dfe6da', ok: '#2f6b3a', bad: '#b3261e', sel: '#1f4e8c', carton: '#c49a62', carton2: '#a57c45' };
const JC: Record<G.Job, string> = { I: '#1f4e8c', B: '#1b7f79', S: '#5a3e8a', P: '#b5530f', C: '#b3261e' };
const KC = (k: G.Kind) => (G.KINDS[k].job ? JC[G.KINDS[k].job!] : '#56636b');
const $ = <T extends HTMLElement>(q: string) => document.querySelector<T>(q)!;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

let g: G.Game, speed = 1, acc = 0, last = Date.now();
let buying: G.Kind | null = null, sel: number | null = null, mouse: [number, number] | null = null;
let shots: { x: number; y: number; to: number; tx: number; ty: number; job: G.Job; at: number }[] = [];
let floats: { x: number; y: number; t: string; c: string; at: number }[] = [];
const kick = new Map<number, number>();
let today = { ok: 0, money: 0, fail: {} as Partial<Record<G.Job, number>> };
let resumenDia = '';
let moviendo: number | null = null, picks: string[] = [], segs = 0;
let cobro: { cards: P.Card[]; v: P.Valor; at: number } | null = null, saltada = false;

$('#app').innerHTML = `<div class="top"><span class="dia" id="dia"></span><span class="money" id="money"></span>
  <span class="rep" id="rep"><span>Reputación</span><span class="b"><i></i></span><b></b></span>
  <span class="vel">${['Pausa', '×1', '×2', '×3'].map((t, i) => `<button data-speed="${i}">${t}</button>`).join('')}</span><span class="sp"></span>
  <button data-act="ayuda">Ayuda</button><button data-act="nuevo">Empezar de nuevo</button></div>
  <div class="main"><div class="izq"><canvas id="nave" aria-label="Nave"></canvas><div class="shop" id="shop"></div><p class="hint" id="hint"></p><div id="mesa" hidden></div></div><div class="panel" id="panel"></div></div><dialog id="dlg"></dialog>`;
const canvas = $<HTMLCanvasElement>('#nave'), dpr = Math.min(2, devicePixelRatio || 1), dlg = $<HTMLDialogElement>('#dlg');
canvas.width = G.W * CELL * dpr; canvas.height = G.H * CELL * dpr; canvas.style.width = `${G.W * CELL}px`; canvas.style.height = `${G.H * CELL}px`;
const ctx = canvas.getContext('2d')!; ctx.scale(dpr, dpr);
const FONT = getComputedStyle(document.body).fontFamily;

const save = () => { try { localStorage.setItem(SAVE, JSON.stringify(g)); } catch { /* se juega igual sin guardar */ } };
const load = (): G.Game | null => { try { const s = JSON.parse(localStorage.getItem(SAVE) ?? 'null') as G.Game | null; return s?.v === 1 ? s : null; } catch { return null; } };
function start(): void {
  g = G.newGame(Math.floor(Math.random() * 1e9)); buying = null; sel = null; moviendo = null; picks = []; segs = 0; cobro = null; shots = []; floats = []; resumenDia = ''; acc = 0; clean(); setSpeed(1); save(); paint();
}
const clean = () => { today = { ok: 0, money: 0, fail: {} }; };
function setSpeed(s: number): void { speed = s; last = Date.now(); document.querySelectorAll<HTMLElement>('[data-speed]').forEach((b) => b.classList.toggle('on', Number(b.dataset.speed) === s)); }
let tt = 0;
function toast(t: string): void { document.querySelector('.toast')?.remove(); const d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.textContent = t; document.body.append(d); clearTimeout(tt); tt = window.setTimeout(() => d.remove(), 2600); }
function act(f: () => void): void { try { f(); } catch (e) { toast((e as Error).message); } save(); paint(); }

const px = (n: number) => (n + 0.5) * CELL;
const at = (d: number): [number, number] => { const [x, y] = G.posAt(g.map, d); return [px(x), px(y)]; };

function advance(): void {
  const now = Date.now(), dt = Math.min(1000, now - last); last = now; // en otra pestaña se detiene: esto sí hay que verlo
  if (g.mesa && !cobro && !document.hidden && !dlg.open) segs += dt / 1000;
  if (!speed || !g.running || document.hidden) { acc = 0; return; }
  acc += (dt / 1000) * G.TPS * speed;
  const t = performance.now();
  while (acc >= 1 && g.running) {
    acc--;
    const before = new Map(g.boxes.map((b) => [b.id, b]));
    for (const f of G.step(g)) {
      if (f.type === 'hit') { const T = g.towers.find((x) => x.id === f.from)!, b = before.get(f.to) ?? g.boxes.find((x) => x.id === f.to); if (b) { const [tx, ty] = at(b.d); shots.push({ x: px(T.x), y: px(T.y), to: f.to, tx, ty, job: f.job, at: t }); } kick.set(f.from, t); }
      if (f.type === 'lista') { const [x, y] = at(f.d); floats.push({ x, y: y - 14, t: `+$${f.pay}`, c: INK.ok, at: t }); today.ok++; today.money += f.pay; }
      if (f.type === 'reclamo') { const [x, y] = at(G.pathLen(g.map)); floats.push({ x: Math.min(x, G.W * CELL - 70), y: Math.max(y - 54, 24), t: f.job === 'C' ? 'Te multaron' : `Le faltó ${G.JOBS[f.job]}`, c: INK.bad, at: t }); today.fail[f.job] = (today.fail[f.job] ?? 0) + 1; }
      if (f.type === 'fin') {
        const bad = Object.entries(today.fail) as [G.Job, number][];
        resumenDia = `<p>Ayer salieron <b>${today.ok}</b> listas y te dejaron <b class="good">$${today.money}</b> de propina. ${bad.length ? `<span class="bad">Se te fueron: ${bad.map(([j, n]) => `${n} sin ${G.JOBS[j]}`).join(', ')}.</span>` : '<span class="good">Ni un reclamo.</span>'}</p>`;
        clean(); picks = []; segs = 0; sel = null; buying = null; save();
      }
    }
  }
  paint();
  if (g.over && !dlg.open) { save(); finish(); }
}

const jobs = (n: [G.Job, number][]) => `<span class="jobs">${n.map(([j]) => `<span class="job" style="--c:${JC[j]}">${G.JOBS[j]}</span>`).join('')}</span>`;
function panelHtml(): string {
  const out: string[] = [];
  if (g.mesa || cobro) return mesaPanel();
  const t = g.towers.find((x) => x.id === sel);
  if (t) {
    const k = G.KINDS[t.kind], s = G.statsOf(g, t), c = G.upCost(g, t), poor = g.money < c;
    const rows = k.job ? [['Trabajo por golpe', String(Math.round(s.power * 10) / 10)], ['Golpes por segundo', (G.TPS / Math.ceil(s.every)).toFixed(1)], ['Total que lleva hecho', String(Math.round(t.made))]] : [[t.kind === 'freno' ? 'Frena' : 'Acelera', `${Math.round(s.power * 100)} %`]];
    out.push(`<section><h2>${t.rama ? k[t.rama][0] : k.name}, nivel ${t.lvl}</h2><p class="muted">${t.rama ? k[t.rama][1] : k.text}</p>
      <table class="tabla">${rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>
      ${t.lvl === 1 ? `<button class="opt" data-act="subir" ${poor ? 'disabled' : ''}><b>Subir a nivel 2 por $${c}</b>${k.job ? '70 % más fuerza y un poco más de alcance' : 'Más efecto'}</button>` : ''}
      ${t.lvl === 2 ? (['a', 'b'] as G.Rama[]).map((r) => `<button class="opt" data-rama="${r}" ${poor ? 'disabled' : ''}><b>${k[r][0]} por $${c}</b>${k[r][1]}</button>`).join('') : ''}
      <div class="row">${k.job ? `<button data-act="aim">Atiende ${t.aim === 'primera' ? 'a la más adelantada' : 'a la más atrasada'}</button>` : ''}${g.running ? '' : '<button data-act="mover">Mover gratis</button>'}<button data-act="vender">Vender por $${G.sellValue(t)}</button><button data-act="soltar">Cerrar</button></div></section>`);
  }
  if (g.oferta) out.push(`<section><h2>Elige una política</h2><p class="muted">Dura todo el mes y sirve en tus pólizas y en la nave.</p>${g.oferta.map((m) => `<button class="opt" data-mejora="${m}"><b>${G.MEJORAS[m].name}</b>${dos(m)}</button>`).join('')}</section>`);
  if (!g.over) {
    const list = G.plan(g.day).map(([k, n]) => { const T = G.TIPOS[k], full = G.ventaDe(k, n, n), van = g.running ? G.ventaDe(k, g.hoy[k] ?? 0, n) : full; return `<div class="lote"><span class="n">${n}</span><span><b>${T.name}</b><span class="muted">${T.text}</span><br>${jobs(T.needs)}${G.vende(k) ? ` <span class="deja">${g.running ? `venta: ${van} de ${full}` : `deja venta de ${full}`}</span>` : ''}</span></div>`; }).join('');
    out.push(`<section>${!g.running ? resumenDia : ''}<h2>${g.running ? `Día ${g.day}: en la banda` : `Día ${g.day}: esto te va a llegar`}</h2>${list}
      ${g.running ? '' : `<button class="primary" data-act="empezar" ${g.oferta ? 'disabled' : ''}>${g.oferta ? 'Primero elige tu política' : `Arrancar el día ${g.day}`}</button>`}</section>`);
  }
  const m = g.mejoras.filter((x) => x !== 'caja' && x !== 'disculpa');
  if (m.length) out.push(`<section><h2>Políticas activas todo el mes</h2>${m.map((x) => `<p><b>${G.MEJORAS[x].name}.</b> ${dos(x)}</p>`).join('')}</section>`);
  return out.join('');
}
const dos = (m: G.Mejora) => { const q = P.POLITICAS[m]; return m === 'caja' || m === 'disculpa' ? `${q.carta}.` : `<span class="dos"><i>Pólizas</i>${q.carta}.</span><span class="dos"><i>Nave</i>${q.nave[0].toUpperCase()}${q.nave.slice(1)}.</span>`; };
const elegidas = () => g.mano.filter((c) => picks.includes(c.id));
const actual = () => (cobro ? cobro.v : P.valor(elegidas(), G.contexto(g)));
const nombre = (p: P.PolizaId) => POLIZA_BY_ID[p].name;
/** Panel derecho en la mesa: cómo se paga cada tipo y qué políticas están jalando. */
function mesaPanel(): string {
  const v = actual(), pol = g.mejoras.filter((x) => x !== 'caja' && x !== 'disculpa');
  return `<section>${resumenDia}</section>${pol.length ? `<section><h2>Tus políticas</h2>${pol.map((x) => `<p class="${v.activas.includes(x) ? 'jala' : ''}"><b>${P.POLITICAS[x].name}:</b> ${P.POLITICAS[x].carta}.</p>`).join('')}</section>` : ''}
    <section><h2>Qué paga más</h2><table class="tabla tipos">${[...POLIZAS].sort((a, b) => (P.MULT[b.id] ?? b.mult) - (P.MULT[a.id] ?? a.mult)).map((p) => `<tr class="${v.poliza === p.id ? 'hoy' : ''}"><td><b>${p.name}</b><span class="muted">${p.rule}</span></td><td>+${p.chips} fichas<br>×${P.MULT[p.id] ?? p.mult}</td></tr>`).join('')}</table></section>`;
}
const PRE: Record<string, string> = { v: 'Venta', c: 'Cobranza', k: 'Compra', n: 'Nómina' };
function carta(c: P.Card, on: boolean, fija: boolean): string {
  const mala = c.origin === 'aclarar', m = c.txId?.match(/^d(\d+)([a-z])(\d?)/);
  const folio = m ? `${PRE[m[2]]} día ${m[1]}${m[2] === 'v' && m[3] === '1' ? ' bis' : ''}` : 'Reclamo';
  const manana = c.txId && c.txId === g.porCobrar?.tx, cobra = c.linkTx && g.mano.some((x) => x.txId === c.linkTx);
  const paga = c.txId && g.mano.some((x) => x.linkTx === c.txId);
  return `<button type="button" class="carta ${c.side === 'C' ? 'c' : 'a'} ${on ? 'sel' : ''} ${mala ? 'mala' : ''}" data-card="${c.id}" aria-pressed="${on}" ${fija ? 'disabled' : ''}>
    <span class="fol">${folio}</span><b>${mala ? 'Por aclarar' : ACCOUNTS[c.account].name}</b><span class="monto">${c.amount}</span><span class="lado">${c.side === 'C' ? 'Cargo' : 'Abono'}</span>${manana ? '<span class="tag">Paga mañana</span>' : cobra || paga ? '<span class="tag ya">Arma ciclo</span>' : ''}</button>`;
}
function mesaHtml(): string {
  if (cobro) { const v = cobro.v; return `<h2>Póliza registrada</h2><div class="cartas">${cobro.cards.map((c) => carta(c, true, true)).join('')}</div><div class="sello"><b>${nombre(v.poliza!)}</b><span>${v.sumC} + ${v.chips} fichas, por ${num(v.mult)}: ${v.pts} puntos</span><strong>+$${v.money}</strong></div>`; }
  const v = actual(), n = picks.length, max = Math.max(v.sumC, v.sumA, 1), dif = v.sumC - v.sumA, malas = g.mano.filter((c) => c.origin === 'aclarar');
  const estado = !n ? 'Elige cartas hasta que cargos y abonos sumen lo mismo. Al tocar una entra todo su folio.' : n > 6 ? 'Máximo 6 cartas por póliza.' : v.cuadra ? `<b>${nombre(v.poliza!)}</b>: ${v.sumC} + ${v.chips} fichas, por ${num(v.mult)}, da ${v.pts} puntos.` : `Te faltan <b>${Math.abs(dif)}</b> en ${dif > 0 ? 'abonos' : 'cargos'}.`;
  return `<h2>Póliza del día ${g.day - 1}</h2><p class="muted">Lo que cobres aquí es tu dinero para el día ${g.day}. Cada ${P.RATE} puntos valen $1. Lo que no uses se queda; caben ${P.CHAROLA} cartas y se archivan las más viejas.</p>
    <div class="cartas">${g.mano.map((c) => carta(c, picks.includes(c.id), false)).join('')}</div>
    <div class="balanza ${v.cuadra ? 'ok' : ''}"><span>Cargos <b>${v.sumC}</b></span><i class="c"><u style="width:${(v.sumC / max) * 100}%"></u></i><i class="a"><u style="width:${(v.sumA / max) * 100}%"></u></i><span><b>${v.sumA}</b> Abonos</span></div>
    <p class="estado">${estado}</p>
    <div class="row"><button class="primary" data-act="jugar" ${v.cuadra ? '' : 'disabled'}>${v.cuadra ? `Registrar y cobrar $${v.money}` : 'Registrar póliza'}</button><button data-act="limpiar" ${n ? '' : 'disabled'}>Quitar todas</button>${malas.length ? `<button data-act="aclarar" ${g.money < P.ACLARAR ? 'disabled' : ''}>Tirar un reclamo por $${P.ACLARAR}</button>` : ''}<span class="sp"></span><button data-act="pasar">${saltada ? 'Sí, guardar todo sin cobrar' : 'Hoy no juego'}</button></div>`;
}
const num = (n: number) => String(Math.round(n * 100) / 100);
let cierre = 0;
function registrar(): void {
  const cards = elegidas(); if (!P.valor(cards, G.contexto(g)).cuadra) return;
  const v = G.jugar(g, picks, Math.round(segs))!; cobro = { cards, v, at: Date.now() }; picks = []; saltada = false; save(); paint();
  clearTimeout(cierre); cierre = window.setTimeout(listo, calm ? 900 : 1500);
}
function listo(): void { clearTimeout(cierre); cobro = null; paint(); }
const cache: Record<string, string> = {};
function html(q: string, h: string): void { if (cache[q] !== h) { cache[q] = h; $(q).innerHTML = h; } }
function paint(): void {
  html('#dia', `Día ${g.day}${g.extra ? ' extra' : ` de ${G.DAYS}`}`); html('#money', `$${g.money}`);
  html('#rep b', String(g.rep)); $('#rep i').style.width = `${(g.rep / G.REP) * 100}%`; $('#rep').classList.toggle('low', g.rep < 8);
  html('#shop', G.KIND_IDS.map((k) => { const ok = G.unlocked(g, k), p = G.priceOf(g, k); return `<button data-buy="${k}" style="--c:${KC(k)}" class="${buying === k ? 'sel' : ''}" ${!ok || g.money < p ? 'disabled' : ''} title="${G.KINDS[k].text}"><b>${G.KINDS[k].name}</b>${ok ? `$${p}` : `Día ${G.KINDS[k].from}`}</button>`; }).join(''));
  html('#hint', buying ? `<b>${G.KINDS[buying].name}:</b> ${G.KINDS[buying].text} Haz clic junto a la banda para ponerla. Esc cancela.` : g.towers.length ? 'Haz clic en una máquina para mejorarla. El color de la barra sobre cada caja dice qué le falta.' : '<b>Compra tu primera impresora y ponla cerca de donde entran los pliegos.</b>');
  if (moviendo !== null) html('#hint', '<b>Haz clic en el lugar nuevo.</b> Esc cancela.');
  html('#panel', panelHtml());
  const mesa = $('#mesa'), foco = (document.activeElement as HTMLElement | null)?.dataset?.card; mesa.hidden = !(g.mesa || cobro);
  html('#mesa', mesa.hidden ? '' : mesaHtml());
  if (foco) document.querySelector<HTMLElement>(`[data-card="${foco}"]`)?.focus();
}
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button'); if (!b || b.disabled) return;
  const d = b.dataset, t = g.towers.find((x) => x.id === sel);
  if (d.card) {
    const c = g.mano.find((x) => x.id === d.card)!; saltada = false;
    if (picks.includes(c.id)) picks = picks.filter((x) => x !== c.id);
    else { const libres = g.mano.filter((x) => x.txId && x.txId === c.txId && !picks.includes(x.id)); picks = [...picks, ...(libres.length && picks.length + libres.length <= 6 ? libres.map((x) => x.id) : [c.id])]; }
    return paint();
  }
  if (d.speed) return setSpeed(Number(d.speed));
  if (d.buy) { moviendo = null; buying = buying === d.buy ? null : (d.buy as G.Kind); sel = null; return paint(); }
  if (d.mejora) return act(() => G.takeMejora(g, d.mejora as G.Mejora));
  if (d.rama && t) return act(() => G.upgrade(g, t.id, d.rama as G.Rama));
  switch (d.act) {
    case 'empezar': return act(() => { G.startDay(g); if (!speed) setSpeed(1); last = Date.now(); });
    case 'jugar': return registrar();
    case 'limpiar': picks = []; return paint();
    case 'aclarar': return act(() => { const c = g.mano.find((x) => x.origin === 'aclarar')!; G.aclarar(g, c.id); picks = picks.filter((x) => x !== c.id); });
    case 'pasar': if (!saltada) { saltada = true; return paint(); } saltada = false; picks = []; return act(() => { G.jugar(g, [], Math.round(segs)); });
    case 'mover': moviendo = t!.id; sel = null; return paint();
    case 'subir': return act(() => G.upgrade(g, t!.id));
    case 'aim': return act(() => { t!.aim = t!.aim === 'primera' ? 'ultima' : 'primera'; });
    case 'vender': return act(() => { G.sell(g, t!.id); sel = null; });
    case 'soltar': sel = null; return paint();
    case 'ayuda': return help();
    case 'nuevo': if (g.over || !g.towers.length) { dlg.close(); return start(); } return dialog('<h1>¿Tiras este mes y empiezas otro?</h1><p>Se pierde lo que llevas.</p><div class="row"><button class="primary" data-act="tirar">Empezar de nuevo</button><button data-act="cerrar">Seguir con este mes</button></div>');
    case 'tirar': dlg.close(); return start();
    case 'extra': dlg.close(); return act(() => G.overtime(g));
    case 'cerrar': return dlg.close();
    case 'copiar': navigator.clipboard.writeText(resumen()).then(() => toast('Resumen copiado'), () => toast(resumen()));
  }
});
document.addEventListener('keydown', (e) => {
  if (dlg.open) return;
  if (cobro && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); return listo(); }
  if (g.mesa) { if (e.key === 'Enter' && !(e.target as HTMLElement).closest('button')) registrar(); if (e.key === 'Escape') { picks = []; paint(); } return; }
  if (e.key === 'Escape') { buying = null; sel = null; moviendo = null; paint(); }
  if (e.key === ' ') { e.preventDefault(); setSpeed(speed ? 0 : 1); }
  if (/^[0-3]$/.test(e.key)) setSpeed(Number(e.key));
});
function dialog(h: string): void {
  const was = speed; setSpeed(0); dlg.innerHTML = h; if (!dlg.open) dlg.showModal();
  dlg.onclose = () => setSpeed(was || 1);
}
function help(): void {
  dialog(`<h1>Entrega cajas, cuadra la póliza y compra máquinas</h1><ul><li>Los pliegos avanzan solos por la banda. Tus máquinas trabajan los que les pasan cerca.</li>
    <li><b>El orden importa:</b> primero impresión, luego suaje y al final pegado. Una pegadora en la entrada no sirve de nada.</li>
        <li><b>Lo que entregas te deja cartas.</b> Al terminar el día juegas una póliza: cargos y abonos deben sumar lo mismo. Eso paga tus máquinas del día siguiente.</li>
    <li>Si una venta dice <b>Paga mañana</b>, guárdala: con su cobranza arma un Ciclo completo, que paga mucho más.</li>
    <li>Cada caja incompleta te quita reputación; si llega a 0, se acabó. Además te deja un reclamo que estorba entre tus cartas.</li>
    <li>Los <b>inspectores</b> clausuran por un rato las máquinas por donde pasan. Los despacha el contador, disponible desde el día 3.</li>
    <li>En el nivel 3 cada máquina escoge una de dos versiones.</li></ul>
    <p class="muted">Espacio pausa, y en pausa sí puedes construir. Las teclas 1, 2 y 3 cambian la velocidad. Se guarda solo.</p><button class="primary" data-act="cerrar">A chambear</button>`);
}
const segProm = () => Math.round(g.jugadas.reduce((a, j) => a + j.seg, 0) / Math.max(1, g.jugadas.length));
const resumen = () => `Prototipo de torres con pólizas: ${g.over === 'gano' ? 'gané' : 'perdí'} en el día ${g.day}, reputación ${g.rep} de ${G.REP}, ${g.ok} cajas listas, ${g.bad} reclamos (${Object.entries(g.failJob).map(([j, n]) => `${n} sin ${G.JOBS[j as G.Job]}`).join(', ') || 'ninguno'}), ${g.jugadas.filter((j) => j.poliza).length} pólizas por $${g.jugadas.reduce((a, j) => a + j.money, 0)} (${POLIZAS.map((p) => [p.name, g.jugadas.filter((j) => j.poliza === p.id).length] as const).filter((q) => q[1]).map(([a, b]) => `${b} ${a}`).join(', ') || 'ninguna'}), ${segProm()} s por póliza, políticas: ${g.mejoras.map((m) => P.POLITICAS[m].name).join(', ') || 'ninguna'}, ${g.towers.length} máquinas, $${g.money} sin gastar, ${G.MAPS[g.map].name}. Semilla ${g.seed}.`;
function finish(): void {
  const s = G.stars(g); let best = 0; try { best = Math.max(g.day, Number(localStorage.getItem(BEST) ?? 0)); localStorage.setItem(BEST, String(best)); } catch { best = g.day; }
  const f = (Object.entries(g.failJob) as [G.Job, number][]).sort((a, b) => b[1] - a[1])[0];
  dialog(`<h1>${s ? ['', 'Sacaste el mes de panzazo', 'Buen mes, jefe', 'Mes impecable'][s] : `Te quedaste sin clientes el día ${g.day}`}</h1>
    <table class="tabla"><tr><td>Cajas listas</td><td>${g.ok}</td></tr><tr><td>Reclamos</td><td>${g.bad}</td></tr><tr><td>Reputación</td><td>${g.rep} de ${G.REP}</td></tr><tr><td>Cobrado en pólizas</td><td>$${g.jugadas.reduce((a, j) => a + j.money, 0)}</td></tr><tr><td>Tiempo por póliza</td><td>${segProm()} segundos</td></tr><tr><td>Tu mejor día</td><td>${best}</td></tr></table>
    <p>${f ? `Lo que más te falló fue <b>${G.JOBS[f[0]]}</b>: ${f[1]} ${f[1] === 1 ? 'caja' : 'cajas'}.` : 'Ni un solo reclamo. Enmarca este mes.'}</p>
    <div class="row">${s ? '<button class="primary" data-act="extra">Seguir en horas extra</button>' : ''}<button class="${s ? '' : 'primary'}" data-act="nuevo">Jugar otro mes</button><button data-act="copiar">Copiar resumen</button></div>`);
}

// ---------- dibujo ----------
function draw(now: number): void {
  requestAnimationFrame(draw); if (document.hidden || !g) return;
  const w = G.W * CELL, h = G.H * CELL;
  ctx.fillStyle = INK.f; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = INK.r; ctx.lineWidth = 1; ctx.beginPath();
  for (let x = 1; x < G.W; x++) { ctx.moveTo(x * CELL + .5, 0); ctx.lineTo(x * CELL + .5, h); } for (let y = 1; y < G.H; y++) { ctx.moveTo(0, y * CELL + .5); ctx.lineTo(w, y * CELL + .5); } ctx.stroke();
  const p = G.MAPS[g.map].pts;
  const line = (lw: number, c: string) => { ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.lineCap = 'square'; ctx.beginPath(); p.forEach(([x, y], i) => (i ? ctx.lineTo(px(x), px(y)) : ctx.moveTo(px(x), px(y)))); ctx.stroke(); };
  line(38, INK.s); line(34, INK.b);
  // rodillos que avanzan: se ve hacia dónde va la banda
  const off = g.running && speed && !calm ? ((g.tick + acc) / G.TPS) * 1.15 % 1 : 0;
  ctx.strokeStyle = 'rgba(86,99,107,.45)'; ctx.lineWidth = 2; ctx.lineCap = 'butt';
  for (let d = off; d < G.pathLen(g.map); d++) { const [x, y] = at(d), [x2, y2] = at(d + .12), a = Math.atan2(y2 - y, x2 - x); ctx.beginPath(); ctx.moveTo(x + Math.cos(a + 2.4) * 8, y + Math.sin(a + 2.4) * 8); ctx.lineTo(x, y); ctx.lineTo(x + Math.cos(a - 2.4) * 8, y + Math.sin(a - 2.4) * 8); ctx.stroke(); }
  label(at(0), 'Entrada'); label(at(G.pathLen(g.map)), 'Camión');
  ctx.strokeStyle = INK.g; ctx.lineWidth = 2; ctx.strokeRect(1, 1, w - 2, h - 2);

  const s = g.towers.find((t) => t.id === sel);
  const cell: [number, number] | null = mouse && [Math.floor(mouse[0] / CELL), Math.floor(mouse[1] / CELL)];
  if (s) ring(s.x, s.y, G.statsOf(g, s).range, KC(s.kind));
  for (const t of g.towers) tower(t, now);
  const mv = g.towers.find((t) => t.id === moviendo);
  if (mv && cell) { const ok = G.free(g, ...cell); ring(...cell, G.statsOf(g, mv).range, ok ? KC(mv.kind) : INK.bad); }
  if (buying && cell) { const ok = G.free(g, ...cell); ring(...cell, G.KINDS[buying].range + (g.mejoras.includes('extension') ? .35 : 0), ok ? KC(buying) : INK.bad); ctx.globalAlpha = .6; body(buying, px(cell[0]), px(cell[1]), 0, ok ? KC(buying) : INK.bad); ctx.globalAlpha = 1; }

  shots = shots.filter((q) => now - q.at < 160);
  for (const q of shots) {
    const b = g.boxes.find((x) => x.id === q.to); const [tx, ty] = b ? at(b.d) : [q.tx, q.ty], k = (now - q.at) / 160;
    ctx.globalAlpha = 1 - k; ctx.strokeStyle = JC[q.job]; ctx.lineWidth = q.job === 'P' ? 5 : 3; ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(tx, ty); ctx.stroke();
    if (q.job === 'S') { ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(tx, ty, 8 + k * 26, 0, 7); ctx.stroke(); }
  }
  ctx.globalAlpha = 1;
  for (const b of [...g.boxes].sort((a, z) => a.d - z.d)) box(b);
  floats = floats.filter((f) => now - f.at < 1300); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const f of floats) { const k = (now - f.at) / 1300; ctx.globalAlpha = 1 - k * k; ctx.font = `700 15px ${FONT}`; ctx.lineWidth = 4; ctx.strokeStyle = INK.f; ctx.strokeText(f.t, f.x, f.y - k * 24); ctx.fillStyle = f.c; ctx.fillText(f.t, f.x, f.y - k * 24); }
  ctx.globalAlpha = 1;
}
function label([x, y]: [number, number], t: string): void { ctx.font = `700 13px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const w = ctx.measureText(t).width + 12, X = Math.max(w / 2 + 3, Math.min(G.W * CELL - w / 2 - 3, x)), Y = y < 60 ? y + 32 : y - 32; ctx.fillStyle = INK.g; ctx.fillRect(X - w / 2, Y - 10, w, 20); ctx.fillStyle = INK.f; ctx.fillText(t, X, Y + 1); }
function ring(x: number, y: number, r: number, c: string): void { ctx.beginPath(); ctx.arc(px(x), px(y), r * CELL, 0, 7); ctx.globalAlpha = .12; ctx.fillStyle = c; ctx.fill(); ctx.globalAlpha = 1; ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.stroke(); }
const R = (x: number, y: number, w: number, h: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
/** Cada máquina tiene silueta propia; `k` (0 a 1) es qué tan metido va el golpe. */
function body(kind: G.Kind, x: number, y: number, k: number, c: string): void {
  R(x - 21, y - 21, 42, 42, INK.f); ctx.strokeStyle = INK.g; ctx.lineWidth = 1.5; ctx.strokeRect(x - 21, y - 21, 42, 42);
  const O = (cx: number, cy: number, r: number, f: string) => { ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fillStyle = f; ctx.fill(); };
  if (kind === 'impresora') { R(x - 16, y - 14, 32, 28, c); for (let i = 0; i < 3; i++) { O(x - 10 + i * 10, y, 5, INK.f); const a = k * 3 + i; ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 10 + i * 10, y); ctx.lineTo(x - 10 + i * 10 + Math.cos(a) * 4, y + Math.sin(a) * 4); ctx.stroke(); } }
  if (kind === 'suajadora') { R(x - 16, y + 10, 32, 6, INK.g); R(x - 15, y - 16, 4, 27, c); R(x + 11, y - 16, 4, 27, c); R(x - 15, y - 12 + k * 13, 30, 8, c); }
  if (kind === 'pegadora') { R(x - 9, y - 16, 18, 16, c); ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x - 9, y); ctx.lineTo(x + 9, y); ctx.lineTo(x, y + 9); ctx.fill(); O(x, y + 11 + k * 4, 3, '#e2b04a'); }
  if (kind === 'barnizadora') { R(x - 16, y - 13, 32, 12, c); R(x - 2, y - 1, 4, 8, INK.g); R(x - 6, y + 6, 12, 10, INK.g); ctx.globalAlpha *= .5; R(x - 13, y - 11, 12, 3, INK.f); ctx.globalAlpha = 1; }
  if (kind === 'contador') { O(x, y - 9, 7, '#d9a77c'); R(x - 11, y - 1, 22, 17, INK.g); R(x - 2, y - 1, 4, 13, c); R(x - 7, y - 11, 5, 3, INK.g); R(x + 2, y - 11, 5, 3, INK.g); }
  if (kind === 'cafetera') { R(x - 11, y - 6, 18, 20, INK.g); ctx.strokeStyle = INK.g; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x + 9, y + 3, 5, -1.5, 1.5); ctx.stroke(); ctx.strokeStyle = INK.s; ctx.lineWidth = 2; for (const i of [-6, 0]) { ctx.beginPath(); ctx.moveTo(x + i, y - 9); ctx.quadraticCurveTo(x + i + 4, y - 13, x + i, y - 17); ctx.stroke(); } }
  if (kind === 'freno') { ctx.fillStyle = '#e2b04a'; ctx.beginPath(); ctx.moveTo(x - 18, y + 9); ctx.quadraticCurveTo(x, y - 20, x + 18, y + 9); ctx.fill(); ctx.strokeStyle = INK.g; ctx.lineWidth = 4; for (const i of [-8, 0, 8]) { ctx.beginPath(); ctx.moveTo(x + i - 2, y + 8); ctx.lineTo(x + i + 2, y - 1); ctx.stroke(); } }
}
function tower(t: G.Tower, now: number): void {
  const x = px(t.x), y = px(t.y), k = calm ? 0 : Math.max(0, 1 - (now - (kick.get(t.id) ?? -999)) / 180);
  body(t.kind, x, y, k, KC(t.kind));
  for (let i = 0; i < t.lvl - 1; i++) R(x - 20 + i * 8, y - 20, 6, 6, '#e2b04a');
  if (t.id === sel) { ctx.strokeStyle = INK.sel; ctx.lineWidth = 3; ctx.strokeRect(x - 23, y - 23, 46, 46); }
  if (t.closed > 0) { ctx.save(); ctx.translate(x, y); ctx.rotate(-.35); R(-25, -8, 50, 16, INK.bad); ctx.fillStyle = INK.f; ctx.font = `700 9px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('Clausurada', 0, 1); ctx.restore(); }
}
/** La caja cambia de forma según lo que ya le hicieron: pliego, impreso, suajado y armada. */
function box(b: G.Box): void {
  const [x, y] = at(b.d), T = G.TIPOS[b.tipo], boss = b.tipo === 'dueno' || b.tipo === 'sat', r = boss ? 22 : b.tipo === 'mini' ? 8 : b.tipo === 'fondo' || b.tipo === 'premium' ? 13 : 11;
  const left = new Set(b.needs.map((n) => n[0]));
  if (T.needs[0][0] === 'C') {
    ctx.beginPath(); ctx.arc(x, y - r * .7, r * .5, 0, 7); ctx.fillStyle = '#d9a77c'; ctx.fill(); R(x - r * .7, y - r * .2, r * 1.4, r * 1.2, b.done ? INK.s : INK.bad); R(x + r * .5, y + r * .2, r * .7, r * .6, INK.g); R(x - r * .6, y - r * 1.25, r * 1.2, r * .3, INK.g);
  } else {
    const tone = b.tipo === 'premium' ? '#d3a62c' : b.tipo === 'exhibidor' ? '#3d8f89' : b.tipo === 'fondo' ? '#7a5fa8' : b.tipo === 'mini' ? '#c4621a' : '#4a78b0', face = left.has('I') ? INK.carton : tone;
    ctx.strokeStyle = INK.g; ctx.lineWidth = 1.5;
    if (b.done) { // armada, en 3D
      ctx.fillStyle = face; ctx.beginPath(); ctx.rect(x - r, y - r * .5, r * 1.5, r * 1.4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = INK.carton; ctx.beginPath(); ctx.moveTo(x - r, y - r * .5); ctx.lineTo(x - r * .5, y - r); ctx.lineTo(x + r, y - r); ctx.lineTo(x + r * .5, y - r * .5); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = INK.carton2; ctx.beginPath(); ctx.moveTo(x + r * .5, y - r * .5); ctx.lineTo(x + r, y - r); ctx.lineTo(x + r, y + r * .4); ctx.lineTo(x + r * .5, y + r * .9); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (!left.has('S')) { const q = r * .42; ctx.fillStyle = face; ctx.beginPath(); for (const [i, [a, c]] of ([[-1, -2.4], [1, -2.4], [1, -1], [2.4, -1], [2.4, 1], [1, 1], [1, 2.4], [-1, 2.4], [-1, 1], [-2.4, 1], [-2.4, -1], [-1, -1]] as const).entries()) i ? ctx.lineTo(x + a * q, y + c * q) : ctx.moveTo(x + a * q, y + c * q); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    else { R(x - r, y - r * .8, r * 2, r * 1.6, face); if (!left.has('I')) { ctx.globalAlpha = .55; R(x - r * .6, y - r * .35, r * 1.2, r * .25, INK.f); R(x - r * .6, y + r * .1, r * .8, r * .25, INK.f); ctx.globalAlpha = 1; } ctx.strokeRect(x - r, y - r * .8, r * 2, r * 1.6); }
    if (b.slow > 0) { ctx.strokeStyle = JC.P; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r + 5, 0, 7); ctx.stroke(); }
  }
  if (!b.done) { const [j, n] = b.needs[0], w = Math.max(18, r * 2.2), Y = y - r - 9; R(x - w / 2 - 1, Y - 1, w + 2, 7, INK.g); R(x - w / 2, Y, w, 5, INK.f); R(x - w / 2, Y, w * Math.min(1, n / b.max), 5, JC[j]); }
}
const pos = (e: PointerEvent): [number, number] => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
canvas.addEventListener('pointermove', (e) => { mouse = pos(e); const c = [Math.floor(mouse[0] / CELL), Math.floor(mouse[1] / CELL)]; canvas.style.cursor = buying ? 'copy' : g.towers.some((t) => t.x === c[0] && t.y === c[1]) ? 'pointer' : 'default'; });
$('#mesa').addEventListener('click', () => { if (cobro && Date.now() - cobro.at > 250) listo(); });
canvas.addEventListener('pointerleave', () => { mouse = null; });
canvas.addEventListener('pointerdown', (e) => {
  if (e.button) return; const [mx, my] = (mouse = pos(e)), x = Math.floor(mx / CELL), y = Math.floor(my / CELL), t = g.towers.find((q) => q.x === x && q.y === y);
  if (moviendo !== null) { const id = moviendo; return act(() => { G.mover(g, id, x, y); moviendo = null; sel = id; }); }
  if (t) { buying = null; sel = t.id; return paint(); }
  if (buying) { const k = buying; return act(() => { G.build(g, k, x, y); if (!e.shiftKey || g.money < G.priceOf(g, k)) buying = null; }); }
  sel = null; paint();
});
addEventListener('pagehide', save);
const prev = load();
if (prev) { g = prev; setSpeed(g.running ? 0 : 1); paint(); if (g.over) finish(); else toast(g.running ? 'Tu mes sigue donde lo dejaste, en pausa.' : 'Tu mes sigue donde lo dejaste.'); } else { start(); help(); }
setInterval(advance, 33); setInterval(() => { if (g.running && speed) save(); }, 5000); requestAnimationFrame(draw);
Object.assign(window, { proto: { get g() { return g; }, G, paint } });
