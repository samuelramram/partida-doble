// Cartas permanentes que se compran en la tienda para el mazo base (GDD §5.5).
import type { AccountId } from './accounts';

export interface ShopCardDef {
  name: string;
  account: AccountId;
  /** null = cuenta puente. */
  side: 'C' | 'A' | null;
  amount: number;
  price: number;
}

export const SHOP_CARD_KEYS = ['capital15', 'socios10', 'aportacion12', 'puente'] as const;
export type ShopCardKey = (typeof SHOP_CARD_KEYS)[number];

export const SHOP_CARDS: Record<ShopCardKey, ShopCardDef> = {
  capital15: { name: 'Aumento de capital', account: 'capitalSocial', side: 'A', amount: 15, price: 3 },
  socios10: { name: 'Préstamo de socios', account: 'prestamoSocios', side: 'A', amount: 10, price: 3 },
  aportacion12: { name: 'Aportación en efectivo', account: 'bancos', side: 'C', amount: 10, price: 3 },
  puente: { name: 'Cuenta puente extra', account: 'cuentaPuente', side: null, amount: 0, price: 5 },
};
