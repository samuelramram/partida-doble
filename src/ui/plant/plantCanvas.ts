// La nave en Canvas 2D (GDD §7.1): plano de 16×10, máquinas con barra de ciclo y lotes que avanzan por las bandas.
// La simulación da un tick por segundo; aquí se interpola entre ticks para que el movimiento se vea suave.
import { machineStatus, beltPoints, lotePositions, pointAt, type MachineState, type Point } from '../../core/plant/view';
import type { Plant } from '../../core/plant/plant';
import { PLANT } from '../../data/balance';
import { MACHINES, type Item } from '../../data/machines';

export const CELL = 56;
export const CANVAS_W = PLANT.gridW * CELL;
export const CANVAS_H = PLANT.gridH * CELL;
const FRAME_MS = 1000 / 30; // 30 cuadros por segundo alcanzan y cuidan a la PC de oficina

/** Color de cada material en las bandas (sobrio: cartón, tinta azul, sello violeta, verde de "listo"). */
export const ITEM_COLORS: Record<Item, string> = {
  pliego: '#a9844f',
  impreso: '#1f4e8c',
  suajado: '#5a3e8a',
  caja: '#2f6b3a',
};

export const STATE_TEXT: Record<MachineState, string> = {
  trabajando: 'Trabajando',
  sinOperador: 'Sin operador',
  esperando: 'Esperando material',
  salidaLlena: 'Salida llena',
  sinPedidos: 'Sin pedidos',
};

const INK = {
  grafito: '#1e2a33',
  suave: '#56636b',
  ficha: '#fbfcf8',
  renglon: '#c9d6c5',
  banda: '#dfe6da',
  ok: '#2f6b3a',
  pendiente: '#b7791f',
  abono: '#b3261e',
};

const STATE_COLOR: Record<MachineState, string> = {
  trabajando: INK.ok,
  sinOperador: INK.pendiente,
  esperando: INK.suave,
  salidaLlena: INK.suave, // normal cuando lo de adelante va más lento: no es alarma
  sinPedidos: INK.suave,
};

export class PlantScene {
  private ctx: CanvasRenderingContext2D;
  private plant: Plant;
  private lastTick = -1;
  private lastTickAt = 0;
  private raf = 0;
  private lastFrame = 0;
  private font: string;

  constructor(
    private canvas: HTMLCanvasElement,
    plant: Plant,
  ) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = CANVAS_W * dpr;
    canvas.height = CANVAS_H * dpr;
    canvas.style.width = `${CANVAS_W}px`;
    canvas.style.height = `${CANVAS_H}px`;
    this.ctx = canvas.getContext('2d')!;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.font = getComputedStyle(document.body).fontFamily;
    this.plant = plant;
    this.setPlant(plant);
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  setPlant(plant: Plant): void {
    if (plant.runtime.tick !== this.lastTick) {
      this.lastTick = plant.runtime.tick;
      this.lastTickAt = performance.now();
    }
    this.plant = plant;
  }

  /** Sigue viva mientras su canvas esté en la página. */
  get alive(): boolean {
    return this.canvas.isConnected;
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
  }

  private loop(now: number): void {
    if (!this.alive) return;
    this.raf = requestAnimationFrame(this.loop);
    if (document.hidden || now - this.lastFrame < FRAME_MS) return;
    this.lastFrame = now;
    this.draw(Math.min(1, (now - this.lastTickAt) / 1000));
  }

  draw(frac: number): void {
    const { ctx } = this;
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    this.drawFloor();
    // Si no hay pedidos la planta está quieta: nada que interpolar.
    const moving = this.plant.orders.some((o) => o.shipped < o.lotes);
    const f = moving ? frac : 0;
    for (const b of this.plant.layout.belts) this.drawBelt(b.uid, f);
    for (const m of this.plant.layout.machines) this.drawMachine(m.uid, f);
  }

