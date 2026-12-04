import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Cloud,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Package,
  Plus,
  Receipt,
  RefreshCw,
  ShoppingCart,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  NavTab,
  OpenBill,
  PosDatabase,
  PosUser,
  Transaction,
} from '../types/pos';
import {
  calculateTotals,
  fmtDateTime,
  fmtTime,
  getEffectiveSettings,
  getProductStockForOutlet,
  isProductAvailableInOutlet,
  localDateStr,
  rp,
} from '../utils/format';
import {
  buildFilteredSalesSummaryRows,
  computeTopProductsAndCategories,
  downloadSalesCsv,
  downloadSalesExcel,
} from '../utils/excelSales';
import {
  AppsScriptLink,
  DriveSpreadsheetFile,
  GoogleSheetLink,
} from '../services/googleSheets';
import { AppsScriptSyncCard } from './AppsScriptSyncCard';
import {
  computePresetRange,
  DateRangePicker,
  DateRangeValue,
} from './DateRangePicker';
import { Modal } from './Modal';

export interface SalesGoogleSyncController {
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
  onPushSummary: (rows: (string | number)[][]) => Promise<boolean>;
  onConnectScript: (webhookUrl: string, sheetName: string) => Promise<void>;
  onDisconnectScript: () => void;
  onToggleScriptAutoSync: (enabled: boolean) => void;
  onPushScriptNow: () => Promise<void>;
  onPushScriptSummary: (rows: (string | number)[][]) => Promise<boolean>;
}

