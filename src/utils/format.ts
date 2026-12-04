import {
  CartItem,
  DiscountConfig,
  Outlet,
  PosDatabase,
  Product,
  ShiftRecord,
  StoreSettings,
  Transaction,
} from '../types/pos';

export function localDateStr(dateInput: Date | string = new Date()): string {
  const d = new Date(dateInput);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function rp(num: number): string {
  const val = Math.round(Number(num) || 0);
  const sign = val < 0 ? '-' : '';
  return `${sign}Rp ${Math.abs(val).toLocaleString('id-ID')}`;
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  return (
    d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) +
    ' ' +
    d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
  );
}

export function fmtTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  return new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function getActiveOutlet(db: PosDatabase): Outlet {
  const found = db.outlets.find((o) => o.id === db.activeOutletId);
  if (found) return found;
  if (db.outlets.length > 0) return db.outlets[0];
  return {
    id: 'out_1',
    code: 'MAIN',
    name: db.settings.outletName || 'Outlet Utama',
    address: db.settings.address || '',
    phone: db.settings.phone || '',
    receiptFooter: db.settings.receiptFooter || '',
    taxEnabled: db.settings.taxEnabled,
    taxName: db.settings.taxName,
    taxRate: db.settings.taxRate,
    serviceEnabled: db.settings.serviceEnabled,
    serviceName: db.settings.serviceName,
    serviceRate: db.settings.serviceRate,
    receiptWidth: db.settings.receiptWidth || '58mm',
    isActive: true,
  };
}

export function buildSettingsForOutlet(
  storeName: string,
  outlet: Outlet,
  storeLogo?: string
): StoreSettings {
  return {
    storeName: storeName || 'HWS POS',
    storeLogo,
    outletName: outlet.name,
    address: outlet.address,
    phone: outlet.phone,
    receiptFooter: outlet.receiptFooter,
    receiptLogo: outlet.receiptLogo || storeLogo,
    receiptLogoSize: outlet.receiptLogoSize || 'md',
    receiptLogoGrayscale: outlet.receiptLogoGrayscale ?? false,
    receiptHeaderNote: outlet.receiptHeaderNote || '',
    receiptShowStoreName: outlet.receiptShowStoreName ?? true,
    receiptShowAddress: outlet.receiptShowAddress ?? true,
    receiptShowCashier: outlet.receiptShowCashier ?? true,
    receiptShowCustomer: outlet.receiptShowCustomer ?? true,
    receiptAutoPrint: outlet.receiptAutoPrint ?? false,
    receiptCopies: outlet.receiptCopies === 2 ? 2 : 1,
    taxEnabled: outlet.taxEnabled,
    taxName: outlet.taxName,
    taxRate: outlet.taxRate,
    serviceEnabled: outlet.serviceEnabled,
    serviceName: outlet.serviceName,
    serviceRate: outlet.serviceRate,
    receiptWidth: outlet.receiptWidth,
  };
}

export function getEffectiveSettings(db: PosDatabase): StoreSettings {
  const outlet = getActiveOutlet(db);
  return buildSettingsForOutlet(
    db.settings.storeName,
    outlet,
    db.settings.storeLogo
  );
}

export function isProductAvailableInOutlet(
  product: Product,
  outletId: string
): boolean {
  if (!product.outletIds || product.outletIds.length === 0) return true;
  return product.outletIds.includes(outletId);
}

export function getProductStockForOutlet(
  product: Product,
  outletId: string
): number {
  if (product.stockByOutlet && typeof product.stockByOutlet[outletId] === 'number') {
    return product.stockByOutlet[outletId];
  }
  return product.stock ?? 0;
}

export function getProductDiscount(product: Product): number {
  const raw = Number(product.discountNominal) || 0;
  return Math.max(0, Math.min(Number(product.price) || 0, Math.round(raw)));
}

export function getProductFinalPrice(product: Product): number {
  return Math.max(0, (Number(product.price) || 0) - getProductDiscount(product));
}

export interface CalculatedTotals {
  subtotal: number;
  discountAmount: number;
  discountLabel: string;
  serviceAmount: number;
  taxAmount: number;
  total: number;
  totalCost: number;
}

export function calculateTotals(
  items: CartItem[],
  discountObj: DiscountConfig,
  settings: StoreSettings
): CalculatedTotals {
  const subtotal = items.reduce((sum, it) => {
    const line = Math.max(0, it.unitPrice * it.qty - (it.itemDiscount || 0));
    return sum + line;
  }, 0);

  let discountAmount = 0;
  let discountLabel = '';
  if (discountObj && discountObj.value > 0) {
    if (discountObj.type === 'percent') {
      discountAmount = Math.round((subtotal * Math.min(100, discountObj.value)) / 100);
      discountLabel = `Diskon ${discountObj.value}%`;
    } else {
      discountAmount = Math.min(subtotal, Math.round(discountObj.value));
      discountLabel = 'Diskon Nominal';
    }
  }

  const afterDisc = Math.max(0, subtotal - discountAmount);
  const serviceAmount = settings.serviceEnabled
    ? Math.round((afterDisc * (Number(settings.serviceRate) || 0)) / 100)
    : 0;
  const taxBase = afterDisc + serviceAmount;
  const taxAmount = settings.taxEnabled
    ? Math.round((taxBase * (Number(settings.taxRate) || 0)) / 100)
    : 0;
  const total = afterDisc + serviceAmount + taxAmount;
  const totalCost = items.reduce((s, it) => s + (it.unitCost || 0) * it.qty, 0);

  return { subtotal, discountAmount, discountLabel, serviceAmount, taxAmount, total, totalCost };
}

export interface ShiftMetrics {
  trxs: Transaction[];
  cashSales: number;
  nonCashSales: number;
  cashIn: number;
  cashOut: number;
  expectedCash: number;
  byMethod: Record<string, number>;
  totalSales: number;
}

export function computeShiftMetrics(sh: ShiftRecord, allTransactions: Transaction[]): ShiftMetrics {
  const trxs = allTransactions.filter((t) => t.shiftId === sh.id && t.status === 'COMPLETED');
  let cashSales = 0;
  let nonCashSales = 0;
  const byMethod: Record<string, number> = {};

  trxs.forEach((t) => {
    let trxCashPaid = 0;
    t.payments.forEach((p) => {
      if (p.method === 'Tunai') {
        trxCashPaid += p.amount;
      } else {
        nonCashSales += p.amount;
        byMethod[p.method] = (byMethod[p.method] || 0) + p.amount;
      }
    });
    const netCash = Math.max(0, trxCashPaid - (t.change || 0));
    if (netCash > 0) {
      cashSales += netCash;
      byMethod['Tunai'] = (byMethod['Tunai'] || 0) + netCash;
    }
  });

  const cashIn = (sh.cashMovements || [])
    .filter((m) => m.type === 'IN')
    .reduce((s, m) => s + m.amount, 0);
  const cashOut = (sh.cashMovements || [])
    .filter((m) => m.type === 'OUT')
    .reduce((s, m) => s + m.amount, 0);
  const expectedCash = sh.startingCash + cashSales + cashIn - cashOut;

  return {
    trxs,
    cashSales,
    nonCashSales,
    cashIn,
    cashOut,
    expectedCash,
    byMethod,
    totalSales: cashSales + nonCashSales,
  };
}
