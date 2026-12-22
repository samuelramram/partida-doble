// Simulación de balance con el mazo REAL de la planta (Fase 2): el bot juega ejercicios completos por el flujo
// verdadero (tienda → planta → cierre) con la línea inicial, sin ampliar la planta.
// Mide cuánto tarda cada mes en tiempo real, cuántas cartas trae el mazo y cómo le va en el cierre.
// Corre junto con la otra simulación en `npm run sim` (SIM_RUNS=50 para algo rápido).
import { it } from 'vitest';
import { BALANCE, PLANT } from '../src/data/balance';
import { BOSSES } from '../src/data/bosses';
import { JOKERS, type JokerId } from '../src/data/jokers';
import type { PolizaId } from '../src/data/polizas';
import { checkBossRule } from '../src/core/bosses';
import { evaluateHand } from '../src/core/hand';
import { advanceRun, endMonth, leaveShop, newRun, runDiscard, runPlay, runShop, type RunState } from '../src/core/run';
import { monthDone } from '../src/core/plant/plant';
import { scoreHand } from '../src/core/scoring';
import { buyCapacitacion, buyJoker, claimBossReward, claimStarter } from '../src/core/shop';
import { humanTurn } from './bots';

const RUNS = Number(process.env.SIM_RUNS ?? 200);
const HUMANO = process.env.SIM_BOT === 'humano';
// Probar perillas sin editar balance.ts, p. ej. SIM_PLANT='{"compraLotes":20,"cartonPorLote":1}'
if (process.env.SIM_PLANT) Object.assign(PLANT, JSON.parse(process.env.SIM_PLANT));
if (process.env.SIM_TUNE) Object.assign(BALANCE, JSON.parse(process.env.SIM_TUNE));
const STEP = 60; // segundos de planta por paso del bot
const PRIORITY: JokerId[] = [
  'godin20', 'ceroDiferencias', 'conciliacion', 'archivero', 'contadorGeneral',
  'auxiliar', 'cajaChica', 'cobrador', 'proveedor', 'cfdi',
];

function subsets<T>(a: T[], min: number, max: number): T[][] {
  const out: T[][] = [];
  const rec = (i: number, cur: T[]) => {
    if (cur.length >= min) out.push([...cur]);
    if (cur.length === max) return;
    for (let j = i; j < a.length; j++) {
      cur.push(a[j]);
      rec(j + 1, cur);
      cur.pop();
    }
  };
  rec(0, []);
  return out;
}

function shopping(run: RunState, usage: Record<string, number>): RunState {
  return runShop(run, (shop0, w0) => {
    let shop = shop0;
    let w = w0;
    if (shop.starterPicks?.length) {
      const rank = (id: JokerId) => (PRIORITY.includes(id) ? PRIORITY.indexOf(id) : 99);
      ({ shop, wallet: w } = claimStarter(shop, w, [...shop.starterPicks].sort((a, b) => rank(a) - rank(b))[0]));
    }
    if (shop.bossReward && w.jokers.length < BALANCE.jokerSlots) ({ shop, wallet: w } = claimBossReward(shop, w));
    const order = shop.jokerOffers
      .map((o, i) => ({ o, i }))
      .filter(({ o }) => PRIORITY.includes(o.id))
      .sort((a, b) => PRIORITY.indexOf(a.o.id) - PRIORITY.indexOf(b.o.id));
    for (const { o, i } of order) {
      if (w.jokers.length < BALANCE.jokerSlots && w.money >= o.price) ({ shop, wallet: w } = buyJoker(shop, w, i));
    }
    const fav = Object.entries(usage).sort((a, b) => b[1] - a[1])[0]?.[0] as PolizaId | undefined;
    const reserve = w.jokers.length < BALANCE.jokerSlots ? 3 : 0;
    while (fav && w.money >= BALANCE.capacitacionPrice + reserve) w = buyCapacitacion(w, fav);
    return { shop, wallet: w };
  });
}