interface DashboardViewProps {
  db: PosDatabase;
  currentUser: PosUser;
  salesGoogleSync: SalesGoogleSyncController;
  onNavigate: (tab: NavTab) => void;
  onLoadBill: (bill: OpenBill) => void;
  onViewReceipt: (trx: Transaction) => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  db,
  currentUser,
  salesGoogleSync,
  onNavigate,
  onLoadBill,
  onViewReceipt,
  onToast,
}) => {
  const isOwner = currentUser.role === 'Owner';
  const effectiveSettings = getEffectiveSettings(db);

  // Date range & Outlet Filter
  const [dateRange, setDateRange] = useState<DateRangeValue>(() =>
    computePresetRange('today')
  );
  const { fromDate, toDate } = dateRange;
  const [outletScope, setOutletScope] = useState<string>(db.activeOutletId);

  // Top Selling Products & Category Filter
  const [topPanelOpen, setTopPanelOpen] = useState<boolean>(true);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [topSortBy, setTopSortBy] = useState<'qty' | 'sales' | 'profit'>('qty');
  const [topLimit, setTopLimit] = useState<number>(10);

  // Google Sheets Sales Panel & Confirmation Modal
  const [sheetsPanelOpen, setSheetsPanelOpen] = useState<boolean>(false);
  const [sheetsMode, setSheetsMode] = useState<'script' | 'oauth'>(() =>
    salesGoogleSync.hasToken &&
    salesGoogleSync.sheetLink &&
    !salesGoogleSync.scriptLink
      ? 'oauth'
      : 'script'
  );
  const [sheetInput, setSheetInput] = useState<string>('');
  const [gsConfirm, setGsConfirm] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    action: () => Promise<void> | void;
  } | null>(null);

  const effectiveOutletScope = isOwner ? outletScope : db.activeOutletId;

  const summary = useMemo(() => {
    const outletTrxs = db.transactions.filter((t) => {
      if (effectiveOutletScope !== 'ALL' && t.outletId !== effectiveOutletScope) {
        return false;
      }
      return true;
    });

    const periodAllTrxs = outletTrxs.filter((t) => {
      const d = localDateStr(t.createdAt);
      return d >= fromDate && d <= toDate;
    });

    const periodCompletedTrxs = periodAllTrxs.filter(
      (t) => t.status === 'COMPLETED'
    );
    const allCompletedTrxs = outletTrxs.filter((t) => t.status === 'COMPLETED');

    const periodSales = periodCompletedTrxs.reduce((sum, t) => sum + t.total, 0);
    const periodNetBeforeTax = periodCompletedTrxs.reduce(
      (sum, t) => sum + Math.max(0, t.subtotal - t.discountAmount),
      0
    );
    const periodCost = periodCompletedTrxs.reduce(
      (sum, t) => sum + (t.totalCost || 0),
      0
    );
    const periodProfit = periodNetBeforeTax - periodCost;
    const periodMargin =
      periodNetBeforeTax > 0
        ? ((periodProfit / periodNetBeforeTax) * 100).toFixed(1)
        : '0.0';

    const totalAllSales = allCompletedTrxs.reduce((sum, t) => sum + t.total, 0);

    const { topProducts: rawTopProducts, categories: categoryStats } =
      computeTopProductsAndCategories(periodCompletedTrxs, db.products);

    const availableCategories = Array.from(
      new Set([
        ...db.categories,
        ...categoryStats.map((c) => c.category),
      ])
    );

    const filteredTopProducts = rawTopProducts
      .filter((p) => categoryFilter === 'ALL' || p.category === categoryFilter)
      .sort((a, b) => {
        if (topSortBy === 'sales') return b.sales - a.sales;
        if (topSortBy === 'profit') return b.profit - a.profit;
        return b.qty - a.qty;
      });

    const visibleTopProducts =
      topLimit > 0
        ? filteredTopProducts.slice(0, topLimit)
        : filteredTopProducts;

    const totalCategoryQty = Math.max(
      1,
      categoryStats.reduce((s, c) => s + c.qty, 0)
    );

    const outletBills = db.openBills.filter((b) =>
      effectiveOutletScope === 'ALL' ? true : b.outletId === effectiveOutletScope
    );
    const billsWithTotals = outletBills.map((bill) => ({
      bill,
      totals: calculateTotals(bill.items, bill.discount, effectiveSettings),
      itemCount: bill.items.reduce((s, i) => s + i.qty, 0),
    }));

    const activeBillsTotal = billsWithTotals.reduce(
      (sum, entry) => sum + entry.totals.total,
      0
    );

    const lowStockProducts = db.products
      .filter((p) => {
        if (!isProductAvailableInOutlet(p, db.activeOutletId)) return false;
        if (!p.trackStock) return false;
        return getProductStockForOutlet(p, db.activeOutletId) <= p.minStock;
      })
      .map((p) => ({
        ...p,
        outletStock: getProductStockForOutlet(p, db.activeOutletId),
      }))
      .sort((a, b) => a.outletStock - b.outletStock);

    const outOfStockCount = lowStockProducts.filter(
      (p) => p.outletStock <= 0
    ).length;

    return {
      periodAllTrxs,
      periodCompletedTrxs,
      periodSales,
      periodProfit,
      periodMargin,
      totalAllSales,
      totalCompletedCount: allCompletedTrxs.length,
      visibleTopProducts,
      filteredTopCount: filteredTopProducts.length,
      categoryStats,
      availableCategories,
      totalCategoryQty,
      billsWithTotals,
      activeBillsTotal,
      lowStockProducts,
      outOfStockCount,
      recentTrxs: periodAllTrxs.slice(0, 8),
    };
  }, [
    db.transactions,
    db.openBills,
    db.products,
    db.categories,
    db.activeOutletId,
    effectiveOutletScope,
    effectiveSettings,
    fromDate,
    toDate,
    categoryFilter,
    topSortBy,
    topLimit,
  ]);

  const scopeLabel =
    effectiveOutletScope === 'ALL'
      ? 'Semua Outlet (Gabungan)'
      : db.outlets.find((o) => o.id === effectiveOutletScope)?.name ||
        effectiveSettings.outletName;

  const buildCurrentSummaryRows = () =>
    buildFilteredSalesSummaryRows({
      fromDate,
      toDate,
      scopeLabel,
      completedCount: summary.periodCompletedTrxs.length,
      totalCount: summary.periodAllTrxs.length,
      periodSales: summary.periodSales,
      periodProfit: summary.periodProfit,
      periodMargin: summary.periodMargin,
      activeBillsCount: summary.billsWithTotals.length,
      activeBillsTotal: summary.activeBillsTotal,
      transactions: summary.periodAllTrxs,
      outlets: db.outlets,
      products: db.products,
    });

  const handleDownloadAndSync = async (format: 'excel' | 'csv') => {
    if (format === 'excel') {
      downloadSalesExcel(
        summary.periodAllTrxs,
        db.outlets,
        db.products,
        fromDate,
        toDate
      );
    } else {
      downloadSalesCsv(
        summary.periodAllTrxs,
        db.outlets,
        fromDate,
        toDate
      );
    }

    const formatLabel = format === 'excel' ? 'Excel' : 'CSV';

    const hasOAuthLink = salesGoogleSync.hasToken && salesGoogleSync.sheetLink;
    const hasScriptLink = Boolean(salesGoogleSync.scriptLink?.webhookUrl);

    if (hasScriptLink || hasOAuthLink) {
      const summaryRows = buildCurrentSummaryRows();
      const pushed = hasScriptLink
        ? await salesGoogleSync.onPushScriptSummary(summaryRows)
        : await salesGoogleSync.onPushSummary(summaryRows);
      if (pushed) {
        onToast(
          `Data penjualan (${formatLabel}) periode ${fromDate} s/d ${toDate} diunduh & ringkasan otomatis dikirim ke Google Sheet.`,
          'success'
        );
        return;
      }
    }

    onToast(
      `Data penjualan periode ${fromDate} s/d ${toDate} berhasil diunduh ke ${formatLabel}.`,
      'success'
    );
  };

  return (
    <div className="space-y-5">
      {/* Top Welcome & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <div className="text-xs font-medium text-slate-500">
            {effectiveSettings.outletName} · {currentUser.role}
          </div>
          <h2 className="mt-0.5 text-lg font-extrabold text-slate-900">
            Ringkasan Operasional, {currentUser.name}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Pantau ringkasan penjualan, produk terlaris, dan stok multi-toko secara real-time.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isOwner && (
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Kelola Toko / Outlet
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('pos')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
          >
            <ShoppingCart className="h-3.5 w-3.5" />
            Buka Kasir (POS)
          </button>
        </div>
      </div>

      {/* Period Filter, Excel/CSV Export & Google Sheets Sales Sync Toolbar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <DateRangePicker value={dateRange} onChange={setDateRange} />

            {isOwner && db.outlets.length > 1 && (
              <select
                value={outletScope}
                onChange={(e) => setOutletScope(e.target.value)}
                aria-label="Filter outlet dashboard"
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
              >
                <option value="ALL">Semua Outlet (Gabungan)</option>
                {db.outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.code})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={salesGoogleSync.isSyncing}
              onClick={() => handleDownloadAndSync('excel')}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 whitespace-nowrap"
              title={
                salesGoogleSync.hasToken && salesGoogleSync.sheetLink
                  ? 'Unduh Excel & otomatis kirim ringkasan ke Google Sheet'
                  : 'Unduh data penjualan periode ke Excel (.xlsx)'
              }
            >
              <Download className="h-3.5 w-3.5" />
              Download Excel
            </button>
            <button
              type="button"
              disabled={salesGoogleSync.isSyncing}
              onClick={() => handleDownloadAndSync('csv')}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60 whitespace-nowrap"
              title={
                salesGoogleSync.hasToken && salesGoogleSync.sheetLink
                  ? 'Unduh CSV & otomatis kirim ringkasan ke Google Sheet'
                  : 'Unduh data penjualan periode ke CSV (.csv)'
              }
            >
              <Download className="h-3.5 w-3.5" />
              Download CSV
            </button>
            <button
              type="button"
              onClick={() => setSheetsPanelOpen((v) => !v)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                salesGoogleSync.scriptLink?.autoSync ||
                (salesGoogleSync.hasToken && salesGoogleSync.sheetLink?.autoSync)
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  : salesGoogleSync.scriptLink || salesGoogleSync.sheetLink
                    ? 'border-blue-300 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Cloud className="h-3.5 w-3.5" />
              {salesGoogleSync.isSyncing
                ? 'Menyinkronkan...'
                : salesGoogleSync.scriptLink?.autoSync ||
                    (salesGoogleSync.hasToken && salesGoogleSync.sheetLink?.autoSync)
                  ? 'Google Sheet · Auto-Sync'
                  : salesGoogleSync.scriptLink || salesGoogleSync.sheetLink
                    ? 'Google Sheet · Terhubung'
                    : 'Sambung Google Sheet (Gratis)'}
            </button>
          </div>
        </div>

        {/* Collapsible Google Sheet Auto-Sync Panel for Sales */}
        {sheetsPanelOpen && (
          <div className="mt-4 space-y-4 border-t border-slate-200 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                  <span>
                    Sinkronisasi Data Penjualan ke Google Sheets (100% Gratis)
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  Setiap transaksi kasir baru atau pembatalan (VOID) otomatis tersinkron ke spreadsheet Anda tanpa biaya server atau billing.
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
                title="Sinkronisasi Penjualan via Apps Script"
                defaultTabName="Data Penjualan"
                link={salesGoogleSync.scriptLink}
                isSyncing={salesGoogleSync.isSyncing}
                onConnect={salesGoogleSync.onConnectScript}
                onDisconnect={salesGoogleSync.onDisconnectScript}
                onToggleAutoSync={salesGoogleSync.onToggleScriptAutoSync}
                onPushNow={salesGoogleSync.onPushScriptNow}
                extraActions={
                  <button
                    type="button"
                    disabled={salesGoogleSync.isSyncing}
                    onClick={async () => {
                      const ok = await salesGoogleSync.onPushScriptSummary(
                        buildCurrentSummaryRows()
                      );
                      if (ok) {
                        onToast(
                          `Ringkasan periode ${fromDate} s/d ${toDate} berhasil dikirim ke tab "Ringkasan Periode".`,
                          'success'
                        );
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                  >
                    <Cloud className="h-3.5 w-3.5" />
                    Push Ringkasan Periode
                  </button>
                }
              />
            ) : (
              <>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="text-xs text-slate-500">
                Login dengan akun Google untuk membuat atau menghubungkan spreadsheet langsung di Google Drive Anda.
              </div>

              {!salesGoogleSync.hasToken ? (
                <button
                  type="button"
                  onClick={salesGoogleSync.onSignIn}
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
                      {salesGoogleSync.googleUser?.displayName || 'Akun Google'}
                    </span>
                    {salesGoogleSync.googleUser?.email && (
                      <span className="ml-1.5 text-slate-500">
                        ({salesGoogleSync.googleUser.email})
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={salesGoogleSync.onSignOut}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Keluar Google
                  </button>
                </div>
              )}
            </div>

            {salesGoogleSync.hasToken && (
              <div className="mt-4">
                {!salesGoogleSync.sheetLink ? (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                      <div className="text-xs font-bold text-slate-900">
                        Opsi 1: Buat Google Sheet Penjualan Baru di Drive
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        Membuat spreadsheet baru bernama &quot;
                        {db.settings.storeName} - Data Penjualan&quot;, menulis{' '}
                        {db.transactions.length} riwayat transaksi, dan mengaktifkan
                        Auto-Sync otomatis.
                      </p>
                      <button
                        type="button"
                        disabled={salesGoogleSync.isSyncing}
                        onClick={() =>
                          setGsConfirm({
                            title: 'Buat Google Sheet Data Penjualan?',
                            message: `Aplikasi akan membuat spreadsheet baru "${db.settings.storeName} - Data Penjualan" di Google Drive Anda, mengisi ${db.transactions.length} data transaksi penjualan, dan mengaktifkan sinkronisasi otomatis.`,
                            confirmLabel: 'Buat & Aktifkan Auto-Sync',
                            action: () => salesGoogleSync.onCreateSpreadsheet(),
                          })
                        }
                        className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Buat Google Sheet Penjualan
                      </button>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-900">
                          Opsi 2: Hubungkan Spreadsheet yang Sudah Ada
                        </span>
                        <button
                          type="button"
                          onClick={salesGoogleSync.onRefreshDriveFiles}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Muat dari Drive
                        </button>
                      </div>
                      {salesGoogleSync.driveFiles.length > 0 && (
                        <select
                          value=""
                          onChange={(e) => {
                            if (e.target.value) setSheetInput(e.target.value);
                          }}
                          className="mt-2 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                        >
                          <option value="">
                            -- Pilih Spreadsheet dari Drive ({salesGoogleSync.driveFiles.length}) --
                          </option>
                          {salesGoogleSync.driveFiles.map((f) => (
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
                          disabled={!sheetInput.trim() || salesGoogleSync.isSyncing}
                          onClick={() =>
                            salesGoogleSync.onConnectSpreadsheet(sheetInput)
                          }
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
                          {salesGoogleSync.sheetLink.spreadsheetTitle}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Tab: {salesGoogleSync.sheetLink.sheetName}
                        </span>
                        <a
                          href={salesGoogleSync.sheetLink.spreadsheetUrl}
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
                          {salesGoogleSync.sheetLink.lastSyncedAt
                            ? fmtDateTime(salesGoogleSync.sheetLink.lastSyncedAt)
                            : 'Belum pernah'}
                        </strong>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">
                        <input
                          type="checkbox"
                          checked={salesGoogleSync.sheetLink.autoSync}
                          onChange={(e) => {
                            const nextVal = e.target.checked;
                            if (nextVal) {
                              setGsConfirm({
                                title: 'Aktifkan Auto-Sync Data Penjualan?',
                                message: `Setiap transaksi baru atau pembatalan (VOID) di HWS POS akan otomatis memperbarui seluruh riwayat penjualan (${db.transactions.length} transaksi) pada tab "${salesGoogleSync.sheetLink?.sheetName}" di Google Sheet "${salesGoogleSync.sheetLink?.spreadsheetTitle}".`,
                                confirmLabel: 'Aktifkan Auto-Sync',
                                action: () =>
                                  salesGoogleSync.onToggleAutoSync(true),
                              });
                            } else {
                              salesGoogleSync.onToggleAutoSync(false);
                            }
                          }}
                          className="h-4 w-4 rounded border-slate-300"
                        />
                        Auto-Sync Penjualan
                      </label>

                      <button
                        type="button"
                        disabled={salesGoogleSync.isSyncing}
                        onClick={async () => {
                          const ok = await salesGoogleSync.onPushSummary(
                            buildCurrentSummaryRows()
                          );
                          if (ok) {
                            onToast(
                              `Ringkasan periode ${fromDate} s/d ${toDate} berhasil dikirim ke tab "Ringkasan Periode".`,
                              'success'
                            );
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                      >
                        <Cloud className="h-3.5 w-3.5" />
                        Push Ringkasan Periode
                      </button>

                      <button
                        type="button"
                        disabled={salesGoogleSync.isSyncing}
                        onClick={() =>
                          setGsConfirm({
                            title: 'Sync Seluruh Data Penjualan ke Google Sheet?',
                            message: `Tab "${salesGoogleSync.sheetLink?.sheetName}" pada Google Sheet "${salesGoogleSync.sheetLink?.spreadsheetTitle}" akan diperbarui dengan seluruh ${db.transactions.length} data transaksi penjualan saat ini.`,
                            confirmLabel: 'Sync Sekarang',
                            action: () => salesGoogleSync.onPushNow(),
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${
                            salesGoogleSync.isSyncing ? 'animate-spin' : ''
                          }`}
                        />
                        Sync Semua Transaksi
                      </button>

                      <button
                        type="button"
                        onClick={salesGoogleSync.onDisconnectSpreadsheet}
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
      </div>

      {/* 4-Column KPI Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Penjualan Periode Ini</span>
            <TrendingUp className="h-4 w-4 text-blue-600" />
          </div>
          <div className="font-mono-num mt-2 text-2xl font-extrabold text-blue-600">
            {rp(summary.periodSales)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            <span className="font-mono-num font-semibold text-slate-700">
              {summary.periodCompletedTrxs.length}
            </span>{' '}
            transaksi · {scopeLabel}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Est. Laba Kotor Periode</span>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="font-mono-num mt-2 text-2xl font-extrabold text-emerald-700">
            {rp(summary.periodProfit)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Margin{' '}
            <strong className="font-mono-num text-slate-700">
              {summary.periodMargin}%
            </strong>{' '}
            · Total omzet:{' '}
            <span className="font-mono-num font-semibold text-slate-700">
              {rp(summary.totalAllSales)}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Open Bills Aktif</span>
            <Receipt className="h-4 w-4 text-amber-600" />
          </div>
          <div className="font-mono-num mt-2 text-2xl font-extrabold text-slate-900">
            {summary.billsWithTotals.length}{' '}
            <span className="text-sm font-semibold text-slate-500">tagihan</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Nilai berjalan:{' '}
            <span className="font-mono-num font-semibold text-slate-700">
              {rp(summary.activeBillsTotal)}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Produk Stok Menipis</span>
            <AlertTriangle
              className={`h-4 w-4 ${
                summary.lowStockProducts.length > 0
                  ? 'text-red-600'
                  : 'text-emerald-600'
              }`}
            />
          </div>
          <div
            className={`font-mono-num mt-2 text-2xl font-extrabold ${
              summary.lowStockProducts.length > 0
                ? 'text-red-600'
                : 'text-emerald-700'
            }`}
          >
            {summary.lowStockProducts.length}{' '}
            <span className="text-sm font-semibold text-slate-500">produk</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {summary.outOfStockCount > 0
              ? `${summary.outOfStockCount} produk stok habis`
              : summary.lowStockProducts.length > 0
                ? 'Perlu segera restock'
                : 'Seluruh stok dalam batas aman'}
          </div>
        </div>
      </div>

      {/* Top Selling Products & Category Filter Card */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Barang Terbanyak Terjual &amp; Kategori ({summary.filteredTopCount} item)
            </h3>
            <p className="text-xs text-slate-500">
              Periode {fromDate} s/d {toDate} · {scopeLabel}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex items-center">
              <SlidersHorizontal className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter kategori barang terlaris"
                className="h-9 rounded-lg border border-slate-200 bg-white pr-3 pl-8 text-xs font-semibold text-slate-700"
              >
                <option value="ALL">Semua Kategori</option>
                {summary.availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <select
              value={topSortBy}
              onChange={(e) =>
                setTopSortBy(e.target.value as 'qty' | 'sales' | 'profit')
              }
              aria-label="Urutkan barang terlaris"
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
            >
              <option value="qty">Urut: Qty Terbanyak</option>
              <option value="sales">Urut: Omzet Tertinggi</option>
              <option value="profit">Urut: Laba Tertinggi</option>
            </select>

            <select
              value={topLimit}
              onChange={(e) => setTopLimit(Number(e.target.value))}
              aria-label="Batas tampilan barang terlaris"
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
            >
              <option value={5}>Top 5</option>
              <option value={10}>Top 10</option>
              <option value={20}>Top 20</option>
              <option value={0}>Semua</option>
            </select>

            <button
              type="button"
              onClick={() => setTopPanelOpen((v) => !v)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {topPanelOpen ? 'Tutup Filter' : 'Buka Filter'}
            </button>
          </div>
        </div>

        {topPanelOpen && (
          <div className="grid grid-cols-1 divide-y divide-slate-200 lg:grid-cols-3 lg:divide-x lg:divide-y-0">
            {/* Ranked Top Products Table */}
            <div className="overflow-x-auto lg:col-span-2">
              <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5">
                <button
                  type="button"
                  onClick={() => setCategoryFilter('ALL')}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    categoryFilter === 'ALL'
                      ? 'bg-blue-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Semua Kategori
                </button>
                {summary.availableCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      categoryFilter === cat
                        ? 'bg-blue-600 text-white'
                        : 'border border-slate-200 bg-white text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">#</th>
                    <th className="px-4 py-2.5 font-semibold">Nama Barang</th>
                    <th className="px-4 py-2.5 font-semibold">Kategori</th>
                    <th className="px-4 py-2.5 text-right font-semibold">
                      Qty Terjual
                    </th>
                    <th className="px-4 py-2.5 text-right font-semibold">
                      Penjualan
                    </th>
                    <th className="px-4 py-2.5 text-right font-semibold">
                      Est. Laba
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summary.visibleTopProducts.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-8 text-center text-slate-500"
                      >
                        Belum ada barang terjual pada periode dan kategori ini.
                      </td>
                    </tr>
                  ) : (
                    summary.visibleTopProducts.map((item, idx) => (
                      <tr key={item.key} className="hover:bg-slate-50">
                        <td className="font-mono-num px-4 py-2.5 font-semibold text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-slate-900">
                            {item.name}
                          </div>
                          <div className="font-mono-num text-[11px] text-slate-400">
                            {item.sku}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">
                          {item.category}
                        </td>
                        <td className="font-mono-num px-4 py-2.5 text-right font-bold text-blue-600">
                          {item.qty} pcs
                        </td>
                        <td className="font-mono-num px-4 py-2.5 text-right font-semibold text-slate-900">
                          {rp(item.sales)}
                        </td>
                        <td className="font-mono-num px-4 py-2.5 text-right font-bold text-emerald-700">
                          {rp(item.profit)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Category Breakdown */}
            <div className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-800">
                  Penjualan per Kategori
                </h4>
                {categoryFilter !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setCategoryFilter('ALL')}
                    className="text-[11px] font-semibold text-blue-600 hover:underline"
                  >
                    Reset Filter
                  </button>
                )}
              </div>
              {summary.categoryStats.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-400">
                  Belum ada data penjualan kategori pada periode ini.
                </p>
              ) : (
                <div className="space-y-3">
                  {summary.categoryStats.map((cat) => {
                    const pct = Math.round(
                      (cat.qty / summary.totalCategoryQty) * 100
                    );
                    const isSelected = categoryFilter === cat.category;
                    return (
                      <button
                        key={cat.category}
                        type="button"
                        onClick={() =>
                          setCategoryFilter(isSelected ? 'ALL' : cat.category)
                        }
                        className={`block w-full rounded-lg border p-2.5 text-left transition-colors ${
                          isSelected
                            ? 'border-blue-500 bg-blue-50/70'
                            : 'border-slate-200 bg-white hover:border-blue-300'
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-900">
                            {cat.category}
                          </span>
                          <span className="font-mono-num font-bold text-blue-600">
                            {cat.qty} pcs ({pct}%)
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-blue-600"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                          <span>{cat.productCount} jenis barang</span>
                          <span className="font-mono-num font-semibold text-slate-700">
                            {rp(cat.sales)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Active Bills & Low-Stock Products */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex flex-col rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Open Bills Aktif ({summary.billsWithTotals.length})
              </h3>
              <p className="text-xs text-slate-500">
                Pesanan tertunda · {scopeLabel}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('bills')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline whitespace-nowrap"
            >
              Lihat Semua
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex-1 divide-y divide-slate-100">
            {summary.billsWithTotals.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <Receipt className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                <div className="text-xs font-semibold text-slate-700">
                  Tidak ada Open Bill aktif
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Pesanan yang disimpan dari halaman Kasir akan muncul di sini.
                </p>
              </div>
            ) : (
              summary.billsWithTotals.slice(0, 5).map(({ bill, totals, itemCount }) => (
                <div
                  key={bill.id}
                  className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-slate-900">
                      {bill.name}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {bill.orderType} · {itemCount} item · {fmtTime(bill.createdAt)}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="font-mono-num text-sm font-bold text-slate-900">
                      {rp(totals.total)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onLoadBill(bill)}
                      className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
                    >
                      Buka
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="flex flex-col rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Peringatan Stok Menipis ({summary.lowStockProducts.length})
              </h3>
              <p className="text-xs text-slate-500">
                Stok produk outlet aktif di bawah batas minimum
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline whitespace-nowrap"
            >
              Kelola Stok
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex-1 divide-y divide-slate-100">
            {summary.lowStockProducts.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <Package className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                <div className="text-xs font-semibold text-slate-700">
                  Semua stok produk aman
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Tidak ada produk outlet ini yang mencapai batas minimum.
                </p>
              </div>
            ) : (
              summary.lowStockProducts.slice(0, 5).map((prod) => (
                <div
                  key={prod.id}
                  className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-slate-900">
                      {prod.name}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      <span className="font-mono-num">{prod.sku}</span> ·{' '}
                      {prod.category} · Min: {prod.minStock}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span
                      className={`font-mono-num text-xs font-bold ${
                        prod.outletStock <= 0 ? 'text-red-600' : 'text-amber-600'
                      }`}
                    >
                      {prod.outletStock <= 0
                        ? 'Habis (0)'
                        : `Sisa ${prod.outletStock}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate('products')}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                    >
                      Restock
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Period Transactions Table */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h3 className="text-sm font-bold text-slate-900">
            Transaksi Periode ({summary.periodAllTrxs.length}) · {scopeLabel}
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('activity')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline whitespace-nowrap"
          >
            Semua Aktivitas
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">No. Transaksi</th>
                {effectiveOutletScope === 'ALL' && (
                  <th className="px-4 py-3 font-semibold">Outlet</th>
                )}
                <th className="px-4 py-3 font-semibold">Waktu</th>
                <th className="px-4 py-3 font-semibold">Pelanggan</th>
                <th className="px-4 py-3 font-semibold">Metode</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Total</th>
                <th className="px-4 py-3 text-right font-semibold">Struk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {summary.recentTrxs.length === 0 ? (
                <tr>
                  <td
                    colSpan={effectiveOutletScope === 'ALL' ? 8 : 7}
                    className="px-4 py-8 text-center text-slate-500"
                  >
                    Belum ada transaksi tercatat pada periode ini.
                  </td>
                </tr>
              ) : (
                summary.recentTrxs.map((trx) => {
                  const outCode =
                    db.outlets.find((o) => o.id === trx.outletId)?.code || '-';
                  return (
                    <tr key={trx.id} className="hover:bg-slate-50">
                      <td className="font-mono-num px-4 py-3 font-bold text-blue-600 whitespace-nowrap">
                        {trx.id}
                      </td>
                      {effectiveOutletScope === 'ALL' && (
                        <td className="font-mono-num px-4 py-3 font-semibold text-slate-600">
                          {outCode}
                        </td>
                      )}
                      <td className="font-mono-num px-4 py-3 text-slate-600 whitespace-nowrap">
                        {fmtDateTime(trx.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-slate-800">
                        {trx.customerName}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {trx.paymentMethod}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-semibold ${
                            trx.status === 'COMPLETED'
                              ? 'text-emerald-700'
                              : 'text-red-600'
                          }`}
                        >
                          {trx.status === 'COMPLETED' ? 'Berhasil' : 'VOID'}
                        </span>
                      </td>
                      <td className="font-mono-num px-4 py-3 text-right font-bold text-slate-900 whitespace-nowrap">
                        {rp(trx.total)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onViewReceipt(trx)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Lihat
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Mandatory Confirmation for Sales Google Sheets Operations */}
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
    </div>
  );
};
