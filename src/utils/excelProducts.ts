import * as XLSX from 'xlsx';
import { PosDatabase, Product } from '../types/pos';
import {
  getProductDiscount,
  getProductFinalPrice,
  getProductStockForOutlet,
  localDateStr,
  uid,
} from './format';

export interface ParsedProductImportResult {
  mergedProducts: Product[];
  newCategories: string[];
  addedCount: number;
  updatedCount: number;
  skippedCount: number;
  previewItems: {
    action: 'BARU' | 'UPDATE';
    sku: string;
    name: string;
    category: string;
    price: number;
    discountNominal: number;
    finalPrice: number;
  }[];
}

export function buildProductSheetRows(db: PosDatabase): (string | number)[][] {
  const outletStockHeaders = db.outlets.map((o) => `Stok ${o.code}`);
  const header: (string | number)[] = [
    'ID',
    'SKU',
    'Nama Produk',
    'Kategori',
    'Harga Normal (Rp)',
    'Diskon Nominal (Rp)',
    'Harga Akhir (Rp)',
    'Lacak Stok',
    'Stok Minimum',
    'Kode Outlet',
    ...outletStockHeaders,
  ];

  const rows: (string | number)[][] = [header];

  db.products.forEach((p) => {
    const discount = getProductDiscount(p);
    const finalPrice = getProductFinalPrice(p);
    const outletCodes =
      p.outletIds && p.outletIds.length > 0
        ? p.outletIds
            .map((oid) => db.outlets.find((o) => o.id === oid)?.code)
            .filter(Boolean)
            .join(',')
        : db.outlets.map((o) => o.code).join(',');

    const outletStocks = db.outlets.map((o) =>
      p.outletIds.includes(o.id) ? getProductStockForOutlet(p, o.id) : 0
    );

    rows.push([
      p.id,
      p.sku,
      p.name,
      p.category,
      p.price,
      discount,
      finalPrice,
      p.trackStock ? 'YA' : 'TIDAK',
      p.minStock || 0,
      outletCodes,
      ...outletStocks,
    ]);
  });

  return rows;
}

export function downloadProductsExcel(db: PosDatabase): void {
  const rows = buildProductSheetRows(db);
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 14 },
    { wch: 12 },
    { wch: 28 },
    { wch: 18 },
    { wch: 16 },
    { wch: 18 },
    { wch: 16 },
    { wch: 11 },
    { wch: 13 },
    { wch: 16 },
    ...db.outlets.map(() => ({ wch: 11 })),
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Produk & Stok');
  XLSX.writeFile(wb, `HWS-POS-Produk-Stok-${localDateStr()}.xlsx`);
}

export function downloadExcelTemplate(db: PosDatabase): void {
  const outletStockHeaders = db.outlets.map((o) => `Stok ${o.code}`);
  const firstCode = db.outlets[0]?.code || 'MAIN';
  const allCodes = db.outlets.map((o) => o.code).join(',');
  const rows: (string | number)[][] = [
    [
      'ID',
      'SKU',
      'Nama Produk',
      'Kategori',
      'Harga Normal (Rp)',
      'Diskon Nominal (Rp)',
      'Harga Akhir (Rp)',
      'Lacak Stok',
      'Stok Minimum',
      'Kode Outlet',
      ...outletStockHeaders,
    ],
    [
      '',
      'HWS-NEW-01',
      'Kaos Polos Premium (Contoh)',
      db.categories[0] || 'Pakaian & Aksesoris',
      85000,
      10000,
      75000,
      'YA',
      5,
      allCodes || firstCode,
      ...db.outlets.map(() => 25),
    ],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Template Produk');
  XLSX.writeFile(wb, 'Template-Import-Produk-HWS-POS.xlsx');
}

export async function readExcelFileToRows(file: File): Promise<unknown[][]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const firstSheetName = wb.SheetNames[0];
  if (!firstSheetName) return [];
  const ws = wb.Sheets[firstSheetName];
  return XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
}