function bestHand(run: RunState): { ids: string[]; points: number } {
  const s = run.closing!;
  let best: string[] | null = null;
  let any: string[] | null = null;
  let bp = -1;
  const ignore = s.ignoreBossFirstHand && s.history.length === 0;
  const half = s.boss !== null && BOSSES[s.boss].ruleEffect === 'mitad';
  for (const sub of subsets(s.hand, 2, 6)) {
    const ev = evaluateHand(sub, s.puenteCap);
    if (ev.ok && !any) any = sub.map((c) => c.id);
    if (!ev.ok || !ev.balanced) continue;
    const broke = !ignore && checkBossRule(s.boss, sub) !== null;
    if (broke && !half) continue;
    const full = scoreHand(ev, { jokers: s.jokers, money: s.money, polizaLevels: s.polizaLevels, bonuses: s.bonuses }).points;
    const p = broke ? Math.floor(full / 2) : full;
    if (p > bp) {
      bp = p;
      best = sub.map((c) => c.id);
    }
  }
  return { ids: best ?? any ?? s.hand.slice(0, 2).map((c) => c.id), points: best ? bp : 0 };
}

it('simulación con la planta', () => {
  const m = (): number[][] => Array.from({ length: 13 }, () => []);
  const minutes = m();
  const deck = m();
  const handRatio = m();
  const approved = Array(13).fill(0);
  const alive = Array(13).fill(0);
  const targets = m();
  const aclarar = m();

  for (let seed = 0; seed < RUNS; seed++) {
    let run = newRun(seed * 977 + 13, 0);
    const usage: Record<string, number> = {};
    run = shopping(run, usage);
    while (run.phase === 'tienda') {
      const mes = run.mes;
      alive[mes]++;
      run = leaveShop(run, run.plant.updatedAt);
      let secs = 0;
      while (run.phase === 'planta') {
        const before = monthDone(run.plant);
        run = advanceRun(run, run.plant.updatedAt + STEP * 1000).run;
        secs += STEP;
        if (before || secs > 24 * 3600) throw new Error(`El mes ${mes} no termina`);
      }
      minutes[mes].push(secs / 60);
      const c = run.closing!;
      deck[mes].push(c.hand.length + c.drawPile.length);
      aclarar[mes].push([...c.hand, ...c.drawPile].filter((x) => x.origin === 'aclarar').length);
      targets[mes].push(c.target);
      while (HUMANO && run.closing!.status === 'jugando') {
        const t = humanTurn(run.closing!);
        if ('discard' in t) {
          run = runDiscard(run, t.discard);
          continue;
        }
        const before = run.closing!.history.length;
        run = runPlay(run, t.play);
        const last = run.closing!.history[before];
        if (last?.score.poliza) usage[last.score.poliza] = (usage[last.score.poliza] ?? 0) + 1;
      }
      while (run.closing!.status === 'jugando') {
        const { ids, points } = bestHand(run);
        if (points > 0) handRatio[mes].push(points / run.closing!.target);
        const before = run.closing!.history.length;
        run = runPlay(run, ids);
        const last = run.closing!.history[before];
        if (last?.score.poliza) usage[last.score.poliza] = (usage[last.score.poliza] ?? 0) + 1;
      }
      run = endMonth(run);
      if (run.monthLog[run.monthLog.length - 1].approved) approved[mes]++;
      if (run.phase === 'tienda') run = shopping(run, usage);
    }
  }

  const med = (x: number[], d = 2) => {
    const y = [...x].sort((a, b) => a - b);
    return y.length ? y[Math.floor(y.length / 2)].toFixed(d) : '-';
  };
  const pct = (x: number[], p: number) => {
    const y = [...x].sort((a, b) => a - b);
    return y.length ? y[Math.floor((y.length - 1) * p)].toFixed(0) : '-';
  };
  console.log(`Simulación con planta: ${RUNS} ejercicios (línea inicial, ${HUMANO ? 'bot humano' : 'bot perfecto sin descartes'})`);
  console.log('PLANTA PCT ' + JSON.stringify(Array.from({ length: 12 }, (_, i) => Math.round((100 * approved[i + 1]) / Math.max(1, alive[i + 1])))));
  for (let k = 1; k <= 12; k++) {
    console.log(
      `mes ${String(k).padStart(2)} meta ${med(targets[k], 0).padStart(5)} vivos ${String(alive[k]).padStart(3)}` +
        ` aprob ${String(Math.round((100 * approved[k]) / Math.max(1, alive[k]))).padStart(3)} %` +
        ` mano/meta ${med(handRatio[k])}` +
        ` cartas ${med(deck[k], 0)} (${pct(deck[k], 0.1)}–${pct(deck[k], 0.9)})` +
        ` aclarar ${med(aclarar[k], 0)}` +
        ` min a ×1 ${med(minutes[k], 0)} (${pct(minutes[k], 0.1)}–${pct(minutes[k], 0.9)})` +
        ` · a ×3 ${med(minutes[k].map((x) => x / 3), 1)}`,
    );
  }
}, 1800000);

void JOKERS;
