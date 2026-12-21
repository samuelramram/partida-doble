import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balance';
import { initialBaseDeck } from '../data/baseDeck';
import { JOKERS, JOKER_IDS } from '../data/jokers';
import { POLIZA_BY_ID } from '../data/polizas';
import { SHOP_CARDS } from '../data/shopCards';
import { makeCard } from './cards';
import { newJoker } from './jokers';
import {
  buyCapacitacion,
  buyCard,
  buyJoker,
  claimBossReward,
  claimStarter,
  depurar,
  moveJoker,
  openShop,
  rerollShop,
  sellJoker,
  type Wallet,
} from './shop';

const wallet = (extra: Partial<Wallet> = {}): Wallet => ({
  money: 50,
  jokers: [],
  polizaLevels: {},
  baseDeck: initialBaseDeck(),
  carry: [],
  nextUid: 1,
  ...extra,
});

describe('openShop', () => {
  it('ofrece 3 comodines distintos y 2 cartas, de forma determinista', () => {
    const a = openShop(42, wallet(), { bossBeaten: false });
    const b = openShop(42, wallet(), { bossBeaten: false });
    expect(a).toEqual(b);
    expect(a.jokerOffers).toHaveLength(BALANCE.shopJokerOffers);
    expect(new Set(a.jokerOffers.map((o) => o.id)).size).toBe(a.jokerOffers.length);
    expect(a.cardOffers).toHaveLength(BALANCE.shopCardOffers);
    expect(a.rerollCost).toBe(BALANCE.rerollBase);
    expect(a.bossReward).toBeNull();
  });

  it('no ofrece comodines que ya tienes', () => {
    const owned = JOKER_IDS.slice(0, 12).map((id, i) => newJoker(id, `o${i}`));
    for (let seed = 0; seed < 20; seed++) {
      const shop = openShop(seed, wallet({ jokers: owned }), { bossBeaten: false });
      for (const o of shop.jokerOffers) expect(owned.map((j) => j.id)).not.toContain(o.id);
      expect(shop.jokerOffers.length).toBeLessThanOrEqual(2);
    }
  });

  it('vencer a un jefe agrega un comodín raro gratis', () => {
    const shop = openShop(3, wallet(), { bossBeaten: true });
    expect(shop.bossReward).not.toBeNull();
    expect(JOKERS[shop.bossReward!].rarity).toBe('rara');
  });
});

describe('comodín de arranque (inicio de ejercicio)', () => {
  it('sin arranque no hay elección', () => {
    expect(openShop(42, wallet(), { bossBeaten: false }).starterPicks).toEqual([]);
  });

  it('ofrece 3 comunes distintos que no se repiten en las ofertas', () => {
    for (let seed = 1; seed < 30; seed++) {
      const shop = openShop(seed, wallet(), { bossBeaten: false, starter: true });
      expect(shop.starterPicks).toHaveLength(BALANCE.starterPicks);
      expect(new Set(shop.starterPicks).size).toBe(BALANCE.starterPicks);
      for (const id of shop.starterPicks) {
        expect(JOKERS[id].rarity).toBe('comun');
        expect(shop.jokerOffers.map((o) => o.id)).not.toContain(id);
      }
    }
  });

  it('tomar uno es gratis y cierra la elección', () => {
    const shop = openShop(7, wallet({ money: 0 }), { bossBeaten: false, starter: true });
    const pick = shop.starterPicks[1];
    const r = claimStarter(shop, wallet({ money: 0 }), pick);
    expect(r.wallet.money).toBe(0);
    expect(r.wallet.jokers.map((j) => j.id)).toEqual([pick]);
    expect(r.shop.starterPicks).toEqual([]);
    expect(() => claimStarter(r.shop, r.wallet, shop.starterPicks[0])).toThrow();
  });

  it('no deja tomar uno que no se ofreció', () => {
    const shop = openShop(7, wallet(), { bossBeaten: false, starter: true });
    const other = JOKER_IDS.find((id) => !shop.starterPicks.includes(id))!;
    expect(() => claimStarter(shop, wallet(), other)).toThrow();
  });
});

