import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  BarChart3,
  ClipboardList,
  LayoutDashboard,
  Lock,
  Menu,
  Package,
  Receipt,
  Settings,
  ShoppingCart,
  Store,
  Users,
  X,
} from 'lucide-react';
import { ActivityView } from './components/ActivityView';
import { CustomersView } from './components/CustomersView';
import { DashboardView, SalesGoogleSyncController } from './components/DashboardView';
import { LockScreen } from './components/LockScreen';
import { OpenBillsView } from './components/OpenBillsView';
import { PosView } from './components/PosView';
import { GoogleSyncController, ProductsView } from './components/ProductsView';
import { ReceiptModal, ReceiptPaper } from './components/ReceiptModal';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { createSeedData, loadDatabase, saveDatabase } from './data/seed';
import {
  AppsScriptLink,
  createPosSpreadsheet,
  DriveSpreadsheetFile,
  ensureSpreadsheetTab,
  extractSpreadsheetId,
  getGoogleAccessToken,
  getSpreadsheetMeta,
  googleLogout,
  GoogleSheetLink,
  googleSignIn,
  initGoogleAuth,
  isValidAppsScriptUrl,
  listAppSpreadsheets,
  loadGoogleSheetLink,
  loadProductScriptLink,
  loadSalesScriptLink,
  loadSalesSheetLink,
  pullProductsFromGoogleSheet,
  pullRowsViaAppsScript,
  pushProductsToGoogleSheet,
  pushRowsViaAppsScript,
  saveGoogleSheetLink,
  saveProductScriptLink,
  saveSalesScriptLink,
  saveSalesSheetLink,
} from './services/googleSheets';
import { buildProductSheetRows } from './utils/excelProducts';
import { buildSalesSheetRows } from './utils/excelSales';
import {
  CartState,
  Customer,
  NavTab,
  OpenBill,
  Outlet,
  PaymentEntry,
  PosDatabase,
  PosUser,
  Product,
  SplitItemPlan,
  StoreSettings,
  Transaction,
} from './types/pos';
import {
  buildSettingsForOutlet,
  CalculatedTotals,
  fmtDateTime,
  getActiveOutlet,
  getEffectiveSettings,
  getProductStockForOutlet,
  isProductAvailableInOutlet,
  localDateStr,
  rp,
  uid,
} from './utils/format';

interface ToastItem {
  id: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
}

const EMPTY_CART: CartState = {
  openBillId: null,
  splitSourceBillId: null,
  splitItemsPlan: null,
  orderType: 'Beli di Toko',
  tableNo: '',
  customerId: '',
  discount: { type: 'percent', value: 0 },
  items: [],
};

const NAV_CONFIG: {
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: ('Owner' | 'Kasir')[];
}[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['Owner', 'Kasir'] },
  { id: 'pos', label: 'Kasir (POS)', icon: ShoppingCart, roles: ['Owner', 'Kasir'] },
  { id: 'bills', label: 'Pesanan Tertunda', icon: Receipt, roles: ['Owner', 'Kasir'] },
  { id: 'activity', label: 'Aktivitas', icon: ClipboardList, roles: ['Owner', 'Kasir'] },
  { id: 'products', label: 'Produk & Stok', icon: Package, roles: ['Owner', 'Kasir'] },
  { id: 'customers', label: 'Pelanggan', icon: Users, roles: ['Owner', 'Kasir'] },
  { id: 'reports', label: 'Laporan', icon: BarChart3, roles: ['Owner'] },
  { id: 'settings', label: 'Pengaturan', icon: Settings, roles: ['Owner'] },
];

