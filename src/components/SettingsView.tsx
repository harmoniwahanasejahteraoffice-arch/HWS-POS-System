import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Camera,
  Check,
  Download,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  Outlet,
  PosDatabase,
  PosUser,
  StoreSettings,
  Transaction,
  UserRole,
} from '../types/pos';
import { buildSettingsForOutlet, localDateStr, uid } from '../utils/format';
import { Modal } from './Modal';
import { ReceiptPaper } from './ReceiptModal';

interface SettingsViewProps {
  db: PosDatabase;
  currentUser: PosUser;
  onUpdateBrandIdentity: (storeName: string, storeLogo?: string) => void;
  onSaveOutlet: (outlet: Outlet, isNew: boolean) => void;
  onDeleteOutlet: (outletId: string) => void;
  onSwitchOutlet: (outletId: string) => void;
  onAddUser: (user: PosUser) => void;
  onDeleteUser: (userId: string) => void;
  onRestoreDatabase: (nextDb: PosDatabase) => void;
  onResetDemoData: () => void;
  onTestPrintReceipt: (trx: Transaction, settings: StoreSettings) => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

function resizeReceiptLogo(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file logo.'));
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak valid.'));
      img.onload = () => {
        const maxW = 360;
        const maxH = 180;
        let width = img.width;
        let height = img.height;
        const ratio = Math.min(maxW / width, maxH / height, 1);
        width = Math.max(1, Math.round(width * ratio));
        height = Math.max(1, Math.round(height * ratio));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const isPng = file.type === 'image/png' || file.type === 'image/webp';
        resolve(
          isPng
            ? canvas.toDataURL('image/png')
            : canvas.toDataURL('image/jpeg', 0.86)
        );
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  db,
  currentUser,
  onUpdateBrandIdentity,
  onSaveOutlet,
  onDeleteOutlet,
  onSwitchOutlet,
  onAddUser,
  onDeleteUser,
  onRestoreDatabase,
  onResetDemoData,
  onTestPrintReceipt,
  onToast,
}) => {
  const [brandName, setBrandName] = useState(db.settings.storeName || 'HWS POS');
  const [brandLogo, setBrandLogo] = useState(db.settings.storeLogo || '');
  const brandLogoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setBrandName(db.settings.storeName || 'HWS POS');
    setBrandLogo(db.settings.storeLogo || '');
  }, [db.settings.storeName, db.settings.storeLogo]);

  // Per-Outlet Receipt & Printing Studio State
  const [receiptOutletId, setReceiptOutletId] = useState<string>(
    db.activeOutletId || db.outlets[0]?.id || ''
  );
  const receiptLogoInputRef = useRef<HTMLInputElement | null>(null);
  const modalLogoInputRef = useRef<HTMLInputElement | null>(null);

  const selectedReceiptOutlet = useMemo(
    () =>
      db.outlets.find((o) => o.id === receiptOutletId) ||
      db.outlets.find((o) => o.id === db.activeOutletId) ||
      db.outlets[0],
    [db.outlets, db.activeOutletId, receiptOutletId]
  );

  const [rLogo, setRLogo] = useState<string>(
    selectedReceiptOutlet?.receiptLogo || ''
  );
  const [rLogoSize, setRLogoSize] = useState<'sm' | 'md' | 'lg'>(
    selectedReceiptOutlet?.receiptLogoSize || 'md'
  );
  const [rLogoGrayscale, setRLogoGrayscale] = useState<boolean>(
    selectedReceiptOutlet?.receiptLogoGrayscale ?? false
  );
  const [rWidth, setRWidth] = useState<'58mm' | '80mm'>(
    selectedReceiptOutlet?.receiptWidth || '58mm'
  );
  const [rCopies, setRCopies] = useState<number>(
    selectedReceiptOutlet?.receiptCopies === 2 ? 2 : 1
  );
  const [rAutoPrint, setRAutoPrint] = useState<boolean>(
    selectedReceiptOutlet?.receiptAutoPrint ?? false
  );
  const [rShowStoreName, setRShowStoreName] = useState<boolean>(
    selectedReceiptOutlet?.receiptShowStoreName ?? true
  );
  const [rShowAddress, setRShowAddress] = useState<boolean>(
    selectedReceiptOutlet?.receiptShowAddress ?? true
  );
  const [rShowCashier, setRShowCashier] = useState<boolean>(
    selectedReceiptOutlet?.receiptShowCashier ?? true
  );
  const [rShowCustomer, setRShowCustomer] = useState<boolean>(
    selectedReceiptOutlet?.receiptShowCustomer ?? true
  );
  const [rHeaderNote, setRHeaderNote] = useState<string>(
    selectedReceiptOutlet?.receiptHeaderNote || ''
  );
  const [rFooter, setRFooter] = useState<string>(
    selectedReceiptOutlet?.receiptFooter || ''
  );

  useEffect(() => {
    if (!selectedReceiptOutlet) return;
    setRLogo(selectedReceiptOutlet.receiptLogo || '');
    setRLogoSize(selectedReceiptOutlet.receiptLogoSize || 'md');
    setRLogoGrayscale(selectedReceiptOutlet.receiptLogoGrayscale ?? false);
    setRWidth(selectedReceiptOutlet.receiptWidth);
    setRCopies(selectedReceiptOutlet.receiptCopies === 2 ? 2 : 1);
    setRAutoPrint(selectedReceiptOutlet.receiptAutoPrint ?? false);
    setRShowStoreName(selectedReceiptOutlet.receiptShowStoreName ?? true);
    setRShowAddress(selectedReceiptOutlet.receiptShowAddress ?? true);
    setRShowCashier(selectedReceiptOutlet.receiptShowCashier ?? true);
    setRShowCustomer(selectedReceiptOutlet.receiptShowCustomer ?? true);
    setRHeaderNote(selectedReceiptOutlet.receiptHeaderNote || '');
    setRFooter(selectedReceiptOutlet.receiptFooter || '');
  }, [selectedReceiptOutlet]);

  const previewReceiptSettings: StoreSettings | null = useMemo(() => {
    if (!selectedReceiptOutlet) return null;
    const draftOutlet: Outlet = {
      ...selectedReceiptOutlet,
      receiptLogo: rLogo || undefined,
      receiptLogoSize: rLogoSize,
      receiptLogoGrayscale: rLogoGrayscale,
      receiptWidth: rWidth,
      receiptCopies: rCopies,
      receiptAutoPrint: rAutoPrint,
      receiptShowStoreName: rShowStoreName,
      receiptShowAddress: rShowAddress,
      receiptShowCashier: rShowCashier,
      receiptShowCustomer: rShowCustomer,
      receiptHeaderNote: rHeaderNote.trim(),
      receiptFooter: rFooter,
    };
    return buildSettingsForOutlet(
      brandName || db.settings.storeName,
      draftOutlet,
      brandLogo || db.settings.storeLogo
    );
  }, [
    selectedReceiptOutlet,
    brandName,
    brandLogo,
    db.settings.storeName,
    db.settings.storeLogo,
    rLogo,
    rLogoSize,
    rLogoGrayscale,
    rWidth,
    rCopies,
    rAutoPrint,
    rShowStoreName,
    rShowAddress,
    rShowCashier,
    rShowCustomer,
    rHeaderNote,
    rFooter,
  ]);

  const samplePreviewTrx: Transaction = useMemo(() => {
    const out = selectedReceiptOutlet || db.outlets[0];
    const subtotal = 144000;
    const svc = out?.serviceEnabled
      ? Math.round((subtotal * (out.serviceRate || 0)) / 100)
      : 0;
    const tax = out?.taxEnabled
      ? Math.round(((subtotal + svc) * (out.taxRate || 0)) / 100)
      : 0;
    const total = subtotal + svc + tax;
    return {
      id: `TRX-${out?.code || 'OUT'}-001`,
      outletId: out?.id || db.activeOutletId,
      shiftId: '',
      createdAt: new Date().toISOString(),
      cashierId: currentUser.id,
      cashierName: currentUser.name,
      orderType: 'Beli di Toko',
      tableNo: '',
      customerId: '',
      customerName: 'Pelanggan Umum',
      items: [
        {
          productId: 'sample_1',
          name: 'Kaos Polos Cotton 30s',
          variantName: 'Hitam - L',
          modifiers: [{ name: 'Kemasan Kado', price: 5000 }],
          note: '',
          unitPrice: 89000,
          unitCost: 45000,
          qty: 1,
          itemDiscount: 0,
          lineTotal: 89000,
        },
        {
          productId: 'sample_2',
          name: 'Totebag Kanvas HWS',
          variantName: '',
          modifiers: [],
          note: '',
          unitPrice: 55000,
          unitCost: 25000,
          qty: 1,
          itemDiscount: 0,
          lineTotal: 55000,
        },
      ],
      subtotal,
      discountAmount: 0,
      discountLabel: '',
      serviceAmount: svc,
      taxAmount: tax,
      total,
      totalCost: 70000,
      paymentMethod: 'QRIS',
      payments: [{ method: 'QRIS', amount: total }],
      amountPaid: total,
      change: 0,
      status: 'COMPLETED',
      voidReason: '',
      voidAt: null,
    };
  }, [selectedReceiptOutlet, db.outlets, db.activeOutletId, currentUser]);

  const handleSaveReceiptConfig = () => {
    if (!selectedReceiptOutlet) return;
    const updated: Outlet = {
      ...selectedReceiptOutlet,
      receiptLogo: rLogo || undefined,
      receiptLogoSize: rLogoSize,
      receiptLogoGrayscale: rLogoGrayscale,
      receiptWidth: rWidth,
      receiptCopies: rCopies === 2 ? 2 : 1,
      receiptAutoPrint: rAutoPrint,
      receiptShowStoreName: rShowStoreName,
      receiptShowAddress: rShowAddress,
      receiptShowCashier: rShowCashier,
      receiptShowCustomer: rShowCustomer,
      receiptHeaderNote: rHeaderNote.trim(),
      receiptFooter: rFooter,
    };
    onSaveOutlet(updated, false);
    onToast(
      `Pengaturan struk & logo untuk ${selectedReceiptOutlet.name} disimpan.`,
      'success'
    );
  };

  // Outlet Form Modal
  const [outletModalOpen, setOutletModalOpen] = useState(false);
  const [editingOutletId, setEditingOutletId] = useState<string | null>(null);
  const [oName, setOName] = useState('');
  const [oCode, setOCode] = useState('');
  const [oAddress, setOAddress] = useState('');
  const [oPhone, setOPhone] = useState('');
  const [oLogo, setOLogo] = useState('');
  const [oWidth, setOWidth] = useState<'58mm' | '80mm'>('58mm');
  const [oFooter, setOFooter] = useState('');
  const [oTaxEnabled, setOTaxEnabled] = useState(true);
  const [oTaxName, setOTaxName] = useState('PB1 / PPN');
  const [oTaxRate, setOTaxRate] = useState(10);
  const [oSvcEnabled, setOSvcEnabled] = useState(true);
  const [oSvcName, setOSvcName] = useState('Service Charge');
  const [oSvcRate, setOSvcRate] = useState(5);
  const [oIsActive, setOIsActive] = useState(true);

  const [deleteOutletTarget, setDeleteOutletTarget] = useState<Outlet | null>(null);

  // Staff Form Modal
  const [addUserOpen, setAddUserOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('Kasir');
  const [newPin, setNewPin] = useState('');
  const [newUserOutletIds, setNewUserOutletIds] = useState<string[]>([]);

  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const openOutletModal = (outlet?: Outlet) => {
    if (outlet) {
      setEditingOutletId(outlet.id);
      setOName(outlet.name);
      setOCode(outlet.code);
      setOAddress(outlet.address);
      setOPhone(outlet.phone);
      setOLogo(outlet.receiptLogo || '');
      setOWidth(outlet.receiptWidth);
      setOFooter(outlet.receiptFooter);
      setOTaxEnabled(outlet.taxEnabled);
      setOTaxName(outlet.taxName);
      setOTaxRate(outlet.taxRate);
      setOSvcEnabled(outlet.serviceEnabled);
      setOSvcName(outlet.serviceName);
      setOSvcRate(outlet.serviceRate);
      setOIsActive(outlet.isActive);
    } else {
      setEditingOutletId(null);
      setOName('');
      setOCode(`OUT${db.outlets.length + 1}`);
      setOAddress('');
      setOPhone('');
      setOLogo('');
      setOWidth('58mm');
      setOFooter('Terima kasih sudah berbelanja di outlet kami!');
      setOTaxEnabled(true);
      setOTaxName('PB1 / PPN');
      setOTaxRate(10);
      setOSvcEnabled(false);
      setOSvcName('Service Charge');
      setOSvcRate(0);
      setOIsActive(true);
    }
    setOutletModalOpen(true);
  };

  const handleUploadLogoFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (dataUrl: string) => void
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onToast('Pilih file gambar logo yang valid (PNG, JPG, WebP).', 'error');
      return;
    }
    try {
      const compressed = await resizeReceiptLogo(file);
      setter(compressed);
    } catch {
      onToast('Gagal memproses gambar logo struk.', 'error');
    }
  };

  const handleSaveOutletForm = () => {
    if (!oName.trim()) {
      onToast('Nama outlet wajib diisi.', 'error');
      return;
    }
    const existing = editingOutletId
      ? db.outlets.find((o) => o.id === editingOutletId)
      : null;
    const cleanCode = (oCode.trim() || oName.trim().slice(0, 3)).toUpperCase();
    const outlet: Outlet = {
      id: editingOutletId || uid('out'),
      name: oName.trim(),
      code: cleanCode,
      address: oAddress.trim(),
      phone: oPhone.trim(),
      receiptLogo: oLogo || undefined,
      receiptLogoSize: existing?.receiptLogoSize || 'md',
      receiptLogoGrayscale: existing?.receiptLogoGrayscale ?? false,
      receiptHeaderNote: existing?.receiptHeaderNote || '',
      receiptShowStoreName: existing?.receiptShowStoreName ?? true,
      receiptShowAddress: existing?.receiptShowAddress ?? true,
      receiptShowCashier: existing?.receiptShowCashier ?? true,
      receiptShowCustomer: existing?.receiptShowCustomer ?? true,
      receiptAutoPrint: existing?.receiptAutoPrint ?? false,
      receiptCopies: existing?.receiptCopies === 2 ? 2 : 1,
      receiptWidth: oWidth,
      receiptFooter: oFooter,
      taxEnabled: oTaxEnabled,
      taxName: oTaxName.trim() || 'Pajak',
      taxRate: Math.max(0, oTaxRate),
      serviceEnabled: oSvcEnabled,
      serviceName: oSvcName.trim() || 'Service',
      serviceRate: Math.max(0, oSvcRate),
      isActive: oIsActive,
    };
    onSaveOutlet(outlet, !editingOutletId);
    setOutletModalOpen(false);
  };

  const handleConfirmAddUser = () => {
    if (!newName.trim() || !/^\d{4}$/.test(newPin.trim())) {
      onToast('Nama wajib diisi dan PIN harus 4 digit angka.', 'error');
      return;
    }
    if (db.users.some((u) => u.pin === newPin.trim())) {
      onToast('PIN sudah digunakan oleh staff lain.', 'error');
      return;
    }
    onAddUser({
      id: uid('u'),
      name: newName.trim(),
      role: newRole,
      pin: newPin.trim(),
      outletIds: newRole === 'Owner' ? [] : newUserOutletIds,
    });
    setAddUserOpen(false);
    setNewName('');
    setNewPin('');
    setNewUserOutletIds([]);
  };

  const handleBackupJson = () => {
    const blob = new Blob([JSON.stringify(db, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `HWS-POS-Backup-${localDateStr()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('Backup JSON berhasil diunduh.', 'success');
  };

  const handleRestoreJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || '')) as PosDatabase;
        if (!parsed.products || !parsed.settings || !parsed.users) {
          throw new Error('Format tidak valid');
        }
        onRestoreDatabase(parsed);
      } catch {
        onToast('File backup JSON tidak valid.', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-5">
      {/* Multi-Outlet Management Section */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Manajemen Outlet & Detail Cabang ({db.outlets.length})
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Tambah outlet baru dengan alamat, pajak, dan format struk masing-masing. Produk dapat diatur berbeda antar outlet di menu Produk & Stok.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openOutletModal()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Tambah Outlet Baru
          </button>
        </div>

        <div className="divide-y divide-slate-100">
          {db.outlets.map((o) => {
            const isCurrent = o.id === db.activeOutletId;
            const prodCount = db.products.filter(
              (p) => !p.outletIds || p.outletIds.length === 0 || p.outletIds.includes(o.id)
            ).length;

            return (
              <div
                key={o.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 hover:bg-slate-50"
              >
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-3">
                      {o.receiptLogo ? (
                        <img
                          src={o.receiptLogo}
                          alt={o.name}
                          className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-0.5"
                        />
                      ) : (
                        <Building2 className="h-4 w-4 shrink-0 text-blue-600" />
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          {o.name}
                        </span>
                        <span className="font-mono-num text-xs font-semibold text-slate-500">
                          ({o.code})
                        </span>
                        {isCurrent && (
                          <span className="text-xs font-bold text-emerald-700">
                            · Sedang Aktif
                          </span>
                        )}
                        {!o.isActive && (
                          <span className="text-xs font-semibold text-red-600">
                            · Nonaktif
                          </span>
                        )}
                      </div>
                    </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {o.address || 'Alamat belum diisi'} · Telp: {o.phone || '-'}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {o.taxEnabled ? `${o.taxName} ${o.taxRate}%` : 'Tanpa Pajak'} ·{' '}
                    {o.serviceEnabled
                      ? `${o.serviceName} ${o.serviceRate}%`
                      : 'Tanpa Service'}{' '}
                    · Struk {o.receiptWidth}
                    {o.receiptCopies === 2 ? ' (2x)' : ''}
                    {o.receiptLogo ? ' · Ada Logo Struk' : ''} ·{' '}
                    <span className="font-mono-num font-semibold text-slate-700">
                      {prodCount} produk tersedia
                    </span>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {!isCurrent && o.isActive && (
                    <button
                      type="button"
                      onClick={() => onSwitchOutlet(o.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Gunakan Outlet
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openOutletModal(o)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit Detail
                  </button>
                  {db.outlets.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setDeleteOutletTarget(o)}
                      className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-red-600 hover:bg-red-50"
                      title="Hapus Outlet"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Per-Outlet Receipt Logo & Printing Configuration */}
      {selectedReceiptOutlet && previewReceiptSettings && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Pengaturan Struk, Logo &amp; Pencetakan per Outlet
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Atur logo/gambar struk, ukuran kertas, jumlah salinan cetak, cetak
                otomatis, dan konten struk yang berbeda untuk masing-masing outlet.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-semibold text-slate-600">
                Pilih Outlet:
              </label>
              <select
                value={selectedReceiptOutlet.id}
                onChange={(e) => setReceiptOutletId(e.target.value)}
                aria-label="Pilih outlet pengaturan struk"
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800"
              >
                {db.outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.code})
                    {o.receiptLogo ? ' — Ada Logo' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 p-5 lg:grid-cols-12">
            {/* Left: Form Controls */}
            <div className="space-y-4 lg:col-span-7">
              {/* Outlet Receipt Logo Upload */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">
                    Logo / Gambar Struk — {selectedReceiptOutlet.name}
                  </span>
                  <span className="font-mono-num text-[11px] font-semibold text-slate-500">
                    {selectedReceiptOutlet.code}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex h-20 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white p-1.5">
                    {rLogo ? (
                      <img
                        src={rLogo}
                        alt={selectedReceiptOutlet.name}
                        className={`max-h-full max-w-full object-contain ${
                          rLogoGrayscale ? 'grayscale contrast-125' : ''
                        }`}
                      />
                    ) : (
                      <Camera className="h-6 w-6 text-slate-300" />
                    )}
                  </div>
                  <div className="flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={receiptLogoInputRef}
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleUploadLogoFile(e, setRLogo)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => receiptLogoInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {rLogo ? 'Ganti Logo Struk' : 'Upload Logo / Gambar'}
                      </button>
                      {rLogo && (
                        <button
                          type="button"
                          onClick={() => setRLogo('')}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Hapus Logo
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {!rLogo && brandLogo
                        ? 'Menggunakan Logo Toko utama sebagai default. Upload gambar di sini jika outlet ini memakai logo struk berbeda.'
                        : 'Setiap outlet bisa menggunakan logo atau gambar struk berbeda (PNG transparan, JPG, WebP).'}
                    </p>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 border-t border-slate-200 pt-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                      Ukuran Logo di Struk
                    </label>
                    <select
                      value={rLogoSize}
                      onChange={(e) =>
                        setRLogoSize(e.target.value as 'sm' | 'md' | 'lg')
                      }
                      className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium"
                    >
                      <option value="sm">Kecil (Ringkas)</option>
                      <option value="md">Sedang (Standar)</option>
                      <option value="lg">Besar (Menonjol)</option>
                    </select>
                  </div>
                  <div className="flex items-end pb-1.5">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={rLogoGrayscale}
                        onChange={(e) => setRLogoGrayscale(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300"
                      />
                      Mode Hitam-Putih Thermal (Kontras Tinggi)
                    </label>
                  </div>
                </div>
              </div>

              {/* Printer & Copies Config */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Lebar Kertas Printer Thermal
                  </label>
                  <select
                    value={rWidth}
                    onChange={(e) => setRWidth(e.target.value as '58mm' | '80mm')}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold"
                  >
                    <option value="58mm">58 mm (Printer Kasir Standar)</option>
                    <option value="80mm">80 mm (Printer Lebar)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Jumlah Salinan Cetak
                  </label>
                  <select
                    value={rCopies}
                    onChange={(e) => setRCopies(Number(e.target.value))}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold"
                  >
                    <option value={1}>1 Rangkap (Struk Pelanggan)</option>
                    <option value={2}>2 Rangkap (Pelanggan &amp; Arsip)</option>
                  </select>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={rAutoPrint}
                  onChange={(e) => setRAutoPrint(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Cetak Struk Otomatis Langsung Setelah Pembayaran Selesai di Kasir
              </label>

              {/* Visibility Toggles */}
              <div className="rounded-lg border border-slate-200 p-3.5">
                <div className="mb-2 text-xs font-bold text-slate-800">
                  Elemen Informasi pada Struk
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={rShowStoreName}
                      onChange={(e) => setRShowStoreName(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                    Tampilkan Nama Brand Utama
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={rShowAddress}
                      onChange={(e) => setRShowAddress(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                    Tampilkan Alamat &amp; No. Telepon
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={rShowCashier}
                      onChange={(e) => setRShowCashier(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                    Tampilkan Nama Kasir &amp; Channel
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={rShowCustomer}
                      onChange={(e) => setRShowCustomer(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                    Tampilkan Nama Pelanggan
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Teks Header Tambahan / Sosmed / Slogan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={rHeaderNote}
                    onChange={(e) => setRHeaderNote(e.target.value)}
                    placeholder="Contoh: IG @hwsstore.id · WA: 0812-3456-7890"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Catatan Kaki Struk (Footer)
                  </label>
                  <textarea
                    rows={2}
                    value={rFooter}
                    onChange={(e) => setRFooter(e.target.value)}
                    placeholder="Terima kasih telah berkunjung..."
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleSaveReceiptConfig}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Check className="h-3.5 w-3.5" />
                  Simpan Pengaturan Struk ({selectedReceiptOutlet.code})
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onTestPrintReceipt(samplePreviewTrx, previewReceiptSettings)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Coba Cetak Struk
                </button>
              </div>
            </div>

            {/* Right: Live Receipt Preview */}
            <div className="lg:col-span-5">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700">
                  Pratinjau Struk ({rWidth})
                </span>
                <span className="text-[11px] text-slate-500">
                  {selectedReceiptOutlet.name}
                </span>
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-100 p-4">
                <ReceiptPaper
                  trx={samplePreviewTrx}
                  settings={previewReceiptSettings}
                  copyLabel={rCopies === 2 ? 'Salinan 1: Pelanggan' : undefined}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Brand Identity & Backup */}
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="mb-1 text-sm font-bold text-slate-900">
              Identitas &amp; Logo Brand Toko
            </h3>
            <p className="mb-4 text-xs text-slate-500">
              Logo toko tampil di layar login, sidebar aplikasi, dan menjadi logo default pada struk jika outlet tidak mengatur logo khusus.
            </p>

            <div className="mb-4 flex flex-wrap items-center gap-4 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white p-1">
                {brandLogo ? (
                  <img
                    src={brandLogo}
                    alt={brandName || 'Logo Toko'}
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center rounded-lg bg-blue-600 text-sm font-extrabold text-white">
                    {(brandName || 'HWS')
                      .trim()
                      .split(/\s+/)[0]
                      ?.slice(0, 3)
                      .toUpperCase() || 'HWS'}
                  </div>
                )}
              </div>
              <div className="flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={brandLogoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) =>
                      handleUploadLogoFile(e, (compressed) => {
                        setBrandLogo(compressed);
                        onUpdateBrandIdentity(
                          brandName.trim() || 'HWS POS',
                          compressed
                        );
                      })
                    }
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => brandLogoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {brandLogo ? 'Ganti Logo Toko' : 'Upload Logo Toko'}
                  </button>
                  {brandLogo && (
                    <button
                      type="button"
                      onClick={() => {
                        setBrandLogo('');
                        onUpdateBrandIdentity(
                          brandName.trim() || 'HWS POS',
                          undefined
                        );
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Hapus Logo
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  Format PNG transparan, JPG, atau WebP (disarankan rasio persegi/lanskap).
                </p>
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                placeholder="Nama Brand POS"
                className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={() =>
                  onUpdateBrandIdentity(
                    brandName.trim() || 'HWS POS',
                    brandLogo || undefined
                  )
                }
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
              >
                Simpan Identitas
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="mb-3 text-sm font-bold text-slate-900">
              Backup, Restore & Reset Data
            </h3>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleBackupJson}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Backup Data (JSON)
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                <Upload className="h-3.5 w-3.5" />
                Restore Data (JSON)
                <input
                  type="file"
                  accept=".json"
                  onChange={handleRestoreJson}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => setResetConfirmOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Data Demo
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-emerald-900">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span>Mode 100% Gratis &amp; Tanpa Billing</span>
            </div>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-emerald-900/90">
              <li>
                Seluruh fitur POS, multi-toko, manajemen stok, cetak struk &amp; logo, serta laporan berjalan <strong>100% gratis tanpa langganan atau biaya server</strong>.
              </li>
              <li>
                Data tersimpan lokal di browser perangkat Anda dan dapat dicadangkan kapan saja melalui <strong>Backup Data (JSON)</strong> atau <strong>Excel (.xlsx)</strong>.
              </li>
              <li>
                Untuk sinkronisasi Google Sheets gratis tanpa proyek Cloud atau billing, pilih tab <strong>Apps Script Gratis</strong> di halaman Produk &amp; Stok atau Dashboard.
              </li>
            </ul>
          </div>
        </div>

        {/* Staff & PIN Access */}
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <h3 className="text-sm font-bold text-slate-900">
              Akun Kasir, Role & Akses Outlet
            </h3>
            <button
              type="button"
              onClick={() => {
                setNewUserOutletIds([]);
                setAddUserOpen(true);
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              + Tambah Staff
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Nama</th>
                  <th className="px-4 py-2.5 font-semibold">Role</th>
                  <th className="px-4 py-2.5 font-semibold">Akses Outlet</th>
                  <th className="px-4 py-2.5 font-semibold">PIN</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.users.map((u) => {
                  const outletScopeLabel =
                    u.role === 'Owner' || !u.outletIds || u.outletIds.length === 0
                      ? 'Semua Outlet'
                      : u.outletIds
                          .map((id) => db.outlets.find((o) => o.id === id)?.code || id)
                          .join(', ');
                  return (
                    <tr key={u.id}>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        {u.name}
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">{u.role}</td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {outletScopeLabel}
                      </td>
                      <td className="font-mono-num px-4 py-2.5 text-slate-700">
                        {u.pin}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {db.users.length > 1 && u.id !== currentUser.id ? (
                          <button
                            type="button"
                            onClick={() => onDeleteUser(u.id)}
                            className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700"
                          >
                            Hapus
                          </button>
                        ) : (
                          <span className="text-slate-400">Aktif</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Modal: Add / Edit Outlet */}
      {outletModalOpen && (
        <Modal
          title={editingOutletId ? 'Edit Detail Outlet' : 'Tambah Outlet Baru'}
          size="lg"
          onClose={() => setOutletModalOpen(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setOutletModalOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveOutletForm}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                {editingOutletId ? 'Simpan Perubahan' : 'Buat Outlet Baru'}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nama Outlet Baru*
                </label>
                <input
                  type="text"
                  value={oName}
                  onChange={(e) => setOName(e.target.value)}
                  placeholder="Contoh: HWS Store — Bandung Dago"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Kode Outlet
                </label>
                <input
                  type="text"
                  maxLength={6}
                  value={oCode}
                  onChange={(e) => setOCode(e.target.value.toUpperCase())}
                  placeholder="BDG"
                  className="font-mono-num w-full rounded-lg border border-slate-200 px-3 py-2 text-sm uppercase focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Alamat Lengkap Outlet
              </label>
              <input
                type="text"
                value={oAddress}
                onChange={(e) => setOAddress(e.target.value)}
                placeholder="Jl. Ir. H. Juanda No. 120, Bandung"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  No. Telepon Outlet
                </label>
                <input
                  type="text"
                  value={oPhone}
                  onChange={(e) => setOPhone(e.target.value)}
                  placeholder="0812-0000-1111"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Lebar Kertas Struk Thermal
                </label>
                <select
                  value={oWidth}
                  onChange={(e) => setOWidth(e.target.value as '58mm' | '80mm')}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="58mm">58 mm (Kecil)</option>
                  <option value="80mm">80 mm (Lebar)</option>
                </select>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="mb-2 text-xs font-bold text-slate-700">
                Logo Struk Khusus Outlet Ini (Opsional)
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white p-1">
                  {oLogo ? (
                    <img
                      src={oLogo}
                      alt={oName || 'Logo Outlet'}
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <Camera className="h-5 w-5 text-slate-300" />
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={modalLogoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleUploadLogoFile(e, setOLogo)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => modalLogoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {oLogo ? 'Ganti Logo' : 'Upload Logo'}
                  </button>
                  {oLogo && (
                    <button
                      type="button"
                      onClick={() => setOLogo('')}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Hapus
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={oTaxEnabled}
                    onChange={(e) => setOTaxEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  Aktifkan Pajak Outlet
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={oTaxName}
                    onChange={(e) => setOTaxName(e.target.value)}
                    placeholder="PB1 / PPN"
                    className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={oTaxRate}
                    onChange={(e) => setOTaxRate(Math.max(0, Number(e.target.value) || 0))}
                    className="font-mono-num w-20 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={oSvcEnabled}
                    onChange={(e) => setOSvcEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  Aktifkan Service Charge
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={oSvcName}
                    onChange={(e) => setOSvcName(e.target.value)}
                    placeholder="Service Charge"
                    className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={oSvcRate}
                    onChange={(e) => setOSvcRate(Math.max(0, Number(e.target.value) || 0))}
                    className="font-mono-num w-20 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Catatan Kaki Struk (Footer)
              </label>
              <textarea
                rows={2}
                value={oFooter}
                onChange={(e) => setOFooter(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={oIsActive}
                onChange={(e) => setOIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              Outlet Aktif Beroperasi
            </label>
          </div>
        </Modal>
      )}

      {/* Modal: Delete Outlet */}
      {deleteOutletTarget && (
        <Modal
          title="Hapus Outlet?"
          size="sm"
          onClose={() => setDeleteOutletTarget(null)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setDeleteOutletTarget(null)}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteOutlet(deleteOutletTarget.id);
                  setDeleteOutletTarget(null);
                }}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                Hapus Outlet
              </button>
            </>
          }
        >
          <p className="text-sm text-slate-600">
            Outlet <strong>{deleteOutletTarget.name}</strong> akan dihapus. Produk yang masih terhubung akan diperbarui ke outlet lain.
          </p>
        </Modal>
      )}

      {/* Modal: Add Staff */}
      {addUserOpen && (
        <Modal
          title="Tambah Akun Staff / Kasir"
          size="sm"
          onClose={() => setAddUserOpen(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setAddUserOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmAddUser}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Simpan
              </button>
            </>
          }
        >
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Nama Lengkap*
              </label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Role
                </label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="Kasir">Kasir</option>
                  <option value="Owner">Owner</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  PIN (4 Digit)*
                </label>
                <input
                  type="text"
                  maxLength={4}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder="1122"
                  className="font-mono-num w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            </div>
            {newRole === 'Kasir' && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Akses Outlet (Kosongkan = Semua Outlet)
                </label>
                <div className="space-y-1.5 rounded-lg border border-slate-200 p-2.5">
                  {db.outlets.map((o) => {
                    const checked = newUserOutletIds.includes(o.id);
                    return (
                      <label
                        key={o.id}
                        className="flex cursor-pointer items-center gap-2 text-xs text-slate-700"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setNewUserOutletIds((prev) =>
                              checked
                                ? prev.filter((x) => x !== o.id)
                                : [...prev, o.id]
                            )
                          }
                          className="h-3.5 w-3.5 rounded border-slate-300"
                        />
                        <span>
                          {o.name} ({o.code})
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* Modal: Confirm Reset */}
      {resetConfirmOpen && (
        <Modal
          title="Reset Data ke Demo Awal?"
          size="sm"
          onClose={() => setResetConfirmOpen(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setResetConfirmOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetDemoData();
                  setResetConfirmOpen(false);
                }}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                Ya, Reset Data
              </button>
            </>
          }
        >
          <p className="text-sm text-slate-600">
            Semua transaksi, outlet, produk, dan pengaturan saat ini akan dikembalikan ke data demo awal.
          </p>
        </Modal>
      )}
    </div>
  );
};