  private drawFloor(): void {
    const { ctx } = this;
    ctx.fillStyle = INK.ficha;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.strokeStyle = INK.renglon;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 1; x < PLANT.gridW; x++) {
      ctx.moveTo(x * CELL + 0.5, 0);
      ctx.lineTo(x * CELL + 0.5, CANVAS_H);
    }
    for (let y = 1; y < PLANT.gridH; y++) {
      ctx.moveTo(0, y * CELL + 0.5);
      ctx.lineTo(CANVAS_W, y * CELL + 0.5);
    }
    ctx.stroke();
    ctx.strokeStyle = INK.grafito;
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, CANVAS_W - 2, CANVAS_H - 2);
  }

  private drawBelt(uid: string, frac: number): void {
    const { ctx, plant } = this;
    const belt = plant.layout.belts.find((b) => b.uid === uid)!;
    const pts = beltPoints(plant.layout, belt).map(([x, y]): Point => [x * CELL, y * CELL]);
    if (pts.length === 0) return;
    const from = plant.layout.machines.find((m) => m.uid === belt.from)!;
    const item = MACHINES[from.kind].output;

    // la banda: franja gris con orilla
    ctx.lineJoin = 'round';
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1]);
    ctx.strokeStyle = INK.suave;
    ctx.lineWidth = CELL * 0.4;
    ctx.stroke();
    ctx.strokeStyle = INK.banda;
    ctx.lineWidth = CELL * 0.4 - 3;
    ctx.stroke();

    // flechas de dirección, una por celda
    ctx.strokeStyle = 'rgba(86, 99, 107, 0.55)';
    ctx.lineWidth = 1.5;
    for (let i = 1; i < pts.length - 1; i++) {
      const [x, y] = pts[i];
      const [nx, ny] = pts[i + 1];
      const a = Math.atan2(ny - y, nx - x);
      const s = CELL * 0.09;
      ctx.beginPath();
      ctx.moveTo(x - Math.cos(a - 0.7) * s, y - Math.sin(a - 0.7) * s);
      ctx.lineTo(x, y);
      ctx.lineTo(x - Math.cos(a + 0.7) * s, y - Math.sin(a + 0.7) * s);
      ctx.stroke();
    }

    // los lotes en tránsito
    const rt = plant.runtime.belts[uid];
    if (!rt || !item) return;
    const transit = Math.max(1, belt.path.length) * PLANT.beltTicksPerCell;
    const size = CELL * 0.24;
    ctx.fillStyle = ITEM_COLORS[item];
    ctx.strokeStyle = INK.ficha;
    ctx.lineWidth = 1.5;
    for (const pos of lotePositions(rt.lotes, transit, frac)) {
      const [x, y] = pointAt(pts, pos);
      ctx.fillRect(x - size / 2, y - size / 2, size, size);
      ctx.strokeRect(x - size / 2, y - size / 2, size, size);
    }
  }

  private drawMachine(uid: string, frac: number): void {
    const { ctx, plant } = this;
    const m = plant.layout.machines.find((x) => x.uid === uid)!;
    const def = MACHINES[m.kind];
    const st = machineStatus(plant, uid);
    const cycle = PLANT.machines[m.kind].cycle;
    const progress = st.state === 'trabajando' ? Math.min(1, st.progress + frac / cycle) : 0;

    const pad = 4;
    const x = m.x * CELL + pad;
    const y = m.y * CELL + pad;
    const w = def.w * CELL - pad * 2;
    const h = def.h * CELL - pad * 2;
    const tall = def.h > 1;

    ctx.fillStyle = INK.ficha;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = INK.grafito;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5);
    // franja de estado a la izquierda, como el lado de las cartas
    ctx.fillStyle = STATE_COLOR[st.state];
    ctx.fillRect(x, y, 5, h);

    const tx = x + 11;
    ctx.textBaseline = 'top';
    ctx.fillStyle = INK.grafito;
    ctx.font = `700 13px ${this.font}`;
    ctx.fillText(def.name, tx, y + 6, w - 16);

    ctx.font = `600 11px ${this.font}`;
    ctx.fillStyle = STATE_COLOR[st.state];
    const stateText = STATE_TEXT[st.state];
    if (tall) {
      ctx.fillText(stateText, tx, y + 23, w - 16);
      ctx.fillStyle = st.operator || !def.needsOperator ? INK.suave : INK.pendiente;
      const who = def.needsOperator ? (st.operator ?? 'Sin operador') : m.kind === 'almacen' ? `Cartón: ${st.in}` : '';
      if (who) ctx.fillText(who, tx, y + 38, w - 16);
    } else {
      // máquina de una fila (pegadora): nombre y estado en el mismo renglón
      const nameW = ctx.measureText(def.name).width;
      ctx.fillText(` · ${st.operator ?? stateText}`, tx + nameW + 14, y + 8, w - nameW - 30);
    }

    // buffers: cuadritos de entrada y salida
    const pip = 6;
    const py = y + h - (tall ? 22 : 15);
    if (def.input && m.kind !== 'almacen') this.pips(tx, py, st.in, ITEM_COLORS[def.input], pip);
    if (def.output) this.pips(x + w - 6 - PLANT.bufferSize * (pip + 2), py, st.out, ITEM_COLORS[def.output], pip);

    // barra del ciclo
    const bx = tx;
    const bw = w - 17;
    const by = y + h - 8;
    ctx.fillStyle = INK.renglon;
    ctx.fillRect(bx, by, bw, 3);
    ctx.fillStyle = STATE_COLOR[st.state];
    ctx.fillRect(bx, by, bw * progress, 3);
  }

  private pips(x: number, y: number, n: number, color: string, size: number): void {
    const { ctx } = this;
    for (let i = 0; i < PLANT.bufferSize; i++) {
      const px = x + i * (size + 2);
      if (i < n) {
        ctx.fillStyle = color;
        ctx.fillRect(px, y, size, size);
      } else {
        ctx.strokeStyle = INK.renglon;
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, y + 0.5, size - 1, size - 1);
      }
    }
  }
}