export default function App() {
  const [db, setDb] = useState<PosDatabase>(() => loadDatabase());
  const [currentUser, setCurrentUser] = useState<PosUser | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [cart, setCart] = useState<CartState>(EMPTY_CART);

  const [receiptModalData, setReceiptModalData] = useState<{
    trx: Transaction;
    isSuccess: boolean;
  } | null>(null);

  const [printMode, setPrintMode] = useState<
    | { kind: 'receipt'; trx: Transaction }
    | { kind: 'custom-receipt'; trx: Transaction; settings: StoreSettings }
    | null
  >(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
  );

  // Google Drive & Sheets Auto-Sync state (token stays strictly in memory)
  const [googleUser, setGoogleUser] = useState<FirebaseUser | null>(null);
  const [hasGoogleToken, setHasGoogleToken] = useState<boolean>(false);
  const [sheetLink, setSheetLink] = useState<GoogleSheetLink | null>(() =>
    loadGoogleSheetLink()
  );
  const [salesSheetLink, setSalesSheetLink] = useState<GoogleSheetLink | null>(() =>
    loadSalesSheetLink()
  );
  const [productScriptLink, setProductScriptLink] = useState<AppsScriptLink | null>(() =>
    loadProductScriptLink()
  );
  const [salesScriptLink, setSalesScriptLink] = useState<AppsScriptLink | null>(() =>
    loadSalesScriptLink()
  );
  const [driveFiles, setDriveFiles] = useState<DriveSpreadsheetFile[]>([]);
  const [isSyncingSheets, setIsSyncingSheets] = useState<boolean>(false);
  const [isSyncingSalesSheets, setIsSyncingSalesSheets] = useState<boolean>(false);
  const skipNextAutoSyncRef = useRef<boolean>(true);
  const autoSyncTimerRef = useRef<number | null>(null);
  const skipNextSalesAutoSyncRef = useRef<boolean>(true);
  const salesAutoSyncTimerRef = useRef<number | null>(null);

  useEffect(() => {
    saveDatabase(db);
  }, [db]);

  useEffect(() => {
    document.title = `${db.settings.storeName || 'HWS POS'} — Aplikasi Kasir & Backoffice`;
  }, [db.settings.storeName]);

  useEffect(() => {
    saveGoogleSheetLink(sheetLink);
  }, [sheetLink]);

  useEffect(() => {
    saveSalesSheetLink(salesSheetLink);
  }, [salesSheetLink]);

  useEffect(() => {
    saveProductScriptLink(productScriptLink);
  }, [productScriptLink]);

  useEffect(() => {
    saveSalesScriptLink(salesScriptLink);
  }, [salesScriptLink]);

  useEffect(() => {
    const unsub = initGoogleAuth(
      (user) => {
        setGoogleUser(user);
        setHasGoogleToken(true);
      },
      () => {
        setGoogleUser(null);
        setHasGoogleToken(false);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const updateClock = () => {
      setClockText(
        new Date().toLocaleDateString('id-ID', {
          weekday: 'short',
          day: '2-digit',
          month: 'short',
        }) +
          ' · ' +
          new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
          })
      );
    };
    updateClock();
    const timer = setInterval(updateClock, 15000);
    return () => clearInterval(timer);
  }, []);

  const addToast = useCallback(
    (
      message: string,
      type: 'info' | 'success' | 'warning' | 'error' = 'info'
    ) => {
      const id = uid('toast');
      setToasts((prev) => [...prev, { id, message, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3200);
    },
    []
  );

  // Background debounced auto-sync to Google Sheets when products or outlets change
  useEffect(() => {
    if (skipNextAutoSyncRef.current) {
      skipNextAutoSyncRef.current = false;
      return;
    }
    const useOAuth =
      hasGoogleToken && sheetLink?.autoSync && Boolean(sheetLink.spreadsheetId);
    const useScript =
      Boolean(productScriptLink?.autoSync && productScriptLink.webhookUrl);
    if (!useOAuth && !useScript) {
      return;
    }
    if (autoSyncTimerRef.current) {
      window.clearTimeout(autoSyncTimerRef.current);
    }
    autoSyncTimerRef.current = window.setTimeout(async () => {
      const rows = buildProductSheetRows(db);
      try {
        setIsSyncingSheets(true);
        if (useOAuth && sheetLink) {
          const token = await getGoogleAccessToken();
          if (token) {
            await pushProductsToGoogleSheet(
              token,
              sheetLink.spreadsheetId,
              sheetLink.sheetName,
              rows
            );
            setSheetLink((prev) =>
              prev ? { ...prev, lastSyncedAt: new Date().toISOString() } : prev
            );
          }
        }
        if (useScript && productScriptLink) {
          await pushRowsViaAppsScript(
            productScriptLink.webhookUrl,
            productScriptLink.sheetName,
            rows
          );
          setProductScriptLink((prev) =>
            prev ? { ...prev, lastSyncedAt: new Date().toISOString() } : prev
          );
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Gagal auto-sync ke Google Sheets.';
        addToast(msg, 'error');
      } finally {
        setIsSyncingSheets(false);
      }
    }, 1200);

    return () => {
      if (autoSyncTimerRef.current) {
        window.clearTimeout(autoSyncTimerRef.current);
      }
    };
  }, [
    db.products,
    db.outlets,
    hasGoogleToken,
    sheetLink?.autoSync,
    sheetLink?.spreadsheetId,
    sheetLink?.sheetName,
    productScriptLink?.autoSync,
    productScriptLink?.webhookUrl,
    productScriptLink?.sheetName,
    addToast,
  ]);

  const googleSyncController: GoogleSyncController = {
    googleUser,
    hasToken: hasGoogleToken,
    sheetLink,
    scriptLink: productScriptLink,
    isSyncing: isSyncingSheets,
    driveFiles,
    onSignIn: async () => {
      try {
        const res = await googleSignIn();
        if (res) {
          setGoogleUser(res.user);
          setHasGoogleToken(true);
          addToast(
            `Terhubung ke Google (${res.user.email || res.user.displayName}).`,
            'success'
          );
          try {
            const files = await listAppSpreadsheets(res.accessToken);
            setDriveFiles(files);
          } catch {
            // Non-fatal if listing Drive files fails initially
          }
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Gagal masuk dengan Google.';
        addToast(msg, 'error');
      }
    },
    onSignOut: async () => {
      await googleLogout();
      setGoogleUser(null);
      setHasGoogleToken(false);
      setDriveFiles([]);
      addToast('Keluar dari akun Google.', 'info');
    },
    onRefreshDriveFiles: async () => {
      const token = await getGoogleAccessToken();
      if (!token) {
        setHasGoogleToken(false);
        addToast('Silakan Sign in with Google terlebih dahulu.', 'warning');
        return;
      }
      try {
        const files = await listAppSpreadsheets(token);
        setDriveFiles(files);
        addToast(`Ditemukan ${files.length} spreadsheet di Google Drive.`, 'info');
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Gagal memuat file Google Drive.';
        addToast(msg, 'error');
      }
    },
    onCreateSpreadsheet: async () => {
      const token = await getGoogleAccessToken();
      if (!token) {
        setHasGoogleToken(false);
        addToast('Silakan Sign in with Google terlebih dahulu.', 'warning');
        return;
      }
      try {
        setIsSyncingSheets(true);
        const created = await createPosSpreadsheet(token, db.settings.storeName);
        const rows = buildProductSheetRows(db);
        await pushProductsToGoogleSheet(
          token,
          created.spreadsheetId,
          created.sheetName,
          rows
        );
        const link: GoogleSheetLink = {
          spreadsheetId: created.spreadsheetId,
          spreadsheetTitle: created.title,
          spreadsheetUrl: created.spreadsheetUrl,
          sheetName: created.sheetName,
          autoSync: true,
          lastSyncedAt: new Date().toISOString(),
        };
        setSheetLink(link);
        const files = await listAppSpreadsheets(token).catch(() => []);
        if (files.length > 0) setDriveFiles(files);
        addToast(
          `Spreadsheet "${created.title}" berhasil dibuat dan Auto-Sync aktif.`,
          'success'
        );
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Gagal membuat Google Sheet.';
        addToast(msg, 'error');
      } finally {
        setIsSyncingSheets(false);
      }
    },
    onConnectSpreadsheet: async (idOrUrl: string) => {
      const token = await getGoogleAccessToken();
      if (!token) {
        setHasGoogleToken(false);
        addToast('Silakan Sign in with Google terlebih dahulu.', 'warning');
        return;
      }
      const spreadsheetId = extractSpreadsheetId(idOrUrl);
      if (!spreadsheetId) {
        addToast('ID atau URL Google Sheet tidak valid.', 'error');
        return;
      }
      try {
        setIsSyncingSheets(true);
        const meta = await getSpreadsheetMeta(token, spreadsheetId);
        setSheetLink({
          spreadsheetId: meta.spreadsheetId,
          spreadsheetTitle: meta.title,
          spreadsheetUrl: meta.spreadsheetUrl,
          sheetName: meta.firstSheetName,
          autoSync: false,
          lastSyncedAt: null,
        });
        addToast(`Terhubung ke Google Sheet "${meta.title}".`, 'success');
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Gagal menghubungkan Google Sheet.';
        addToast(msg, 'error');
      } finally {
        setIsSyncingSheets(false);
      }
    },
    onDisconnectSpreadsheet: () => {
      setSheetLink(null);
      addToast('Koneksi Google Sheet diputuskan dari HWS POS.', 'info');
    },
    onToggleAutoSync: async (enabled: boolean) => {
      if (!sheetLink) return;
      setSheetLink((prev) => (prev ? { ...prev, autoSync: enabled } : prev));
      if (enabled) {
        addToast('Auto-Sync Google Sheets diaktifkan.', 'success');
        const token = await getGoogleAccessToken();
        if (token) {
          try {
            setIsSyncingSheets(true);
            await pushProductsToGoogleSheet(
              token,
              sheetLink.spreadsheetId,
              sheetLink.sheetName,
              buildProductSheetRows(db)
            );
            setSheetLink((prev) =>
              prev ? { ...prev, lastSyncedAt: new Date().toISOString() } : prev
            );
          } catch (err) {
            const msg =
              err instanceof Error ? err.message : 'Gagal sinkronisasi awal.';
            addToast(msg, 'error');
          } finally {
            setIsSyncingSheets(false);
          }
        }
      } else {
        addToast('Auto-Sync Google Sheets dimatikan.', 'info');
      }
    },
    onPushNow: async () => {
      if (!sheetLink) return;
      const token = await getGoogleAccessToken();
      if (!token) {
        setHasGoogleToken(false);
        addToast('Sesi Google habis, silakan Sign in with Google lagi.', 'warning');
        return;
      }
      try {
        setIsSyncingSheets(true);
        await pushProductsToGoogleSheet(
          token,
          sheetLink.spreadsheetId,
          sheetLink.sheetName,
          buildProductSheetRows(db)
        );
        setSheetLink((prev) =>
          prev ? { ...prev, lastSyncedAt: new Date().toISOString() } : prev
        );
        addToast('Data produk & stok berhasil disinkronkan ke Google Sheet.', 'success');
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Gagal mengirim data ke Google Sheet.';
        addToast(msg, 'error');
      } finally {
        setIsSyncingSheets(false);
      }
    },
    onPullFromSheet: async () => {
      if (!sheetLink) return null;
      const token = await getGoogleAccessToken();
      if (!token) {
        setHasGoogleToken(false);
        addToast('Sesi Google habis, silakan Sign in with Google lagi.', 'warning');
        return null;
      }
      try {
        setIsSyncingSheets(true);
        const res = await pullProductsFromGoogleSheet(
          token,
          sheetLink.spreadsheetId,
          sheetLink.sheetName
        );
        return res.rows;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Gagal membaca data dari Google Sheet.';
        addToast(msg, 'error');
        return null;
      } finally {
        setIsSyncingSheets(false);
      }
    },
    onConnectScript: async (webhookUrl: string, sheetName: string) => {
      const trimmedUrl = webhookUrl.trim();
      const targetTab = sheetName.trim() || 'Produk & Stok';
      if (!isValidAppsScriptUrl(trimmedUrl)) {
        addToast(
          'URL Apps Script tidak valid. Harus diawali https://script.google.com/macros/.../exec',
          'error'
        );
        return;
      }
      try {
        setIsSyncingSheets(true);
        await pushRowsViaAppsScript(
          trimmedUrl,
          targetTab,
          buildProductSheetRows(db)
        );
        setProductScriptLink({
          webhookUrl: trimmedUrl,
          sheetName: targetTab,
          label: 'Google Sheet (Apps Script Gratis)',
          autoSync: true,
          lastSyncedAt: new Date().toISOString(),
        });
        addToast(
          `Terhubung ke Google Sheet gratis (${targetTab}) & Auto-Sync aktif.`,
          'success'
        );
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal menghubungkan Apps Script Google Sheet.';
        addToast(msg, 'error');
      } finally {
        setIsSyncingSheets(false);
      }
    },
    onDisconnectScript: () => {
      setProductScriptLink(null);
      addToast('Koneksi Apps Script produk diputuskan.', 'info');
    },
    onToggleScriptAutoSync: async (enabled: boolean) => {
      if (!productScriptLink) return;
      setProductScriptLink((prev) =>
        prev ? { ...prev, autoSync: enabled } : prev
      );
      if (enabled) {
        addToast('Auto-Sync Apps Script produk diaktifkan.', 'success');
        try {
          setIsSyncingSheets(true);
          await pushRowsViaAppsScript(
            productScriptLink.webhookUrl,
            productScriptLink.sheetName,
            buildProductSheetRows(db)
          );
          setProductScriptLink((prev) =>
            prev ? { ...prev, lastSyncedAt: new Date().toISOString() } : prev
          );
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : 'Gagal sinkronisasi Apps Script.';
          addToast(msg, 'error');
        } finally {
          setIsSyncingSheets(false);
        }
      } else {
        addToast('Auto-Sync Apps Script produk dimatikan.', 'info');
      }
    },
    onPushScriptNow: async () => {
      if (!productScriptLink) return;
      try {
        setIsSyncingSheets(true);
        await pushRowsViaAppsScript(
          productScriptLink.webhookUrl,
          productScriptLink.sheetName,
          buildProductSheetRows(db)
        );
        setProductScriptLink((prev) =>
          prev ? { ...prev, lastSyncedAt: new Date().toISOString() } : prev
        );
        addToast(
          'Data produk & stok berhasil dikirim ke Google Sheet (Gratis).',
          'success'
        );
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal mengirim data ke Apps Script.';
        addToast(msg, 'error');
      } finally {
        setIsSyncingSheets(false);
      }
    },
    onPullFromScript: async () => {
      if (!productScriptLink) return null;
      try {
        setIsSyncingSheets(true);
        const res = await pullRowsViaAppsScript(
          productScriptLink.webhookUrl,
          productScriptLink.sheetName
        );
        return res.rows;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal membaca data dari Apps Script.';
        addToast(msg, 'error');
        return null;
      } finally {
        setIsSyncingSheets(false);
      }
    },
  };

  // Background debounced auto-sync for Sales Data (all transactions) to Google Sheets
  useEffect(() => {
    if (skipNextSalesAutoSyncRef.current) {
      skipNextSalesAutoSyncRef.current = false;
      return;
    }
    const useOAuth =
      hasGoogleToken &&
      salesSheetLink?.autoSync &&
      Boolean(salesSheetLink.spreadsheetId);
    const useScript = Boolean(
      salesScriptLink?.autoSync && salesScriptLink.webhookUrl
    );
    if (!useOAuth && !useScript) {
      return;
    }
    if (salesAutoSyncTimerRef.current) {
      window.clearTimeout(salesAutoSyncTimerRef.current);
    }
    salesAutoSyncTimerRef.current = window.setTimeout(async () => {
      const rows = buildSalesSheetRows(db.transactions, db.outlets);
      try {
        setIsSyncingSalesSheets(true);
        if (useOAuth && salesSheetLink) {
          const token = await getGoogleAccessToken();
          if (token) {
            await pushProductsToGoogleSheet(
              token,
              salesSheetLink.spreadsheetId,
              salesSheetLink.sheetName,
              rows
            );
            setSalesSheetLink((prev) =>
              prev ? { ...prev, lastSyncedAt: new Date().toISOString() } : prev
            );
          }
        }
        if (useScript && salesScriptLink) {
          await pushRowsViaAppsScript(
            salesScriptLink.webhookUrl,
            salesScriptLink.sheetName,
            rows
          );
          setSalesScriptLink((prev) =>
            prev ? { ...prev, lastSyncedAt: new Date().toISOString() } : prev
          );
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal auto-sync data penjualan ke Google Sheet.';
        addToast(msg, 'error');
      } finally {
        setIsSyncingSalesSheets(false);
      }
    }, 1200);

    return () => {
      if (salesAutoSyncTimerRef.current) {
        window.clearTimeout(salesAutoSyncTimerRef.current);
      }
    };
  }, [
    db.transactions,
    db.outlets,
    hasGoogleToken,
    salesSheetLink?.autoSync,
    salesSheetLink?.spreadsheetId,
    salesSheetLink?.sheetName,
    salesScriptLink?.autoSync,
    salesScriptLink?.webhookUrl,
    salesScriptLink?.sheetName,
    addToast,
  ]);

  const salesGoogleSyncController: SalesGoogleSyncController = {
    googleUser,
    hasToken: hasGoogleToken,
    sheetLink: salesSheetLink,
    scriptLink: salesScriptLink,
    isSyncing: isSyncingSalesSheets,
    driveFiles,
    onSignIn: googleSyncController.onSignIn,
    onSignOut: googleSyncController.onSignOut,
    onRefreshDriveFiles: googleSyncController.onRefreshDriveFiles,
    onCreateSpreadsheet: async () => {
      const token = await getGoogleAccessToken();
      if (!token) {
        setHasGoogleToken(false);
        addToast('Silakan Sign in with Google terlebih dahulu.', 'warning');
        return;
      }
      try {
        setIsSyncingSalesSheets(true);
        const created = await createPosSpreadsheet(
          token,
          db.settings.storeName,
          'Data Penjualan',
          'Data Penjualan'
        );
        const rows = buildSalesSheetRows(db.transactions, db.outlets);
        await pushProductsToGoogleSheet(
          token,
          created.spreadsheetId,
          created.sheetName,
          rows
        );
        const link: GoogleSheetLink = {
          spreadsheetId: created.spreadsheetId,
          spreadsheetTitle: created.title,
          spreadsheetUrl: created.spreadsheetUrl,
          sheetName: created.sheetName,
          autoSync: true,
          lastSyncedAt: new Date().toISOString(),
        };
        setSalesSheetLink(link);
        const files = await listAppSpreadsheets(token).catch(() => []);
        if (files.length > 0) setDriveFiles(files);
        addToast(
          `Spreadsheet "${created.title}" berhasil dibuat & Auto-Sync penjualan aktif.`,
          'success'
        );
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal membuat Google Sheet penjualan.';
        addToast(msg, 'error');
      } finally {
        setIsSyncingSalesSheets(false);
      }
    },
    onConnectSpreadsheet: async (idOrUrl: string) => {
      const token = await getGoogleAccessToken();
      if (!token) {
        setHasGoogleToken(false);
        addToast('Silakan Sign in with Google terlebih dahulu.', 'warning');
        return;
      }
      const spreadsheetId = extractSpreadsheetId(idOrUrl);
      if (!spreadsheetId) {
        addToast('ID atau URL Google Sheet tidak valid.', 'error');
        return;
      }
      try {
        setIsSyncingSalesSheets(true);
        const meta = await getSpreadsheetMeta(token, spreadsheetId);
        setSalesSheetLink({
          spreadsheetId: meta.spreadsheetId,
          spreadsheetTitle: meta.title,
          spreadsheetUrl: meta.spreadsheetUrl,
          sheetName: meta.firstSheetName,
          autoSync: false,
          lastSyncedAt: null,
        });
        addToast(`Terhubung ke Google Sheet "${meta.title}".`, 'success');
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal menghubungkan Google Sheet penjualan.';
        addToast(msg, 'error');
      } finally {
        setIsSyncingSalesSheets(false);
      }
    },
    onDisconnectSpreadsheet: () => {
      setSalesSheetLink(null);
      addToast('Koneksi Google Sheet penjualan diputuskan.', 'info');
    },
    onToggleAutoSync: async (enabled: boolean) => {
      if (!salesSheetLink) return;
      setSalesSheetLink((prev) => (prev ? { ...prev, autoSync: enabled } : prev));
      if (enabled) {
        addToast('Auto-Sync data penjualan diaktifkan.', 'success');
        const token = await getGoogleAccessToken();
        if (token) {
          try {
            setIsSyncingSalesSheets(true);
            await pushProductsToGoogleSheet(
              token,
              salesSheetLink.spreadsheetId,
              salesSheetLink.sheetName,
              buildSalesSheetRows(db.transactions, db.outlets)
            );
            setSalesSheetLink((prev) =>
              prev ? { ...prev, lastSyncedAt: new Date().toISOString() } : prev
            );
          } catch (err) {
            const msg =
              err instanceof Error
                ? err.message
                : 'Gagal sinkronisasi awal penjualan.';
            addToast(msg, 'error');
          } finally {
            setIsSyncingSalesSheets(false);
          }
        }
      } else {
        addToast('Auto-Sync data penjualan dimatikan.', 'info');
      }
    },
    onPushNow: async () => {
      if (!salesSheetLink) return;
      const token = await getGoogleAccessToken();
      if (!token) {
        setHasGoogleToken(false);
        addToast('Sesi Google habis, silakan Sign in with Google lagi.', 'warning');
        return;
      }
      try {
        setIsSyncingSalesSheets(true);
        await pushProductsToGoogleSheet(
          token,
          salesSheetLink.spreadsheetId,
          salesSheetLink.sheetName,
          buildSalesSheetRows(db.transactions, db.outlets)
        );
        setSalesSheetLink((prev) =>
          prev ? { ...prev, lastSyncedAt: new Date().toISOString() } : prev
        );
        addToast(
          'Seluruh data penjualan berhasil disinkronkan ke Google Sheet.',
          'success'
        );
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal mengirim data penjualan ke Google Sheet.';
        addToast(msg, 'error');
      } finally {
        setIsSyncingSalesSheets(false);
      }
    },
    onPushSummary: async (rows: (string | number)[][]) => {
      if (!salesSheetLink) return false;
      const token = await getGoogleAccessToken();
      if (!token) {
        setHasGoogleToken(false);
        return false;
      }
      try {
        setIsSyncingSalesSheets(true);
        const summaryTab = 'Ringkasan Periode';
        await ensureSpreadsheetTab(
          token,
          salesSheetLink.spreadsheetId,
          summaryTab
        );
        await pushProductsToGoogleSheet(
          token,
          salesSheetLink.spreadsheetId,
          summaryTab,
          rows
        );
        setSalesSheetLink((prev) =>
          prev ? { ...prev, lastSyncedAt: new Date().toISOString() } : prev
        );
        return true;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal mengirim ringkasan periode ke Google Sheet.';
        addToast(msg, 'error');
        return false;
      } finally {
        setIsSyncingSalesSheets(false);
      }
    },
    onConnectScript: async (webhookUrl: string, sheetName: string) => {
      const trimmedUrl = webhookUrl.trim();
      const targetTab = sheetName.trim() || 'Data Penjualan';
      if (!isValidAppsScriptUrl(trimmedUrl)) {
        addToast(
          'URL Apps Script tidak valid. Harus diawali https://script.google.com/macros/.../exec',
          'error'
        );
        return;
      }
      try {
        setIsSyncingSalesSheets(true);
        await pushRowsViaAppsScript(
          trimmedUrl,
          targetTab,
          buildSalesSheetRows(db.transactions, db.outlets)
        );
        setSalesScriptLink({
          webhookUrl: trimmedUrl,
          sheetName: targetTab,
          label: 'Google Sheet Penjualan (Apps Script Gratis)',
          autoSync: true,
          lastSyncedAt: new Date().toISOString(),
        });
        addToast(
          `Penjualan terhubung ke Google Sheet gratis (${targetTab}) & Auto-Sync aktif.`,
          'success'
        );
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal menghubungkan Apps Script penjualan.';
        addToast(msg, 'error');
      } finally {
        setIsSyncingSalesSheets(false);
      }
    },
    onDisconnectScript: () => {
      setSalesScriptLink(null);
      addToast('Koneksi Apps Script penjualan diputuskan.', 'info');
    },
    onToggleScriptAutoSync: async (enabled: boolean) => {
      if (!salesScriptLink) return;
      setSalesScriptLink((prev) =>
        prev ? { ...prev, autoSync: enabled } : prev
      );
      if (enabled) {
        addToast('Auto-Sync Apps Script penjualan diaktifkan.', 'success');
        try {
          setIsSyncingSalesSheets(true);
          await pushRowsViaAppsScript(
            salesScriptLink.webhookUrl,
            salesScriptLink.sheetName,
            buildSalesSheetRows(db.transactions, db.outlets)
          );
          setSalesScriptLink((prev) =>
            prev ? { ...prev, lastSyncedAt: new Date().toISOString() } : prev
          );
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : 'Gagal sinkronisasi awal penjualan.';
          addToast(msg, 'error');
        } finally {
          setIsSyncingSalesSheets(false);
        }
      } else {
        addToast('Auto-Sync Apps Script penjualan dimatikan.', 'info');
      }
    },
    onPushScriptNow: async () => {
      if (!salesScriptLink) return;
      try {
        setIsSyncingSalesSheets(true);
        await pushRowsViaAppsScript(
          salesScriptLink.webhookUrl,
          salesScriptLink.sheetName,
          buildSalesSheetRows(db.transactions, db.outlets)
        );
        setSalesScriptLink((prev) =>
          prev ? { ...prev, lastSyncedAt: new Date().toISOString() } : prev
        );
        addToast(
          'Seluruh data penjualan berhasil dikirim ke Google Sheet (Gratis).',
          'success'
        );
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal mengirim penjualan ke Apps Script.';
        addToast(msg, 'error');
      } finally {
        setIsSyncingSalesSheets(false);
      }
    },
    onPushScriptSummary: async (rows: (string | number)[][]) => {
      if (!salesScriptLink) return false;
      try {
        setIsSyncingSalesSheets(true);
        await pushRowsViaAppsScript(
          salesScriptLink.webhookUrl,
          'Ringkasan Periode',
          rows
        );
        setSalesScriptLink((prev) =>
          prev ? { ...prev, lastSyncedAt: new Date().toISOString() } : prev
        );
        return true;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal mengirim ringkasan ke Apps Script.';
        addToast(msg, 'error');
        return false;
      } finally {
        setIsSyncingSalesSheets(false);
      }
    },
  };

  const activeOutlet = useMemo(() => getActiveOutlet(db), [db]);
  const effectiveSettings = useMemo(() => getEffectiveSettings(db), [db]);

  const activeBillsCount = useMemo(
    () => db.openBills.filter((b) => b.outletId === db.activeOutletId).length,
    [db.openBills, db.activeOutletId]
  );

  const lowStockCount = useMemo(
    () =>
      db.products.filter(
        (p) =>
          isProductAvailableInOutlet(p, db.activeOutletId) &&
          p.trackStock &&
          getProductStockForOutlet(p, db.activeOutletId) <= p.minStock
      ).length,
    [db.products, db.activeOutletId]
  );

  const userAccessibleOutlets = useMemo(() => {
    if (!currentUser) return db.outlets;
    if (
      currentUser.role === 'Owner' ||
      !currentUser.outletIds ||
      currentUser.outletIds.length === 0
    ) {
      return db.outlets.filter((o) => o.isActive || o.id === db.activeOutletId);
    }
    return db.outlets.filter(
      (o) =>
        currentUser.outletIds?.includes(o.id) &&
        (o.isActive || o.id === db.activeOutletId)
    );
  }, [db.outlets, db.activeOutletId, currentUser]);

  const handleSwitchOutlet = (outletId: string) => {
    const target = db.outlets.find((o) => o.id === outletId);
    if (!target) return;
    setDb((prev) => ({
      ...prev,
      activeOutletId: outletId,
      settings: {
        ...prev.settings,
        outletName: target.name,
        address: target.address,
        phone: target.phone,
        receiptFooter: target.receiptFooter,
        taxEnabled: target.taxEnabled,
        taxName: target.taxName,
        taxRate: target.taxRate,
        serviceEnabled: target.serviceEnabled,
        serviceName: target.serviceName,
        serviceRate: target.serviceRate,
        receiptWidth: target.receiptWidth,
      },
    }));
    setCart(EMPTY_CART);
    setReceiptModalData(null);
    addToast(`Beralih ke outlet: ${target.name}`, 'info');
  };

  const handleUnlock = (user: PosUser) => {
    setCurrentUser(user);
    setActiveTab('dashboard');
    addToast(`Selamat datang, ${user.name}.`, 'success');
  };

  const handleNavigate = (tab: NavTab) => {
    const cfg = NAV_CONFIG.find((n) => n.id === tab);
    if (cfg && currentUser && !cfg.roles.includes(currentUser.role)) {
      addToast('Akses terbatas khusus Owner.', 'warning');
      return;
    }
    setActiveTab(tab);
    setSidebarOpen(false);
  };

  const triggerPrintReceipt = (trx: Transaction) => {
    setPrintMode({ kind: 'receipt', trx });
    setTimeout(() => window.print(), 80);
  };

  const triggerTestPrintReceipt = (trx: Transaction, settings: StoreSettings) => {
    setPrintMode({ kind: 'custom-receipt', trx, settings });
    setTimeout(() => window.print(), 80);
  };

  const handleAddQuickCustomer = (name: string, phone: string): Customer => {
    const newCust: Customer = {
      id: uid('cust'),
      name,
      phone,
      email: '',
      originOutletId: db.activeOutletId,
      salesChannel: cart.orderType || 'Beli di Toko',
      points: 0,
      visits: 0,
      totalSpent: 0,
    };
    setDb((prev) => ({ ...prev, customers: [newCust, ...prev.customers] }));
    addToast(`Pelanggan ${name} ditambahkan.`, 'success');
    return newCust;
  };

  const handleSaveOpenBill = (billName: string) => {
    if (!currentUser || cart.items.length === 0) return;
    setDb((prev) => {
      const nextBills = [...prev.openBills];
      if (cart.openBillId) {
        const idx = nextBills.findIndex((b) => b.id === cart.openBillId);
        if (idx >= 0) {
          nextBills[idx] = {
            ...nextBills[idx],
            name: billName,
            orderType: cart.orderType,
            tableNo: cart.tableNo,
            customerId: cart.customerId,
            discount: { ...cart.discount },
            items: JSON.parse(JSON.stringify(cart.items)),
          };
        }
      } else {
        nextBills.unshift({
          id: uid('bill'),
          outletId: prev.activeOutletId,
          name: billName,
          orderType: cart.orderType,
          tableNo: cart.tableNo,
          customerId: cart.customerId,
          discount: { ...cart.discount },
          items: JSON.parse(JSON.stringify(cart.items)),
          createdAt: new Date().toISOString(),
          cashierName: currentUser.name,
        });
      }
      return { ...prev, openBills: nextBills };
    });
    setCart(EMPTY_CART);
    addToast(`Pesanan "${billName}" disimpan ke Open Bills.`, 'success');
  };

  const handleCompleteCheckout = (
    totals: CalculatedTotals,
    payments: PaymentEntry[],
    amountPaid: number,
    paymentMethodLabel: string
  ) => {
    if (!currentUser) return;

    for (const it of cart.items) {
      const prod = db.products.find((p) => p.id === it.productId);
      if (prod && prod.trackStock) {
        const outletStock = getProductStockForOutlet(prod, db.activeOutletId);
        const totalNeeded = cart.items
          .filter((x) => x.productId === prod.id)
          .reduce((s, x) => s + x.qty, 0);
        if (totalNeeded > outletStock) {
          addToast(`Stok ${prod.name} tidak mencukupi.`, 'error');
          return;
        }
      }
    }

    const todayCode = localDateStr().replace(/-/g, '');
    const todayCount =
      db.transactions.filter((t) => localDateStr(t.createdAt) === localDateStr())
        .length + 1;
    const trxId = `TRX-${activeOutlet.code}-${todayCode}-${String(todayCount).padStart(3, '0')}`;
    const customer = db.customers.find((c) => c.id === cart.customerId) || null;
    const nowIso = new Date().toISOString();

    const newTrx: Transaction = {
      id: trxId,
      outletId: db.activeOutletId,
      shiftId: '',
      createdAt: nowIso,
      cashierId: currentUser.id,
      cashierName: currentUser.name,
      orderType: cart.orderType,
      tableNo: '',
      customerId: cart.customerId || '',
      customerName: customer ? customer.name : 'Tamu Umum',
      items: cart.items.map((it) => ({
        ...JSON.parse(JSON.stringify(it)),
        lineTotal: Math.max(0, it.unitPrice * it.qty - (it.itemDiscount || 0)),
      })),
      subtotal: totals.subtotal,
      discountAmount: totals.discountAmount,
      discountLabel: totals.discountLabel,
      serviceAmount: totals.serviceAmount,
      taxAmount: totals.taxAmount,
      total: totals.total,
      totalCost: totals.totalCost,
      paymentMethod: paymentMethodLabel,
      payments,
      amountPaid,
      change: Math.max(0, amountPaid - totals.total),
      status: 'COMPLETED',
      voidReason: '',
      voidAt: null,
    };

    setDb((prev) => {
      const nextProducts = prev.products.map((p) => ({
        ...p,
        stockByOutlet: { ...(p.stockByOutlet || {}) },
      }));
      const nextLogs = [...prev.stockLogs];

      newTrx.items.forEach((it) => {
        const p = nextProducts.find((x) => x.id === it.productId);
        if (p && p.trackStock) {
          const curStock = getProductStockForOutlet(p, prev.activeOutletId);
          const nextStock = Math.max(0, curStock - it.qty);
          p.stockByOutlet[prev.activeOutletId] = nextStock;
          p.stock = nextStock;
          nextLogs.unshift({
            id: uid('sl'),
            outletId: prev.activeOutletId,
            productId: p.id,
            productName: p.name,
            type: 'SALE',
            qtyChange: -it.qty,
            stockAfter: nextStock,
            note: `Penjualan ${newTrx.id}`,
            createdAt: nowIso,
            userName: currentUser.name,
          });
        }
      });

      const nextCustomers = prev.customers.map((c) => {
        if (c.id !== newTrx.customerId) return c;
        return {
          ...c,
          originOutletId: c.originOutletId || newTrx.outletId,
          salesChannel: c.salesChannel || newTrx.orderType,
          visits: (c.visits || 0) + 1,
          totalSpent: (c.totalSpent || 0) + newTrx.total,
          points: (c.points || 0) + Math.floor(newTrx.total / 10000),
        };
      });

      let nextBills = [...prev.openBills];
      if (cart.openBillId) {
        nextBills = nextBills.filter((b) => b.id !== cart.openBillId);
      } else if (cart.splitSourceBillId && cart.splitItemsPlan) {
        nextBills = nextBills
          .map((bill) => {
            if (bill.id !== cart.splitSourceBillId) return bill;
            const clonedItems = bill.items.map((it) => ({ ...it }));
            cart.splitItemsPlan?.forEach((sp) => {
              if (clonedItems[sp.indexInBill]) {
                clonedItems[sp.indexInBill].qty -= sp.qty;
              }
            });
            return {
              ...bill,
              items: clonedItems.filter((it) => it.qty > 0),
            };
          })
          .filter((b) => b.items.length > 0);
      }

      return {
        ...prev,
        products: nextProducts,
        stockLogs: nextLogs,
        customers: nextCustomers,
        openBills: nextBills,
        transactions: [newTrx, ...prev.transactions],
      };
    });

    setCart(EMPTY_CART);
    setReceiptModalData({ trx: newTrx, isSuccess: true });
    if (activeOutlet.receiptAutoPrint) {
      triggerPrintReceipt(newTrx);
    }
  };

  const handleLoadOpenBill = (bill: OpenBill) => {
    setCart({
      openBillId: bill.id,
      splitSourceBillId: null,
      splitItemsPlan: null,
      orderType:
        !bill.orderType || bill.orderType === 'Dine In'
          ? 'Beli di Toko'
          : bill.orderType,
      tableNo: '',
      customerId: bill.customerId || '',
      discount: bill.discount ? { ...bill.discount } : { type: 'percent', value: 0 },
      items: JSON.parse(JSON.stringify(bill.items)),
    });
    setActiveTab('pos');
    addToast(`Pesanan "${bill.name}" dimuat ke Kasir.`, 'info');
  };

  const handleSplitOpenBill = (bill: OpenBill, plan: SplitItemPlan[]) => {
    const selectedItems = plan.map((sp) => ({
      ...JSON.parse(JSON.stringify(bill.items[sp.indexInBill])),
      qty: sp.qty,
    }));
    setCart({
      openBillId: null,
      splitSourceBillId: bill.id,
      splitItemsPlan: plan,
      orderType:
        !bill.orderType || bill.orderType === 'Dine In'
          ? 'Beli di Toko'
          : bill.orderType,
      tableNo: '',
      customerId: bill.customerId || '',
      discount: { type: 'percent', value: 0 },
      items: selectedItems,
    });
    setActiveTab('pos');
    addToast('Item terpilih dimuat ke Kasir.', 'info');
  };

  const handleVoidTransaction = (trxId: string, reason: string) => {
    if (!currentUser) return;
    const nowIso = new Date().toISOString();

    setDb((prev) => {
      const target = prev.transactions.find((t) => t.id === trxId);
      if (!target || target.status !== 'COMPLETED') return prev;

      const targetOutletId = target.outletId || prev.activeOutletId;
      const nextProducts = prev.products.map((p) => ({
        ...p,
        stockByOutlet: { ...(p.stockByOutlet || {}) },
      }));
      const nextLogs = [...prev.stockLogs];

      target.items.forEach((it) => {
        const p = nextProducts.find((x) => x.id === it.productId);
        if (p && p.trackStock) {
          const curStock = getProductStockForOutlet(p, targetOutletId);
          const restored = curStock + it.qty;
          p.stockByOutlet[targetOutletId] = restored;
          if (targetOutletId === prev.activeOutletId) p.stock = restored;
          nextLogs.unshift({
            id: uid('sl'),
            outletId: targetOutletId,
            productId: p.id,
            productName: p.name,
            type: 'VOID',
            qtyChange: it.qty,
            stockAfter: restored,
            note: `Void ${target.id}: ${reason}`,
            createdAt: nowIso,
            userName: currentUser.name,
          });
        }
      });

      const nextCustomers = prev.customers.map((c) => {
        if (c.id !== target.customerId) return c;
        return {
          ...c,
          visits: Math.max(0, (c.visits || 0) - 1),
          totalSpent: Math.max(0, (c.totalSpent || 0) - target.total),
          points: Math.max(0, (c.points || 0) - Math.floor(target.total / 10000)),
        };
      });

      const nextTransactions = prev.transactions.map((t) =>
        t.id === trxId
          ? {
              ...t,
              status: 'VOID' as const,
              voidReason: reason,
              voidAt: nowIso,
            }
          : t
      );

      return {
        ...prev,
        products: nextProducts,
        stockLogs: nextLogs,
        customers: nextCustomers,
        transactions: nextTransactions,
      };
    });

    addToast(`Transaksi ${trxId} di-VOID dan stok dikembalikan.`, 'success');
  };

  const handleSaveOutlet = (outlet: Outlet, isNew: boolean) => {
    setDb((prev) => {
      const nextOutlets = isNew
        ? [...prev.outlets, outlet]
        : prev.outlets.map((o) => (o.id === outlet.id ? outlet : o));

      const shouldSyncActive = outlet.id === prev.activeOutletId;
      return {
        ...prev,
        outlets: nextOutlets,
        settings: shouldSyncActive
          ? {
              ...prev.settings,
              outletName: outlet.name,
              address: outlet.address,
              phone: outlet.phone,
              receiptFooter: outlet.receiptFooter,
              taxEnabled: outlet.taxEnabled,
              taxName: outlet.taxName,
              taxRate: outlet.taxRate,
              serviceEnabled: outlet.serviceEnabled,
              serviceName: outlet.serviceName,
              serviceRate: outlet.serviceRate,
              receiptWidth: outlet.receiptWidth,
            }
          : prev.settings,
      };
    });
    addToast(
      isNew
        ? `Outlet baru "${outlet.name}" berhasil ditambahkan.`
        : `Detail outlet "${outlet.name}" diperbarui.`,
      'success'
    );
  };

  const handleDeleteOutlet = (outletId: string) => {
    if (db.outlets.length <= 1) {
      addToast('Minimal harus ada 1 outlet aktif.', 'warning');
      return;
    }
    setDb((prev) => {
      const remaining = prev.outlets.filter((o) => o.id !== outletId);
      const nextActiveId =
        prev.activeOutletId === outletId ? remaining[0].id : prev.activeOutletId;
      const fallbackIds = remaining.map((o) => o.id);
      const nextProducts = prev.products.map((p) => {
        const filteredIds = (p.outletIds || []).filter((id) => id !== outletId);
        return {
          ...p,
          outletIds: filteredIds.length > 0 ? filteredIds : [fallbackIds[0]],
        };
      });
      return {
        ...prev,
        outlets: remaining,
        activeOutletId: nextActiveId,
        products: nextProducts,
      };
    });
    addToast('Outlet berhasil dihapus.', 'info');
  };

  if (!currentUser) {
    return (
      <>
        <LockScreen
          storeName={db.settings.storeName}
          storeLogo={db.settings.storeLogo}
          outlets={db.outlets}
          activeOutletId={db.activeOutletId}
          onSelectOutlet={handleSwitchOutlet}
          users={db.users}
          onUnlock={handleUnlock}
        />
        <div className="fixed top-4 right-4 z-[950] flex flex-col gap-2">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`rounded-xl px-4 py-2.5 text-xs font-semibold text-white shadow-lg ${
                t.type === 'success'
                  ? 'bg-emerald-700'
                  : t.type === 'error'
                    ? 'bg-red-700'
                    : t.type === 'warning'
                      ? 'bg-amber-700'
                      : 'bg-slate-900'
              }`}
            >
              {t.message}
            </div>
          ))}
        </div>
      </>
    );
  }

  const currentNavTitle =
    NAV_CONFIG.find((n) => n.id === activeTab)?.label || 'HWS POS';

  const receiptTrxSettings = (trx: Transaction) => {
    const out = db.outlets.find((o) => o.id === trx.outletId);
    if (!out) return effectiveSettings;
    return buildSettingsForOutlet(
      db.settings.storeName,
      out,
      db.settings.storeLogo
    );
  };

  return (
    <div className="flex h-screen overflow-hidden bg-slate-100">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Dark Slate Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col bg-slate-900 text-slate-300 transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            {db.settings.storeLogo ? (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-700 bg-white p-0.5">
                <img
                  src={db.settings.storeLogo}
                  alt={db.settings.storeName}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-xs font-extrabold text-white">
                {(db.settings.storeName || 'HWS')
                  .trim()
                  .split(/\s+/)[0]
                  ?.slice(0, 3)
                  .toUpperCase() || 'HWS'}
              </div>
            )}
            <div className="min-w-0">
              <div className="truncate text-sm font-bold text-white">
                {db.settings.storeName}
              </div>
              <div className="truncate text-[11px] text-slate-400">
                {activeOutlet.code} · {activeOutlet.name}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Outlet Switcher */}
        <div className="border-b border-slate-800 px-3 py-3">
          <label className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span className="flex items-center gap-1.5">
              <Store className="h-3.5 w-3.5 text-blue-400" />
              Outlet Aktif
            </span>
            {currentUser.role === 'Owner' && (
              <button
                type="button"
                onClick={() => handleNavigate('settings')}
                className="text-[11px] font-semibold text-blue-400 hover:text-blue-300"
              >
                + Outlet Baru
              </button>
            )}
          </label>
          <select
            value={db.activeOutletId}
            onChange={(e) => handleSwitchOutlet(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-2 text-xs font-semibold text-white focus:border-blue-500 focus:outline-none"
          >
            {userAccessibleOutlets.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} ({o.code})
              </option>
            ))}
          </select>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3">
          {NAV_CONFIG.filter((n) => n.roles.includes(currentUser.role)).map(
            (item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              const badgeCount =
                item.id === 'bills'
                  ? activeBillsCount
                  : item.id === 'products'
                    ? lowStockCount
                    : 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-[13.5px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-blue-600 font-semibold text-white'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="flex-1 truncate">{item.label}</span>
                  {badgeCount > 0 && (
                    <span
                      className={`font-mono-num rounded px-1.5 py-0.5 text-[11px] font-bold ${
                        item.id === 'products'
                          ? 'bg-red-600 text-white'
                          : 'bg-slate-700 text-white'
                      }`}
                    >
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            }
          )}
        </nav>

        <div className="border-t border-slate-800 bg-slate-950/40 p-3">
          <div className="mb-2.5 flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-700 text-xs font-bold text-white">
              {currentUser.name.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-white">
                {currentUser.name}
              </div>
              <div className="text-[11px] text-slate-400">{currentUser.role}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setCurrentUser(null);
              setSidebarOpen(false);
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-700"
          >
            <Lock className="h-3.5 w-3.5" />
            Kunci / Ganti Kasir
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-100 lg:hidden"
              aria-label="Buka menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate text-base font-bold text-slate-900">
              {currentNavTitle}
            </h1>
            <span className="hidden text-xs text-slate-400 md:inline">·</span>
            <span className="hidden truncate text-xs font-medium text-slate-500 md:inline">
              {activeOutlet.name}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="font-mono-num hidden text-xs font-medium text-slate-500 sm:inline whitespace-nowrap">
              {clockText}
            </span>
          </div>
        </header>

        <main
          className={`flex-1 overflow-y-auto ${
            activeTab === 'pos' ? 'flex overflow-hidden p-0' : 'p-4 lg:p-6'
          }`}
        >
          {activeTab === 'dashboard' && (
            <DashboardView
              db={db}
              currentUser={currentUser}
              salesGoogleSync={salesGoogleSyncController}
              onNavigate={handleNavigate}
              onLoadBill={handleLoadOpenBill}
              onViewReceipt={(trx) =>
                setReceiptModalData({ trx, isSuccess: false })
              }
              onToast={addToast}
            />
          )}

          {activeTab === 'pos' && (
            <PosView
              db={db}
              cart={cart}
              setCart={setCart}
              onAddQuickCustomer={handleAddQuickCustomer}
              onSaveOpenBill={handleSaveOpenBill}
              onReorderProducts={(reorderedProducts: Product[]) => {
                setDb((prev) => ({ ...prev, products: reorderedProducts }));
              }}
              onCompleteCheckout={handleCompleteCheckout}
              onToast={addToast}
            />
          )}

          {activeTab === 'bills' && (
            <OpenBillsView
              db={db}
              onLoadBill={handleLoadOpenBill}
              onSplitBill={handleSplitOpenBill}
              onDeleteBill={(billId) => {
                setDb((prev) => ({
                  ...prev,
                  openBills: prev.openBills.filter((b) => b.id !== billId),
                }));
                addToast('Pesanan tersimpan dihapus.', 'info');
              }}
              onGoToPos={() => handleNavigate('pos')}
              onToast={addToast}
            />
          )}

          {activeTab === 'activity' && (
            <ActivityView
              db={db}
              currentUser={currentUser}
              onViewReceipt={(trx) =>
                setReceiptModalData({ trx, isSuccess: false })
              }
              onVoidTransaction={handleVoidTransaction}
              onToast={addToast}
            />
          )}

          {activeTab === 'products' && (
            <ProductsView
              db={db}
              currentUser={currentUser}
              googleSync={googleSyncController}
              onSaveProduct={(prod, isNew) => {
                setDb((prev) => ({
                  ...prev,
                  products: isNew
                    ? [prod, ...prev.products]
                    : prev.products.map((x) => (x.id === prod.id ? prod : x)),
                }));
                addToast(`Produk "${prod.name}" disimpan.`, 'success');
              }}
              onImportProducts={(mergedProducts, newCategories, summaryLabel) => {
                setDb((prev) => ({
                  ...prev,
                  categories:
                    newCategories.length > 0
                      ? [...prev.categories, ...newCategories]
                      : prev.categories,
                  products: mergedProducts,
                }));
                addToast(`Import berhasil: ${summaryLabel}.`, 'success');
              }}
              onDeleteProduct={(id) => {
                setDb((prev) => ({
                  ...prev,
                  products: prev.products.filter((p) => p.id !== id),
                }));
                addToast('Produk dihapus.', 'info');
              }}
              onBulkSaveProducts={(nextProducts, summaryLabel) => {
                setDb((prev) => ({
                  ...prev,
                  products: nextProducts,
                }));
                addToast(`Edit massal berhasil: ${summaryLabel}.`, 'success');
              }}
              onBulkDeleteProducts={(ids) => {
                const idSet = new Set(ids);
                setDb((prev) => ({
                  ...prev,
                  products: prev.products.filter((p) => !idSet.has(p.id)),
                }));
                addToast(`${ids.length} produk berhasil dihapus.`, 'info');
              }}
              onAddCategory={(name) => {
                if (db.categories.includes(name)) {
                  addToast('Kategori sudah ada.', 'warning');
                  return;
                }
                setDb((prev) => ({
                  ...prev,
                  categories: [...prev.categories, name],
                }));
                addToast(`Kategori "${name}" ditambahkan.`, 'success');
              }}
              onDeleteCategory={(idx) => {
                setDb((prev) => ({
                  ...prev,
                  categories: prev.categories.filter((_, i) => i !== idx),
                }));
              }}
              onAdjustStock={(productId, type, qty, note) => {
                setDb((prev) => {
                  const prod = prev.products.find((p) => p.id === productId);
                  if (!prod) return prev;
                  const curStock = getProductStockForOutlet(
                    prod,
                    prev.activeOutletId
                  );
                  const delta =
                    type === 'IN'
                      ? qty
                      : type === 'OUT'
                        ? -Math.min(curStock, qty)
                        : qty - curStock;
                  const nextStock = Math.max(0, curStock + delta);
                  return {
                    ...prev,
                    products: prev.products.map((p) =>
                      p.id === productId
                        ? {
                            ...p,
                            stock: nextStock,
                            stockByOutlet: {
                              ...(p.stockByOutlet || {}),
                              [prev.activeOutletId]: nextStock,
                            },
                          }
                        : p
                    ),
                    stockLogs: [
                      {
                        id: uid('sl'),
                        outletId: prev.activeOutletId,
                        productId: prod.id,
                        productName: prod.name,
                        type,
                        qtyChange: delta,
                        stockAfter: nextStock,
                        note,
                        createdAt: new Date().toISOString(),
                        userName: currentUser.name,
                      },
                      ...prev.stockLogs,
                    ],
                  };
                });
                addToast('Stok produk berhasil diperbarui.', 'success');
              }}
              onToast={addToast}
            />
          )}

          {activeTab === 'customers' && (
            <CustomersView
              db={db}
              onSaveCustomer={(cust, isNew) => {
                setDb((prev) => ({
                  ...prev,
                  customers: isNew
                    ? [cust, ...prev.customers]
                    : prev.customers.map((x) => (x.id === cust.id ? cust : x)),
                }));
                addToast('Data pelanggan disimpan.', 'success');
              }}
              onDeleteCustomer={(id) => {
                setDb((prev) => ({
                  ...prev,
                  customers: prev.customers.filter((c) => c.id !== id),
                }));
                addToast('Pelanggan dihapus.', 'info');
              }}
              onToast={addToast}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsView db={db} onToast={addToast} />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              db={db}
              currentUser={currentUser}
              onUpdateBrandIdentity={(storeName, storeLogo) => {
                setDb((prev) => ({
                  ...prev,
                  settings: { ...prev.settings, storeName, storeLogo },
                }));
                addToast('Identitas & logo toko berhasil disimpan.', 'success');
              }}
              onSaveOutlet={handleSaveOutlet}
              onDeleteOutlet={handleDeleteOutlet}
              onSwitchOutlet={handleSwitchOutlet}
              onAddUser={(u) => {
                setDb((prev) => ({ ...prev, users: [...prev.users, u] }));
                addToast(`Staff ${u.name} ditambahkan.`, 'success');
              }}
              onDeleteUser={(id) => {
                setDb((prev) => ({
                  ...prev,
                  users: prev.users.filter((u) => u.id !== id),
                }));
                addToast('Staff dihapus.', 'info');
              }}
              onRestoreDatabase={(nextDb) => {
                setDb(nextDb);
                addToast('Data berhasil di-restore.', 'success');
              }}
              onResetDemoData={() => {
                setDb(createSeedData());
                setCart(EMPTY_CART);
                addToast('Data direset ke kondisi demo awal.', 'info');
              }}
              onTestPrintReceipt={triggerTestPrintReceipt}
              onToast={addToast}
            />
          )}
        </main>
      </div>

      {/* Receipt Preview Modal */}
      {receiptModalData && (
        <ReceiptModal
          trx={receiptModalData.trx}
          settings={receiptTrxSettings(receiptModalData.trx)}
          isSuccess={receiptModalData.isSuccess}
          onPrint={triggerPrintReceipt}
          onClose={() => setReceiptModalData(null)}
        />
      )}

      {/* Toast Container */}
      <div className="pointer-events-none fixed top-4 right-4 z-[950] flex flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto max-w-xs rounded-xl px-4 py-2.5 text-xs font-semibold text-white shadow-lg ${
              t.type === 'success'
                ? 'bg-emerald-700'
                : t.type === 'error'
                  ? 'bg-red-700'
                  : t.type === 'warning'
                    ? 'bg-amber-700'
                    : 'bg-slate-900'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>

      {/* Hidden Thermal Print Container */}
      <div id="print-area">
        {(printMode?.kind === 'receipt' || printMode?.kind === 'custom-receipt') &&
          (() => {
            const cfg =
              printMode.kind === 'custom-receipt'
                ? printMode.settings
                : receiptTrxSettings(printMode.trx);
            const copies = cfg.receiptCopies === 2 ? 2 : 1;
            return copies === 2 ? (
              <>
                <div className="receipt-copy-break">
                  <ReceiptPaper
                    trx={printMode.trx}
                    settings={cfg}
                    copyLabel="Salinan 1: Pelanggan"
                  />
                </div>
                <ReceiptPaper
                  trx={printMode.trx}
                  settings={cfg}
                  copyLabel="Salinan 2: Arsip Outlet"
                />
              </>
            ) : (
              <ReceiptPaper trx={printMode.trx} settings={cfg} />
            );
          })()}
      </div>
    </div>
  );
}
