import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Cloud,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  PosDatabase,
  PosUser,
  Product,
  ProductModifier,
  ProductVariant,
} from '../types/pos';
import {
  fmtDateTime,
  getEffectiveSettings,
  getProductDiscount,
  getProductFinalPrice,
  getProductStockForOutlet,
  isProductAvailableInOutlet,
  rp,
  uid,
} from '../utils/format';
import {
  downloadExcelTemplate,
  downloadProductsExcel,
  ParsedProductImportResult,
  parseProductSheetRows,
  readExcelFileToRows,
} from '../utils/excelProducts';
import {
  AppsScriptLink,
  DriveSpreadsheetFile,
  GoogleSheetLink,
} from '../services/googleSheets';
import { AppsScriptSyncCard } from './AppsScriptSyncCard';
import { BulkProductsEditor } from './BulkProductsEditor';
import { Modal } from './Modal';

export interface GoogleSyncController {
  googleUser: FirebaseUser | null;
  hasToken: boolean;
  sheetLink: GoogleSheetLink | null;
  scriptLink: AppsScriptLink | null;
  isSyncing: boolean;
  driveFiles: DriveSpreadsheetFile[];
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onRefreshDriveFiles: () => Promise<void>;
  onCreateSpreadsheet: () => Promise<void>;
  onConnectSpreadsheet: (idOrUrl: string) => Promise<void>;
  onDisconnectSpreadsheet: () => void;
  onToggleAutoSync: (enabled: boolean) => void;
  onPushNow: () => Promise<void>;
  onPullFromSheet: () => Promise<unknown[][] | null>;
  onConnectScript: (webhookUrl: string, sheetName: string) => Promise<void>;
  onDisconnectScript: () => void;
  onToggleScriptAutoSync: (enabled: boolean) => void;
  onPushScriptNow: () => Promise<void>;
  onPullFromScript: () => Promise<unknown[][] | null>;
}

interface ProductsViewProps {
  db: PosDatabase;
  currentUser: PosUser;
  googleSync: GoogleSyncController;
  onSaveProduct: (product: Product, isNew: boolean) => void;
  onImportProducts: (mergedProducts: Product[], newCategories: string[], summaryLabel: string) => void;
  onDeleteProduct: (productId: string) => void;
  onBulkSaveProducts: (nextProducts: Product[], summaryLabel: string) => void;
  onBulkDeleteProducts: (productIds: string[]) => void;
  onAddCategory: (name: string) => void;
  onDeleteCategory: (idx: number) => void;
  onAdjustStock: (
    productId: string,
    type: 'IN' | 'OUT' | 'OPNAME',
    qty: number,
    note: string
  ) => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

function resizeProductPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak valid.'));
      img.onload = () => {
        const maxSize = 400;
        let width = img.width;
        let height = img.height;
        if (width > maxSize || height > maxSize) {
          if (width >= height) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          } else {
            width = Math.round((width * maxSize) / height);
            height = maxSize;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export const ProductsView: React.FC<ProductsViewProps> = ({
  db,
  currentUser,
  googleSync,
  onSaveProduct,
  onImportProducts,
  onDeleteProduct,
  onBulkSaveProducts,
  onBulkDeleteProducts,
  onAddCategory,
  onDeleteCategory,
  onAdjustStock,
  onToast,
}) => {
  const isOwner = currentUser.role === 'Owner';
  const effectiveSettings = getEffectiveSettings(db);
  const [subTab, setSubTab] = useState<'list' | 'categories' | 'stock'>('list');
  const [search, setSearch] = useState('');
  const [outletScope, setOutletScope] = useState<string>('ACTIVE');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [sheetsPanelOpen, setSheetsPanelOpen] = useState(false);

  // Bulk Edit & Multi-Select State
  const [bulkEditMode, setBulkEditMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);

  // Excel / Google Sheets Import Preview
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importPreview, setImportPreview] = useState<{
    sourceLabel: string;
    result: ParsedProductImportResult;
  } | null>(null);

  // Google Sheets URL/ID Connect & Mandatory Confirmations
  const [sheetsMode, setSheetsMode] = useState<'script' | 'oauth'>(() =>
    googleSync.hasToken && googleSync.sheetLink && !googleSync.scriptLink
      ? 'oauth'
      : 'script'
  );
  const [sheetInput, setSheetInput] = useState('');
  const [gsConfirm, setGsConfirm] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    action: () => Promise<void> | void;
  } | null>(null);

  // Product Form Modal
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pfName, setPfName] = useState('');
  const [pfSku, setPfSku] = useState('');
  const [pfCat, setPfCat] = useState('');
  const [pfPhoto, setPfPhoto] = useState('');
  const [pfPrice, setPfPrice] = useState(0);
  const [pfDiscountNominal, setPfDiscountNominal] = useState(0);
  const [pfTrack, setPfTrack] = useState(true);
  const [pfOutletIds, setPfOutletIds] = useState<string[]>([db.activeOutletId]);
  const [pfStockByOutlet, setPfStockByOutlet] = useState<Record<string, number>>({});
  const [pfMinStock, setPfMinStock] = useState(5);
  const [pfVariants, setPfVariants] = useState<ProductVariant[]>([]);
  const [pfModifiers, setPfModifiers] = useState<ProductModifier[]>([]);