describe('comprar y vender comodines', () => {
  it('comprar cobra el precio, agrega el comodín y marca vendido', () => {
    const w = wallet();
    const shop = openShop(1, w, { bossBeaten: false });
    const offer = shop.jokerOffers[0];
    const r = buyJoker(shop, w, 0);
    expect(r.wallet.money).toBe(50 - offer.price);
    expect(r.wallet.jokers.map((j) => j.id)).toEqual([offer.id]);
    expect(r.wallet.jokers[0].uid).toBe('j1');
    expect(r.wallet.nextUid).toBe(2);
    expect(r.shop.jokerOffers[0].sold).toBe(true);
    expect(() => buyJoker(r.shop, r.wallet, 0)).toThrow();
    expect(w.jokers).toEqual([]); // no muta
  });

  it('no se puede comprar sin lana ni con los espacios llenos', () => {
    const shop = openShop(1, wallet(), { bossBeaten: false });
    expect(() => buyJoker(shop, wallet({ money: 0 }), 0)).toThrow();
    const full = ['contralor', 'becario', 'software', 'cfdi', 'cobrador'].map((id, i) =>
      newJoker(id as (typeof JOKER_IDS)[number], `f${i}`),
    );
    const shop2 = openShop(1, wallet({ jokers: full }), { bossBeaten: false });
    expect(full).toHaveLength(BALANCE.jokerSlots);
    expect(() => buyJoker(shop2, wallet({ jokers: full }), 0)).toThrow();
  });

  it('vender da la mitad del precio (hacia abajo)', () => {
    const w = sellJoker(wallet({ money: 0, jokers: [newJoker('godin20', 'g')] }), 'g');
    expect(w.jokers).toEqual([]);
    expect(w.money).toBe(Math.floor(JOKERS.godin20.price / 2));
    expect(() => sellJoker(w, 'g')).toThrow();
  });

  it('reclamar el premio del jefe es gratis y solo una vez', () => {
    const w = wallet({ money: 0 });
    const shop = openShop(3, w, { bossBeaten: true });
    const r = claimBossReward(shop, w);
    expect(r.wallet.money).toBe(0);
    expect(r.wallet.jokers.map((j) => j.id)).toEqual([shop.bossReward]);
    expect(() => claimBossReward(r.shop, r.wallet)).toThrow();
  });
});

describe('re-roll', () => {
  it('cobra, cambia las ofertas de comodines y sube de precio', () => {
    const w = wallet();
    const shop = openShop(9, w, { bossBeaten: false });
    const r = rerollShop(shop, w);
    expect(r.wallet.money).toBe(50 - BALANCE.rerollBase);
    expect(r.shop.rerollCost).toBe(BALANCE.rerollBase + BALANCE.rerollStep);
    expect(r.shop.jokerOffers).not.toEqual(shop.jokerOffers);
    expect(r.shop.cardOffers).toEqual(shop.cardOffers);
    expect(() => rerollShop(shop, wallet({ money: 1 }))).toThrow();
  });
});

describe('Capacitación', () => {
  it('sube un nivel la póliza y cobra', () => {
    const w = buyCapacitacion(wallet(), 'ventas');
    expect(w.polizaLevels.ventas).toBe(1);
    expect(w.money).toBe(50 - BALANCE.capacitacionPrice);
    expect(buyCapacitacion(w, 'ventas').polizaLevels.ventas).toBe(2);
    expect(POLIZA_BY_ID.ventas.levelChips).toBeGreaterThan(0);
    expect(() => buyCapacitacion(wallet({ money: 0 }), 'ventas')).toThrow();
  });
});

describe('cartas permanentes y depuración', () => {
  it('comprar una carta la agrega al mazo base con id nuevo', () => {
    const w = wallet();
    const shop = openShop(4, w, { bossBeaten: false });
    const key = shop.cardOffers[0].key;
    const r = buyCard(shop, w, 0);
    expect(r.wallet.baseDeck).toHaveLength(w.baseDeck.length + 1);
    const added = r.wallet.baseDeck[r.wallet.baseDeck.length - 1];
    expect(added.origin).toBe('base');
    expect(added.account).toBe(SHOP_CARDS[key].account);
    expect(r.wallet.money).toBe(50 - SHOP_CARDS[key].price);
    expect(() => buyCard(r.shop, r.wallet, 0)).toThrow();
  });

  it('depuración quita una carta del mazo base o del arrastre', () => {
    const aclarar = makeCard('pa1', 'partidaPorAclarar', 'C', 13, { origin: 'aclarar' });
    const w = wallet({ carry: [aclarar] });
    const w1 = depurar(w, 'pa1');
    expect(w1.carry).toEqual([]);
    expect(w1.money).toBe(50 - BALANCE.depuracionPrice);
    const w2 = depurar(w1, 'base-capital');
    expect(w2.baseDeck.map((c) => c.id)).not.toContain('base-capital');
    expect(() => depurar(w2, 'no-existe')).toThrow();
  });
});

describe('reordenar comodines', () => {
  const three = () => wallet({ jokers: [newJoker('auxiliar', 'a'), newJoker('cfdi', 'b'), newJoker('godin20', 'c')] });

  it('mueve a la izquierda o derecha', () => {
    expect(moveJoker(three(), 'b', -1).jokers.map((j) => j.uid)).toEqual(['b', 'a', 'c']);
    expect(moveJoker(three(), 'b', 1).jokers.map((j) => j.uid)).toEqual(['a', 'c', 'b']);
  });

  it('en la orilla no hace nada; uid ajeno truena', () => {
    expect(moveJoker(three(), 'a', -1).jokers.map((j) => j.uid)).toEqual(['a', 'b', 'c']);
    expect(moveJoker(three(), 'c', 1).jokers.map((j) => j.uid)).toEqual(['a', 'b', 'c']);
    expect(() => moveJoker(three(), 'z', 1)).toThrow();
  });
});
