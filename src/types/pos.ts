export type UserRole = 'Owner' | 'Kasir';

export interface PosUser {
  id: string;
  name: string;
  role: UserRole;
  pin: string;
  outletIds?: string[]; // empty or undefined = all outlets
}

export interface Outlet {
  id: string;
  code: string;
  name: string;
  address: string;
  phone: string;
  receiptFooter: string;
  receiptLogo?: string;
  receiptLogoSize?: 'sm' | 'md' | 'lg';
  receiptLogoGrayscale?: boolean;
  receiptHeaderNote?: string;
  receiptShowStoreName?: boolean;
  receiptShowAddress?: boolean;
  receiptShowCashier?: boolean;
  receiptShowCustomer?: boolean;
  receiptAutoPrint?: boolean;
  receiptCopies?: number;
  taxEnabled: boolean;
  taxName: string;
  taxRate: number;
  serviceEnabled: boolean;
  serviceName: string;
  serviceRate: number;
  receiptWidth: '58mm' | '80mm';
  isActive: boolean;
}

export interface StoreSettings {
  storeName: string;
  storeLogo?: string;
  outletName: string;
  address: string;
  phone: string;
  receiptFooter: string;
  receiptLogo?: string;
  receiptLogoSize?: 'sm' | 'md' | 'lg';
  receiptLogoGrayscale?: boolean;
  receiptHeaderNote?: string;
  receiptShowStoreName?: boolean;
  receiptShowAddress?: boolean;
  receiptShowCashier?: boolean;
  receiptShowCustomer?: boolean;
  receiptAutoPrint?: boolean;
  receiptCopies?: number;
  taxEnabled: boolean;
  taxName: string;
  taxRate: number;
  serviceEnabled: boolean;
  serviceName: string;
  serviceRate: number;
  receiptWidth: '58mm' | '80mm';
}

export interface ProductVariant {
  name: string;
  priceDiff: number;
}

export interface ProductModifier {
  name: string;
  price: number;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  price: number;
  discountNominal?: number;
  cost: number;
  trackStock: boolean;
  stock: number;
  stockByOutlet: Record<string, number>;
  outletIds: string[];
  minStock: number;
  color: string;
  imageUrl?: string;
  sortOrder?: number;
  variants: ProductVariant[];
  modifiers: ProductModifier[];
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  originOutletId?: string;
  salesChannel?: string;
  points: number;
  visits: number;
  totalSpent: number;
}

export interface CartItem {
  productId: string;
  name: string;
  variantName: string;
  modifiers: ProductModifier[];
  note: string;
  unitPrice: number;
  unitCost: number;
  qty: number;
  itemDiscount: number;
}

export interface TransactionItem extends CartItem {
  lineTotal: number;
}

export interface DiscountConfig {
  type: 'percent' | 'nominal';
  value: number;
}

export interface OpenBill {
  id: string;
  outletId: string;
  name: string;
  orderType: string;
  tableNo: string;
  customerId: string;
  discount: DiscountConfig;
  createdAt: string;
  cashierName: string;
  items: CartItem[];
}

export interface CashMovement {
  id: string;
  type: 'IN' | 'OUT';
  amount: number;
  note: string;
  time: string;
}

export interface ShiftRecord {
  id: string;
  outletId: string;
  cashierId: string;
  cashierName: string;
  openedAt: string;
  closedAt: string | null;
  status: 'OPEN' | 'CLOSED';
  startingCash: number;
  cashMovements: CashMovement[];
  actualEndingCash: number | null;
}

export interface PaymentEntry {
  method: string;
  amount: number;
  ref?: string;
}

export interface Transaction {
  id: string;
  outletId: string;
  shiftId: string;
  createdAt: string;
  cashierId: string;
  cashierName: string;
  orderType: string;
  tableNo: string;
  customerId: string;
  customerName: string;
  items: TransactionItem[];
  subtotal: number;
  discountAmount: number;
  discountLabel: string;
  serviceAmount: number;
  taxAmount: number;
  total: number;
  totalCost: number;
  paymentMethod: string;
  payments: PaymentEntry[];
  amountPaid: number;
  change: number;
  status: 'COMPLETED' | 'VOID';
  voidReason: string;
  voidAt: string | null;
}

export interface StockLog {
  id: string;
  outletId: string;
  productId: string;
  productName: string;
  type: 'IN' | 'OUT' | 'OPNAME' | 'SALE' | 'VOID';
  qtyChange: number;
  stockAfter: number;
  note: string;
  createdAt: string;
  userName: string;
}

export interface PosDatabase {
  settings: StoreSettings;
  outlets: Outlet[];
  activeOutletId: string;
  users: PosUser[];
  categories: string[];
  products: Product[];
  customers: Customer[];
  openBills: OpenBill[];
  shifts: ShiftRecord[];
  transactions: Transaction[];
  stockLogs: StockLog[];
}

export interface SplitItemPlan {
  indexInBill: number;
  qty: number;
}

export interface CartState {
  openBillId: string | null;
  splitSourceBillId: string | null;
  splitItemsPlan: SplitItemPlan[] | null;
  orderType: string;
  tableNo: string;
  customerId: string;
  discount: DiscountConfig;
  items: CartItem[];
}

export type NavTab =
  | 'dashboard'
  | 'pos'
  | 'bills'
  | 'activity'
  | 'products'
  | 'customers'
  | 'reports'
  | 'settings';