  // Delete Confirm
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);

  // Stock Adjust Modal
  const [stockTarget, setStockTarget] = useState<Product | null>(null);
  const [saType, setSaType] = useState<'IN' | 'OUT' | 'OPNAME'>('IN');
  const [saQty, setSaQty] = useState(10);
  const [saNote, setSaNote] = useState('');

  const targetFilterOutletId =
    outletScope === 'ACTIVE' ? db.activeOutletId : outletScope;

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.products.filter((p) => {
      const matchOutlet =
        (isOwner && outletScope === 'ALL') ||
        isProductAvailableInOutlet(p, targetFilterOutletId);
      const matchQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q);
      return matchOutlet && matchQ;
    });
  }, [db.products, isOwner, outletScope, targetFilterOutletId, search]);

  const lowStockItems = useMemo(
    () =>
      db.products.filter(
        (p) =>
          isProductAvailableInOutlet(p, db.activeOutletId) &&
          p.trackStock &&
          getProductStockForOutlet(p, db.activeOutletId) <= p.minStock
      ),
    [db.products, db.activeOutletId]
  );

  const outletStockLogs = useMemo(
    () => db.stockLogs.filter((l) => l.outletId === db.activeOutletId),
    [db.stockLogs, db.activeOutletId]
  );

  const openProductForm = (p?: Product) => {
    if (p) {
      setEditingId(p.id);
      setPfName(p.name);
      setPfSku(p.sku);
      setPfCat(p.category);
      setPfPhoto(p.imageUrl || '');
      setPfPrice(p.price);
      setPfDiscountNominal(p.discountNominal || 0);
      setPfTrack(p.trackStock);
      setPfOutletIds(
        p.outletIds && p.outletIds.length > 0
          ? [...p.outletIds]
          : db.outlets.map((o) => o.id)
      );
      const nextStocks: Record<string, number> = {};
      db.outlets.forEach((o) => {
        nextStocks[o.id] = getProductStockForOutlet(p, o.id);
      });
      setPfStockByOutlet(nextStocks);
      setPfMinStock(p.minStock);
      setPfVariants(p.variants.map((v) => ({ ...v })));
      setPfModifiers(p.modifiers.map((m) => ({ ...m })));
    } else {
      setEditingId(null);
      setPfName('');
      setPfSku(`HWS-${String(db.products.length + 1).padStart(3, '0')}`);
      setPfCat(db.categories[0] || 'Umum');
      setPfPhoto('');
      setPfPrice(0);
      setPfDiscountNominal(0);
      setPfTrack(true);
      setPfOutletIds([db.activeOutletId]);
      const initStocks: Record<string, number> = {};
      db.outlets.forEach((o) => {
        initStocks[o.id] = 20;
      });
      setPfStockByOutlet(initStocks);
      setPfMinStock(5);
      setPfVariants([]);
      setPfModifiers([]);
    }
    setFormOpen(true);
  };

  const handlePhotoSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onToast('Pilih file gambar yang valid (JPG, PNG, WebP).', 'error');
      return;
    }
    try {
      const compressed = await resizeProductPhoto(file);
      setPfPhoto(compressed);
    } catch {
      onToast('Gagal memproses foto produk.', 'error');
    }
  };

  const toggleOutletSelection = (outletId: string) => {
    setPfOutletIds((prev) => {
      if (prev.includes(outletId)) {
        if (prev.length === 1) {
          onToast('Produk harus tersedia di minimal 1 outlet.', 'warning');
          return prev;
        }
        return prev.filter((id) => id !== outletId);
      }
      return [...prev, outletId];
    });
  };

  const handleSaveForm = () => {
    if (!pfName.trim()) {
      onToast('Nama produk wajib diisi.', 'error');
      return;
    }
    if (pfOutletIds.length === 0) {
      onToast('Pilih minimal 1 outlet penjualan.', 'error');
      return;
    }

    const safePrice = Math.max(0, pfPrice);
    const safeDiscount = Math.max(0, Math.min(safePrice, pfDiscountNominal));

    const cleanedStockByOutlet: Record<string, number> = {};
    pfOutletIds.forEach((oid) => {
      cleanedStockByOutlet[oid] = Math.max(0, pfStockByOutlet[oid] ?? 0);
    });

    const activeOutletStock =
      cleanedStockByOutlet[db.activeOutletId] ??
      cleanedStockByOutlet[pfOutletIds[0]] ??
      0;

    const existing = editingId ? db.products.find((x) => x.id === editingId) : null;

    const product: Product = {
      id: editingId || uid('prod'),
      name: pfName.trim(),
      sku: pfSku.trim() || `SKU-${Date.now().toString().slice(-4)}`,
      category: pfCat || db.categories[0] || 'Umum',
      color: existing?.color || '#64748b',
      imageUrl: pfPhoto || undefined,
      price: safePrice,
      discountNominal: safeDiscount,
      cost: existing?.cost ?? 0,
      trackStock: pfTrack,
      stock: activeOutletStock,
      stockByOutlet: cleanedStockByOutlet,
      outletIds: pfOutletIds,
      minStock: Math.max(0, pfMinStock),
      sortOrder: existing?.sortOrder ?? db.products.length,
      variants: pfVariants.filter((v) => v.name.trim()),
      modifiers: pfModifiers.filter((m) => m.name.trim()),
    };
    onSaveProduct(product, !editingId);
    setFormOpen(false);
  };

  const handleExcelFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const rows = await readExcelFileToRows(file);
      const parsed = parseProductSheetRows(rows, db);
      if (parsed.previewItems.length === 0) {
        onToast(
          'Tidak ada baris produk yang valid ditemukan di file Excel.',
          'warning'
        );
        return;
      }
      setImportPreview({
        sourceLabel: `File Excel (${file.name})`,
        result: parsed,
      });
    } catch {
      onToast(
        'Gagal membaca file Excel. Pastikan format .xlsx / .xls / .csv valid.',
        'error'
      );
    }
  };

  const handlePullGoogleSheetPreview = async (source: 'oauth' | 'script' = 'oauth') => {
    const rows =
      source === 'script'
        ? await googleSync.onPullFromScript()
        : await googleSync.onPullFromSheet();
    if (!rows) return;
    const parsed = parseProductSheetRows(rows, db);
    if (parsed.previewItems.length === 0) {
      onToast('Sheet kosong atau header kolom belum sesuai template HWS POS.', 'warning');
      return;
    }
    setImportPreview({
      sourceLabel:
        source === 'script'
          ? `Google Sheet Apps Script (${googleSync.scriptLink?.sheetName || 'Produk & Stok'})`
          : `Google Sheet (${googleSync.sheetLink?.spreadsheetTitle || 'Spreadsheet'})`,
      result: parsed,
    });
  };

  const openStockDialog = (p: Product) => {
    setStockTarget(p);
    setSaType('IN');
    setSaQty(10);
    setSaNote('');
  };

  const handleConfirmStock = () => {
    if (!stockTarget) return;
    onAdjustStock(
      stockTarget.id,
      saType,
      Math.max(0, saQty),
      saNote.trim() || 'Penyesuaian stok'
    );
    setStockTarget(null);
  };

  const formatOutletSummary = (p: Product) => {
    if (!p.outletIds || p.outletIds.length === 0) return 'Semua Outlet';
    if (p.outletIds.length === db.outlets.length) return 'Semua Outlet';
    return p.outletIds
      .map((id) => db.outlets.find((o) => o.id === id)?.code || id)
      .join(', ');
  };

  const pfFinalPricePreview = Math.max(
    0,
    Math.max(0, pfPrice) - Math.max(0, Math.min(Math.max(0, pfPrice), pfDiscountNominal))
  );

  return (
    <div className="space-y-4">
      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200">
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => setSubTab('list')}
            className={`border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === 'list'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Daftar Produk ({filteredProducts.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('categories')}
            className={`border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === 'categories'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Kategori ({db.categories.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('stock')}
            className={`border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === 'stock'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Stok &amp; Kartu Stok ({effectiveSettings.outletName})
            {lowStockItems.length > 0 && (
              <span className="ml-1.5 text-red-600">
                ({lowStockItems.length} rendah)
              </span>
            )}
          </button>
        </div>

        {/* Google Drive / Sheets Status Quick Trigger */}
        <button
          type="button"
          onClick={() => setSheetsPanelOpen((v) => !v)}
          className={`mb-1.5 inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
            (googleSync.hasToken && googleSync.sheetLink?.autoSync) ||
            googleSync.scriptLink?.autoSync
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
              : googleSync.sheetLink || googleSync.scriptLink
                ? 'border-blue-300 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Cloud className="h-3.5 w-3.5" />
          {googleSync.isSyncing
            ? 'Menyinkronkan...'
            : googleSync.scriptLink?.autoSync ||
                (googleSync.hasToken && googleSync.sheetLink?.autoSync)
              ? 'Google Sheets · Auto-Sync Aktif'
              : googleSync.scriptLink || googleSync.sheetLink
                ? 'Google Sheets · Terhubung'
                : 'Hubungkan Google Sheet (Gratis)'}
        </button>
      </div>

      {/* Collapsible Google Drive & Google Sheets Auto-Sync Panel */}
      {sheetsPanelOpen && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                <span>Sinkronisasi Google Sheets (100% Gratis)</span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Hubungkan katalog produk, diskon nominal, dan stok multi-outlet ke Google Sheets tanpa biaya langganan atau billing.
              </p>
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => setSheetsMode('script')}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                  sheetsMode === 'script'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Apps Script Gratis (Tanpa Billing)
              </button>
              <button
                type="button"
                onClick={() => setSheetsMode('oauth')}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                  sheetsMode === 'oauth'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Login Google Drive
              </button>
            </div>
          </div>

          {sheetsMode === 'script' ? (
            <AppsScriptSyncCard
              title="Sinkronisasi Produk & Stok via Apps Script"
              defaultTabName="Produk & Stok"
              link={googleSync.scriptLink}
              isSyncing={googleSync.isSyncing}
              onConnect={googleSync.onConnectScript}
              onDisconnect={googleSync.onDisconnectScript}
              onToggleAutoSync={googleSync.onToggleScriptAutoSync}
              onPushNow={googleSync.onPushScriptNow}
              onPullNow={
                isOwner ? () => handlePullGoogleSheetPreview('script') : undefined
              }
            />
          ) : (
            <>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="text-xs text-slate-500">
              Login menggunakan akun Google Anda untuk membuat atau menghubungkan spreadsheet langsung di Google Drive.
            </div>

            {!googleSync.hasToken ? (
              <button
                type="button"
                onClick={googleSync.onSignIn}
                className="gsi-material-button"
              >
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      style={{ display: 'block' }}
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                      <path fill="none" d="M0 0h48v48H0z" />
                    </svg>
                  </div>
                  <span className="gsi-material-button-contents">
                    Sign in with Google
                  </span>
                </div>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
                  <span className="font-semibold text-slate-900">
                    {googleSync.googleUser?.displayName || 'Akun Google'}
                  </span>
                  {googleSync.googleUser?.email && (
                    <span className="ml-1.5 text-slate-500">
                      ({googleSync.googleUser.email})
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={googleSync.onSignOut}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Keluar Google
                </button>
              </div>
            )}
          </div>

          {googleSync.hasToken && (
            <div className="mt-4 border-t border-slate-200 pt-4">
              {!googleSync.sheetLink ? (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                    <div className="text-xs font-bold text-slate-900">
                      Opsi 1: Buat Google Sheet Baru di Google Drive
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Otomatis membuat file spreadsheet baru bernama &quot;
                      {db.settings.storeName} - Produk &amp; Stok&quot; dan mengisi
                      seluruh data produk saat ini.
                    </p>
                    <button
                      type="button"
                      disabled={googleSync.isSyncing}
                      onClick={() =>
                        setGsConfirm({
                          title: 'Buat Google Sheet Baru di Google Drive?',
                          message: `Aplikasi akan membuat file spreadsheet baru bernama "${db.settings.storeName} - Produk & Stok" di Google Drive Anda dan menuliskan ${db.products.length} data produk saat ini.`,
                          confirmLabel: 'Buat & Sinkronkan',
                          action: () => googleSync.onCreateSpreadsheet(),
                        })
                      }
                      className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Buat Google Sheet Baru
                    </button>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">
                        Opsi 2: Hubungkan Sheet yang Sudah Ada
                      </span>
                      <button
                        type="button"
                        onClick={googleSync.onRefreshDriveFiles}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Muat dari Drive
                      </button>
                    </div>
                    {googleSync.driveFiles.length > 0 && (
                      <select
                        value=""
                        onChange={(e) => {
                          if (e.target.value) {
                            setSheetInput(e.target.value);
                          }
                        }}
                        className="mt-2 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                      >
                        <option value="">
                          -- Pilih Spreadsheet dari Google Drive ({googleSync.driveFiles.length}) --
                        </option>
                        {googleSync.driveFiles.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                      </select>
                    )}
                    <div className="mt-2 flex gap-2">
                      <input
                        type="text"
                        value={sheetInput}
                        onChange={(e) => setSheetInput(e.target.value)}
                        placeholder="Tempel URL atau ID Google Sheet..."
                        className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs focus:border-blue-600 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={!sheetInput.trim() || googleSync.isSyncing}
                        onClick={() => googleSync.onConnectSpreadsheet(sheetInput)}
                        className="inline-flex h-9 items-center gap-1 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        <Link2 className="h-3.5 w-3.5" />
                        Hubungkan
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        {googleSync.sheetLink.spreadsheetTitle}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        Tab: {googleSync.sheetLink.sheetName}
                      </span>
                      <a
                        href={googleSync.sheetLink.spreadsheetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
                      >
                        Buka di Google Sheets
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      Sinkronisasi terakhir:{' '}
                      <strong className="text-slate-700">
                        {googleSync.sheetLink.lastSyncedAt
                          ? fmtDateTime(googleSync.sheetLink.lastSyncedAt)
                          : 'Belum pernah'}
                      </strong>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={googleSync.sheetLink.autoSync}
                        onChange={(e) => {
                          const nextVal = e.target.checked;
                          if (nextVal) {
                            setGsConfirm({
                              title: 'Aktifkan Sinkronisasi Otomatis?',
                              message: `Setiap kali ada penambahan, pengeditan produk, diskon, atau perubahan stok (termasuk transaksi kasir), isi tab "${googleSync.sheetLink?.sheetName}" pada Google Sheet "${googleSync.sheetLink?.spreadsheetTitle}" akan otomatis diperbarui.`,
                              confirmLabel: 'Aktifkan Auto-Sync',
                              action: () => googleSync.onToggleAutoSync(true),
                            });
                          } else {
                            googleSync.onToggleAutoSync(false);
                          }
                        }}
                        className="h-4 w-4 rounded border-slate-300"
                      />
                      Auto-Sync Otomatis
                    </label>

                    <button
                      type="button"
                      disabled={googleSync.isSyncing}
                      onClick={() =>
                        setGsConfirm({
                          title: 'Perbarui Data Google Sheet?',
                          message: `Isi tab "${googleSync.sheetLink?.sheetName}" di spreadsheet "${googleSync.sheetLink?.spreadsheetTitle}" akan ditimpa dan diperbarui dengan ${db.products.length} produk HWS POS saat ini.`,
                          confirmLabel: 'Sync Sekarang',
                          action: () => googleSync.onPushNow(),
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          googleSync.isSyncing ? 'animate-spin' : ''
                        }`}
                      />
                      Sync ke Sheet
                    </button>

                    {isOwner && (
                      <button
                        type="button"
                        disabled={googleSync.isSyncing}
                        onClick={() => handlePullGoogleSheetPreview('oauth')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Tarik dari Sheet
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={googleSync.onDisconnectSpreadsheet}
                      className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                    >
                      Putus Link
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
            </>
          )}
        </div>
      )}

      {subTab === 'list' && bulkEditMode && isOwner && (
        <BulkProductsEditor
          db={db}
          products={
            selectedIds.size > 0
              ? filteredProducts.filter((p) => selectedIds.has(p.id))
              : filteredProducts
          }
          targetOutletId={
            outletScope === 'ALL' || outletScope === 'ACTIVE'
              ? db.activeOutletId
              : outletScope
          }
          resizePhoto={resizeProductPhoto}
          onSaveAll={(nextProducts, summaryLabel) => {
            onBulkSaveProducts(nextProducts, summaryLabel);
            setBulkEditMode(false);
            setSelectedIds(new Set());
          }}
          onCancel={() => setBulkEditMode(false)}
          onToast={onToast}
        />
      )}

      {subTab === 'list' && (!bulkEditMode || !isOwner) && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative min-w-[200px] flex-1 max-w-sm">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama produk, SKU, kategori..."
                  className="h-9 w-full rounded-lg border border-slate-200 pr-3 pl-9 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              {isOwner && db.outlets.length > 1 && (
                <select
                  value={outletScope}
                  onChange={(e) => setOutletScope(e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
                >
                  <option value="ACTIVE">
                    Outlet Aktif ({effectiveSettings.outletName})
                  </option>
                  <option value="ALL">Semua Outlet (Katalog Pusat)</option>
                  {db.outlets.map((o) => (
                    <option key={o.id} value={o.id}>
                      Hanya {o.name} ({o.code})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  downloadProductsExcel(db);
                  onToast('File Excel produk & stok berhasil diunduh.', 'success');
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Download Excel
              </button>

              {isOwner && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={handleExcelFileSelected}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Import Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => setBulkEditMode(true)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-700 hover:bg-blue-100 whitespace-nowrap"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit Massal
                  </button>
                  <button
                    type="button"
                    onClick={() => openProductForm()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
                  >
                    <Plus className="h-4 w-4" />
                    Tambah Produk
                  </button>
                </>
              )}
            </div>
          </div>

          {isOwner && selectedIds.size > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-200 bg-blue-50 px-4 py-2.5 text-xs">
              <div className="font-semibold text-blue-900">
                {selectedIds.size} produk dipilih
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBulkEditMode(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit Massal Terpilih ({selectedIds.size})
                </button>
                <button
                  type="button"
                  onClick={() => setBulkDeleteConfirmOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus Terpilih ({selectedIds.size})
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal Pilih
                </button>
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  {isOwner && (
                    <th className="w-10 px-3 py-3 text-center">
                      <input
                        type="checkbox"
                        checked={
                          filteredProducts.length > 0 &&
                          filteredProducts.every((p) => selectedIds.has(p.id))
                        }
                        onChange={() => {
                          const allSelected =
                            filteredProducts.length > 0 &&
                            filteredProducts.every((p) => selectedIds.has(p.id));
                          if (allSelected) {
                            setSelectedIds(new Set());
                          } else {
                            setSelectedIds(
                              new Set(filteredProducts.map((p) => p.id))
                            );
                          }
                        }}
                        aria-label="Pilih semua produk"
                        className="h-4 w-4 rounded border-slate-300"
                      />
                    </th>
                  )}
                  <th className="px-4 py-3 font-semibold">Produk</th>
                  <th className="px-4 py-3 font-semibold">SKU</th>
                  <th className="px-4 py-3 font-semibold">Kategori</th>
                  <th className="px-4 py-3 font-semibold">Outlet</th>
                  <th className="px-4 py-3 text-right font-semibold">Harga Normal</th>
                  <th className="px-4 py-3 text-right font-semibold">
                    Diskon Nominal
                  </th>
                  <th className="px-4 py-3 text-right font-semibold">Harga Akhir</th>
                  <th className="px-4 py-3 text-right font-semibold">
                    Stok ({outletScope === 'ALL' ? 'Outlet Aktif' : 'Outlet'})
                  </th>
                  <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td
                      colSpan={isOwner ? 10 : 9}
                      className="px-4 py-10 text-center text-sm text-slate-500"
                    >
                      Belum ada produk yang terdaftar untuk filter outlet ini.
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((p) => {
                    const stockOutletId =
                      outletScope === 'ALL' || outletScope === 'ACTIVE'
                        ? db.activeOutletId
                        : outletScope;
                    const outletStock = getProductStockForOutlet(p, stockOutletId);
                    const isLow = p.trackStock && outletStock <= p.minStock;
                    const initials = p.name.slice(0, 2).toUpperCase();
                    const discount = getProductDiscount(p);
                    const finalPrice = getProductFinalPrice(p);
                    const isChecked = selectedIds.has(p.id);

                    return (
                      <tr
                        key={p.id}
                        className={
                          isChecked ? 'bg-blue-50/40' : 'hover:bg-slate-50'
                        }
                      >
                        {isOwner && (
                          <td className="px-3 py-3 text-center">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => {
                                setSelectedIds((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(p.id)) next.delete(p.id);
                                  else next.add(p.id);
                                  return next;
                                });
                              }}
                              aria-label={`Pilih ${p.name}`}
                              className="h-4 w-4 rounded border-slate-300"
                            />
                          </td>
                        )}
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 text-xs font-bold text-slate-600">
                              {p.imageUrl ? (
                                <img
                                  src={p.imageUrl}
                                  alt={p.name}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                initials
                              )}
                            </div>
                            <div>
                              <div className="font-semibold text-slate-900">
                                {p.name}
                              </div>
                              {(p.variants.length > 0 || p.modifiers.length > 0) && (
                                <div className="text-[11px] text-slate-500">
                                  {p.variants.length > 0 &&
                                    `${p.variants.length} varian`}
                                  {p.variants.length > 0 &&
                                    p.modifiers.length > 0 &&
                                    ' · '}
                                  {p.modifiers.length > 0 &&
                                    `${p.modifiers.length} topping`}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="font-mono-num px-4 py-3 text-slate-600">
                          {p.sku}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{p.category}</td>
                        <td className="font-mono-num px-4 py-3 text-slate-600">
                          {formatOutletSummary(p)}
                        </td>
                        <td
                          className={`font-mono-num px-4 py-3 text-right ${
                            discount > 0
                              ? 'text-slate-400 line-through'
                              : 'font-semibold text-slate-700'
                          }`}
                        >
                          {rp(p.price)}
                        </td>
                        <td className="font-mono-num px-4 py-3 text-right font-semibold">
                          {discount > 0 ? (
                            <span className="text-red-600">-{rp(discount)}</span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="font-mono-num px-4 py-3 text-right font-bold text-blue-700">
                          {rp(finalPrice)}
                        </td>
                        <td className="font-mono-num px-4 py-3 text-right font-bold">
                          {p.trackStock ? (
                            isProductAvailableInOutlet(p, stockOutletId) ? (
                              <span
                                className={
                                  outletStock <= 0
                                    ? 'text-red-600'
                                    : isLow
                                      ? 'text-amber-600'
                                      : 'text-emerald-700'
                                }
                              >
                                {outletStock}
                              </span>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )
                          ) : (
                            <span className="text-slate-400">Unlimited</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {p.trackStock &&
                            isProductAvailableInOutlet(p, db.activeOutletId) && (
                              <button
                                type="button"
                                onClick={() => openStockDialog(p)}
                                className="mr-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                ± Stok
                              </button>
                            )}
                          {isOwner && (
                            <>
                              <button
                                type="button"
                                onClick={() => openProductForm(p)}
                                className="mr-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(p)}
                                className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                              >
                                Hapus
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'categories' && (
        <div className="max-w-xl rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
            <h3 className="text-sm font-bold text-slate-900">Kelola Kategori</h3>
            {isOwner && (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="Nama kategori baru..."
                  className="h-9 rounded-lg border border-slate-200 px-3 text-sm focus:border-blue-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newCategoryName.trim()) return;
                    onAddCategory(newCategoryName.trim());
                    setNewCategoryName('');
                  }}
                  className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  + Tambah
                </button>
              </div>
            )}
          </div>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Nama Kategori</th>
                <th className="px-4 py-3 text-right font-semibold">Jumlah Produk</th>
                <th className="px-4 py-3 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {db.categories.map((cat, idx) => {
                const count = db.products.filter((p) => p.category === cat).length;
                return (
                  <tr key={cat}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{cat}</td>
                    <td className="font-mono-num px-4 py-3 text-right text-slate-600">
                      {count} produk
                    </td>
                    <td className="px-4 py-3 text-right">
                      {isOwner ? (
                        <button
                          type="button"
                          onClick={() => onDeleteCategory(idx)}
                          className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                        >
                          Hapus
                        </button>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'stock' && (
        <div className="space-y-4">
          {lowStockItems.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
              <div className="mb-2 flex items-center gap-2 text-xs font-bold text-amber-800">
                <AlertTriangle className="h-4 w-4" />
                <span>
                  Peringatan Stok Menipis di {effectiveSettings.outletName} (
                  {lowStockItems.length} Produk)
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {lowStockItems.map((p) => {
                  const st = getProductStockForOutlet(p, db.activeOutletId);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => openStockDialog(p)}
                      className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      {p.name} (Sisa: {st}) · Restock
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4">
              <h3 className="text-sm font-bold text-slate-900">
                Riwayat Pergerakan Stok · {effectiveSettings.outletName}
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Waktu</th>
                    <th className="px-4 py-3 font-semibold">Produk</th>
                    <th className="px-4 py-3 font-semibold">Tipe</th>
                    <th className="px-4 py-3 text-right font-semibold">Perubahan</th>
                    <th className="px-4 py-3 text-right font-semibold">Stok Akhir</th>
                    <th className="px-4 py-3 font-semibold">Keterangan</th>
                    <th className="px-4 py-3 font-semibold">Oleh</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {outletStockLogs.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                        Belum ada riwayat pergerakan stok di outlet ini.
                      </td>
                    </tr>
                  ) : (
                    outletStockLogs.slice(0, 60).map((l) => (
                      <tr key={l.id} className="hover:bg-slate-50">
                        <td className="font-mono-num px-4 py-3 text-slate-600 whitespace-nowrap">
                          {fmtDateTime(l.createdAt)}
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {l.productName}
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-700">
                          {l.type}
                        </td>
                        <td
                          className={`font-mono-num px-4 py-3 text-right font-bold ${
                            l.qtyChange >= 0 ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {l.qtyChange >= 0 ? `+${l.qtyChange}` : l.qtyChange}
                        </td>
                        <td className="font-mono-num px-4 py-3 text-right font-semibold">
                          {l.stockAfter}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{l.note}</td>
                        <td className="px-4 py-3 text-slate-700">{l.userName}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Import Preview (Excel / Google Sheet) */}
      {importPreview && (
        <Modal
          title={`Pratinjau Import · ${importPreview.sourceLabel}`}
          size="lg"
          onClose={() => setImportPreview(null)}
          footer={
            <>
              <button
                type="button"
                onClick={() => downloadExcelTemplate(db)}
                className="mr-auto rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Download Template Excel
              </button>
              <button
                type="button"
                onClick={() => setImportPreview(null)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = importPreview.result;
                  onImportProducts(
                    res.mergedProducts,
                    res.newCategories,
                    `${res.addedCount} produk baru, ${res.updatedCount} diperbarui`
                  );
                  setImportPreview(null);
                }}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Terapkan Import ({importPreview.result.previewItems.length} Produk)
              </button>
            </>
          }
        >
          <div className="mb-3 grid grid-cols-3 gap-3 text-xs">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
              <div className="text-emerald-700">Produk Baru</div>
              <div className="font-mono-num text-lg font-extrabold text-emerald-800">
                {importPreview.result.addedCount}
              </div>
            </div>
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-3">
              <div className="text-blue-700">Update Produk</div>
              <div className="font-mono-num text-lg font-extrabold text-blue-800">
                {importPreview.result.updatedCount}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-slate-600">Kategori Baru</div>
              <div className="font-mono-num text-lg font-extrabold text-slate-800">
                {importPreview.result.newCategories.length}
              </div>
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-semibold">Status</th>
                  <th className="px-3 py-2 font-semibold">SKU</th>
                  <th className="px-3 py-2 font-semibold">Nama Produk</th>
                  <th className="px-3 py-2 text-right font-semibold">Harga</th>
                  <th className="px-3 py-2 text-right font-semibold">Diskon</th>
                  <th className="px-3 py-2 text-right font-semibold">Harga Akhir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {importPreview.result.previewItems.slice(0, 50).map((it, idx) => (
                  <tr key={`${it.sku}-${idx}`}>
                    <td className="px-3 py-2 font-bold">
                      <span
                        className={
                          it.action === 'BARU' ? 'text-emerald-700' : 'text-blue-700'
                        }
                      >
                        {it.action}
                      </span>
                    </td>
                    <td className="font-mono-num px-3 py-2 text-slate-600">{it.sku}</td>
                    <td className="px-3 py-2 font-semibold text-slate-900">{it.name}</td>
                    <td className="font-mono-num px-3 py-2 text-right">{rp(it.price)}</td>
                    <td className="font-mono-num px-3 py-2 text-right text-red-600">
                      {it.discountNominal > 0 ? `-${rp(it.discountNominal)}` : '-'}
                    </td>
                    <td className="font-mono-num px-3 py-2 text-right font-bold text-slate-900">
                      {rp(it.finalPrice)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Modal>
      )}

      {/* Modal: Mandatory Confirmation for Google Sheets Operations */}
      {gsConfirm && (
        <Modal
          title={gsConfirm.title}
          size="sm"
          onClose={() => setGsConfirm(null)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setGsConfirm(null)}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  const fn = gsConfirm.action;
                  setGsConfirm(null);
                  await fn();
                }}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                {gsConfirm.confirmLabel}
              </button>
            </>
          }
        >
          <p className="text-sm leading-relaxed text-slate-600">
            {gsConfirm.message}
          </p>
        </Modal>
      )}

      {/* Modal: Product Form */}
      {formOpen && (
        <Modal
          title={editingId ? 'Edit Produk' : 'Tambah Produk Baru'}
          size="lg"
          onClose={() => setFormOpen(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveForm}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Simpan Produk
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nama Produk*
                </label>
                <input
                  type="text"
                  value={pfName}
                  onChange={(e) => setPfName(e.target.value)}
                  placeholder="Nama menu / barang"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  SKU / Kode Barcode
                </label>
                <input
                  type="text"
                  value={pfSku}
                  onChange={(e) => setPfSku(e.target.value)}
                  className="font-mono-num w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            {/* Foto Produk (Upload Gambar) */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <div className="mb-2 text-xs font-bold text-slate-800">
                Foto Produk (Opsional)
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white text-sm font-bold text-slate-400">
                  {pfPhoto ? (
                    <img
                      src={pfPhoto}
                      alt={pfName || 'Preview Produk'}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Camera className="h-6 w-6 text-slate-400" />
                  )}
                </div>
                <div className="flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoSelected}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {pfPhoto ? 'Ganti Foto' : 'Upload Foto'}
                    </button>
                    {pfPhoto && (
                      <button
                        type="button"
                        onClick={() => setPfPhoto('')}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Hapus Foto
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Pilih foto produk dari perangkat (JPG, PNG, WebP). Otomatis
                    diperkecil agar ringan untuk katalog kasir.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Kategori
                </label>
                <select
                  value={pfCat}
                  onChange={(e) => setPfCat(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  {db.categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Harga Normal (Rp)*
                </label>
                <input
                  type="number"
                  min={0}
                  value={pfPrice}
                  onChange={(e) => setPfPrice(Number(e.target.value) || 0)}
                  className="font-mono-num w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Diskon / Potongan Nominal (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  value={pfDiscountNominal}
                  onChange={(e) =>
                    setPfDiscountNominal(Number(e.target.value) || 0)
                  }
                  className="font-mono-num w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-red-600 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs">
              <span className="font-semibold text-blue-800">
                Total Harga Akhir (Setelah Potongan Nominal)
              </span>
              <div className="font-mono-num flex items-center gap-2">
                {pfDiscountNominal > 0 && (
                  <span className="text-slate-400 line-through">{rp(pfPrice)}</span>
                )}
                <strong className="text-sm text-blue-700">
                  {rp(pfFinalPricePreview)}
                </strong>
              </div>
            </div>

            {/* Outlet Availability Selector */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">
                  Tersedia di Outlet Mana?
                </span>
                <button
                  type="button"
                  onClick={() => setPfOutletIds(db.outlets.map((o) => o.id))}
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  Pilih Semua Outlet
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {db.outlets.map((o) => {
                  const checked = pfOutletIds.includes(o.id);
                  return (
                    <label
                      key={o.id}
                      className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                        checked
                          ? 'border-blue-500 bg-blue-50 text-blue-800'
                          : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleOutletSelection(o.id)}
                        className="h-4 w-4 rounded border-slate-300"
                      />
                      <span className="truncate">
                        {o.name} ({o.code})
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={pfTrack}
                onChange={(e) => setPfTrack(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              Lacak Stok Produk Ini (Stok Independen per Outlet)
            </label>

            {pfTrack && (
              <div className="space-y-3 rounded-lg border border-slate-200 p-3.5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {db.outlets
                    .filter((o) => pfOutletIds.includes(o.id))
                    .map((o) => (
                      <div key={o.id}>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Stok di {o.name}
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={pfStockByOutlet[o.id] ?? 0}
                          onChange={(e) =>
                            setPfStockByOutlet((prev) => ({
                              ...prev,
                              [o.id]: parseInt(e.target.value, 10) || 0,
                            }))
                          }
                          className="font-mono-num w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                        />
                      </div>
                    ))}
                </div>
                <div className="max-w-xs">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Batas Peringatan Stok Minimum
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={pfMinStock}
                    onChange={(e) => setPfMinStock(parseInt(e.target.value, 10) || 0)}
                    className="font-mono-num w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>
            )}

            <div className="border-t border-slate-200 pt-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">
                  Varian Produk (misal: Ice, Hot, Large)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setPfVariants((prev) => [...prev, { name: '', priceDiff: 0 }])
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  + Varian
                </button>
              </div>
              <div className="space-y-2">
                {pfVariants.length === 0 ? (
                  <div className="text-xs text-slate-400">Tidak ada varian.</div>
                ) : (
                  pfVariants.map((v, idx) => (
                    <div key={idx} className="flex gap-2">
                      <input
                        type="text"
                        value={v.name}
                        onChange={(e) =>
                          setPfVariants((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, name: e.target.value } : row
                            )
                          )
                        }
                        placeholder="Nama varian"
                        className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                      />
                      <input
                        type="number"
                        value={v.priceDiff}
                        onChange={(e) =>
                          setPfVariants((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? { ...row, priceDiff: Number(e.target.value) || 0 }
                                : row
                            )
                          )
                        }
                        placeholder="+/- Harga"
                        className="font-mono-num w-28 rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setPfVariants((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="rounded-lg bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-600"
                      >
                        Hapus
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="border-t border-slate-200 pt-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">
                  Modifier / Topping Tambahan
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setPfModifiers((prev) => [...prev, { name: '', price: 0 }])
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  + Topping
                </button>
              </div>
              <div className="space-y-2">
                {pfModifiers.length === 0 ? (
                  <div className="text-xs text-slate-400">Tidak ada modifier.</div>
                ) : (
                  pfModifiers.map((m, idx) => (
                    <div key={idx} className="flex gap-2">
                      <input
                        type="text"
                        value={m.name}
                        onChange={(e) =>
                          setPfModifiers((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, name: e.target.value } : row
                            )
                          )
                        }
                        placeholder="Nama modifier"
                        className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                      />
                      <input
                        type="number"
                        value={m.price}
                        onChange={(e) =>
                          setPfModifiers((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? { ...row, price: Number(e.target.value) || 0 }
                                : row
                            )
                          )
                        }
                        placeholder="Harga (Rp)"
                        className="font-mono-num w-28 rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setPfModifiers((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="rounded-lg bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-600"
                      >
                        Hapus
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal: Stock Adjust */}
      {stockTarget && (
        <Modal
          title={`Penyesuaian Stok (${effectiveSettings.outletName})`}
          size="sm"
          onClose={() => setStockTarget(null)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setStockTarget(null)}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmStock}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Simpan Stok
              </button>
            </>
          }
        >
          <div className="mb-1 text-sm font-bold text-slate-900">
            {stockTarget.name}
          </div>
          <div className="mb-3 text-xs text-slate-600">
            Stok saat ini di outlet ini:{' '}
            <strong className="font-mono-num text-sm text-slate-900">
              {getProductStockForOutlet(stockTarget, db.activeOutletId)}
            </strong>
          </div>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Jenis Penyesuaian
              </label>
              <select
                value={saType}
                onChange={(e) =>
                  setSaType(e.target.value as 'IN' | 'OUT' | 'OPNAME')
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="IN">Stok Masuk (+ Restock / Belanja)</option>
                <option value="OUT">Stok Keluar (- Rusak / Expired)</option>
                <option value="OPNAME">Stock Opname (Set Stok Aktual)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Jumlah
              </label>
              <input
                type="number"
                min={0}
                value={saQty}
                onChange={(e) => setSaQty(parseInt(e.target.value, 10) || 0)}
                className="font-mono-num w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Catatan
              </label>
              <input
                type="text"
                value={saNote}
                onChange={(e) => setSaNote(e.target.value)}
                placeholder="Contoh: Restock dari supplier"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
        </Modal>
      )}

      {/* Modal: Delete Confirm */}
      {deleteTarget && (
        <Modal
          title="Hapus Produk?"
          size="sm"
          onClose={() => setDeleteTarget(null)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteProduct(deleteTarget.id);
                  setDeleteTarget(null);
                }}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                Hapus
              </button>
            </>
          }
        >
          <p className="text-sm text-slate-600">
            Produk <strong>{deleteTarget.name}</strong> akan dihapus dari seluruh outlet.
          </p>
        </Modal>
      )}

      {/* Modal: Bulk Delete Confirm */}
      {bulkDeleteConfirmOpen && (
        <Modal
          title={`Hapus ${selectedIds.size} Produk Terpilih?`}
          size="sm"
          onClose={() => setBulkDeleteConfirmOpen(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setBulkDeleteConfirmOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  onBulkDeleteProducts(Array.from(selectedIds));
                  setSelectedIds(new Set());
                  setBulkDeleteConfirmOpen(false);
                }}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                Hapus {selectedIds.size} Produk
              </button>
            </>
          }
        >
          <p className="text-sm text-slate-600">
            Sebanyak <strong>{selectedIds.size} produk terpilih</strong> akan
            dihapus secara permanen dari seluruh outlet.
          </p>
        </Modal>
      )}
    </div>
  );
};
