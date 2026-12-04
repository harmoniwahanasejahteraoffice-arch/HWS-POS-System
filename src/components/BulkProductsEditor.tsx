import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ImagePlus,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { PosDatabase, Product } from '../types/pos';
import {
  getProductDiscount,
  getProductStockForOutlet,
  rp,
  uid,
} from '../utils/format';

export interface BulkDraftRow {
  rowKey: string;
  id: string | null; // null = new product
  isNew: boolean;
  markedDelete: boolean;
  name: string;
  sku: string;
  category: string;
  imageUrl: string;
  price: number;
  discountNominal: number;
  trackStock: boolean;
  stockByOutlet: Record<string, number>;
  outletIds: string[];
  minStock: number;
  baseProduct?: Product;
}

interface BulkProductsEditorProps {
  db: PosDatabase;
  products: Product[];
  targetOutletId: string;
  resizePhoto: (file: File) => Promise<string>;
  onSaveAll: (nextProducts: Product[], summaryLabel: string) => void;
  onCancel: () => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

function filenameToProductName(filename: string): string {
  const base = filename.replace(/\.[^/.]+$/, '');
  const spaced = base.replace(/[-_]+/g, ' ').trim();
  if (!spaced) return 'Produk Baru';
  return spaced.replace(/\b\w/g, (c) => c.toUpperCase());
}

export const BulkProductsEditor: React.FC<BulkProductsEditorProps> = ({
  db,
  products,
  targetOutletId,
  resizePhoto,
  onSaveAll,
  onCancel,
  onToast,
}) => {
  const activeOutlet =
    db.outlets.find((o) => o.id === targetOutletId) || db.outlets[0];

  const [rows, setRows] = useState<BulkDraftRow[]>(() =>
    products.map((p) => ({
      rowKey: p.id,
      id: p.id,
      isNew: false,
      markedDelete: false,
      name: p.name,
      sku: p.sku,
      category: p.category,
      imageUrl: p.imageUrl || '',
      price: p.price,
      discountNominal: getProductDiscount(p),
      trackStock: p.trackStock,
      stockByOutlet: (() => {
        const map: Record<string, number> = { ...(p.stockByOutlet || {}) };
        db.outlets.forEach((o) => {
          if (map[o.id] === undefined) {
            map[o.id] = getProductStockForOutlet(p, o.id);
          }
        });
        return map;
      })(),
      outletIds:
        p.outletIds && p.outletIds.length > 0
          ? [...p.outletIds]
          : db.outlets.map((o) => o.id),
      minStock: p.minStock,
      baseProduct: p,
    }))
  );

  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [editingOutletRowKey, setEditingOutletRowKey] = useState<string | null>(
    null
  );

  // Batch-apply controls for selected rows
  const [batchCategory, setBatchCategory] = useState<string>('');
  const [batchDiscount, setBatchDiscount] = useState<string>('');
  const [batchStock, setBatchStock] = useState<string>('');
  const [batchTrackStock, setBatchTrackStock] = useState<string>('');

  const multiPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const rowPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [photoTargetKey, setPhotoTargetKey] = useState<string | null>(null);

  const createEmptyRow = (offsetIdx: number): BulkDraftRow => {
    const defaultStocks: Record<string, number> = {};
    db.outlets.forEach((o) => {
      defaultStocks[o.id] = 20;
    });
    const seq = db.products.length + rows.filter((r) => r.isNew).length + offsetIdx + 1;
    return {
      rowKey: uid('draft'),
      id: null,
      isNew: true,
      markedDelete: false,
      name: '',
      sku: `HWS-${String(seq).padStart(3, '0')}`,
      category: db.categories[0] || 'Umum',
      imageUrl: '',
      price: 0,
      discountNominal: 0,
      trackStock: true,
      stockByOutlet: defaultStocks,
      outletIds: db.outlets.map((o) => o.id),
      minStock: 5,
    };
  };

  const handleAddRows = (count: number) => {
    const nextRows: BulkDraftRow[] = [];
    for (let i = 0; i < count; i++) {
      nextRows.push(createEmptyRow(i));
    }
    setRows((prev) => [...nextRows, ...prev]);
    onToast(`${count} baris produk baru ditambahkan di atas tabel.`, 'info');
  };

  const updateRow = (
    rowKey: string,
    updater: (row: BulkDraftRow) => BulkDraftRow
  ) => {
    setRows((prev) => prev.map((r) => (r.rowKey === rowKey ? updater(r) : r)));
  };

  const handleSingleRowPhoto = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetKey = photoTargetKey;
    setPhotoTargetKey(null);
    if (!file || !targetKey) return;
    if (!file.type.startsWith('image/')) {
      onToast('Pilih file gambar yang valid (JPG, PNG, WebP).', 'error');
      return;
    }
    try {
      const dataUrl = await resizePhoto(file);
      updateRow(targetKey, (r) => ({ ...r, imageUrl: dataUrl }));
    } catch {
      onToast('Gagal memproses foto produk.', 'error');
    }
  };

