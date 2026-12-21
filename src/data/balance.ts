// Todas las constantes de balance del juego viven aquí (GDD §8). Afinables.
import type { MachineKind } from './machines';
import type { TxKind } from './transactions';

export const BALANCE = {
  // --- Montos de cartas (GDD §1 anti-objetivos: enteros chicos, "miles") ---
  amountMin: 1,
  amountMax: 40,
  /** Montos base redondos (pedido de Samuel: el cierre se sentía "muy de sumar"). */
  amountStep: 5,
  /** Tope del monto base redondo (las cartas con IVA suman hasta 33). */
  amountBaseMax: 30,
  /** Cartas de IVA de 1 a 3: IVA = ⌈base × tasa ÷ ivaCardDivisor⌉ (al 16 %: ⌈base ÷ 10⌉). */
  ivaCardMin: 1,
  ivaCardMax: 3,
  ivaCardDivisor: 1.6,
  ivaRate: 0.16,

  // --- Mano (GDD §5.1) ---
  handSize: 8,
  handsPerMonth: 4,
  discardsPerMonth: 3,
  playMin: 2,
  playMax: 6,
  discardMax: 5,

  // --- Robo (rebalanceo v0.5) ---
  /** Ningún lado (cargos o abonos) pasa de esta fracción de la mano al robar: en 8 cartas, de 3 a 5 por lado. */
  handSideMax: 0.6,
  /**
   * Al barajar, probabilidad de que una transacción viaje junta (sus contrapartes en las siguientes `partnerWindow`).
   * 0.33 ⇒ ~50 % de las transacciones quedan completas en 6 cartas seguidas (sin sesgo: ~23 %).
   */
  partnerBias: 0.33,
  partnerWindow: 5,
  /** Colores de borde que se turnan entre folios de transacción. */
  folioColors: 8,

  // --- Cuenta puente (GDD §11.1) ---
  puenteCap: 10,

  // --- Arrastre de Pendientes (GDD §11.1) ---
  pendienteMaxAge: 2, // meses arrastrándose antes de volverse Partida por aclarar
  pendienteMaxCount: 6,

  // --- Montos "feos" para cartas por aclarar ---
  uglyPrimes: [7, 11, 13, 17, 19, 23, 29, 31, 37] as readonly number[],

  // --- Meta del mes (GDD §5.3) ---
  targetBase: 320,
  /** Meta del mes 1 (pedido de Samuel: 320 apretaba sin comodines); del mes 2 en adelante sigue la curva de targetBase. */
  firstMonthTarget: 250,
  targetMonthGrowth: 1.35,
  targetEjercicioGrowth: 1.6, // provisional: el régimen completo llega en Fase 4
  /** Meta de los meses de jefe = meta del mes × esto (afinado con el bot humano de `npm run sim`: jefes ~50 %). */
  bossTargetMult: { sat: 1.5, imss: 1.8, auditor: 1.45, dueno: 6 }, // Dueño ×6 con planta (más cartas en el mazo): ~50 % con el bot humano

  // --- Inicio del ejercicio ---
  startingMoney: 6, // alcanza para 1 comodín en la tienda de arranque
  /** Al iniciar cada ejercicio eliges 1 de estos comodines comunes gratis. */
  starterPicks: 3,
  capacitacionPrice: 3,
  reformsPerEjercicio: [1, 2] as readonly [number, number],
  clausuraStartPenalty: 2, // tras una clausura, el siguiente ejercicio arranca con $2 menos

  // --- Tienda (GDD §5.5) ---
  jokerSlots: 5,
  shopJokerOffers: 3,
  shopCardOffers: 2,
  rerollBase: 2,
  rerollStep: 1, // cada re-roll sube $1 (se reinicia con cada tienda)
  depuracionPrice: 3,
  sellRatio: 0.5, // vender un comodín regresa la mitad de su precio
  rarityWeights: { comun: 3, rara: 1 },

  // --- Economía de fin de mes (llamadas del builder, docs/PLAN-fase1.md) ---
  // Cobro al aprobar (GDD §5.3, pantalla estilo Balatro; valores pedidos por Samuel)
  utilidadBase: 6,
  utilidadPerHandLeft: 1,
  utilidadPerDiscardLeft: 1,
  utilidadPerExcessStep: 1,
  utilidadExcessStep: 0.25, // +$1 por cada 25 % sobre la meta
  utilidadExcessCap: 5,
  /** Intereses: +$1 por cada interestStep ahorrados al cerrar, con tope. */
  interestStep: 5,
  interestCap: 5,
  multaBase: 5,
  multaPerShortStep: 1,
  multaShortStep: 0.2, // +$1 por cada 20 % que faltó
  clausuraDebt: 25, // deuda > esto ⇒ clausura

  // --- Generador falso de transacciones (Fase 1) ---
  fakeTxBase: 8,
  fakeTxSpread: 3, // 8..11
  fakeTxGrowthEveryMonths: 3, // +1 transacción cada 3 meses
  /** Siempre salen al menos estas; el resto se sortea con los pesos. */
  fakeTxGuaranteed: ['venta', 'compra', 'nomina'] as readonly TxKind[],
  fakeTxWeights: {
    venta: 3,
    compra: 2,
    cobranza: 2,
    pago: 1,
    nomina: 1,
    merma: 1,
    mantenimiento: 1,
  } as Readonly<Record<TxKind, number>>,
  /** Probabilidad de que una cobranza cobre una venta del mismo mes (si hay). */
  cobranzaLinkChance: 0.6,
} as const;

