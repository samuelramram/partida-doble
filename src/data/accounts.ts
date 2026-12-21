// Catálogo de cuentas contables del juego (GDD §4).

export type AccountFamily =
  | 'activo'
  | 'pasivo'
  | 'capital'
  | 'ingreso'
  | 'costo'
  | 'gasto'
  | 'puente'
  | 'aclarar';

export const ACCOUNT_IDS = [
  'bancos',
  'clientes',
  'inventarioMP',
  'ivaAcreditable',
  'proveedores',
  'ivaTrasladado',
  'ventas',
  'costoMerma',
  'sueldos',
  'mantenimiento',
  'capitalSocial',
  'prestamoSocios',
  'cuentaPuente',
  'partidaPorAclarar',
  'diferenciaPorAclarar',
] as const;

export type AccountId = (typeof ACCOUNT_IDS)[number];

export interface AccountDef {
  name: string;
  family: AccountFamily;
}

export const ACCOUNTS: Record<AccountId, AccountDef> = {
  bancos: { name: 'Bancos', family: 'activo' },
  clientes: { name: 'Clientes', family: 'activo' },
  inventarioMP: { name: 'Inventario MP', family: 'activo' },
  ivaAcreditable: { name: 'IVA acreditable', family: 'activo' },
  proveedores: { name: 'Proveedores', family: 'pasivo' },
  ivaTrasladado: { name: 'IVA trasladado', family: 'pasivo' },
  ventas: { name: 'Ventas', family: 'ingreso' },
  costoMerma: { name: 'Costo de merma', family: 'costo' },
  sueldos: { name: 'Sueldos', family: 'gasto' },
  mantenimiento: { name: 'Mantenimiento', family: 'gasto' },
  capitalSocial: { name: 'Capital social', family: 'capital' },
  prestamoSocios: { name: 'Préstamo de socios', family: 'pasivo' },
  cuentaPuente: { name: 'Deudores / Acreedores diversos', family: 'puente' },
  partidaPorAclarar: { name: 'Partida por aclarar', family: 'aclarar' },
  diferenciaPorAclarar: { name: 'Diferencia por aclarar', family: 'aclarar' },
};
