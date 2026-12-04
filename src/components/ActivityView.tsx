import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { PosDatabase, PosUser, Transaction } from '../types/pos';
import { fmtDateTime, rp } from '../utils/format';
import { Modal } from './Modal';

interface ActivityViewProps {
  db: PosDatabase;
  currentUser: PosUser;
  onViewReceipt: (trx: Transaction) => void;
  onVoidTransaction: (trxId: string, reason: string) => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

const METHODS = ['ALL', 'Tunai', 'QRIS', 'Kartu', 'E-Wallet', 'Split'];

export const ActivityView: React.FC<ActivityViewProps> = ({
  db,
  currentUser,
  onViewReceipt,
  onVoidTransaction,
  onToast,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'COMPLETED' | 'VOID'>('ALL');
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [scopeAllOutlets, setScopeAllOutlets] = useState(false);

  const [voidTarget, setVoidTarget] = useState<Transaction | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [ownerPin, setOwnerPin] = useState('');

  const isOwner = currentUser.role === 'Owner';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.transactions.filter((t) => {
      const matchOutlet =
        (isOwner && scopeAllOutlets) || t.outletId === db.activeOutletId;
      const matchQ =
        !q ||
        t.id.toLowerCase().includes(q) ||
        t.customerName.toLowerCase().includes(q) ||
        t.cashierName.toLowerCase().includes(q);
      const matchSt = statusFilter === 'ALL' || t.status === statusFilter;
      const matchM =
        methodFilter === 'ALL' || t.paymentMethod.includes(methodFilter);
      return matchOutlet && matchQ && matchSt && matchM;
    });
  }, [
    db.transactions,
    db.activeOutletId,
    isOwner,
    scopeAllOutlets,
    search,
    statusFilter,
    methodFilter,
  ]);

  const needOwnerPin = currentUser.role !== 'Owner';

  const confirmVoid = () => {
    if (!voidTarget) return;
    if (!voidReason.trim()) {
      onToast('Alasan Void wajib diisi.', 'error');
      return;
    }
    if (needOwnerPin) {
      const valid = db.users.some(
        (u) => u.role === 'Owner' && u.pin === ownerPin.trim()
      );
      if (!valid) {
        onToast('PIN Otorisasi Owner tidak valid.', 'error');
        return;
      }
    }
    onVoidTransaction(voidTarget.id, voidReason.trim());
    setVoidTarget(null);
    setVoidReason('');
    setOwnerPin('');
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-4">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari No. Struk, Pelanggan, atau Kasir..."
            className="h-9 w-full rounded-lg border border-slate-200 pr-3 pl-9 text-sm focus:border-blue-600 focus:outline-none"
          />
        </div>
        {isOwner && db.outlets.length > 1 && (
          <select
            value={scopeAllOutlets ? 'ALL' : 'CURRENT'}
            onChange={(e) => setScopeAllOutlets(e.target.value === 'ALL')}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
          >
            <option value="CURRENT">Outlet Aktif Saja</option>
            <option value="ALL">Semua Outlet</option>
          </select>
        )}
        <select
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as 'ALL' | 'COMPLETED' | 'VOID')
          }
          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
        >
          <option value="ALL">Semua Status</option>
          <option value="COMPLETED">Berhasil</option>
          <option value="VOID">Void / Batal</option>
        </select>
        <select
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
        >
          {METHODS.map((m) => (
            <option key={m} value={m}>
              {m === 'ALL' ? 'Semua Metode Bayar' : m}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
            <tr>
              <th className="px-4 py-3 font-semibold">No. Transaksi</th>
              <th className="px-4 py-3 font-semibold">Waktu</th>
              {isOwner && scopeAllOutlets && (
                <th className="px-4 py-3 font-semibold">Outlet</th>
              )}
              <th className="px-4 py-3 font-semibold">Tipe / Pelanggan</th>
              <th className="px-4 py-3 font-semibold">Kasir</th>
              <th className="px-4 py-3 font-semibold">Pembayaran</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 text-right font-semibold">Total</th>
              <th className="px-4 py-3 text-right font-semibold">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td
                  colSpan={isOwner && scopeAllOutlets ? 9 : 8}
                  className="px-4 py-12 text-center text-sm text-slate-500"
                >
                  Tidak ada transaksi yang ditemukan.
                </td>
              </tr>
            ) : (
              filtered.map((t) => {
                const outlet = db.outlets.find((o) => o.id === t.outletId);
                return (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="font-mono-num px-4 py-3 font-bold text-blue-600 whitespace-nowrap">
                      {t.id}
                    </td>
                    <td className="font-mono-num px-4 py-3 text-slate-600 whitespace-nowrap">
                      {fmtDateTime(t.createdAt)}
                    </td>
                    {isOwner && scopeAllOutlets && (
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        {outlet?.code || '-'}
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">
                        {t.orderType}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {t.customerName}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{t.cashierName}</td>
                    <td className="px-4 py-3 text-slate-700">{t.paymentMethod}</td>
                    <td className="px-4 py-3">
                      {t.status === 'COMPLETED' ? (
                        <span className="font-semibold text-emerald-700">
                          Berhasil
                        </span>
                      ) : (
                        <span
                          className="font-semibold text-red-600"
                          title={t.voidReason}
                        >
                          VOID · {t.voidReason}
                        </span>
                      )}
                    </td>
                    <td className="font-mono-num px-4 py-3 text-right font-bold text-slate-900 whitespace-nowrap">
                      {rp(t.total)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onViewReceipt(t)}
                        className="mr-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        Struk
                      </button>
                      {t.status === 'COMPLETED' && (
                        <button
                          type="button"
                          onClick={() => {
                            setVoidTarget(t);
                            setVoidReason('');
                            setOwnerPin('');
                          }}
                          className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                        >
                          Void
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

      {voidTarget && (
        <Modal
          title={`Void Transaksi ${voidTarget.id}`}
          size="sm"
          onClose={() => setVoidTarget(null)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={confirmVoid}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                Konfirmasi Void
              </button>
            </>
          }
        >
          <p className="mb-3 text-xs text-slate-600">
            Membatalkan transaksi senilai{' '}
            <strong className="font-mono-num text-slate-900">
              {rp(voidTarget.total)}
            </strong>{' '}
            akan mengembalikan stok produk dan poin pelanggan.
          </p>
          <div className="mb-3">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Alasan Void / Pembatalan*
            </label>
            <input
              type="text"
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="Contoh: Salah input barang / Pelanggan batal"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          {needOwnerPin && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                PIN Otorisasi Owner (Diperlukan untuk Kasir)
              </label>
              <input
                type="password"
                maxLength={4}
                value={ownerPin}
                onChange={(e) => setOwnerPin(e.target.value)}
                placeholder="4 digit PIN Owner"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
          )}
        </Modal>
      )}
    </div>
  );
};