/** Meta de puntos para un mes (1–12) de un ejercicio (1, 2, 3…). */
export function monthTarget(mes: number, ejercicio = 1): number {
  const base = mes === 1 ? BALANCE.firstMonthTarget : BALANCE.targetBase * BALANCE.targetMonthGrowth ** (mes - 1);
  const raw = base * BALANCE.targetEjercicioGrowth ** (ejercicio - 1);
  return Math.round(raw / 10) * 10;
}

/** Velocidad de la planta: 0 = pausa. */
export type Speed = 0 | 1 | 2 | 3;

/** Balance de la planta (GDD §3, §11.5). 1 tick = 1 segundo de planta corriendo a ×1. */
export const PLANT = {
  gridW: 16,
  gridH: 10,
  // --- Tiempo (GDD §3.6): corre solo con la pestaña abierta; al cerrarla se congela ---
  /** Velocidades de la planta: pausa, ×1, ×2, ×3, sin penalización. */
  speeds: [0, 1, 2, 3] as readonly Speed[],
  /** Minutos de juego por tick: 1,800 ticks (30 min reales a ×1, 10 a ×3) = un mes de 30 días. */
  gameMinutesPerTick: 24,
  monthDays: 30,
  /** Un hueco mayor entre dos pasos del reloj (la compu se durmió con la pestaña abierta) cuenta como esto. */
  liveGapCapMs: 15 * 60 * 1000,
  /** "Mientras estabas en otra pestaña…" sale solo si pasaron al menos esto (5 min de planta). */
  awaySummaryMinTicks: 100,
  startingOperators: 3,
  operatorPrice: 4,
  /** Segundos que tarda un lote en avanzar una celda de banda. */
  beltTicksPerCell: 1,
  /** Lotes que caben en el buffer de entrada y de salida de cada máquina. */
  bufferSize: 4,
  /** Lotes de cartón que compra el almacén cada vez que se queda sin nada. */
  compraLotes: 20, // bloque 12: de 10 a 20 para que el mazo del mes quede en ~40 cartas (con 10 salían ~55)

  // --- Pedidos (GDD §3.4): 1 lote = 1,000 cajas ---
  lotesBase: 28, // carga del mes 1: ~30 min a ×1 (~10 a ×3) con la línea inicial
  lotesPerMonth: 2,
  lotesEjercicioGrowth: 1.1,
  ordersPerMonth: [2, 4] as readonly [number, number],
  orderLotesMin: 5,
  orderLotesMax: 13,
  /** Precio de venta sin IVA por lote, en miles; el pedido se redondea a múltiplos de 5 (5 a 30). */
  precioPorLote: 2.5,

  // --- Libro de la planta (GDD §4): cómo lo que pasó en piso se vuelve cartas ---
  cartonPorLote: 1, // compra de 20 lotes = 20 + IVA (mismos montos que antes, la mitad de compras y pagos)
  /** Lo que se pierde por lote mermado según en qué máquina se cayó (más adelante en la línea, más valor). */
  mermaCosto: { almacen: 0, impresora: 2, suajadora: 3, pegadora: 4, embarque: 0 } as Readonly<Record<MachineKind, number>>,
  sueldoOperador: 3, // por quincena
  nominasPorMes: 2,
  /** Ninguna transacción de la planta pasa de este monto base: si pasa, se parte en varias. */
  txChunkMax: 30,
  machines: {
    // ciclo: segundos por lote · merma: probabilidad de perder el lote · precio en la tienda
    // v0.7 (GDD §3.6): tiempos a un tercio para que la línea inicial surta el mes 1 en ~10 min reales a ×3
    almacen: { cycle: 10, merma: 0, price: 4 },
    impresora: { cycle: 40, merma: 0.06, price: 8 },
    suajadora: { cycle: 47, merma: 0.04, price: 7 },
    pegadora: { cycle: 57, merma: 0.03, price: 7 },
    embarque: { cycle: 7, merma: 0, price: 5 },
  } as Readonly<Record<MachineKind, { cycle: number; merma: number; price: number }>>,
} as const;
