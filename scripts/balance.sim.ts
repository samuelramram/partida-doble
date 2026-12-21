// Simulación de balance: un bot juega ejercicios completos con jefes y la tienda real.
// Elige la mano de más puntos (sin descartes), compra comodines por prioridad y gasta el resto en Capacitación.
// Correr con: npm run sim
import { it } from 'vitest';
import { BALANCE, monthTarget } from '../src/data/balance';
import { initialBaseDeck } from '../src/data/baseDeck';
import { BOSSES, bossForMonth } from '../src/data/bosses';
import { JOKERS, type JokerId } from '../src/data/jokers';
import type { PolizaId } from '../src/data/polizas';
import { bossTarget, checkBossRule } from '../src/core/bosses';
import type { Card } from '../src/core/cards';
import { discard, playHand, previewHand, startClosing, type ClosingState } from '../src/core/closing';
import { isPuente } from '../src/core/cards';
import { generateFakeMonth, monthCards } from '../src/core/fakeMonth';
import { evaluateHand } from '../src/core/hand';
import { closeMonth } from '../src/core/monthEnd';
import { Rng } from '../src/core/rng';
import { scoreHand } from '../src/core/scoring';
import { buyCapacitacion, buyJoker, claimBossReward, claimStarter, openShop, type Wallet } from '../src/core/shop';

const RUNS = Number(process.env.SIM_RUNS ?? 200);
/** SIM_BOT=humano: juega folios completos (o un par de folios, o un folio con la puente), descarta estorbos, no busca combinaciones raras. */
const HUMANO = process.env.SIM_BOT === 'humano';
if (process.env.SIM_ROBO_VIEJO) Object.assign(BALANCE, { partnerBias: 0, handSideMax: 1 }); // comparar contra el robo de Fase 1
if (process.env.SIM_TUNE) Object.assign(BALANCE, JSON.parse(process.env.SIM_TUNE)); // p. ej. {"targetBase":340}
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

