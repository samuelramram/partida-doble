// El ejercicio fiscal (run) y su encadenamiento (GDD §2, §6). Máquina de estados pura y serializable:
// tienda → cierre → (fin de mes) → tienda | clausura | finEjercicio → nextEjercicio → tienda …
import { BALANCE, monthTarget } from '../data/balance';
import { initialBaseDeck } from '../data/baseDeck';
import { BOSSES, type BossId } from '../data/bosses';
import type { ReformId } from '../data/reforms';
import { bossTarget } from './bosses';
import { discard, playHand, startClosing, type ClosingState } from './closing';
import { generateFakeMonth, monthCards } from './fakeMonth';
import { closeMonth } from './monthEnd';
import { bossForRun, reformBonuses, reformIvaRate, rollReforms } from './reforms';
import { Rng } from './rng';
import { openShop, type ShopResult, type ShopState, type Wallet } from './shop';

export type RunPhase = 'tienda' | 'cierre' | 'clausura' | 'finEjercicio';

export interface MonthLogEntry {
  mes: number;
  score: number;
  target: number;
  approved: boolean;
  boss: BossId | null;
}

export interface LastMonth {
  mes: number;
  approved: boolean;
  score: number;
  target: number;
  utilidad: number;
  multa: number;
}

export interface EjercicioRecord {
  ejercicio: number;
  endedBy: 'clausura' | 'completo';
  mesAlcanzado: number;
  mesesAprobados: number;
  puntosTotales: number;
  reforms: ReformId[];
}

export interface RunState {
  /** Semilla visible del primer ejercicio (para repetir o compartir). */
  seed: number;
  ejercicio: number;
  mes: number;
  phase: RunPhase;
  wallet: Wallet;
  debt: number;
  reforms: ReformId[];
  closing: ClosingState | null;
  shop: ShopState | null;
  lastMonth: LastMonth | null;
  monthLog: MonthLogEntry[];
  history: EjercicioRecord[];
  rngState: number;
}

const MAX_SEED = 2 ** 31 - 1;

function rngFrom(state: number): Rng {
  const r = new Rng(0);
  r.state = state;
  return r;
}

function freshWallet(money: number, nextUid = 1): Wallet {
  return { money, jokers: [], polizaLevels: {}, baseDeck: initialBaseDeck(), carry: [], nextUid };
}

export function newRun(seed: number): RunState {
  const rng = new Rng(seed);
  const reforms = rollReforms(rng);
  const wallet = freshWallet(BALANCE.startingMoney);
  const shop = openShop(rng.int(1, MAX_SEED), wallet, { bossBeaten: false, starter: true });
  return {
    seed,
    ejercicio: 1,
    mes: 1,
    phase: 'tienda',
    wallet,
    debt: 0,
    reforms,
    closing: null,
    shop,
    lastMonth: null,
    monthLog: [],
    history: [],
    rngState: rng.state,
  };
}

function expectPhase(run: RunState, phase: RunPhase): void {
  if (run.phase !== phase) throw new Error(`Acción no válida en fase "${run.phase}"`);
}

/** Aplica una acción de tienda (comprar, vender, re-roll…). */
export function runShop(run: RunState, action: (shop: ShopState, wallet: Wallet) => ShopResult): RunState {
  expectPhase(run, 'tienda');
  if (!run.shop) throw new Error('No hay tienda abierta');
  const { shop, wallet } = action(run.shop, run.wallet);
  return { ...run, shop, wallet };
}

