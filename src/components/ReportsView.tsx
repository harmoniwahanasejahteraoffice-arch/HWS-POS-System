import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { PosDatabase } from '../types/pos';
import { fmtDateTime, localDateStr, rp } from '../utils/format';

interface ReportsViewProps {
  db: PosDatabase;
  onToast: (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

const METHOD_COLORS: Record<string, string> = {
  Tunai: '#10b981',
  QRIS: '#2563eb',
  'Kartu Debit/Kredit': '#6366f1',
  'E-Wallet (GoPay/OVO/Dana)': '#f59e0b',
};

export const ReportsView: React.FC<ReportsViewProps> = ({ db, onToast }) => {
  const [preset, setPreset] = useState<'today' | '7d' | '30d' | 'all' | 'custom'>(
    'today'
  );
  const [fromDate, setFromDate] = useState(localDateStr());
  const [toDate, setToDate] = useState(localDateStr());
  const [outletFilter, setOutletFilter] = useState<string>(db.activeOutletId);

  const applyPreset = (p: 'today' | '7d' | '30d' | 'all') => {
    const now = new Date();
    const to = localDateStr(now);
    let from = to;
    if (p === '7d') {
      const d = new Date(now);
      d.setDate(d.getDate() - 6);
      from = localDateStr(d);
    } else if (p === '30d') {
      const d = new Date(now);
      d.setDate(d.getDate() - 29);
      from = localDateStr(d);
    } else if (p === 'all') {
      from = '2000-01-01';
    }
    setPreset(p);
    setFromDate(from);
    setToDate(to);
  };

  const report = useMemo(() => {
    const trxs = db.transactions.filter((t) => {
      if (t.status !== 'COMPLETED') return false;
      if (outletFilter !== 'ALL' && t.outletId !== outletFilter) return false;
      const d = localDateStr(t.createdAt);
      return d >= fromDate && d <= toDate;
    });

    let grossSales = 0;
    let totalDiscount = 0;
    let totalService = 0;
    let totalTax = 0;
    let netSales = 0;
    let totalCost = 0;
    const byMethod: Record<string, number> = {};
    const byOrderType: Record<string, number> = {};
    const byOutlet: Record<string, number> = {};
    const prodStats: Record<string, { qty: number; sales: number; profit: number }> =
      {};

    trxs.forEach((t) => {
      grossSales += t.subtotal;
      totalDiscount += t.discountAmount;
      totalService += t.serviceAmount;
      totalTax += t.taxAmount;
      netSales += t.total;
      totalCost += t.totalCost || 0;

      byOrderType[t.orderType] = (byOrderType[t.orderType] || 0) + t.total;
      const outName =
        db.outlets.find((o) => o.id === t.outletId)?.name || 'Outlet';
      byOutlet[outName] = (byOutlet[outName] || 0) + t.total;

      let cashPaid = 0;
      t.payments.forEach((p) => {
        if (p.method === 'Tunai') cashPaid += p.amount;
        else byMethod[p.method] = (byMethod[p.method] || 0) + p.amount;
      });
      const netCash = Math.max(0, cashPaid - (t.change || 0));
      if (netCash > 0) byMethod['Tunai'] = (byMethod['Tunai'] || 0) + netCash;

      t.items.forEach((it) => {
        if (!prodStats[it.name]) {
          prodStats[it.name] = { qty: 0, sales: 0, profit: 0 };
        }
        prodStats[it.name].qty += it.qty;
        prodStats[it.name].sales += it.lineTotal;
        prodStats[it.name].profit += it.lineTotal - (it.unitCost || 0) * it.qty;
      });
    });

    const netExcludingTaxService = Math.max(0, grossSales - totalDiscount);
    const grossProfit = netExcludingTaxService - totalCost;
    const marginPct =
      netExcludingTaxService > 0
        ? ((grossProfit / netExcludingTaxService) * 100).toFixed(1)
        : '0.0';
    const avgTrx = trxs.length > 0 ? Math.round(netSales / trxs.length) : 0;

    const isSingleDay = fromDate === toDate;
    const buckets: Record<string, number> = {};
    if (isSingleDay) {
      for (let h = 8; h <= 22; h++) {
        buckets[`${String(h).padStart(2, '0')}:00`] = 0;
      }
      trxs.forEach((t) => {
        const h = `${String(new Date(t.createdAt).getHours()).padStart(2, '0')}:00`;
        buckets[h] = (buckets[h] || 0) + t.total;
      });
    } else {
      trxs.forEach((t) => {
        const d = localDateStr(t.createdAt).slice(5);
        buckets[d] = (buckets[d] || 0) + t.total;
      });
    }

    const chartEntries = Object.entries(buckets);
    const maxBar = Math.max(1, ...chartEntries.map((e) => e[1]));
    const topProducts = Object.entries(prodStats)
      .sort((a, b) => b[1].qty - a[1].qty)
      .slice(0, 10);

    return {
      trxs,
      grossSales,
      totalDiscount,
      totalService,
      totalTax,
      netSales,
      totalCost,
      grossProfit,
      marginPct,
      avgTrx,
      byMethod,
      byOrderType,
      byOutlet,
      isSingleDay,
      chartEntries,
      maxBar,
      topProducts,
    };
  }, [db.transactions, db.outlets, outletFilter, fromDate, toDate]);

  const exportCsv = () => {
    const trxs = db.transactions.filter((t) => {
      if (outletFilter !== 'ALL' && t.outletId !== outletFilter) return false;
      const d = localDateStr(t.createdAt);
      return d >= fromDate && d <= toDate;
    });
    const rows: (string | number)[][] = [
      [
        'No Transaksi',
        'Outlet',
        'Tanggal',
        'Kasir',
        'Channel Penjualan',
        'Pelanggan',
        'Subtotal',
        'Diskon',
        'Service',
        'Pajak',
        'Total',
        'Metode Pembayaran',
        'Status',
      ],
    ];
    trxs.forEach((t) => {
      const outName = db.outlets.find((o) => o.id === t.outletId)?.name || '-';
      rows.push([
        t.id,
        outName,
        fmtDateTime(t.createdAt),
        t.cashierName,
        t.orderType,
        t.customerName,
        t.subtotal,
        t.discountAmount,
        t.serviceAmount,
        t.taxAmount,
        t.total,
        t.paymentMethod,
        t.status,
      ]);
    });
    const csv =
      '\uFEFF' +
      rows
        .map((r) =>
          r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')
        )
        .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `HWS-POS-Laporan-${fromDate}_sd_${toDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('File CSV laporan berhasil diunduh.', 'success');
  };

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'today', label: 'Hari Ini' },
            { id: '7d', label: '7 Hari' },
            { id: '30d', label: '30 Hari' },
            { id: 'all', label: 'Semua' },
          ].map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => applyPreset(b.id as 'today' | '7d' | '30d' | 'all')}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                preset === b.id
                  ? 'bg-blue-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {b.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={outletFilter}
            onChange={(e) => setOutletFilter(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
          >
            <option value="ALL">Semua Outlet (Gabungan)</option>
            {db.outlets.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} ({o.code})
              </option>
            ))}
          </select>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setPreset('custom');
              setFromDate(e.target.value);
            }}
            className="h-9 rounded-lg border border-slate-200 px-2.5 text-xs font-medium"
          />
          <span className="text-xs text-slate-400">s/d</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setPreset('custom');
              setToDate(e.target.value);
            }}
            className="h-9 rounded-lg border border-slate-200 px-2.5 text-xs font-medium"
          />
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">
            Penjualan Kotor (Gross)
          </div>
          <div className="font-mono-num mt-1.5 text-2xl font-extrabold text-slate-900">
            {rp(report.grossSales)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Diskon: -{rp(report.totalDiscount)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">
            Total Omzet (Net + Pajak/Svc)
          </div>
          <div className="font-mono-num mt-1.5 text-2xl font-extrabold text-blue-600">
            {rp(report.netSales)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Pajak {rp(report.totalTax)} · Svc {rp(report.totalService)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">
            Laba Kotor (Gross Profit)
          </div>
          <div className="font-mono-num mt-1.5 text-2xl font-extrabold text-emerald-600">
            {rp(report.grossProfit)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Margin: <strong>{report.marginPct}%</strong> · HPP {rp(report.totalCost)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">
            Jumlah Transaksi
          </div>
          <div className="font-mono-num mt-1.5 text-2xl font-extrabold text-slate-900">
            {report.trxs.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Rata-rata: {rp(report.avgTrx)} / struk
          </div>
        </div>
      </div>

      {/* Chart + Payment Breakdown */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
          <h3 className="mb-4 text-sm font-bold text-slate-900">
            Grafik Penjualan ({report.isSingleDay ? 'Per Jam' : 'Per Hari'})
          </h3>
          {report.chartEntries.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-400">
              Belum ada data penjualan pada rentang tanggal ini.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <svg
                viewBox={`0 0 ${Math.max(480, report.chartEntries.length * 42)} 210`}
                className="h-52 w-full min-w-[420px]"
              >
                <line
                  x1="30"
                  y1="175"
                  x2={Math.max(460, report.chartEntries.length * 42 - 10)}
                  y2="175"
                  stroke="#cbd5e1"
                  strokeWidth="1"
                />
                {report.chartEntries.map(([lbl, val], i) => {
                  const barW = 24;
                  const gap =
                    Math.max(450, report.chartEntries.length * 42 - 40) /
                    report.chartEntries.length;
                  const x = 35 + i * gap;
                  const h = Math.round((val / report.maxBar) * 140);
                  const y = 175 - h;
                  return (
                    <g key={lbl}>
                      <title>
                        {lbl}: {rp(val)}
                      </title>
                      <rect
                        x={x}
                        y={y}
                        width={barW}
                        height={Math.max(3, h)}
                        rx="4"
                        fill={val > 0 ? '#2563eb' : '#e2e8f0'}
                      />
                      <text
                        x={x + barW / 2}
                        y="193"
                        textAnchor="middle"
                        fontSize="10"
                        fill="#64748b"
                      >
                        {lbl}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="mb-4 text-sm font-bold text-slate-900">
            Metode Pembayaran
          </h3>
          {Object.keys(report.byMethod).length === 0 ? (
            <p className="text-xs text-slate-400">Belum ada data.</p>
          ) : (
            <div className="space-y-3">
              {Object.entries(report.byMethod).map(([m, val]) => {
                const pct =
                  report.netSales > 0
                    ? Math.round((val / report.netSales) * 100)
                    : 0;
                const col = METHOD_COLORS[m] || '#64748b';
                return (
                  <div key={m}>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="font-semibold text-slate-800">{m}</span>
                      <span className="font-mono-num text-slate-600">
                        {rp(val)} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${pct}%`, backgroundColor: col }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {outletFilter === 'ALL' && Object.keys(report.byOutlet).length > 0 && (
            <div className="mt-5 border-t border-slate-200 pt-4">
              <h4 className="mb-2 text-xs font-bold text-slate-800">
                Penjualan per Outlet
              </h4>
              <div className="space-y-1.5 text-xs">
                {Object.entries(report.byOutlet).map(([oName, val]) => (
                  <div key={oName} className="flex justify-between gap-2">
                    <span className="truncate text-slate-600">{oName}</span>
                    <strong className="font-mono-num shrink-0 text-slate-900">
                      {rp(val)}
                    </strong>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="mt-5 border-t border-slate-200 pt-4">
            <h4 className="mb-2 text-xs font-bold text-slate-800">Channel Penjualan</h4>
            <div className="space-y-1.5 text-xs">
              {Object.entries(report.byOrderType).map(([ot, val]) => (
                <div key={ot} className="flex justify-between">
                  <span className="text-slate-600">{ot}</span>
                  <strong className="font-mono-num text-slate-900">
                    {rp(val)}
                  </strong>
                </div>
              ))}
              {Object.keys(report.byOrderType).length === 0 && (
                <span className="text-slate-400">-</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Top 10 Products */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-4">
          <h3 className="text-sm font-bold text-slate-900">
            Top 10 Produk Terlaris
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">#</th>
                <th className="px-4 py-3 font-semibold">Nama Produk</th>
                <th className="px-4 py-3 text-right font-semibold">Qty Terjual</th>
                <th className="px-4 py-3 text-right font-semibold">Penjualan</th>
                <th className="px-4 py-3 text-right font-semibold">
                  Est. Laba Kotor
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {report.topProducts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Belum ada produk terjual pada rentang waktu ini.
                  </td>
                </tr>
              ) : (
                report.topProducts.map(([name, st], idx) => (
                  <tr key={name} className="hover:bg-slate-50">
                    <td className="font-mono-num px-4 py-3 text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {name}
                    </td>
                    <td className="font-mono-num px-4 py-3 text-right">
                      {st.qty}
                    </td>
                    <td className="font-mono-num px-4 py-3 text-right font-semibold">
                      {rp(st.sales)}
                    </td>
                    <td className="font-mono-num px-4 py-3 text-right font-bold text-emerald-700">
                      {rp(st.profit)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