  const handleMultiPhotoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files || []).filter((f) =>
      f.type.startsWith('image/')
    );
    e.target.value = '';
    if (files.length === 0) {
      onToast('Tidak ada file gambar valid yang dipilih.', 'warning');
      return;
    }

    try {
      const processed = await Promise.all(
        files.map(async (file) => ({
          fileName: file.name,
          suggestedName: filenameToProductName(file.name),
          dataUrl: await resizePhoto(file),
        }))
      );

      let matchedCount = 0;
      let createdCount = 0;

      setRows((prev) => {
        const next = [...prev];
        processed.forEach((item, idx) => {
          const cleanStem = item.suggestedName.toLowerCase();
          const matchIdx = next.findIndex(
            (r) =>
              !r.markedDelete &&
              (r.name.trim().toLowerCase() === cleanStem ||
                r.sku.trim().toLowerCase() === cleanStem)
          );
          if (matchIdx >= 0) {
            next[matchIdx] = { ...next[matchIdx], imageUrl: item.dataUrl };
            matchedCount++;
          } else {
            const defaultStocks: Record<string, number> = {};
            db.outlets.forEach((o) => {
              defaultStocks[o.id] = 20;
            });
            const seq =
              db.products.length +
              next.filter((r) => r.isNew).length +
              idx +
              1;
            next.unshift({
              rowKey: uid('draft'),
              id: null,
              isNew: true,
              markedDelete: false,
              name: item.suggestedName,
              sku: `HWS-${String(seq).padStart(3, '0')}`,
              category: db.categories[0] || 'Umum',
              imageUrl: item.dataUrl,
              price: 0,
              discountNominal: 0,
              trackStock: true,
              stockByOutlet: defaultStocks,
              outletIds: db.outlets.map((o) => o.id),
              minStock: 5,
            });
            createdCount++;
          }
        });
        return next;
      });

      onToast(
        `Upload foto selesai: ${createdCount} item baru dibuat, ${matchedCount} foto dicocokkan.`,
        'success'
      );
    } catch {
      onToast('Sebagian foto gagal diproses.', 'error');
    }
  };

  const toggleSelectAll = () => {
    if (selectedKeys.size === rows.length && rows.length > 0) {
      setSelectedKeys(new Set());
    } else {
      setSelectedKeys(new Set(rows.map((r) => r.rowKey)));
    }
  };

  const toggleSelectOne = (rowKey: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) next.delete(rowKey);
      else next.add(rowKey);
      return next;
    });
  };

  const handleApplyBatchToSelected = () => {
    if (selectedKeys.size === 0) {
      onToast('Pilih minimal 1 baris produk terlebih dahulu.', 'warning');
      return;
    }
    const hasCat = batchCategory !== '';
    const hasDisc = batchDiscount !== '';
    const hasStock = batchStock !== '';
    const hasTrack = batchTrackStock !== '';
    if (!hasCat && !hasDisc && !hasStock && !hasTrack) {
      onToast('Isi minimal satu kolom perubahan massal untuk diterapkan.', 'warning');
      return;
    }

    const discNum = Math.max(0, Number(batchDiscount) || 0);
    const stockNum = Math.max(0, parseInt(batchStock, 10) || 0);

    setRows((prev) =>
      prev.map((r) => {
        if (!selectedKeys.has(r.rowKey) || r.markedDelete) return r;
        const nextPrice = r.price;
        const nextDisc = hasDisc ? Math.min(nextPrice, discNum) : r.discountNominal;
        const nextTrack = hasTrack ? batchTrackStock === 'true' : r.trackStock;
        const nextStocks = hasStock
          ? { ...r.stockByOutlet, [activeOutlet.id]: stockNum }
          : r.stockByOutlet;
        return {
          ...r,
          category: hasCat ? batchCategory : r.category,
          discountNominal: nextDisc,
          trackStock: nextTrack,
          stockByOutlet: nextStocks,
        };
      })
    );

    onToast(
      `Perubahan massal diterapkan ke ${selectedKeys.size} baris terpilih.`,
      'success'
    );
    setBatchCategory('');
    setBatchDiscount('');
    setBatchStock('');
    setBatchTrackStock('');
  };

  const handleMarkDeleteSelected = () => {
    if (selectedKeys.size === 0) return;
    setRows((prev) =>
      prev
        .filter((r) => !(r.isNew && selectedKeys.has(r.rowKey)))
        .map((r) =>
          selectedKeys.has(r.rowKey) ? { ...r, markedDelete: true } : r
        )
    );
    setSelectedKeys(new Set());
  };

  const stats = useMemo(() => {
    let added = 0;
    let deleted = 0;
    let edited = 0;
    rows.forEach((r) => {
      if (r.isNew) {
        if (!r.markedDelete && r.name.trim()) added++;
      } else if (r.markedDelete) {
        deleted++;
      } else if (r.baseProduct) {
        const b = r.baseProduct;
        const stockChanged =
          (r.stockByOutlet[activeOutlet.id] ?? 0) !==
          getProductStockForOutlet(b, activeOutlet.id);
        const outletsChanged =
          r.outletIds.length !== b.outletIds.length ||
          r.outletIds.some((id) => !b.outletIds.includes(id));
        if (
          r.name.trim() !== b.name ||
          r.sku.trim() !== b.sku ||
          r.category !== b.category ||
          (r.imageUrl || '') !== (b.imageUrl || '') ||
          r.price !== b.price ||
          r.discountNominal !== getProductDiscount(b) ||
          r.trackStock !== b.trackStock ||
          stockChanged ||
          outletsChanged
        ) {
          edited++;
        }
      }
    });
    return { added, edited, deleted };
  }, [rows, activeOutlet.id]);

  const handleCommitAll = () => {
    const validNewRows = rows.filter((r) => r.isNew && !r.markedDelete);
    const emptyNewRows = validNewRows.filter((r) => !r.name.trim());
    if (emptyNewRows.length > 0 && validNewRows.length === emptyNewRows.length && stats.edited === 0 && stats.deleted === 0) {
      onToast('Isi nama produk untuk baris baru atau hapus baris kosong.', 'warning');
      return;
    }

    const rowMapById = new Map<string, BulkDraftRow>();
    rows.forEach((r) => {
      if (!r.isNew && r.id) rowMapById.set(r.id, r);
    });

    const invalidExisting = rows.find(
      (r) => !r.isNew && !r.markedDelete && !r.name.trim()
    );
    if (invalidExisting) {
      onToast('Nama produk tidak boleh kosong pada item yang disimpan.', 'error');
      return;
    }

    // Build updated existing list preserving products outside the current outlet filter
    const updatedExisting: Product[] = [];
    db.products.forEach((orig) => {
      const draft = rowMapById.get(orig.id);
      if (!draft) {
        updatedExisting.push(orig);
        return;
      }
      if (draft.markedDelete) {
        return;
      }
      const safePrice = Math.max(0, draft.price);
      const safeDisc = Math.max(0, Math.min(safePrice, draft.discountNominal));
      const cleanedStockByOutlet: Record<string, number> = {};
      draft.outletIds.forEach((oid) => {
        cleanedStockByOutlet[oid] = Math.max(0, draft.stockByOutlet[oid] ?? 0);
      });
      const activeStock =
        cleanedStockByOutlet[db.activeOutletId] ??
        cleanedStockByOutlet[draft.outletIds[0]] ??
        0;

      updatedExisting.push({
        ...orig,
        name: draft.name.trim(),
        sku: draft.sku.trim() || orig.sku,
        category: draft.category || orig.category,
        imageUrl: draft.imageUrl || undefined,
        price: safePrice,
        discountNominal: safeDisc,
        trackStock: draft.trackStock,
        stock: activeStock,
        stockByOutlet: cleanedStockByOutlet,
        outletIds:
          draft.outletIds.length > 0
            ? draft.outletIds
            : [db.activeOutletId],
      });
    });

    const newProducts: Product[] = validNewRows
      .filter((r) => r.name.trim())
      .map((r, idx) => {
        const safePrice = Math.max(0, r.price);
        const safeDisc = Math.max(0, Math.min(safePrice, r.discountNominal));
        const cleanedStockByOutlet: Record<string, number> = {};
        r.outletIds.forEach((oid) => {
          cleanedStockByOutlet[oid] = Math.max(0, r.stockByOutlet[oid] ?? 0);
        });
        const activeStock =
          cleanedStockByOutlet[db.activeOutletId] ??
          cleanedStockByOutlet[r.outletIds[0]] ??
          0;
        return {
          id: uid('prod'),
          name: r.name.trim(),
          sku: r.sku.trim() || `HWS-${Date.now().toString().slice(-4)}-${idx + 1}`,
          category: r.category || db.categories[0] || 'Umum',
          color: '#64748b',
          imageUrl: r.imageUrl || undefined,
          price: safePrice,
          discountNominal: safeDisc,
          cost: 0,
          trackStock: r.trackStock,
          stock: activeStock,
          stockByOutlet: cleanedStockByOutlet,
          outletIds:
            r.outletIds.length > 0 ? r.outletIds : [db.activeOutletId],
          minStock: Math.max(0, r.minStock),
          sortOrder: db.products.length + idx,
          variants: [],
          modifiers: [],
        };
      });

    const summaryParts: string[] = [];
    if (newProducts.length > 0) summaryParts.push(`${newProducts.length} baru`);
    if (stats.edited > 0) summaryParts.push(`${stats.edited} diperbarui`);
    if (stats.deleted > 0) summaryParts.push(`${stats.deleted} dihapus`);

    onSaveAll(
      [...newProducts, ...updatedExisting],
      summaryParts.length > 0 ? summaryParts.join(', ') : 'Data disimpan'
    );
  };

  return (
    <div className="rounded-xl border border-blue-300 bg-white">
      {/* Hidden File Inputs */}
      <input
        ref={multiPhotoInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleMultiPhotoUpload}
        className="hidden"
      />
      <input
        ref={rowPhotoInputRef}
        type="file"
        accept="image/*"
        onChange={handleSingleRowPhoto}
        className="hidden"
      />

      {/* Bulk Editor Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-blue-50/70 p-4">
        <div>
          <div className="text-sm font-bold text-slate-900">
            Mode Edit &amp; Upload Massal Produk
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            Ubah harga, diskon, kategori, foto, dan stok ({activeOutlet.name})
            langsung di tabel, tambah banyak baris baru, atau tandai item untuk
            dihapus sekaligus.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleAddRows(1)}
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" />
            +1 Baris
          </button>
          <button
            type="button"
            onClick={() => handleAddRows(5)}
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" />
            +5 Baris Kosong
          </button>
          <button
            type="button"
            onClick={() => multiPhotoInputRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-300 bg-white px-3 text-xs font-semibold text-blue-700 hover:bg-blue-50"
          >
            <ImagePlus className="h-3.5 w-3.5" />
            Upload Banyak Foto
          </button>
        </div>
      </div>

      {/* Batch Quick-Apply Bar for Checked Rows */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
        <span className="font-bold text-slate-700">
          Terpilih ({selectedKeys.size}):
        </span>
        <select
          value={batchCategory}
          onChange={(e) => setBatchCategory(e.target.value)}
          className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700"
        >
          <option value="">-- Ubah Kategori --</option>
          {db.categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <input
          type="number"
          min={0}
          value={batchDiscount}
          onChange={(e) => setBatchDiscount(e.target.value)}
          placeholder="Set Diskon (Rp)"
          className="font-mono-num h-8 w-32 rounded-lg border border-slate-200 bg-white px-2 text-xs"
        />
        <input
          type="number"
          min={0}
          value={batchStock}
          onChange={(e) => setBatchStock(e.target.value)}
          placeholder={`Set Stok ${activeOutlet.code}`}
          className="font-mono-num h-8 w-32 rounded-lg border border-slate-200 bg-white px-2 text-xs"
        />
        <select
          value={batchTrackStock}
          onChange={(e) => setBatchTrackStock(e.target.value)}
          className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700"
        >
          <option value="">-- Lacak Stok --</option>
          <option value="true">Lacak Stok: YA</option>
          <option value="false">Lacak Stok: TIDAK</option>
        </select>
        <button
          type="button"
          onClick={handleApplyBatchToSelected}
          disabled={selectedKeys.size === 0}
          className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-800 px-3 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-40"
        >
          <Check className="h-3.5 w-3.5" />
          Terapkan
        </button>
        <button
          type="button"
          onClick={handleMarkDeleteSelected}
          disabled={selectedKeys.size === 0}
          className="ml-auto inline-flex h-8 items-center gap-1 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-40"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Hapus Terpilih
        </button>
      </div>

      {/* Inline Spreadsheet Grid */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
            <tr>
              <th className="w-10 px-3 py-2.5 text-center">
                <input
                  type="checkbox"
                  checked={rows.length > 0 && selectedKeys.size === rows.length}
                  onChange={toggleSelectAll}
                  aria-label="Pilih semua baris"
                  className="h-4 w-4 rounded border-slate-300"
                />
              </th>
              <th className="px-2 py-2.5 font-semibold">Foto</th>
              <th className="min-w-[180px] px-2 py-2.5 font-semibold">
                Nama Produk*
              </th>
              <th className="min-w-[110px] px-2 py-2.5 font-semibold">SKU</th>
              <th className="min-w-[140px] px-2 py-2.5 font-semibold">
                Kategori
              </th>
              <th className="min-w-[120px] px-2 py-2.5 font-semibold">
                Outlet
              </th>
              <th className="min-w-[115px] px-2 py-2.5 text-right font-semibold">
                Harga Normal
              </th>
              <th className="min-w-[115px] px-2 py-2.5 text-right font-semibold">
                Diskon (Rp)
              </th>
              <th className="min-w-[100px] px-2 py-2.5 text-right font-semibold">
                Harga Akhir
              </th>
              <th className="min-w-[115px] px-2 py-2.5 text-center font-semibold">
                Stok ({activeOutlet.code})
              </th>
              <th className="w-20 px-3 py-2.5 text-right font-semibold">
                Hapus
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={11}
                  className="px-4 py-10 text-center text-sm text-slate-500"
                >
                  Belum ada baris produk. Klik &quot;+1 Baris&quot; atau
                  &quot;Upload Banyak Foto&quot; untuk menambahkan item.
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const finalPrice = Math.max(
                  0,
                  Math.max(0, r.price) -
                    Math.max(0, Math.min(Math.max(0, r.price), r.discountNominal))
                );
                const outletLabel =
                  r.outletIds.length === db.outlets.length
                    ? 'Semua Outlet'
                    : r.outletIds
                        .map(
                          (oid) =>
                            db.outlets.find((o) => o.id === oid)?.code || oid
                        )
                        .join(', ');

                return (
                  <tr
                    key={r.rowKey}
                    className={
                      r.markedDelete
                        ? 'bg-red-50/70 opacity-60'
                        : r.isNew
                          ? 'bg-emerald-50/40'
                          : 'hover:bg-slate-50'
                    }
                  >
                    <td className="px-3 py-2 text-center">
                      <input
                        type="checkbox"
                        checked={selectedKeys.has(r.rowKey)}
                        onChange={() => toggleSelectOne(r.rowKey)}
                        className="h-4 w-4 rounded border-slate-300"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={r.markedDelete}
                          onClick={() => {
                            setPhotoTargetKey(r.rowKey);
                            rowPhotoInputRef.current?.click();
                          }}
                          title="Klik untuk upload/ganti foto"
                          className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 text-slate-400 hover:border-blue-400 hover:text-blue-600"
                        >
                          {r.imageUrl ? (
                            <img
                              src={r.imageUrl}
                              alt={r.name || 'Foto'}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <Camera className="h-4 w-4" />
                          )}
                        </button>
                        {r.imageUrl && !r.markedDelete && (
                          <button
                            type="button"
                            onClick={() =>
                              updateRow(r.rowKey, (row) => ({
                                ...row,
                                imageUrl: '',
                              }))
                            }
                            title="Hapus foto"
                            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-2">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          disabled={r.markedDelete}
                          value={r.name}
                          onChange={(e) =>
                            updateRow(r.rowKey, (row) => ({
                              ...row,
                              name: e.target.value,
                            }))
                          }
                          placeholder="Nama produk..."
                          className={`h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold focus:border-blue-600 focus:outline-none ${
                            r.markedDelete ? 'line-through' : ''
                          }`}
                        />
                        {r.isNew && (
                          <span className="shrink-0 text-[10px] font-bold text-emerald-700">
                            BARU
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="text"
                        disabled={r.markedDelete}
                        value={r.sku}
                        onChange={(e) =>
                          updateRow(r.rowKey, (row) => ({
                            ...row,
                            sku: e.target.value,
                          }))
                        }
                        className="font-mono-num h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs focus:border-blue-600 focus:outline-none"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <select
                        disabled={r.markedDelete}
                        value={r.category}
                        onChange={(e) =>
                          updateRow(r.rowKey, (row) => ({
                            ...row,
                            category: e.target.value,
                          }))
                        }
                        className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs"
                      >
                        {db.categories.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="relative px-2 py-2">
                      <button
                        type="button"
                        disabled={r.markedDelete}
                        onClick={() =>
                          setEditingOutletRowKey((cur) =>
                            cur === r.rowKey ? null : r.rowKey
                          )
                        }
                        className="h-8 w-full truncate rounded-lg border border-slate-200 bg-white px-2 text-left text-[11px] font-medium text-slate-700 hover:border-blue-400"
                      >
                        {outletLabel}
                      </button>
                      {editingOutletRowKey === r.rowKey && (
                        <div className="absolute left-2 z-30 mt-1 w-52 rounded-lg border border-slate-200 bg-white p-2.5 shadow-lg">
                          <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold text-slate-700">
                            <span>Pilih Outlet</span>
                            <button
                              type="button"
                              onClick={() => setEditingOutletRowKey(null)}
                              className="text-blue-600 hover:underline"
                            >
                              Tutup
                            </button>
                          </div>
                          <div className="space-y-1">
                            {db.outlets.map((o) => {
                              const checked = r.outletIds.includes(o.id);
                              return (
                                <label
                                  key={o.id}
                                  className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-slate-50"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      updateRow(r.rowKey, (row) => {
                                        if (checked && row.outletIds.length === 1) {
                                          onToast(
                                            'Minimal 1 outlet harus dipilih.',
                                            'warning'
                                          );
                                          return row;
                                        }
                                        return {
                                          ...row,
                                          outletIds: checked
                                            ? row.outletIds.filter((x) => x !== o.id)
                                            : [...row.outletIds, o.id],
                                        };
                                      })
                                    }
                                    className="h-3.5 w-3.5 rounded border-slate-300"
                                  />
                                  <span className="truncate">
                                    {o.name} ({o.code})
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        min={0}
                        disabled={r.markedDelete}
                        value={r.price}
                        onChange={(e) =>
                          updateRow(r.rowKey, (row) => ({
                            ...row,
                            price: Number(e.target.value) || 0,
                          }))
                        }
                        className="font-mono-num h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-right text-xs font-semibold focus:border-blue-600 focus:outline-none"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        min={0}
                        disabled={r.markedDelete}
                        value={r.discountNominal}
                        onChange={(e) =>
                          updateRow(r.rowKey, (row) => ({
                            ...row,
                            discountNominal: Number(e.target.value) || 0,
                          }))
                        }
                        className="font-mono-num h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-right text-xs font-semibold text-red-600 focus:border-blue-600 focus:outline-none"
                      />
                    </td>
                    <td className="font-mono-num px-2 py-2 text-right font-bold text-blue-700 whitespace-nowrap">
                      {rp(finalPrice)}
                    </td>
                    <td className="px-2 py-2">
                      <div className="flex items-center justify-center gap-1.5">
                        <input
                          type="checkbox"
                          disabled={r.markedDelete}
                          checked={r.trackStock}
                          onChange={(e) =>
                            updateRow(r.rowKey, (row) => ({
                              ...row,
                              trackStock: e.target.checked,
                            }))
                          }
                          title="Lacak Stok"
                          className="h-4 w-4 rounded border-slate-300"
                        />
                        {r.trackStock ? (
                          <input
                            type="number"
                            min={0}
                            disabled={r.markedDelete}
                            value={r.stockByOutlet[activeOutlet.id] ?? 0}
                            onChange={(e) =>
                              updateRow(r.rowKey, (row) => ({
                                ...row,
                                stockByOutlet: {
                                  ...row.stockByOutlet,
                                  [activeOutlet.id]:
                                    parseInt(e.target.value, 10) || 0,
                                },
                              }))
                            }
                            className="font-mono-num h-8 w-16 rounded-lg border border-slate-200 bg-white px-2 text-right text-xs font-semibold"
                          />
                        ) : (
                          <span className="w-16 text-center text-[11px] text-slate-400">
                            ∞
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right">
                      {r.isNew ? (
                        <button
                          type="button"
                          onClick={() =>
                            setRows((prev) =>
                              prev.filter((item) => item.rowKey !== r.rowKey)
                            )
                          }
                          className="inline-flex h-8 items-center rounded-lg bg-red-50 px-2.5 text-xs font-semibold text-red-600 hover:bg-red-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : r.markedDelete ? (
                        <button
                          type="button"
                          onClick={() =>
                            updateRow(r.rowKey, (row) => ({
                              ...row,
                              markedDelete: false,
                            }))
                          }
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Batal
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            updateRow(r.rowKey, (row) => ({
                              ...row,
                              markedDelete: true,
                            }))
                          }
                          className="inline-flex h-8 items-center rounded-lg bg-red-50 px-2.5 text-xs font-semibold text-red-600 hover:bg-red-100"
                          title="Tandai untuk dihapus"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Bottom Save / Cancel Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3">
        <div className="text-xs text-slate-600">
          Ringkasan perubahan:{' '}
          <strong className="text-emerald-700">{stats.added} baru</strong> ·{' '}
          <strong className="text-blue-700">{stats.edited} diubah</strong> ·{' '}
          <strong className="text-red-600">{stats.deleted} dihapus</strong>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleCommitAll}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Save className="h-3.5 w-3.5" />
            Simpan Semua Perubahan
          </button>
        </div>
      </div>
    </div>
  );
};
