// Tienda entre meses (GDD §5.5, §11.2): comodines, re-roll, Capacitación, cartas permanentes y depuración.
// Funciones puras: cada compra regresa tienda y cartera nuevas.
import { BALANCE } from '../data/balance';
import { JOKERS, JOKER_IDS, type JokerId } from '../data/jokers';
import type { PolizaId } from '../data/polizas';
import { SHOP_CARDS, SHOP_CARD_KEYS, type ShopCardKey } from '../data/shopCards';
import { makeCard, makePuente, type Card } from './cards';
import { newJoker, type JokerInstance } from './jokers';
import { Rng } from './rng';

/** Lo que el jugador trae entre meses. */
export interface Wallet {
  money: number;
  jokers: JokerInstance[];
  polizaLevels: Partial<Record<PolizaId, number>>;
  baseDeck: Card[];
  /** Pendientes y cartas por aclarar que pasan al siguiente mes. */
  carry: Card[];
  /** Contador para ids nuevos (comodines y cartas compradas). */
  nextUid: number;
}

export interface JokerOffer {
  id: JokerId;
  price: number;
  sold: boolean;
}

export interface CardOffer {
  key: ShopCardKey;
  sold: boolean;
}

export interface ShopState {
  jokerOffers: JokerOffer[];
  cardOffers: CardOffer[];
  rerollCost: number;
  /** Comodín raro gratis por vencer al jefe (null si no hay o ya se reclamó). */
  bossReward: JokerId | null;
  /** Al iniciar el ejercicio: comodines comunes para elegir 1 gratis (vacío si no toca o ya se eligió). */
  starterPicks: JokerId[];
  rngState: number;
}

export interface ShopResult {
  shop: ShopState;
  wallet: Wallet;
}

function rngFrom(state: number): Rng {
  const r = new Rng(0);
  r.state = state;
  return r;
}

/** Sorteo ponderado por rareza, sin repetir ni ofrecer comodines que ya tienes. */
function drawJokers(rng: Rng, owned: readonly JokerInstance[], n: number, exclude: JokerId[] = []): JokerId[] {
  const pool = JOKER_IDS.filter((id) => !owned.some((j) => j.id === id) && !exclude.includes(id));
  const out: JokerId[] = [];
  while (out.length < n && pool.length > 0) {
    const weights = pool.map((id) => BALANCE.rarityWeights[JOKERS[id].rarity]);
    let roll = rng.next() * weights.reduce((a, b) => a + b, 0);
    let i = 0;
    while (roll >= weights[i]) roll -= weights[i++];
    out.push(pool.splice(i, 1)[0]);
  }
  return out;
}

function offersFor(ids: JokerId[]): JokerOffer[] {
  return ids.map((id) => ({ id, price: JOKERS[id].price, sold: false }));
}

export function openShop(rngState: number, wallet: Wallet, ctx: { bossBeaten: boolean; starter?: boolean }): ShopState {
  const rng = rngFrom(rngState);
  const starterPicks = ctx.starter
    ? rng
        .shuffle(JOKER_IDS.filter((id) => JOKERS[id].rarity === 'comun' && !wallet.jokers.some((j) => j.id === id)))
        .slice(0, BALANCE.starterPicks)
    : [];
  const jokerIds = drawJokers(rng, wallet.jokers, BALANCE.shopJokerOffers, starterPicks);
  const cardKeys = rng.shuffle(SHOP_CARD_KEYS).slice(0, BALANCE.shopCardOffers);
  let bossReward: JokerId | null = null;
  if (ctx.bossBeaten) {
    const rares = JOKER_IDS.filter(
      (id) => JOKERS[id].rarity === 'rara' && !wallet.jokers.some((j) => j.id === id) && !jokerIds.includes(id),
    );
    bossReward = rares.length > 0 ? rng.pick(rares) : null;
  }
  return {
    jokerOffers: offersFor(jokerIds),
    cardOffers: cardKeys.map((key) => ({ key, sold: false })),
    rerollCost: BALANCE.rerollBase,
    bossReward,
    starterPicks,
    rngState: rng.state,
  };
}

function pay(wallet: Wallet, amount: number): Wallet {
  if (wallet.money < amount) throw new Error('No alcanza la lana');
  return { ...wallet, money: wallet.money - amount };
}

function addJoker(wallet: Wallet, id: JokerId): Wallet {
  if (wallet.jokers.length >= BALANCE.jokerSlots) throw new Error('Ya no caben más comodines');
  return {
    ...wallet,
    jokers: [...wallet.jokers, newJoker(id, `j${wallet.nextUid}`)],
    nextUid: wallet.nextUid + 1,
  };
}

