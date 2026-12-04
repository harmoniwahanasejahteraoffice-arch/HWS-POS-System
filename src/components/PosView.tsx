import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Banknote,
  Check,
  CreditCard,
  GripVertical,
  Minus,
  Plus,
  QrCode,
  Search,
  ShoppingBag,
  Smartphone,
  SlidersHorizontal,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  CartItem,
  CartState,
  Customer,
  DiscountConfig,
  PaymentEntry,
  PosDatabase,
  Product,
  ProductModifier,
} from '../types/pos';
import {
  CalculatedTotals,
  calculateTotals,
  fmtTime,
  getEffectiveSettings,
  getProductDiscount,
  getProductFinalPrice,
  getProductStockForOutlet,
  isProductAvailableInOutlet,
  rp,
} from '../utils/format';
import { Modal } from './Modal';

interface PosViewProps {
  db: PosDatabase;
  cart: CartState;
  setCart: React.Dispatch<React.SetStateAction<CartState>>;
  onAddQuickCustomer: (name: string, phone: string) => Customer;
  onSaveOpenBill: (billName: string) => void;
  onReorderProducts: (reorderedProducts: Product[]) => void;
  onCompleteCheckout: (
    totals: CalculatedTotals,
    payments: PaymentEntry[],
    amountPaid: number,
    paymentMethodLabel: string
  ) => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

const ORDER_TYPES = [
  'Beli di Toko',
  'WhatsApp / Chat',
  'Marketplace',
  'Pengiriman / Kurir',
  'Reseller / Grosir',
];

const PAYMENT_METHODS = [
  { id: 'Tunai', label: 'Tunai (Cash)', icon: Banknote },
  { id: 'QRIS', label: 'QRIS', icon: QrCode },
  { id: 'Kartu Debit/Kredit', label: 'Kartu Debit/Kredit', icon: CreditCard },
  { id: 'E-Wallet (GoPay/OVO/Dana)', label: 'E-Wallet', icon: Smartphone },
];

export const PosView: React.FC<PosViewProps> = ({
  db,
  cart,
  setCart,
  onAddQuickCustomer,
  onSaveOpenBill,
  onReorderProducts,
  onCompleteCheckout,
  onToast,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [promoFilter, setPromoFilter] = useState<
    'all' | 'discounted' | 'in_stock' | 'low_stock'
  >('all');
  const [sortBy, setSortBy] = useState<
    | 'custom'
    | 'name_asc'
    | 'name_desc'
    | 'price_asc'
    | 'price_desc'
    | 'discount_desc'
    | 'stock_desc'
  >('custom');
  const [arrangeMode, setArrangeMode] = useState<boolean>(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [mobileCartOpen, setMobileCartOpen] = useState<boolean>(false);

  // Modals inside POS
  const [variantProduct, setVariantProduct] = useState<Product | null>(null);
  const [varIndex, setVarIndex] = useState<number>(0);
  const [modIndices, setModIndices] = useState<number[]>([]);
  const [varNote, setVarNote] = useState<string>('');
  const [varQty, setVarQty] = useState<number>(1);

  const [editItemIdx, setEditItemIdx] = useState<number | null>(null);
  const [editItemQty, setEditItemQty] = useState<number>(1);
  const [editItemNote, setEditItemNote] = useState<string>('');
  const [editItemDisc, setEditItemDisc] = useState<number>(0);

  const [discountModalOpen, setDiscountModalOpen] = useState<boolean>(false);
  const [discTypeDraft, setDiscTypeDraft] = useState<'percent' | 'nominal'>('percent');
  const [discValDraft, setDiscValDraft] = useState<number>(0);

  const [customerModalOpen, setCustomerModalOpen] = useState<boolean>(false);
  const [custSearch, setCustSearch] = useState<string>('');
  const [newCustName, setNewCustName] = useState<string>('');
  const [newCustPhone, setNewCustPhone] = useState<string>('');

  const [saveBillModalOpen, setSaveBillModalOpen] = useState<boolean>(false);
  const [billNameInput, setBillNameInput] = useState<string>('');

  const [clearConfirmOpen, setClearConfirmOpen] = useState<boolean>(false);

  const [checkoutOpen, setCheckoutOpen] = useState<boolean>(false);
  const [isSplitPay, setIsSplitPay] = useState<boolean>(false);
  const [payMethod, setPayMethod] = useState<string>('Tunai');
  const [cashReceived, setCashReceived] = useState<number>(0);
  const [edcRef, setEdcRef] = useState<string>('');
  const [splitRows, setSplitRows] = useState<PaymentEntry[]>([]);

  const effectiveSettings = useMemo(() => getEffectiveSettings(db), [db]);

  const categories = useMemo(() => {
    const outletProducts = db.products.filter((p) =>
      isProductAvailableInOutlet(p, db.activeOutletId)
    );
    const usedCats = new Set(outletProducts.map((p) => p.category));
    const ordered = db.categories.filter((c) => usedCats.has(c));
    return ['Semua', ...ordered];
  }, [db.categories, db.products, db.activeOutletId]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = db.products.filter((p) => {
      if (!isProductAvailableInOutlet(p, db.activeOutletId)) return false;
      const matchCat = selectedCategory === 'Semua' || p.category === selectedCategory;
      const matchQ =
        !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
      if (!matchCat || !matchQ) return false;

      const stock = getProductStockForOutlet(p, db.activeOutletId);
      const disc = getProductDiscount(p);
      if (promoFilter === 'discounted' && disc <= 0) return false;
      if (promoFilter === 'in_stock' && p.trackStock && stock <= 0) return false;
      if (promoFilter === 'low_stock' && (!p.trackStock || stock > p.minStock))
        return false;

      return true;
    });

    const sorted = [...list];
    if (arrangeMode || sortBy === 'custom') {
      sorted.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    } else if (sortBy === 'name_asc') {
      sorted.sort((a, b) => a.name.localeCompare(b.name, 'id'));
    } else if (sortBy === 'name_desc') {
      sorted.sort((a, b) => b.name.localeCompare(a.name, 'id'));
    } else if (sortBy === 'price_asc') {
      sorted.sort((a, b) => getProductFinalPrice(a) - getProductFinalPrice(b));
    } else if (sortBy === 'price_desc') {
      sorted.sort((a, b) => getProductFinalPrice(b) - getProductFinalPrice(a));
    } else if (sortBy === 'discount_desc') {
      sorted.sort((a, b) => getProductDiscount(b) - getProductDiscount(a));
    } else if (sortBy === 'stock_desc') {
      sorted.sort(
        (a, b) =>
          getProductStockForOutlet(b, db.activeOutletId) -
          getProductStockForOutlet(a, db.activeOutletId)
      );
    }
    return sorted;
  }, [
    db.products,
    db.activeOutletId,
    selectedCategory,
    searchQuery,
    promoFilter,
    sortBy,
    arrangeMode,
  ]);

  const moveVisibleProduct = (productId: string, direction: -1 | 1) => {
    const visibleIdx = filteredProducts.findIndex((p) => p.id === productId);
    const targetIdx = visibleIdx + direction;
    if (visibleIdx < 0 || targetIdx < 0 || targetIdx >= filteredProducts.length)
      return;
    const swapId = filteredProducts[targetIdx].id;
    const allSorted = [...db.products].sort(
      (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
    );
    const idxA = allSorted.findIndex((p) => p.id === productId);
    const idxB = allSorted.findIndex((p) => p.id === swapId);
    if (idxA < 0 || idxB < 0) return;
    const [moved] = allSorted.splice(idxA, 1);
    allSorted.splice(idxB, 0, moved);
    const updated = allSorted.map((p, i) => ({ ...p, sortOrder: i }));
    onReorderProducts(updated);
  };

  const dropProductAt = (sourceId: string, targetId: string) => {
    if (!sourceId || sourceId === targetId) return;
    const allSorted = [...db.products].sort(
      (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
    );
    const fromIdx = allSorted.findIndex((p) => p.id === sourceId);
    const toIdx = allSorted.findIndex((p) => p.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = allSorted.splice(fromIdx, 1);
    allSorted.splice(toIdx, 0, moved);
    const updated = allSorted.map((p, i) => ({ ...p, sortOrder: i }));
    onReorderProducts(updated);
  };

  const getCartQtyForProduct = (productId: string) =>
    cart.items
      .filter((i) => i.productId === productId)
      .reduce((s, i) => s + i.qty, 0);

  const totals = useMemo(
    () => calculateTotals(cart.items, cart.discount, effectiveSettings),
    [cart.items, cart.discount, effectiveSettings]
  );

  const totalQty = useMemo(
    () => cart.items.reduce((s, i) => s + i.qty, 0),
    [cart.items]
  );

  const activeCustomer = useMemo(
    () => db.customers.find((c) => c.id === cart.customerId) || null,
    [db.customers, cart.customerId]
  );

  const addItemToCart = (
    p: Product,
    variantName = '',
    modifiers: ProductModifier[] = [],
    qty = 1,
    note = ''
  ) => {
    const inCart = getCartQtyForProduct(p.id);
    const outletStock = getProductStockForOutlet(p, db.activeOutletId);
    if (p.trackStock && inCart + qty > outletStock) {
      onToast(`Stok ${p.name} hanya tersisa ${outletStock}.`, 'warning');
      return;
    }

    const varDiff =
      variantName && p.variants
        ? p.variants.find((v) => v.name === variantName)?.priceDiff || 0
        : 0;
    const modSum = modifiers.reduce((s, m) => s + (m.price || 0), 0);
    const unitPrice = getProductFinalPrice(p) + varDiff + modSum;
    const modKey = modifiers
      .map((m) => m.name)
      .sort()
      .join('|');

    setCart((prev) => {
      const existingIdx = prev.items.findIndex(
        (it) =>
          it.productId === p.id &&
          it.variantName === variantName &&
          it.modifiers
            .map((m) => m.name)
            .sort()
            .join('|') === modKey &&
          (it.note || '') === note &&
          !it.itemDiscount
      );

      if (existingIdx >= 0) {
        const updated = [...prev.items];
        updated[existingIdx] = {
          ...updated[existingIdx],
          qty: updated[existingIdx].qty + qty,
        };
        return { ...prev, items: updated };
      }

      const newItem: CartItem = {
        productId: p.id,
        name: p.name,
        variantName,
        modifiers,
        note,
        unitPrice,
        unitCost: p.cost || 0,
        qty,
        itemDiscount: 0,
      };
      return { ...prev, items: [...prev.items, newItem] };
    });
  };

  const handleProductClick = (p: Product) => {
    const inCart = getCartQtyForProduct(p.id);
    const outletStock = getProductStockForOutlet(p, db.activeOutletId);
    if (p.trackStock && outletStock - inCart <= 0) {
      onToast(`Stok "${p.name}" sudah habis.`, 'error');
      return;
    }

    const hasVars = p.variants && p.variants.length > 0;
    const hasMods = p.modifiers && p.modifiers.length > 0;
    if (hasVars || hasMods) {
      setVariantProduct(p);
      setVarIndex(hasVars ? 0 : -1);
      setModIndices([]);
      setVarNote('');
      setVarQty(1);
    } else {
      addItemToCart(p);
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const exact = db.products.find((p) => p.sku.toLowerCase() === q);
      if (exact) {
        handleProductClick(exact);
        setSearchQuery('');
      }
    }
  };

  const updateCartItemQty = (idx: number, delta: number) => {
    const item = cart.items[idx];
    if (!item) return;
    if (delta > 0) {
      const p = db.products.find((x) => x.id === item.productId);
      const outletStock = p ? getProductStockForOutlet(p, db.activeOutletId) : 0;
      if (p && p.trackStock && getCartQtyForProduct(p.id) >= outletStock) {
        onToast(`Stok ${p.name} hanya tersisa ${outletStock}.`, 'warning');
        return;
      }
    }
    setCart((prev) => {
      const next = [...prev.items];
      const newQty = next[idx].qty + delta;
      if (newQty <= 0) next.splice(idx, 1);
      else next[idx] = { ...next[idx], qty: newQty };
      return { ...prev, items: next };
    });
  };

  const openEditCartItem = (idx: number) => {
    const it = cart.items[idx];
    if (!it) return;
    setEditItemIdx(idx);
    setEditItemQty(it.qty);
    setEditItemNote(it.note || '');
    setEditItemDisc(it.itemDiscount || 0);
  };

  const saveEditCartItem = () => {
    if (editItemIdx === null) return;
    const it = cart.items[editItemIdx];
    if (!it) return;
    const safeQty = Math.max(1, editItemQty);
    const p = db.products.find((x) => x.id === it.productId);
    const outletStock = p ? getProductStockForOutlet(p, db.activeOutletId) : 0;
    const otherQty = cart.items
      .filter((_, i) => i !== editItemIdx && _.productId === it.productId)
      .reduce((s, item) => s + item.qty, 0);
    if (p && p.trackStock && otherQty + safeQty > outletStock) {
      onToast(`Stok ${p.name} tidak mencukupi (tersedia ${outletStock}).`, 'error');
      return;
    }

    setCart((prev) => {
      const next = [...prev.items];
      next[editItemIdx] = {
        ...next[editItemIdx],
        qty: safeQty,
        note: editItemNote.trim(),
        itemDiscount: Math.max(0, Math.min(it.unitPrice * safeQty, editItemDisc)),
      };
      return { ...prev, items: next };
    });
    setEditItemIdx(null);
  };

  const openDiscountModal = () => {
    setDiscTypeDraft(cart.discount.type);
    setDiscValDraft(cart.discount.value);
    setDiscountModalOpen(true);
  };

  const applyOrderDiscount = () => {
    const nextDisc: DiscountConfig = {
      type: discTypeDraft,
      value:
        discTypeDraft === 'percent'
          ? Math.min(100, Math.max(0, discValDraft))
          : Math.max(0, discValDraft),
    };
    setCart((prev) => ({ ...prev, discount: nextDisc }));
    setDiscountModalOpen(false);
  };

  const openSaveBillDialog = () => {
    const existing = cart.openBillId
      ? db.openBills.find((b) => b.id === cart.openBillId)
      : null;
    const defaultName = existing
      ? existing.name
      : `${cart.orderType} - ${fmtTime(new Date().toISOString())}`;
    setBillNameInput(defaultName);
    setSaveBillModalOpen(true);
  };

  const startCheckout = () => {
    if (cart.items.length === 0) return;
    setIsSplitPay(false);
    setPayMethod('Tunai');
    setCashReceived(totals.total);
    setEdcRef('');
    const half = Math.floor(totals.total / 2);
    setSplitRows([
      { method: 'QRIS', amount: half },
      { method: 'Tunai', amount: totals.total - half },
    ]);
    setCheckoutOpen(true);
  };

  const handleConfirmPayment = () => {
    if (!isSplitPay) {
      if (payMethod === 'Tunai') {
        if (cashReceived < totals.total) {
          onToast('Uang tunai masih kurang dari total tagihan.', 'error');
          return;
        }
        onCompleteCheckout(
          totals,
          [{ method: 'Tunai', amount: cashReceived }],
          cashReceived,
          'Tunai'
        );
      } else {
        onCompleteCheckout(
          totals,
          [{ method: payMethod, amount: totals.total, ref: edcRef.trim() }],
          totals.total,
          payMethod
        );
      }
    } else {
      const validRows = splitRows.filter((r) => r.amount > 0);
      const sum = validRows.reduce((s, r) => s + r.amount, 0);
      if (sum < totals.total) {
        onToast('Total split payment masih kurang dari total tagihan.', 'error');
        return;
      }
      const label = `Split (${validRows.map((r) => r.method.split(' ')[0]).join(' + ')})`;
      onCompleteCheckout(totals, validRows, sum, label);
    }
    setCheckoutOpen(false);
    setMobileCartOpen(false);
  };

  const renderQrisSvg = (amount: number) => {
    const rects: React.ReactNode[] = [];
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        const isCorner = (r < 3 && c < 3) || (r < 3 && c > 5) || (r > 5 && c < 3);
        if (isCorner || (r * 7 + c * 13 + amount) % 3 === 0) {
          rects.push(
            <rect
              key={`${r}-${c}`}
              x={c * 12}
              y={r * 12}
              width="10"
              height="10"
              fill="#0f172a"
              rx="1"
            />
          );
        }
      }
    }
    return (
      <svg
        width="116"
        height="116"
        viewBox="0 0 108 108"
        className="mx-auto rounded-lg border border-slate-200 bg-white p-1.5"
      >
        {rects}
      </svg>
    );
  };

  const splitSum = splitRows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const splitDiff = totals.total - splitSum;

  return (
    <div className="relative flex h-full min-h-0 flex-1 overflow-hidden">
      {/* Left Catalog Pane */}
      <div className="flex min-w-0 flex-1 flex-col p-4 pb-20 lg:pb-4">
        {/* Search, Filter & Arrange Toolbar */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Cari produk atau scan SKU lalu tekan Enter..."
              className="h-10 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex items-center">
              <SlidersHorizontal className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
              <select
                value={promoFilter}
                onChange={(e) =>
                  setPromoFilter(
                    e.target.value as 'all' | 'discounted' | 'in_stock' | 'low_stock'
                  )
                }
                aria-label="Filter produk"
                className="h-10 rounded-lg border border-slate-200 bg-white pr-3 pl-8 text-xs font-semibold text-slate-700 focus:border-blue-600 focus:outline-none"
              >
                <option value="all">Semua Status</option>
                <option value="discounted">Produk Diskon</option>
                <option value="in_stock">Stok Tersedia</option>
                <option value="low_stock">Stok Menipis</option>
              </select>
            </div>

            <div className="relative flex items-center">
              <ArrowUpDown className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
              <select
                value={sortBy}
                onChange={(e) => {
                  setSortBy(
                    e.target.value as
                      | 'custom'
                      | 'name_asc'
                      | 'name_desc'
                      | 'price_asc'
                      | 'price_desc'
                      | 'discount_desc'
                      | 'stock_desc'
                  );
                }}
                disabled={arrangeMode}
                aria-label="Urutkan produk"
                className="h-10 rounded-lg border border-slate-200 bg-white pr-3 pl-8 text-xs font-semibold text-slate-700 focus:border-blue-600 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
              >
                <option value="custom">Urutan Kustom</option>
                <option value="name_asc">Nama (A - Z)</option>
                <option value="name_desc">Nama (Z - A)</option>
                <option value="price_asc">Harga Terendah</option>
                <option value="price_desc">Harga Tertinggi</option>
                <option value="discount_desc">Diskon Terbesar</option>
                <option value="stock_desc">Stok Terbanyak</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => {
                setArrangeMode((v) => !v);
                setSortBy('custom');
              }}
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                arrangeMode
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {arrangeMode ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Selesai Atur
                </>
              ) : (
                <>
                  <GripVertical className="h-3.5 w-3.5" />
                  Atur Urutan
                </>
              )}
            </button>
          </div>

          {cart.openBillId && (
            <span className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 whitespace-nowrap">
              Mengedit Open Bill
            </span>
          )}
          {cart.splitSourceBillId && (
            <span className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 whitespace-nowrap">
              Mode Split Bill
            </span>
          )}
        </div>

        {arrangeMode && (
          <div className="mb-2.5 flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs text-blue-800">
            <span>
              <strong>Mode Atur Katalog Aktif:</strong> Seret (drag &amp; drop) atau klik
              panah kiri/kanan pada kartu produk untuk mengubah posisi tampilan menu.
            </span>
          </div>
        )}

        {/* Interactive Category Tabs */}
        <div className="mb-3 flex shrink-0 items-center gap-1.5 overflow-x-auto pb-1">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`shrink-0 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                selectedCategory === cat
                  ? 'bg-blue-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-slate-900'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Product Grid: 4 Columns with Square Menu Tiles */}
        <div className="grid flex-1 grid-cols-2 content-start gap-3 overflow-y-auto pr-0.5 sm:grid-cols-3 md:grid-cols-4">
          {filteredProducts.length === 0 ? (
            <div className="col-span-full py-16 text-center text-sm text-slate-500">
              Tidak ada produk yang cocok dengan filter atau pencarian Anda.
            </div>
          ) : (
            filteredProducts.map((p, idx) => {
              const inCart = getCartQtyForProduct(p.id);
              const outletStock = getProductStockForOutlet(p, db.activeOutletId);
              const remStock = p.trackStock ? outletStock - inCart : 9999;
              const isOut = p.trackStock && remStock <= 0;
              const isLow = p.trackStock && !isOut && outletStock <= p.minStock;
              const discount = getProductDiscount(p);
              const finalPrice = getProductFinalPrice(p);
              const hasOpts =
                (p.variants && p.variants.length > 0) ||
                (p.modifiers && p.modifiers.length > 0);
              const initials = p.name
                .split(' ')
                .slice(0, 2)
                .map((w) => w[0])
                .join('')
                .toUpperCase();

              return (
                <div
                  key={p.id}
                  draggable={arrangeMode}
                  onDragStart={() => arrangeMode && setDraggedId(p.id)}
                  onDragOver={(e) => {
                    if (arrangeMode) e.preventDefault();
                  }}
                  onDrop={() => {
                    if (arrangeMode && draggedId) {
                      dropProductAt(draggedId, p.id);
                      setDraggedId(null);
                    }
                  }}
                  onDragEnd={() => setDraggedId(null)}
                  className={`group flex flex-col rounded-xl border bg-white p-2.5 text-left transition-all duration-150 ${
                    arrangeMode
                      ? 'cursor-grab border-blue-300 shadow-sm active:cursor-grabbing'
                      : isOut
                        ? 'cursor-not-allowed border-slate-200 opacity-55'
                        : 'cursor-pointer border-slate-200 hover:-translate-y-0.5 hover:border-blue-500 hover:shadow-md'
                  } ${draggedId === p.id ? 'opacity-40' : ''}`}
                  onClick={() => {
                    if (!arrangeMode && !isOut) handleProductClick(p);
                  }}
                  role={arrangeMode ? undefined : 'button'}
                  tabIndex={arrangeMode ? undefined : 0}
                  onKeyDown={(e) => {
                    if (!arrangeMode && !isOut && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      handleProductClick(p);
                    }
                  }}
                >
                  {/* Square Menu Image Box */}
                  <div className="relative mb-2.5 flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 text-2xl font-extrabold tracking-wide text-slate-500">
                    {p.imageUrl ? (
                      <img
                        src={p.imageUrl}
                        alt={p.name}
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                      />
                    ) : (
                      <span className="relative select-none">{initials}</span>
                    )}

                    {p.trackStock && (
                      <span
                        className={`absolute top-1.5 left-1.5 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          isOut
                            ? 'bg-red-600 text-white'
                            : isLow
                              ? 'bg-amber-500 text-white'
                              : 'bg-black/55 text-white'
                        }`}
                      >
                        {isOut ? 'Habis' : `Stok ${remStock}`}
                      </span>
                    )}

                    {discount > 0 && (
                      <span className="font-mono-num absolute top-1.5 right-1.5 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        -{rp(discount)}
                      </span>
                    )}

                    {hasOpts && (
                      <span className="absolute right-1.5 bottom-1.5 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-white">
                        Varian
                      </span>
                    )}
                  </div>

                  <div className="line-clamp-2 min-h-[36px] text-[13px] font-semibold leading-snug text-slate-900">
                    {p.name}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                    <span className="font-mono-num">{p.sku}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{p.category}</span>
                  </div>

                  {/* Price & Strikethrough Discount Display */}
                  <div className="mt-auto pt-2">
                    {discount > 0 ? (
                      <div className="flex flex-col">
                        <span className="font-mono-num text-[11px] text-slate-400 line-through">
                          {rp(p.price)}
                        </span>
                        <span className="font-mono-num text-sm font-extrabold text-blue-600">
                          {rp(finalPrice)}
                        </span>
                      </div>
                    ) : (
                      <div className="font-mono-num text-sm font-bold text-blue-600">
                        {rp(p.price)}
                      </div>
                    )}
                  </div>

                  {arrangeMode && (
                    <div className="mt-2 flex items-center justify-between gap-1 border-t border-slate-100 pt-2">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          moveVisibleProduct(p.id, -1);
                        }}
                        className="flex flex-1 items-center justify-center rounded border border-slate-200 bg-slate-50 py-1 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        title="Geser ke kiri"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                      </button>
                      <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <button
                        type="button"
                        disabled={idx === filteredProducts.length - 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          moveVisibleProduct(p.id, 1);
                        }}
                        className="flex flex-1 items-center justify-center rounded border border-slate-200 bg-slate-50 py-1 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        title="Geser ke kanan"
                      >
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Right Cart Panel */}
      <aside
        className={`fixed inset-y-0 top-14 right-0 z-40 flex w-full max-w-[400px] flex-col border-l border-slate-200 bg-white transition-transform duration-200 lg:static lg:top-0 lg:w-[390px] lg:translate-x-0 ${
          mobileCartOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="border-b border-slate-200 bg-slate-50 p-3.5">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-sm font-bold text-slate-900">
              Pesanan Saat Ini ({totalQty} item)
            </span>
            <button
              type="button"
              onClick={() => setMobileCartOpen(false)}
              className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-200 lg:hidden"
            >
              Tutup
            </button>
          </div>

          <div className="mb-2 flex gap-2">
            <select
              value={cart.orderType}
              onChange={(e) =>
                setCart((prev) => ({ ...prev, orderType: e.target.value }))
              }
              aria-label="Channel penjualan"
              className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-blue-600 focus:outline-none"
            >
              {ORDER_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setCustomerModalOpen(true)}
            className="flex w-full items-center justify-between rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2 text-xs transition-colors hover:border-blue-500 hover:bg-blue-50/50"
          >
            <span className="flex items-center gap-1.5 truncate text-slate-700">
              <Users className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              {activeCustomer ? (
                <span className="truncate">
                  <strong className="text-slate-900">{activeCustomer.name}</strong> ·{' '}
                  {activeCustomer.points} poin
                </span>
              ) : (
                <span>Pilih atau Tambah Pelanggan (Opsional)</span>
              )}
            </span>
            <span className="ml-2 shrink-0 font-semibold text-blue-600">
              {activeCustomer ? 'Ubah' : 'Pilih'}
            </span>
          </button>
        </div>

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto px-3.5 py-2">
          {cart.items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center text-slate-500">
              <ShoppingBag className="mb-3 h-10 w-10 text-slate-300" />
              <div className="text-sm font-semibold text-slate-700">
                Keranjang Masih Kosong
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Ketuk produk di sebelah kiri atau scan kode SKU untuk mulai mencatat pesanan.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {cart.items.map((it, idx) => {
                const lineTotal = Math.max(
                  0,
                  it.unitPrice * it.qty - (it.itemDiscount || 0)
                );
                const modText =
                  it.modifiers && it.modifiers.length > 0
                    ? it.modifiers.map((m) => `+ ${m.name}`).join(', ')
                    : '';

                return (
                  <div key={`${it.productId}-${idx}`} className="py-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openEditCartItem(idx)}
                        className="flex-1 text-left group"
                      >
                        <div className="text-[13.5px] font-semibold text-slate-900 group-hover:text-blue-600">
                          {it.name}{' '}
                          {it.variantName && (
                            <span className="font-normal text-slate-500">
                              ({it.variantName})
                            </span>
                          )}
                        </div>
                        {modText && (
                          <div className="mt-0.5 text-[11.5px] text-slate-500">
                            {modText}
                          </div>
                        )}
                        {it.note && (
                          <div className="mt-0.5 text-[11.5px] text-amber-700">
                            Catatan: {it.note}
                          </div>
                        )}
                        {it.itemDiscount > 0 && (
                          <div className="mt-0.5 text-[11.5px] text-red-600">
                            Diskon item: -{rp(it.itemDiscount)}
                          </div>
                        )}
                      </button>
                      <div className="font-mono-num shrink-0 text-[13.5px] font-bold text-slate-900">
                        {rp(lineTotal)}
                      </div>
                    </div>

                    <div className="mt-2 flex items-center justify-between">
                      <span className="font-mono-num text-xs text-slate-500">
                        @ {rp(it.unitPrice)}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditCartItem(idx)}
                          className="rounded px-2 py-1 text-[11.5px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        >
                          Edit
                        </button>
                        <div className="inline-flex items-center overflow-hidden rounded-lg border border-slate-200 bg-white">
                          <button
                            type="button"
                            onClick={() => updateCartItemQty(idx, -1)}
                            className="flex h-7 w-7 items-center justify-center text-slate-700 hover:bg-slate-100"
                            aria-label="Kurangi"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="font-mono-num w-7 text-center text-xs font-bold text-slate-900">
                            {it.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartItemQty(idx, 1)}
                            className="flex h-7 w-7 items-center justify-center text-slate-700 hover:bg-slate-100"
                            aria-label="Tambah"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Cart Summary & Actions */}
        <div className="border-t border-slate-200 bg-slate-50 p-3.5">
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span className="font-mono-num">{rp(totals.subtotal)}</span>
            </div>
            <button
              type="button"
              onClick={openDiscountModal}
              className="flex w-full justify-between font-medium text-blue-600 hover:underline"
            >
              <span>{totals.discountLabel || '+ Tambah Diskon'}</span>
              <span className="font-mono-num">
                {totals.discountAmount > 0 ? `-${rp(totals.discountAmount)}` : 'Rp 0'}
              </span>
            </button>
            {effectiveSettings.serviceEnabled && (
              <div className="flex justify-between text-slate-600">
                <span>
                  {effectiveSettings.serviceName} ({effectiveSettings.serviceRate}%)
                </span>
                <span className="font-mono-num">{rp(totals.serviceAmount)}</span>
              </div>
            )}
            {effectiveSettings.taxEnabled && (
              <div className="flex justify-between text-slate-600">
                <span>
                  {effectiveSettings.taxName} ({effectiveSettings.taxRate}%)
                </span>
                <span className="font-mono-num">{rp(totals.taxAmount)}</span>
              </div>
            )}
          </div>

          <div className="mt-2.5 flex items-center justify-between border-t border-slate-200 pt-2.5">
            <span className="text-sm font-bold text-slate-900">Total Tagihan</span>
            <span className="font-mono-num text-lg font-extrabold text-blue-600">
              {rp(totals.total)}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-[auto_1fr_1.5fr] gap-2">
            <button
              type="button"
              disabled={cart.items.length === 0}
              onClick={() => setClearConfirmOpen(true)}
              title="Kosongkan Keranjang"
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Trash2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={cart.items.length === 0 || Boolean(cart.splitSourceBillId)}
              onClick={openSaveBillDialog}
              className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
            >
              {cart.openBillId ? 'Update Bill' : 'Simpan Bill'}
            </button>
            <button
              type="button"
              disabled={cart.items.length === 0}
              onClick={startCheckout}
              className="h-10 rounded-lg bg-blue-600 px-3 text-xs font-bold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 whitespace-nowrap"
            >
              Bayar {cart.items.length > 0 ? rp(totals.total) : ''}
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Bottom Cart Bar (<= 15% mobile height) */}
      <button
        type="button"
        onClick={() => setMobileCartOpen(true)}
        className="fixed inset-x-0 bottom-0 z-30 flex h-13 items-center justify-between bg-blue-600 px-4 text-sm font-bold text-white shadow-lg lg:hidden"
      >
        <span>Keranjang ({totalQty} item)</span>
        <span className="font-mono-num">{rp(totals.total)} →</span>
      </button>

      {/* Modal: Variant & Modifier Selection */}
      {variantProduct && (
        <Modal
          title="Pilih Opsi Produk"
          onClose={() => setVariantProduct(null)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setVariantProduct(null)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const chosenVariant =
                    varIndex >= 0 && variantProduct.variants[varIndex]
                      ? variantProduct.variants[varIndex].name
                      : '';
                  const chosenMods = [...modIndices]
                    .sort((a, b) => a - b)
                    .map((i) => variantProduct.modifiers[i]);
                  addItemToCart(
                    variantProduct,
                    chosenVariant,
                    chosenMods,
                    varQty,
                    varNote.trim()
                  );
                  setVariantProduct(null);
                }}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
              >
                Tambah ·{' '}
                <span className="font-mono-num">
                  {rp(
                    (getProductFinalPrice(variantProduct) +
                      (varIndex >= 0 && variantProduct.variants[varIndex]
                        ? variantProduct.variants[varIndex].priceDiff
                        : 0) +
                      modIndices.reduce(
                        (s, i) => s + (variantProduct.modifiers[i]?.price || 0),
                        0
                      )) *
                      varQty
                  )}
                </span>
              </button>
            </>
          }
        >
          <div className="mb-4 flex items-center gap-3 border-b border-slate-200 pb-3">
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white"
              style={{ backgroundColor: variantProduct.color || '#2563eb' }}
            >
              {variantProduct.name.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <div className="font-bold text-slate-900">{variantProduct.name}</div>
              <div className="font-mono-num flex items-center gap-2 text-xs font-semibold">
                {getProductDiscount(variantProduct) > 0 && (
                  <span className="text-slate-400 line-through">
                    {rp(variantProduct.price)}
                  </span>
                )}
                <span className="text-blue-600">
                  Harga dasar {rp(getProductFinalPrice(variantProduct))}
                </span>
              </div>
            </div>
          </div>

          {variantProduct.variants.length > 0 && (
            <div className="mb-4">
              <div className="mb-2 text-xs font-semibold text-slate-700">
                Pilih Varian
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {variantProduct.variants.map((v, idx) => (
                  <button
                    key={v.name}
                    type="button"
                    onClick={() => setVarIndex(idx)}
                    className={`rounded-lg border p-2.5 text-left transition-colors ${
                      varIndex === idx
                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-xs font-semibold">{v.name}</div>
                    <div className="font-mono-num text-[11px] text-slate-500">
                      {v.priceDiff ? `+${rp(v.priceDiff)}` : 'Normal'}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {variantProduct.modifiers.length > 0 && (
            <div className="mb-4">
              <div className="mb-2 text-xs font-semibold text-slate-700">
                Tambahan / Modifier (Opsional)
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {variantProduct.modifiers.map((m, idx) => {
                  const selected = modIndices.includes(idx);
                  return (
                    <button
                      key={m.name}
                      type="button"
                      onClick={() =>
                        setModIndices((prev) =>
                          prev.includes(idx)
                            ? prev.filter((x) => x !== idx)
                            : [...prev, idx]
                        )
                      }
                      className={`rounded-lg border p-2.5 text-left transition-colors ${
                        selected
                          ? 'border-blue-600 bg-blue-50 text-blue-700'
                          : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300'
                      }`}
                    >
                      <div className="text-xs font-semibold">{m.name}</div>
                      <div className="font-mono-num text-[11px] text-slate-500">
                        {m.price ? `+${rp(m.price)}` : 'Gratis'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mb-4">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Catatan Item (Opsional)
            </label>
            <input
              type="text"
              value={varNote}
              onChange={(e) => setVarNote(e.target.value)}
              placeholder="Contoh: Es sedikit, jangan pedas..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-800">Jumlah</span>
            <div className="inline-flex items-center overflow-hidden rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setVarQty((q) => Math.max(1, q - 1))}
                className="flex h-9 w-9 items-center justify-center hover:bg-slate-100"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="font-mono-num w-10 text-center text-sm font-bold">
                {varQty}
              </span>
              <button
                type="button"
                onClick={() => {
                  const outletStock = getProductStockForOutlet(
                    variantProduct,
                    db.activeOutletId
                  );
                  const maxAdd = variantProduct.trackStock
                    ? outletStock - getCartQtyForProduct(variantProduct.id)
                    : 9999;
                  if (varQty < maxAdd) setVarQty((q) => q + 1);
                  else onToast(`Maksimal stok tersedia: ${maxAdd}`, 'warning');
                }}
                className="flex h-9 w-9 items-center justify-center hover:bg-slate-100"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal: Edit Cart Item */}
      {editItemIdx !== null && cart.items[editItemIdx] && (
        <Modal
          title="Edit Item Pesanan"
          size="sm"
          onClose={() => setEditItemIdx(null)}
          footer={
            <>
              <button
                type="button"
                onClick={() => {
                  setCart((prev) => ({
                    ...prev,
                    items: prev.items.filter((_, i) => i !== editItemIdx),
                  }));
                  setEditItemIdx(null);
                }}
                className="mr-auto rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                Hapus Item
              </button>
              <button
                type="button"
                onClick={() => setEditItemIdx(null)}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={saveEditCartItem}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Simpan
              </button>
            </>
          }
        >
          <div className="mb-3 font-bold text-slate-900">
            {cart.items[editItemIdx].name}
          </div>
          <div className="mb-3">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Catatan Item
            </label>
            <input
              type="text"
              value={editItemNote}
              onChange={(e) => setEditItemNote(e.target.value)}
              placeholder="Catatan untuk dapur atau kasir..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Jumlah (Qty)
              </label>
              <input
                type="number"
                min={1}
                value={editItemQty}
                onChange={(e) => setEditItemQty(parseInt(e.target.value, 10) || 1)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Diskon Khusus (Rp)
              </label>
              <input
                type="number"
                min={0}
                value={editItemDisc}
                onChange={(e) => setEditItemDisc(parseInt(e.target.value, 10) || 0)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>
        </Modal>
      )}

      {/* Modal: Order Discount */}
      {discountModalOpen && (
        <Modal
          title="Diskon Transaksi"
          size="sm"
          onClose={() => setDiscountModalOpen(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setDiscountModalOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={applyOrderDiscount}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Terapkan
              </button>
            </>
          }
        >
          <div className="mb-3">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Tipe Diskon
            </label>
            <select
              value={discTypeDraft}
              onChange={(e) =>
                setDiscTypeDraft(e.target.value as 'percent' | 'nominal')
              }
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            >
              <option value="percent">Persentase (%)</option>
              <option value="nominal">Nominal (Rp)</option>
            </select>
          </div>
          <div className="mb-3">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Nilai Diskon
            </label>
            <input
              type="number"
              min={0}
              value={discValDraft}
              onChange={(e) => setDiscValDraft(Number(e.target.value) || 0)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setDiscTypeDraft('percent');
                setDiscValDraft(10);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold hover:border-blue-500"
            >
              10%
            </button>
            <button
              type="button"
              onClick={() => {
                setDiscTypeDraft('percent');
                setDiscValDraft(20);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold hover:border-blue-500"
            >
              20%
            </button>
            <button
              type="button"
              onClick={() => {
                setDiscTypeDraft('nominal');
                setDiscValDraft(10000);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold hover:border-blue-500"
            >
              Rp 10.000
            </button>
            <button
              type="button"
              onClick={() => setDiscValDraft(0)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-red-600 hover:border-red-400"
            >
              Hapus Diskon
            </button>
          </div>
        </Modal>
      )}

      {/* Modal: Customer Picker & Quick Add */}
      {customerModalOpen && (
        <Modal title="Pilih Pelanggan" onClose={() => setCustomerModalOpen(false)}>
          <div className="mb-3 flex gap-2">
            <input
              type="text"
              value={custSearch}
              onChange={(e) => setCustSearch(e.target.value)}
              placeholder="Cari nama atau nomor HP..."
              className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
            {cart.customerId && (
              <button
                type="button"
                onClick={() => {
                  setCart((prev) => ({ ...prev, customerId: '' }));
                  setCustomerModalOpen(false);
                }}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Lepas
              </button>
            )}
          </div>

          <div className="max-h-56 space-y-2 overflow-y-auto">
            {db.customers
              .filter(
                (c) =>
                  c.name.toLowerCase().includes(custSearch.toLowerCase()) ||
                  c.phone.includes(custSearch)
              )
              .map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setCart((prev) => ({ ...prev, customerId: c.id }));
                    setCustomerModalOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-lg border border-slate-200 p-3 text-left transition-colors hover:border-blue-500 hover:bg-blue-50/50"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {c.name}
                    </div>
                    <div className="text-xs text-slate-500">
                      {c.phone || 'Tanpa No. HP'} · {c.points} poin
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-blue-600">Pilih</span>
                </button>
              ))}
          </div>

          <div className="mt-4 border-t border-slate-200 pt-4">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <UserPlus className="h-3.5 w-3.5 text-blue-600" />
              <span>Daftar Pelanggan Baru</span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={newCustName}
                onChange={(e) => setNewCustName(e.target.value)}
                placeholder="Nama lengkap*"
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
              <input
                type="text"
                value={newCustPhone}
                onChange={(e) => setNewCustPhone(e.target.value)}
                placeholder="No. WhatsApp / HP"
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                if (!newCustName.trim()) {
                  onToast('Nama pelanggan wajib diisi.', 'error');
                  return;
                }
                const created = onAddQuickCustomer(
                  newCustName.trim(),
                  newCustPhone.trim()
                );
                setCart((prev) => ({ ...prev, customerId: created.id }));
                setNewCustName('');
                setNewCustPhone('');
                setCustomerModalOpen(false);
              }}
              className="mt-2.5 w-full rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Simpan & Pilih Pelanggan
            </button>
          </div>
        </Modal>
      )}

      {/* Modal: Save Open Bill */}
      {saveBillModalOpen && (
        <Modal
          title={cart.openBillId ? 'Update Open Bill' : 'Simpan sebagai Open Bill'}
          size="sm"
          onClose={() => setSaveBillModalOpen(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setSaveBillModalOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveOpenBill(billNameInput.trim() || 'Pesanan Tertunda');
                  setSaveBillModalOpen(false);
                  setMobileCartOpen(false);
                }}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Simpan Pesanan
              </button>
            </>
          }
        >
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
            Nama Pesanan / Pelanggan
          </label>
          <input
            type="text"
            value={billNameInput}
            onChange={(e) => setBillNameInput(e.target.value)}
            placeholder="Contoh: Pesanan Pak Budi - Ambil Sore"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
          />
        </Modal>
      )}

      {/* Modal: Confirm Clear Cart */}
      {clearConfirmOpen && (
        <Modal
          title="Kosongkan Keranjang?"
          size="sm"
          onClose={() => setClearConfirmOpen(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setClearConfirmOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setCart({
                    openBillId: null,
                    splitSourceBillId: null,
                    splitItemsPlan: null,
                    orderType: 'Beli di Toko',
                    tableNo: '',
                    customerId: '',
                    discount: { type: 'percent', value: 0 },
                    items: [],
                  });
                  setClearConfirmOpen(false);
                }}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                Ya, Kosongkan
              </button>
            </>
          }
        >
          <p className="text-sm text-slate-600">
            Semua item pada pesanan saat ini akan dihapus dari keranjang.
          </p>
        </Modal>
      )}

      {/* Modal: Payment / Checkout */}
      {checkoutOpen && (
        <Modal
          title="Pembayaran"
          onClose={() => setCheckoutOpen(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmPayment}
                className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
              >
                Proses Pembayaran
              </button>
            </>
          }
        >
          <div className="mb-4 flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50 p-4">
            <div>
              <div className="text-xs font-bold text-blue-700">Total Tagihan</div>
              <div className="text-xs text-slate-600">
                {totalQty} item · {cart.orderType}
              </div>
            </div>
            <div className="font-mono-num text-2xl font-extrabold text-blue-700">
              {rp(totals.total)}
            </div>
          </div>

          <div className="mb-4 flex gap-2 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setIsSplitPay(false)}
              className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors ${
                !isSplitPay
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pembayaran Tunggal
            </button>
            <button
              type="button"
              onClick={() => setIsSplitPay(true)}
              className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors ${
                isSplitPay
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Split Payment (Campuran)
            </button>
          </div>

          {!isSplitPay ? (
            <div>
              <div className="mb-4 grid grid-cols-2 gap-2">
                {PAYMENT_METHODS.map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPayMethod(m.id)}
                      className={`flex items-center gap-2.5 rounded-xl border p-3 text-left text-xs font-semibold transition-colors ${
                        payMethod === m.id
                          ? 'border-blue-600 bg-blue-50 text-blue-700'
                          : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>

              {payMethod === 'Tunai' ? (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Uang Tunai Diterima (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={cashReceived}
                    onChange={(e) => setCashReceived(Number(e.target.value) || 0)}
                    className="font-mono-num w-full rounded-lg border border-slate-200 px-3 py-2.5 text-lg font-bold focus:border-blue-600 focus:outline-none"
                  />
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setCashReceived(totals.total)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold hover:border-blue-500"
                    >
                      Uang Pas
                    </button>
                    {[50000, 100000, 150000, 200000].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setCashReceived(amt)}
                        className="font-mono-num rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold hover:border-blue-500"
                      >
                        {rp(amt)}
                      </button>
                    ))}
                  </div>
                  <div
                    className={`mt-3 flex items-center justify-between rounded-lg px-4 py-3 ${
                      cashReceived >= totals.total
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'bg-red-50 text-red-800'
                    }`}
                  >
                    <span className="text-xs font-semibold">
                      {cashReceived >= totals.total ? 'Kembalian' : 'Kurang Bayar'}
                    </span>
                    <span className="font-mono-num text-lg font-extrabold">
                      {rp(Math.abs(cashReceived - totals.total))}
                    </span>
                  </div>
                </div>
              ) : payMethod === 'QRIS' ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center">
                  {renderQrisSvg(totals.total)}
                  <div className="mt-2 text-sm font-bold text-slate-900">
                    QRIS {effectiveSettings.storeName} · {effectiveSettings.outletName}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Minta pelanggan scan QR senilai{' '}
                    <strong className="font-mono-num">{rp(totals.total)}</strong>, lalu
                    klik Proses Pembayaran.
                  </p>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="mb-2 text-xs font-semibold text-slate-800">
                    Pembayaran Non-Tunai: {payMethod}
                  </div>
                  <label className="mb-1 block text-xs text-slate-600">
                    Nomor Referensi / Approval EDC (Opsional)
                  </label>
                  <input
                    type="text"
                    value={edcRef}
                    onChange={(e) => setEdcRef(e.target.value)}
                    placeholder="Contoh: REF-882910"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
              )}
            </div>
          ) : (
            <div>
              <div className="space-y-2">
                {splitRows.map((row, idx) => (
                  <div key={`${row.method}-${idx}`} className="flex items-center gap-2">
                    <select
                      value={row.method}
                      onChange={(e) => {
                        const next = [...splitRows];
                        next[idx] = { ...next[idx], method: e.target.value };
                        setSplitRows(next);
                      }}
                      className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold"
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={0}
                      value={row.amount}
                      onChange={(e) => {
                        const next = [...splitRows];
                        next[idx] = {
                          ...next[idx],
                          amount: Math.max(0, Number(e.target.value) || 0),
                        };
                        setSplitRows(next);
                      }}
                      className="font-mono-num h-9 w-36 rounded-lg border border-slate-200 px-3 text-sm font-semibold"
                    />
                    {splitRows.length > 2 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSplitRows((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="rounded-lg px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() =>
                  setSplitRows((prev) => [...prev, { method: 'Tunai', amount: 0 }])
                }
                className="mt-2.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                + Tambah Metode
              </button>
              <div
                className={`mt-3 flex items-center justify-between rounded-lg px-4 py-2.5 ${
                  splitDiff <= 0
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'bg-amber-50 text-amber-800'
                }`}
              >
                <span className="text-xs font-semibold">
                  {splitDiff <= 0 ? 'Kembalian' : 'Sisa Belum Dibayar'}
                </span>
                <span className="font-mono-num text-base font-extrabold">
                  {rp(Math.abs(splitDiff))}
                </span>
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
};