/** Sale de la tienda y arranca el cierre del mes. */
export function leaveShop(run: RunState): RunState {
  expectPhase(run, 'tienda');
  const rng = rngFrom(run.rngState);
  const boss = bossForRun(run.mes, run.reforms);
  const txs = generateFakeMonth(rng, { ejercicio: run.ejercicio, mes: run.mes }, boss ? BOSSES[boss].extraTx : {}, {
    ivaRate: reformIvaRate(run.reforms),
  });
  const w = run.wallet;
  const closing = startClosing({
    cards: [...monthCards(txs), ...w.baseDeck, ...w.carry],
    target: bossTarget(monthTarget(run.mes, run.ejercicio), boss),
    rngState: rng.int(1, MAX_SEED),
    idPrefix: `e${run.ejercicio}m${run.mes}`,
    jokers: w.jokers,
    money: w.money,
    polizaLevels: w.polizaLevels,
    boss,
    bonuses: reformBonuses(run.reforms),
  });
  return {
    ...run,
    phase: 'cierre',
    shop: null,
    closing,
    wallet: { ...w, carry: [] },
    rngState: rng.state,
  };
}

function activeClosing(run: RunState): ClosingState {
  expectPhase(run, 'cierre');
  if (!run.closing) throw new Error('No hay cierre en curso');
  return run.closing;
}

export function runPlay(run: RunState, cardIds: readonly string[]): RunState {
  return { ...run, closing: playHand(activeClosing(run), cardIds).state };
}

export function runDiscard(run: RunState, cardIds: readonly string[]): RunState {
  return { ...run, closing: discard(activeClosing(run), cardIds) };
}

/** Cierra el mes ya terminado: economía, arrastre, registro y siguiente fase. */
export function endMonth(run: RunState): RunState {
  const closing = activeClosing(run);
  if (closing.status === 'jugando') throw new Error('El cierre todavía está en juego');

  const res = closeMonth(closing, { money: run.wallet.money, debt: run.debt, isFinalBoss: run.mes === 12 });
  const wallet: Wallet = { ...run.wallet, money: res.money, jokers: res.jokers, carry: res.carry };
  const monthLog = [
    ...run.monthLog,
    { mes: run.mes, score: closing.score, target: closing.target, approved: res.approved, boss: closing.boss },
  ];
  const lastMonth: LastMonth = {
    mes: run.mes,
    approved: res.approved,
    score: closing.score,
    target: closing.target,
    utilidad: res.utilidad,
    multa: res.multa,
  };
  const base = { ...run, wallet, debt: res.debt, monthLog, lastMonth, closing: null };

  const record = (endedBy: EjercicioRecord['endedBy']): EjercicioRecord => ({
    ejercicio: run.ejercicio,
    endedBy,
    mesAlcanzado: run.mes,
    mesesAprobados: monthLog.filter((m) => m.approved).length,
    puntosTotales: monthLog.reduce((a, m) => a + m.score, 0),
    reforms: [...run.reforms],
  });

  if (res.clausura) return { ...base, phase: 'clausura', history: [...run.history, record('clausura')] };
  if (run.mes === 12) return { ...base, phase: 'finEjercicio', history: [...run.history, record('completo')] };

  const rng = rngFrom(run.rngState);
  const shop = openShop(rng.int(1, MAX_SEED), wallet, { bossBeaten: res.approved && closing.boss !== null });
  return { ...base, phase: 'tienda', mes: run.mes + 1, shop, rngState: rng.state };
}

/**
 * Siguiente ejercicio (GDD §6.2): se reinician comodines, niveles, mazo base, deuda y $.
 * Tras una clausura se arranca con capital reducido (§6.5).
 */
export function nextEjercicio(run: RunState): RunState {
  if (run.phase !== 'clausura' && run.phase !== 'finEjercicio') {
    throw new Error('El ejercicio todavía no termina');
  }
  const rng = rngFrom(run.rngState);
  const reforms = rollReforms(rng);
  const penalty = run.phase === 'clausura' ? BALANCE.clausuraStartPenalty : 0;
  const wallet = freshWallet(BALANCE.startingMoney - penalty, run.wallet.nextUid);
  const shop = openShop(rng.int(1, MAX_SEED), wallet, { bossBeaten: false, starter: true });
  return {
    ...run,
    ejercicio: run.ejercicio + 1,
    mes: 1,
    phase: 'tienda',
    wallet,
    debt: 0,
    reforms,
    closing: null,
    shop,
    lastMonth: null,
    monthLog: [],
    rngState: rng.state,
  };
}
