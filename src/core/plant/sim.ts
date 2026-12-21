// Simulación de la planta por tick (GDD §3.6). 1 tick = 1 s de planta corriendo. Pura y determinista:
// el mismo runtime + layout + contexto + ticks dan siempre lo mismo, en un tramo o en varios.
import { PLANT } from '../../data/balance';
import { MACHINES, type MachineKind } from '../../data/machines';
import { Rng } from '../rng';
import type { Layout } from './layout';

export type SimConfig = {
  beltTicksPerCell: number;
  bufferSize: number;
  compraLotes: number;
  machines: Readonly<Record<MachineKind, { cycle: number; merma: number }>>;
};

export interface MachineRt {
  /** Lotes esperando entrar (en el almacén: cartón en existencia). */
  in: number;
  /** Lotes terminados esperando banda. */
  out: number;
  /** Ticks del ciclo en curso; 0 = parada. */
  t: number;
  /** Lotes procesados en total (incluye merma). */
  done: number;
  /** Siguiente banda de salida a la que le toca (reparto parejo). */
  rr: number;
}

export interface BeltRt {
  /** Ticks que le faltan a cada lote para llegar, del más adelantado al más atrasado. */
  lotes: number[];
}

export interface Runtime {
  tick: number;
  rngState: number;
  machines: Record<string, MachineRt>;
  belts: Record<string, BeltRt>;
}

export type SimEvent =
  | { type: 'compra'; tick: number; lotes: number }
  | { type: 'merma'; tick: number; kind: MachineKind; uid: string }
  | { type: 'embarcado'; tick: number };

export interface SimContext {
  /** Máquinas con operador asignado. */
  staffed: ReadonlySet<string>;
  /** Lotes que faltan por surtir. En 0 el almacén no compra y el embarque no arranca más. */
  demand: number;
}

const idle = (): MachineRt => ({ in: 0, out: 0, t: 0, done: 0, rr: 0 });

export function newRuntime(layout: Layout, seed: number): Runtime {
  return sync({ tick: 0, rngState: seed >>> 0, machines: {}, belts: {} }, layout);
}

/** Alinea el runtime con el layout actual, en su orden: lo nuevo arranca vacío y lo quitado se olvida. */
function sync(rt: Runtime, layout: Layout): Runtime {
  const machines: Record<string, MachineRt> = {};
  for (const m of layout.machines) machines[m.uid] = rt.machines[m.uid] ? { ...rt.machines[m.uid] } : idle();
  const belts: Record<string, BeltRt> = {};
  for (const b of layout.belts) belts[b.uid] = { lotes: [...(rt.belts[b.uid]?.lotes ?? [])] };
  return { ...rt, machines, belts };
}

export function runTicks(
  runtime: Runtime,
  layout: Layout,
  ctx: SimContext,
  ticks: number,
  cfg: SimConfig = PLANT,
): { runtime: Runtime; events: SimEvent[] } {
  const rt = sync(runtime, layout);
  const rng = new Rng(rt.rngState);
  const events: SimEvent[] = [];
  const outgoing = new Map<string, string[]>();
  for (const b of layout.belts) outgoing.set(b.from, [...(outgoing.get(b.from) ?? []), b.uid]);
  const beltInfo = new Map(layout.belts.map((b) => [b.uid, { to: b.to, len: Math.max(1, b.path.length) }]));

  // Lo que falta surtir, descontando lo que ya va en el embarque.
  let remaining = ctx.demand;
  for (const m of layout.machines) if (MACHINES[m.kind].output === null && rt.machines[m.uid].t > 0) remaining--;

  for (let i = 0; i < ticks; i++) {
    const tick = ++rt.tick;

    // 1) Bandas: avanzan y la punta entrega si cabe.
    for (const [uid, belt] of Object.entries(rt.belts)) {
      for (let k = 0; k < belt.lotes.length; k++) if (belt.lotes[k] > 0) belt.lotes[k]--;
      const target = rt.machines[beltInfo.get(uid)!.to];
      if (belt.lotes.length > 0 && belt.lotes[0] === 0 && target.in < cfg.bufferSize) {
        belt.lotes.shift();
        target.in++;
      }
    }

    // 2) Máquinas: compran, terminan y arrancan ciclos.
    for (const m of layout.machines) {
      const s = rt.machines[m.uid];
      const def = MACHINES[m.kind];
      const stats = cfg.machines[m.kind];
      if (m.kind === 'almacen' && s.in === 0 && s.t === 0 && remaining > 0) {
        s.in = cfg.compraLotes;
        events.push({ type: 'compra', tick, lotes: cfg.compraLotes });
      }
      if (s.t > 0 && ++s.t >= stats.cycle) {
        s.t = 0;
        s.done++;
        if (stats.merma > 0 && rng.next() < stats.merma) {
          events.push({ type: 'merma', tick, kind: m.kind, uid: m.uid });
        } else if (def.output === null) {
          events.push({ type: 'embarcado', tick });
        } else {
          s.out++;
        }
      }
      const canWork = !def.needsOperator || ctx.staffed.has(m.uid);
      const room = def.output === null ? remaining > 0 : s.out < cfg.bufferSize;
      if (s.t === 0 && s.in > 0 && room && canWork) {
        s.in--;
        s.t = 1;
        if (def.output === null) remaining--;
      }
    }

    // 3) Salidas: cada máquina suelta un lote a la siguiente banda con lugar (reparto parejo).
    for (const m of layout.machines) {
      const s = rt.machines[m.uid];
      const outs = outgoing.get(m.uid);
      if (!outs || s.out === 0) continue;
      for (let k = 0; k < outs.length; k++) {
        const idx = (s.rr + k) % outs.length;
        const belt = rt.belts[outs[idx]];
        const { len } = beltInfo.get(outs[idx])!;
        const transit = len * cfg.beltTicksPerCell;
        const last = belt.lotes[belt.lotes.length - 1];
        if (belt.lotes.length < len && (last === undefined || last <= transit - cfg.beltTicksPerCell)) {
          belt.lotes.push(transit);
          s.out--;
          s.rr = (idx + 1) % outs.length;
          break;
        }
      }
    }
  }
  rt.rngState = rng.state;
  return { runtime: rt, events };
}
