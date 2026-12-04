import * as XLSX from 'xlsx';
import { Outlet, Product, Transaction } from '../types/pos';
import { fmtDateTime, rp } from './format';

export interface SalesProductStat {
  key: string;
  productId: string;
  sku: string;
  name: string;
  category: string;
  qty: number;
  sales: number;
  cost: number;
  profit: number;
}

export interface SalesCategoryStat {
  category: string;
  qty: number;
  sales: number;
  profit: number;
  productCount: number;
}

export function computeTopProductsAndCategories(
  transactions: Transaction[],
  products: Product[]
): {
  topProducts: SalesProductStat[];
  categories: SalesCategoryStat[];
} {
  const prodLookup = new Map<string, Product>();
  products.forEach((p) => prodLookup.set(p.id, p));

  const prodMap = new Map<string, SalesProductStat>();
  const catMap = new Map<
    string,
    { category: string; qty: number; sales: number; profit: number; keys: Set<string> }
  >();

  transactions.forEach((trx) => {
    if (trx.status !== 'COMPLETED') return;
    trx.items.forEach((it) => {
      const matched = prodLookup.get(it.productId);
      const sku = matched?.sku || '-';
      const category = matched?.category || 'Lainnya';
      const key = it.productId || it.name;

      const lineCost = (it.unitCost || 0) * it.qty;
      const lineProfit = it.lineTotal - lineCost;

      const existing = prodMap.get(key);
      if (existing) {
        existing.qty += it.qty;
        existing.sales += it.lineTotal;
        existing.cost += lineCost;
        existing.profit += lineProfit;
      } else {
        prodMap.set(key, {
          key,
          productId: it.productId,
          sku,
          name: it.name,
          category,
          qty: it.qty,
          sales: it.lineTotal,
          cost: lineCost,
          profit: lineProfit,
        });
      }

      const catEntry = catMap.get(category);
      if (catEntry) {
        catEntry.qty += it.qty;
        catEntry.sales += it.lineTotal;
        catEntry.profit += lineProfit;
        catEntry.keys.add(key);
      } else {
        catMap.set(category, {
          category,
          qty: it.qty,
          sales: it.lineTotal,
          profit: lineProfit,
          keys: new Set([key]),
        });
      }
    });
  });

  const topProducts = Array.from(prodMap.values()).sort((a, b) => b.qty - a.qty);
  const categories = Array.from(catMap.values())
    .map((c) => ({
      category: c.category,
      qty: c.qty,
      sales: c.sales,
      profit: c.profit,
      productCount: c.keys.size,
    }))
    .sort((a, b) => b.qty - a.qty);

  return { topProducts, categories };
}

export function buildSalesSheetRows(
  transactions: Transaction[],
  outlets: Outlet[]
): (string | number)[][] {
  const outletMap = new Map<string, Outlet>();
  outlets.forEach((o) => outletMap.set(o.id, o));

  const rows: (string | number)[][] = [
    [
      'No Transaksi',
      'Kode Outlet',
      'Nama Outlet',
      'Tanggal & Waktu',
      'Kasir',
      'Channel Penjualan',
      'Pelanggan',
      'Detail Item',
      'Subtotal (Rp)',
      'Diskon (Rp)',
      'Service Charge (Rp)',
      'Pajak (Rp)',
      'Total Penjualan (Rp)',
      'Modal HPP (Rp)',
      'Est. Laba Kotor (Rp)',
      'Metode Pembayaran',
      'Status',
      'Alasan Void',
    ],
  ];

  transactions.forEach((t) => {
    const out = outletMap.get(t.outletId);
    const itemsText = t.items
      .map(
        (it) =>
          `${it.name}${it.variantName ? ` (${it.variantName})` : ''} x${it.qty}`
      )
      .join('; ');
    const netBeforeTax = Math.max(0, t.subtotal - t.discountAmount);
    const estProfit = netBeforeTax - (t.totalCost || 0);

    rows.push([
      t.id,
      out?.code || '-',
      out?.name || '-',
      fmtDateTime(t.createdAt),
      t.cashierName,
      t.orderType,
      t.customerName,
      itemsText,
      t.subtotal,
      t.discountAmount,
      t.serviceAmount,
      t.taxAmount,
      t.total,
      t.totalCost || 0,
      estProfit,
      t.paymentMethod,
      t.status,
      t.voidReason || '-',
    ]);
  });

  return rows;
}