export function buyJoker(shop: ShopState, wallet: Wallet, index: number): ShopResult {
  const offer = shop.jokerOffers[index];
  if (!offer || offer.sold) throw new Error('Esa oferta ya no está');
  if (wallet.jokers.length >= BALANCE.jokerSlots) throw new Error('Ya no caben más comodines');
  const w = addJoker(pay(wallet, offer.price), offer.id);
  const jokerOffers = shop.jokerOffers.map((o, i) => (i === index ? { ...o, sold: true } : o));
  return { shop: { ...shop, jokerOffers }, wallet: w };
}

export function claimBossReward(shop: ShopState, wallet: Wallet): ShopResult {
  if (!shop.bossReward) throw new Error('No hay premio de jefe');
  return { shop: { ...shop, bossReward: null }, wallet: addJoker(wallet, shop.bossReward) };
}

/** Comodín de arranque: uno de los ofrecidos, gratis; los otros se van. */
export function claimStarter(shop: ShopState, wallet: Wallet, id: JokerId): ShopResult {
  if (!(shop.starterPicks ?? []).includes(id)) throw new Error('Ese comodín no está en la elección de arranque');
  return { shop: { ...shop, starterPicks: [] }, wallet: addJoker(wallet, id) };
}

export function sellJoker(wallet: Wallet, uid: string): Wallet {
  const j = wallet.jokers.find((x) => x.uid === uid);
  if (!j) throw new Error('Ese comodín no está');
  return {
    ...wallet,
    jokers: wallet.jokers.filter((x) => x.uid !== uid),
    money: wallet.money + Math.floor(JOKERS[j.id].price * BALANCE.sellRatio),
  };
}

export function rerollShop(shop: ShopState, wallet: Wallet): ShopResult {
  const w = pay(wallet, shop.rerollCost);
  const rng = rngFrom(shop.rngState);
  const ids = drawJokers(rng, wallet.jokers, BALANCE.shopJokerOffers, [
    ...(shop.bossReward ? [shop.bossReward] : []),
    ...(shop.starterPicks ?? []),
  ]);
  return {
    shop: { ...shop, jokerOffers: offersFor(ids), rerollCost: shop.rerollCost + BALANCE.rerollStep, rngState: rng.state },
    wallet: w,
  };
}

export function buyCapacitacion(wallet: Wallet, poliza: PolizaId): Wallet {
  const w = pay(wallet, BALANCE.capacitacionPrice);
  return { ...w, polizaLevels: { ...w.polizaLevels, [poliza]: (w.polizaLevels[poliza] ?? 0) + 1 } };
}

export function buyCard(shop: ShopState, wallet: Wallet, index: number): ShopResult {
  const offer = shop.cardOffers[index];
  if (!offer || offer.sold) throw new Error('Esa oferta ya no está');
  const def = SHOP_CARDS[offer.key];
  const w = pay(wallet, def.price);
  const id = `b${w.nextUid}-${offer.key}`;
  const card = def.side === null ? makePuente(id) : makeCard(id, def.account, def.side, def.amount, { origin: 'base' });
  const cardOffers = shop.cardOffers.map((o, i) => (i === index ? { ...o, sold: true } : o));
  return {
    shop: { ...shop, cardOffers },
    wallet: { ...w, baseDeck: [...w.baseDeck, card], nextUid: w.nextUid + 1 },
  };
}

/** "Depuración de cuentas": saca una carta del mazo base o del arrastre. */
export function depurar(wallet: Wallet, cardId: string): Wallet {
  const inBase = wallet.baseDeck.some((c) => c.id === cardId);
  const inCarry = wallet.carry.some((c) => c.id === cardId);
  if (!inBase && !inCarry) throw new Error('Esa carta no está en el mazo');
  const w = pay(wallet, BALANCE.depuracionPrice);
  return {
    ...w,
    baseDeck: w.baseDeck.filter((c) => c.id !== cardId),
    carry: w.carry.filter((c) => c.id !== cardId),
  };
}

/** Cambia el orden de un comodín (se aplican de izquierda a derecha). Gratis. */
export function moveJoker(wallet: Wallet, uid: string, dir: -1 | 1): Wallet {
  const i = wallet.jokers.findIndex((j) => j.uid === uid);
  if (i < 0) throw new Error('Ese comodín no está');
  const k = i + dir;
  if (k < 0 || k >= wallet.jokers.length) return wallet;
  const jokers = [...wallet.jokers];
  [jokers[i], jokers[k]] = [jokers[k], jokers[i]];
  return { ...wallet, jokers };
}