function normalizeHeader(h: unknown): string {
  return String(h ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function parseNumber(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && !Number.isNaN(val)) return val;
  const cleaned = String(val ?? '')
    .replace(/rp/gi, '')
    .replace(/[^\d.-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

export function parseProductSheetRows(
  rows: unknown[][],
  db: PosDatabase
): ParsedProductImportResult {
  if (!rows || rows.length < 2) {
    return {
      mergedProducts: db.products,
      newCategories: [],
      addedCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      previewItems: [],
    };
  }

  const rawHeaders = rows[0] || [];
  const headerKeys = rawHeaders.map(normalizeHeader);

  const findCol = (aliases: string[]): number => {
    for (const alias of aliases) {
      const idx = headerKeys.findIndex((k) => k === alias || k.includes(alias));
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const colId = findCol(['id']);
  const colSku = findCol(['sku', 'kode', 'barcode']);
  const colName = findCol(['namaproduk', 'nama', 'productname', 'name', 'menu']);
  const colCat = findCol(['kategori', 'category']);
  const colPrice = findCol(['harganormal', 'hargajual', 'harga', 'price']);
  const colDisc = findCol(['diskonnominal', 'diskon', 'potonganharga', 'discount']);
  const colTrack = findCol(['lacakstok', 'trackstock', 'lacak']);
  const colMinStock = findCol(['stokminimum', 'minstock', 'minimum']);
  const colOutletCodes = findCol(['kodeoutlet', 'outlet', 'outlets']);

  const outletColMap: { outletId: string; colIdx: number }[] = [];
  db.outlets.forEach((o) => {
    const codeNorm = normalizeHeader(`Stok ${o.code}`);
    const nameNorm = normalizeHeader(`Stok ${o.name}`);
    const idx = headerKeys.findIndex((k) => k === codeNorm || k === nameNorm);
    if (idx >= 0) {
      outletColMap.push({ outletId: o.id, colIdx: idx });
    }
  });
  const colSingleStock = findCol(['stok', 'stock']);

  const nextProducts = db.products.map((p) => ({
    ...p,
    stockByOutlet: { ...(p.stockByOutlet || {}) },
  }));
  const newCategories: string[] = [];
  let addedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  const previewItems: ParsedProductImportResult['previewItems'] = [];

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.every((c) => String(c ?? '').trim() === '')) continue;

    const rawName = colName >= 0 ? String(row[colName] ?? '').trim() : '';
    const rawSku = colSku >= 0 ? String(row[colSku] ?? '').trim() : '';
    const rawId = colId >= 0 ? String(row[colId] ?? '').trim() : '';

    if (!rawName) {
      skippedCount++;
      continue;
    }

    const existingIdx = nextProducts.findIndex(
      (p) =>
        (rawId && p.id === rawId) ||
        (rawSku && p.sku.toLowerCase() === rawSku.toLowerCase())
    );
    const existing = existingIdx >= 0 ? nextProducts[existingIdx] : null;

    const category =
      (colCat >= 0 ? String(row[colCat] ?? '').trim() : '') ||
      existing?.category ||
      db.categories[0] ||
      'Umum';
    if (!db.categories.includes(category) && !newCategories.includes(category)) {
      newCategories.push(category);
    }

    const price = Math.max(
      0,
      colPrice >= 0 ? Math.round(parseNumber(row[colPrice], existing?.price ?? 0)) : existing?.price ?? 0
    );
    const discountRaw =
      colDisc >= 0
        ? Math.round(parseNumber(row[colDisc], existing?.discountNominal ?? 0))
        : existing?.discountNominal ?? 0;
    const discountNominal = Math.max(0, Math.min(price, discountRaw));
    const cost = existing?.cost ?? 0;

    let trackStock = existing ? existing.trackStock : true;
    if (colTrack >= 0) {
      const tv = String(row[colTrack] ?? '').trim().toLowerCase();
      if (tv === 'tidak' || tv === 'no' || tv === 'false' || tv === '0') {
        trackStock = false;
      } else if (tv === 'ya' || tv === 'yes' || tv === 'true' || tv === '1') {
        trackStock = true;
      }
    }

    const minStock = Math.max(
      0,
      colMinStock >= 0
        ? Math.round(parseNumber(row[colMinStock], existing?.minStock ?? 5))
        : existing?.minStock ?? 5
    );

    let outletIds = existing?.outletIds
      ? [...existing.outletIds]
      : [db.activeOutletId];
    if (colOutletCodes >= 0) {
      const codesRaw = String(row[colOutletCodes] ?? '').trim();
      if (codesRaw) {
        if (codesRaw.toLowerCase() === 'semua' || codesRaw.toLowerCase() === 'all') {
          outletIds = db.outlets.map((o) => o.id);
        } else {
          const tokens = codesRaw
            .split(/[,;|]/)
            .map((t) => t.trim().toLowerCase())
            .filter(Boolean);
          const matched = db.outlets
            .filter(
              (o) =>
                tokens.includes(o.code.toLowerCase()) ||
                tokens.includes(o.name.toLowerCase()) ||
                tokens.includes(o.id.toLowerCase())
            )
            .map((o) => o.id);
          if (matched.length > 0) outletIds = matched;
        }
      }
    }

    const stockByOutlet: Record<string, number> = {
      ...(existing?.stockByOutlet || {}),
    };
    if (outletColMap.length > 0) {
      outletColMap.forEach(({ outletId, colIdx }) => {
        if (row[colIdx] !== '' && row[colIdx] !== undefined) {
          stockByOutlet[outletId] = Math.max(0, Math.round(parseNumber(row[colIdx], 0)));
        }
      });
    } else if (colSingleStock >= 0 && row[colSingleStock] !== '') {
      const sVal = Math.max(0, Math.round(parseNumber(row[colSingleStock], 0)));
      outletIds.forEach((oid) => {
        stockByOutlet[oid] = sVal;
      });
    }

    const activeStock =
      stockByOutlet[db.activeOutletId] ??
      stockByOutlet[outletIds[0]] ??
      existing?.stock ??
      0;

    const color = existing?.color || '#64748b';
    const imageUrl = existing?.imageUrl || '';

    const sku =
      rawSku ||
      existing?.sku ||
      `HWS-${String(nextProducts.length + 1).padStart(3, '0')}`;

    const merged: Product = {
      id: existing ? existing.id : rawId || uid('prod'),
      sku,
      name: rawName,
      category,
      price,
      discountNominal,
      cost,
      trackStock,
      stock: activeStock,
      stockByOutlet,
      outletIds,
      minStock,
      color,
      imageUrl: imageUrl || undefined,
      sortOrder: existing?.sortOrder ?? nextProducts.length,
      variants: existing ? existing.variants : [],
      modifiers: existing ? existing.modifiers : [],
    };

    if (existingIdx >= 0) {
      nextProducts[existingIdx] = merged;
      updatedCount++;
      previewItems.push({
        action: 'UPDATE',
        sku: merged.sku,
        name: merged.name,
        category: merged.category,
        price: merged.price,
        discountNominal,
        finalPrice: Math.max(0, merged.price - discountNominal),
      });
    } else {
      nextProducts.push(merged);
      addedCount++;
      previewItems.push({
        action: 'BARU',
        sku: merged.sku,
        name: merged.name,
        category: merged.category,
        price: merged.price,
        discountNominal,
        finalPrice: Math.max(0, merged.price - discountNominal),
      });
    }
  }

  return {
    mergedProducts: nextProducts,
    newCategories,
    addedCount,
    updatedCount,
    skippedCount,
    previewItems,
  };
}