export function downloadSalesExcel(
  transactions: Transaction[],
  outlets: Outlet[],
  products: Product[],
  fromDate: string,
  toDate: string
): void {
  const salesRows = buildSalesSheetRows(transactions, outlets);
  const wsSales = XLSX.utils.aoa_to_sheet(salesRows);
  wsSales['!cols'] = [
    { wch: 20 },
    { wch: 11 },
    { wch: 26 },
    { wch: 18 },
    { wch: 16 },
    { wch: 18 },
    { wch: 18 },
    { wch: 36 },
    { wch: 14 },
    { wch: 12 },
    { wch: 15 },
    { wch: 12 },
    { wch: 17 },
    { wch: 14 },
    { wch: 16 },
    { wch: 22 },
    { wch: 12 },
    { wch: 20 },
  ];

  const { topProducts, categories } = computeTopProductsAndCategories(
    transactions,
    products
  );

  const topRows: (string | number)[][] = [
    [
      'Peringkat',
      'SKU',
      'Nama Barang',
      'Kategori',
      'Qty Terjual',
      'Total Penjualan (Rp)',
      'Modal HPP (Rp)',
      'Est. Laba (Rp)',
    ],
    ...topProducts.map((p, idx) => [
      idx + 1,
      p.sku,
      p.name,
      p.category,
      p.qty,
      p.sales,
      p.cost,
      p.profit,
    ]),
  ];
  const wsTop = XLSX.utils.aoa_to_sheet(topRows);
  wsTop['!cols'] = [
    { wch: 10 },
    { wch: 12 },
    { wch: 28 },
    { wch: 18 },
    { wch: 12 },
    { wch: 18 },
    { wch: 16 },
    { wch: 16 },
  ];

  const catRows: (string | number)[][] = [
    ['Kategori', 'Jumlah Jenis Barang', 'Total Qty Terjual', 'Total Penjualan (Rp)', 'Est. Laba (Rp)'],
    ...categories.map((c) => [
      c.category,
      c.productCount,
      c.qty,
      c.sales,
      c.profit,
    ]),
  ];
  const wsCat = XLSX.utils.aoa_to_sheet(catRows);
  wsCat['!cols'] = [
    { wch: 22 },
    { wch: 18 },
    { wch: 18 },
    { wch: 20 },
    { wch: 18 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsSales, 'Data Penjualan');
  XLSX.utils.book_append_sheet(wb, wsTop, 'Barang Terlaris');
  XLSX.utils.book_append_sheet(wb, wsCat, 'Rekap Kategori');
  XLSX.writeFile(wb, `HWS-POS-Penjualan-${fromDate}_sd_${toDate}.xlsx`);
}

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function downloadSalesCsv(
  transactions: Transaction[],
  outlets: Outlet[],
  fromDate: string,
  toDate: string
): void {
  const rows = buildSalesSheetRows(transactions, outlets);
  const csvContent =
    '\uFEFF' +
    rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `HWS-POS-Penjualan-${fromDate}_sd_${toDate}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface SalesPeriodSummaryInput {
  fromDate: string;
  toDate: string;
  scopeLabel: string;
  completedCount: number;
  totalCount: number;
  periodSales: number;
  periodProfit: number;
  periodMargin: string;
  activeBillsCount: number;
  activeBillsTotal: number;
  transactions: Transaction[];
  outlets: Outlet[];
  products: Product[];
}

export function buildFilteredSalesSummaryRows(
  input: SalesPeriodSummaryInput
): (string | number)[][] {
  const { topProducts, categories } = computeTopProductsAndCategories(
    input.transactions,
    input.products
  );
  const detailRows = buildSalesSheetRows(input.transactions, input.outlets);

  const rows: (string | number)[][] = [
    ['RINGKASAN LAPORAN PENJUALAN HWS POS'],
    ['Periode Laporan', `${input.fromDate} s/d ${input.toDate}`],
    ['Outlet / Cakupan', input.scopeLabel],
    ['Waktu Sinkron', fmtDateTime(new Date().toISOString())],
    [],
    ['RINGKASAN KPI PERIODE', 'Nilai'],
    ['Transaksi Berhasil', input.completedCount],
    ['Total Seluruh Transaksi (Termasuk VOID)', input.totalCount],
    ['Total Penjualan Periode (Rp)', input.periodSales],
    ['Estimasi Laba Kotor Periode (Rp)', input.periodProfit],
    ['Margin Kotor (%)', `${input.periodMargin}%`],
    ['Open Bills Aktif', input.activeBillsCount],
    ['Nilai Open Bills Aktif (Rp)', input.activeBillsTotal],
    [],
    ['REKAP PENJUALAN PER KATEGORI'],
    ['Kategori', 'Jumlah Produk', 'Qty Terjual', 'Total Penjualan (Rp)', 'Est. Laba (Rp)'],
    ...categories.map((c) => [
      c.category,
      c.productCount,
      c.qty,
      c.sales,
      c.profit,
    ]),
    [],
    ['BARANG TERBANYAK TERJUAL'],
    ['Peringkat', 'SKU', 'Nama Barang', 'Kategori', 'Qty Terjual', 'Total Penjualan (Rp)', 'Est. Laba (Rp)'],
    ...topProducts.map((p, idx) => [
      idx + 1,
      p.sku,
      p.name,
      p.category,
      p.qty,
      p.sales,
      p.profit,
    ]),
    [],
    ['DETAIL TRANSAKSI PERIODE'],
    ...detailRows,
  ];

  return rows;
}

export { rp };