function shopping(rng: Rng, w: Wallet, bossBeaten: boolean, usage: Record<string, number>, starter = false): Wallet {
  let shop = openShop(rng.int(1, 1e9), w, { bossBeaten, starter });
  if (shop.starterPicks.length) {
    const rank = (id: JokerId) => (PRIORITY.includes(id) ? PRIORITY.indexOf(id) : 99);
    const pick = [...shop.starterPicks].sort((a, b) => rank(a) - rank(b))[0];
    ({ shop, wallet: w } = claimStarter(shop, w, pick));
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
  return w;
}

/** Lo que vería una persona: folios completos, dos folios juntos, un folio con la puente, o dos cartas sueltas iguales. */
function humanCandidates(s: ClosingState): string[][] {
  const groups = new Map<string, Card[]>();
  const loose: Card[] = [];
  for (const c of s.hand) {
    if (c.txId) groups.set(c.txId, [...(groups.get(c.txId) ?? []), c]);
    else if (!isPuente(c)) loose.push(c);
  }
  const folios = [...groups.values()];
  const puente = s.hand.find(isPuente);
  const out: Card[][] = [];
  folios.forEach((g, i) => {
    out.push(g);
    if (puente) out.push([...g, puente]);
    for (const h of folios.slice(i + 1)) out.push([...g, ...h]);
  });
  for (let i = 0; i < loose.length; i++) {
    for (let j = i + 1; j < loose.length; j++) {
      const [a, b] = [loose[i], loose[j]];
      if (a.side !== b.side && a.amount === b.amount) out.push([a, b]);
    }
  }
  return out.filter((h) => h.length >= BALANCE.playMin && h.length <= BALANCE.playMax).map((h) => h.map((c) => c.id));
}

/** Turno del bot humano: la mejor jugada que vería, o descartar lo que estorba, o jugar lo que sea. */
function humanTurn(s: ClosingState): { play: string[] } | { discard: string[] } {
  let best: string[] | null = null;
  let bp = -1;
  for (const ids of humanCandidates(s)) {
    const pv = previewHand(s, ids);
    if (!pv.eval.ok || !pv.eval.balanced || pv.annulled) continue;
    if (pv.score.points > bp) {
      bp = pv.score.points;
      best = ids;
    }
  }
  if (best) return { play: best };
  if (s.discardsLeft > 0) {
    const counts = new Map<string, number>();
    for (const c of s.hand) if (c.txId) counts.set(c.txId, (counts.get(c.txId) ?? 0) + 1);
    const junk = s.hand
      .filter((c) => !isPuente(c) && (!c.txId || counts.get(c.txId) === 1))
      .slice(0, BALANCE.discardMax)
      .map((c) => c.id);
    if (junk.length) return { discard: junk };
  }
  const any = s.hand.filter((c) => !isPuente(c)).slice(0, 2).map((c) => c.id);
  return { play: any.length >= 2 ? any : s.hand.slice(0, 2).map((c) => c.id) };
}

it('simulación de un ejercicio', () => {
  const approved = Array(13).fill(0);
  const alive = Array(13).fill(0);
  const ratio: number[][] = Array.from({ length: 13 }, () => []);
  const handRatio: number[][] = Array.from({ length: 13 }, () => []);

  for (let seed = 0; seed < RUNS; seed++) {
    const rng = new Rng(seed * 977 + 13);
    let w: Wallet = {
      money: BALANCE.startingMoney, jokers: [], polizaLevels: {}, baseDeck: initialBaseDeck(), carry: [], nextUid: 1,
    };
    let debt = 0;
    const usage: Record<string, number> = {};
    w = shopping(rng, w, false, usage, !process.env.SIM_SIN_ARRANQUE); // tienda de arranque

    for (let mes = 1; mes <= 12; mes++) {
      alive[mes]++;
      const boss = bossForMonth(mes);
      const target = bossTarget(monthTarget(mes), boss);
      const txs = generateFakeMonth(rng, { ejercicio: 1, mes }, boss ? BOSSES[boss].extraTx : undefined);
      const cards: Card[] = [...monthCards(txs), ...w.baseDeck, ...w.carry];
      let s = startClosing({
        cards, target, rngState: rng.int(1, 1e9), idPrefix: `m${mes}`,
        jokers: w.jokers, money: w.money, polizaLevels: w.polizaLevels, boss,
      });
      void 0;
      while (s.status === 'jugando' && HUMANO) {
        const t = humanTurn(s);
        if ('discard' in t) {
          s = discard(s, t.discard);
          continue;
        }
        const r = playHand(s, t.play);
        s = r.state;
        if (r.score.poliza) usage[r.score.poliza] = (usage[r.score.poliza] ?? 0) + 1;
      }
      while (s.status === 'jugando') {
        let best: string[] | null = null;
        let bp = -1;
        let any: string[] | null = null;
        const ignore = s.ignoreBossFirstHand && s.history.length === 0;
        for (const sub of subsets(s.hand, 2, 6)) {
          const ev = evaluateHand(sub, s.puenteCap);
          if (ev.ok && !any) any = sub.map((c) => c.id);
          if (!ev.ok || !ev.balanced) continue;
          const broke = !ignore && checkBossRule(s.boss, sub) !== null;
          const half = s.boss !== null && BOSSES[s.boss].ruleEffect === 'mitad';
          if (broke && !half) continue;
          const full = scoreHand(ev, { jokers: s.jokers, money: s.money, polizaLevels: s.polizaLevels }).points;
          const p = broke ? Math.floor(full / 2) : full;
          if (p > bp) {
            bp = p;
            best = sub.map((c) => c.id);
          }
        }
        if (!best) best = any ?? s.hand.slice(0, 2).map((c) => c.id);
        else handRatio[mes].push(bp / target);
        const r = playHand(s, best);
        s = r.state;
        if (r.score.poliza) usage[r.score.poliza] = (usage[r.score.poliza] ?? 0) + 1;
      }
      ratio[mes].push(s.score / target);
      const res = closeMonth(s, { money: w.money, debt, isFinalBoss: mes === 12 });
      if (res.approved) approved[mes]++;
      debt = res.debt;
      w = { ...w, money: res.money, carry: res.carry, jokers: res.jokers };
      if (res.clausura) break;
      w = shopping(rng, w, res.approved && boss !== null, usage);
    }
  }

  const med = (x: number[]) => {
    const y = [...x].sort((a, b) => a - b);
    return y.length ? y[Math.floor(y.length / 2)].toFixed(2) : '-';
  };
  console.log(`Simulación: ${RUNS} ejercicios (${HUMANO ? 'bot humano: folios completos y descartes' : 'bot perfecto sin descartes'})`);
  console.log('PCT ' + JSON.stringify(Array.from({ length: 12 }, (_, i) => Math.round((100 * approved[i + 1]) / Math.max(1, alive[i + 1])))));
  for (let m = 1; m <= 12; m++) {
    const boss = bossForMonth(m);
    console.log(
      `mes ${String(m).padStart(2)} meta ${String(bossTarget(monthTarget(m), boss)).padStart(5)}` +
        ` ${(boss ?? '').padEnd(7)} vivos ${String(alive[m]).padStart(3)}` +
        ` aprobados ${String(approved[m]).padStart(3)} (${Math.round((100 * approved[m]) / Math.max(1, alive[m]))} % de los vivos)` +
        ` mes/meta ${med(ratio[m])} mano/meta ${med(handRatio[m])}`,
    );
  }
}, 600000);

void JOKERS;
