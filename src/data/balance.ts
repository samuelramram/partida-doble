// Todas las constantes de balance del juego viven aquí (GDD §8). Afinables.
import type { TxKind } from './transactions';

export const BALANCE = {
  // --- Montos de cartas (GDD §1 anti-objetivos: enteros chicos, "miles") ---
  amountMin: 1,
  amountMax: 40,
  /** Montos base redondos (pedido de Samuel: el cierre se sentía "muy de sumar"). */
  amountStep: 5,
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
  bossTargetMult: { sat: 1.5, imss: 1.8, auditor: 1.45, dueno: 4 },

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
