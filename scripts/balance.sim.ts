import { it } from 'vitest';
import { initialBaseDeck } from '../src/data/baseDeck';
import { BALANCE, monthTarget } from '../src/data/balance';
import { JOKERS, JOKER_IDS, type JokerId } from '../src/data/jokers';
import type { PolizaId } from '../src/data/polizas';
import { evaluateHand } from '../src/core/hand';
import { scoreHand } from '../src/core/scoring';
import { startClosing, playHand } from '../src/core/closing';
import { closeMonth } from '../src/core/monthEnd';
import { generateFakeMonth, monthCards } from '../src/core/fakeMonth';
import { newJoker, type JokerInstance } from '../src/core/jokers';
import { Rng } from '../src/core/rng';
import type { Card } from '../src/core/cards';
const log = (...a: unknown[]) => console.log(a.join(' '));
function subsets<T>(a: T[], min: number, max: number): T[][] {
  const out: T[][] = [];
  const rec = (i: number, cur: T[]) => {
    if (cur.length >= min) out.push([...cur]);
    if (cur.length === max) return;
    for (let j = i; j < a.length; j++) { cur.push(a[j]); rec(j + 1, cur); cur.pop(); }
  };
  rec(0, []); return out;
}
const PRIORITY: JokerId[] = ['godin20','ceroDiferencias','conciliacion','archivero','contadorGeneral','auxiliar','cajaChica','cobrador','proveedor','cfdi','contralor','becario','software','fiscalista'];
const CAP_PRICE = BALANCE.capacitacionPrice;
// Simulación de balance: un bot juega ejercicios completos (sin descartes ni jefes todavía).
// Elige la mano de más puntos, compra comodines por prioridad y gasta el resto en Capacitación.
it('simulación de un ejercicio', () => {
  const RUNS = 60;
  const reached = Array(13).fill(0); const ratio: number[][] = Array.from({length:13},()=>[]);
  for (let seed = 0; seed < RUNS; seed++) {
    const rng = new Rng(seed * 977 + 13);
    let jokers: JokerInstance[] = []; let money = BALANCE.startingMoney, debt = 0; let carry: Card[] = [];
    const levels: Partial<Record<PolizaId, number>> = {}; const usage: Record<string, number> = {};
    let uid = 0;
    { const offer = rng.shuffle([...JOKER_IDS]).slice(0, 3).sort((a,b)=>PRIORITY.indexOf(a)-PRIORITY.indexOf(b));
      for (const id of offer) if (jokers.length < 5 && money >= JOKERS[id].price && PRIORITY.indexOf(id) < 10) { money -= JOKERS[id].price; jokers.push(newJoker(id, `u${uid++}`)); } }
    for (let mes = 1; mes <= 12; mes++) {
      const target = monthTarget(mes);
      const txs = generateFakeMonth(rng, { ejercicio: 1, mes });
      let s = startClosing({ cards: [...monthCards(txs), ...initialBaseDeck(), ...carry], target, rngState: rng.int(1, 1e9), idPrefix: `m${mes}`, jokers, money, polizaLevels: levels });
      while (s.status === 'jugando') {
        let best: string[] | null = null; let bp = -1;
        for (const sub of subsets(s.hand, 2, 6)) {
          const ev = evaluateHand(sub, s.puenteCap);
          if (!ev.ok || !ev.balanced) continue;
          const p = scoreHand(ev, { jokers: s.jokers, money: s.money, polizaLevels: s.polizaLevels }).points;
          if (p > bp) { bp = p; best = sub.map(c => c.id); }
        }
        if (!best) best = s.hand.slice(0, 2).map(c => c.id);
        const r = playHand(s, best); s = r.state;
        if (r.score.poliza) usage[r.score.poliza] = (usage[r.score.poliza] ?? 0) + 1;
      }
      ratio[mes].push(s.score / target);
      const res = closeMonth(s, { money, debt, isFinalBoss: mes === 12 });
      if (res.approved) reached[mes]++;
      money = res.money; debt = res.debt; carry = res.carry; jokers = res.jokers;
      if (res.clausura) break;
      // tienda: 3 comodines al azar
      const offer = rng.shuffle([...JOKER_IDS]).slice(0, 3).sort((a,b)=>PRIORITY.indexOf(a)-PRIORITY.indexOf(b));
      for (const id of offer) if (jokers.length < 5 && money >= JOKERS[id].price && PRIORITY.indexOf(id) < 10) { money -= JOKERS[id].price; jokers.push(newJoker(id, `u${uid++}`)); }
      const fav = Object.entries(usage).sort((a,b)=>b[1]-a[1])[0]?.[0] as PolizaId | undefined;
      while (fav && money >= CAP_PRICE + (jokers.length < 5 ? 3 : 0)) { money -= CAP_PRICE; levels[fav] = (levels[fav] ?? 0) + 1; }
    }
  }
  const med = (x: number[]) => { const y=[...x].sort((a,b)=>a-b); return y.length? y[Math.floor(y.length/2)].toFixed(2) : '-'; };
  for (let m = 1; m <= 12; m++) log(`mes${m} meta ${monthTarget(m)} aprobados ${reached[m]}/${RUNS} (vivos ${ratio[m].length}) puntaje/meta mediana ${med(ratio[m])}`);
}, 600000);
