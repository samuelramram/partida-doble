// El ejercicio fiscal (run) y su encadenamiento (GDD §2, §6). Máquina de estados pura y serializable:
// tienda → planta (pedidos) → cierre → (fin de mes) → tienda | clausura | finEjercicio → nextEjercicio → tienda …
// La planta (GDD §3) persiste entre meses y ejercicios; el mazo del cierre sale de lo que pasó en ella.
import { BALANCE, monthTarget, PLANT } from '../data/balance';
import { initialBaseDeck } from '../data/baseDeck';
import { BOSSES, type BossId } from '../data/bosses';
import type { MachineKind } from '../data/machines';
import type { ReformId } from '../data/reforms';
import { bossTarget } from './bosses';
import { discard, playHand, startClosing, type ClosingState } from './closing';
import { monthCards } from './fakeMonth';
import {
  advanceByTime,
  advancePlant,
  closePlantMonth,
  monthDone,
  newPlant,
  resumePlant,
  setPlantSpeed,
  startPlantMonth,
  type AdvanceReport,
  type Plant,
} from './plant/plant';
import type { Speed } from '../data/balance';
import { hireOperator } from './plant/crew';
import { embargoTarget, removePlantMachine } from './plant/edit';
import { closeMonth } from './monthEnd';
import { bossForRun, reformBonuses, reformIvaRate, rollReforms } from './reforms';
import { Rng } from './rng';
import { openShop, type ShopResult, type ShopState, type Wallet } from './shop';

export type RunPhase = 'tienda' | 'planta' | 'cierre' | 'clausura' | 'finEjercicio';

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
  /** La planta: persiste entre meses y ejercicios. */
  plant: Plant;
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

export function newRun(seed: number, now = 0): RunState {
  const rng = new Rng(seed);
  const reforms = rollReforms(rng);
  const wallet = freshWallet(BALANCE.startingMoney);
  const shop = openShop(rng.int(1, MAX_SEED), wallet, { bossBeaten: false, starter: true });
  const plant = newPlant(rng.int(1, MAX_SEED), now);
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
    plant,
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

/** Sale de la tienda: llegan los pedidos del mes y la planta arranca. */
export function leaveShop(run: RunState, now: number): RunState {
  expectPhase(run, 'tienda');
  const rng = rngFrom(run.rngState);
  const plant = startPlantMonth({ ...run.plant, updatedAt: now }, rng, { ejercicio: run.ejercicio, mes: run.mes });
  return { ...run, phase: 'planta', shop: null, plant, rngState: rng.state };
}

const NO_ADVANCE: AdvanceReport = { ticks: 0, lotes: 0, compras: 0, mermas: 0, completed: [] };

/**
 * Avanza la planta con el reloj real mientras la pestaña está abierta, a la velocidad elegida. Al embarcar el último
 * pedido arranca el cierre.
 * Fuera de la fase planta no hay pedidos: solo se mueve el reloj para que no se acumule tiempo regalado.
 */
export function advanceRun(run: RunState, now: number): { run: RunState; report: AdvanceReport } {
  if (run.phase !== 'planta') {
    if (now <= run.plant.updatedAt) return { run, report: NO_ADVANCE };
    return { run: { ...run, plant: { ...run.plant, updatedAt: now } }, report: NO_ADVANCE };
  }
  const r = advanceByTime(run.plant, now);
  const next = { ...run, plant: r.plant };
  return { run: monthDone(r.plant) ? startCierre(next) : next, report: r.report };
}

/** Cambia la velocidad (pausa, ×1, ×2, ×3). Lo corrido hasta `now` va a la velocidad anterior; puede arrancar el cierre. */
export function runSetSpeed(run: RunState, speed: Speed, now: number): { run: RunState; report: AdvanceReport } {
  if (run.phase !== 'planta') return { run: { ...run, plant: { ...run.plant, speed } }, report: NO_ADVANCE };
  const r = setPlantSpeed(run.plant, speed, now);
  const next = { ...run, plant: r.plant };
  return { run: monthDone(r.plant) ? startCierre(next) : next, report: r.report };
}

/** Al abrir el juego: el tiempo con la pestaña cerrada no cuenta (GDD §3.6, sin progreso offline). */
export function resumeRun(run: RunState, now: number): RunState {
  return { ...run, plant: resumePlant(run.plant, now) };
}

/** Para pruebas y el bot de balance: deja correr la planta hasta que arranque el cierre. */
export function runUntilCierre(run: RunState): RunState {
  let r = run;
  for (let guard = 0; r.phase === 'planta' && guard < 40; guard++) {
    const plant = advancePlant(r.plant, 3600).plant;
    r = { ...r, plant };
    if (monthDone(plant)) r = startCierre(r);
  }
  if (r.phase !== 'cierre') throw new Error('La planta no terminó los pedidos del mes');
  return r;
}

/** Tienda: compra una máquina; queda en el almacén de máquinas para colocarla en la nave. */
export function runBuyMachine(run: RunState, kind: MachineKind): RunState {
  expectPhase(run, 'tienda');
  const price = PLANT.machines[kind].price;
  if (run.wallet.money < price) throw new Error('No te alcanza');
  return {
    ...run,
    wallet: { ...run.wallet, money: run.wallet.money - price },
    plant: { ...run.plant, stock: [...run.plant.stock, kind] },
  };
}

/** Tienda: contrata un operador (llega sin máquina asignada; cobra nómina desde el siguiente cierre). */
export function runHireOperator(run: RunState): RunState {
  expectPhase(run, 'tienda');
  if (run.wallet.money < PLANT.operatorPrice) throw new Error('No te alcanza');
  return {
    ...run,
    wallet: { ...run.wallet, money: run.wallet.money - PLANT.operatorPrice },
    plant: { ...run.plant, operators: hireOperator(run.plant.operators) },
  };
}

/** Aplica un cambio a la planta (mover, conectar, asignar…). Se vale en cualquier fase. */
export function runPlant(run: RunState, edit: (plant: Plant) => Plant): RunState {
  return { ...run, plant: edit(run.plant) };
}

/** Los pedidos están completos: lo que pasó en la planta se vuelve el mazo del cierre. */
function startCierre(run: RunState): RunState {
  const rng = rngFrom(run.rngState);
  const boss = bossForRun(run.mes, run.reforms);
  const { plant, transactions } = closePlantMonth(
    run.plant,
    { ejercicio: run.ejercicio, mes: run.mes },
    { ivaRate: reformIvaRate(run.reforms), extra: boss ? BOSSES[boss].extraTx : {} },
  );
  const w = run.wallet;
  const closing = startClosing({
    cards: [...monthCards(transactions), ...w.baseDeck, ...w.carry],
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
    plant,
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
 * Siguiente ejercicio (GDD §6.2): se reinician comodines, niveles, mazo base, deuda y $; la planta se queda.
 * Tras una clausura (§6.5) embargan la máquina más cara que tenga repuesto; si ninguna tiene, se arranca con $ de menos.
 */
export function nextEjercicio(run: RunState): RunState {
  if (run.phase !== 'clausura' && run.phase !== 'finEjercicio') {
    throw new Error('El ejercicio todavía no termina');
  }
  const rng = rngFrom(run.rngState);
  const reforms = rollReforms(rng);
  let plant = run.plant;
  let penalty = 0;
  if (run.phase === 'clausura') {
    const target = embargoTarget(plant);
    if (target) plant = removePlantMachine(plant, target.uid);
    else penalty = BALANCE.clausuraStartPenalty;
  }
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
    plant,
    rngState: rng.state,
  };
}
