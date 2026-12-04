import React, { useState } from 'react';
import { Minus, Plus, Receipt, Split, Trash2 } from 'lucide-react';
import { OpenBill, PosDatabase, SplitItemPlan } from '../types/pos';
import {
  calculateTotals,
  fmtTime,
  getEffectiveSettings,
  rp,
} from '../utils/format';
import { Modal } from './Modal';

interface OpenBillsViewProps {
  db: PosDatabase;
  onLoadBill: (bill: OpenBill) => void;
  onSplitBill: (bill: OpenBill, plan: SplitItemPlan[]) => void;
  onDeleteBill: (billId: string) => void;
  onGoToPos: () => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const OpenBillsView: React.FC<OpenBillsViewProps> = ({
  db,
  onLoadBill,
  onSplitBill,
  onDeleteBill,
  onGoToPos,
  onToast,
}) => {
  const [splitTarget, setSplitTarget] = useState<OpenBill | null>(null);
  const [splitQtys, setSplitQtys] = useState<number[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<OpenBill | null>(null);

  const effectiveSettings = getEffectiveSettings(db);
  const outletBills = db.openBills.filter(
    (b) => b.outletId === db.activeOutletId
  );

  const openSplitDialog = (bill: OpenBill) => {
    setSplitTarget(bill);
    setSplitQtys(bill.items.map(() => 0));
  };

  const confirmSplit = () => {
    if (!splitTarget) return;
    const plan: SplitItemPlan[] = [];
    splitQtys.forEach((q, idx) => {
      if (q > 0) plan.push({ indexInBill: idx, qty: q });
    });
    if (plan.length === 0) {
      onToast('Pilih minimal 1 item untuk dipisah (Split Bill).', 'warning');
      return;
    }
    onSplitBill(splitTarget, plan);
    setSplitTarget(null);
  };

  if (outletBills.length === 0) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-10 text-center">
        <Receipt className="mx-auto mb-3 h-10 w-10 text-slate-300" />
        <h3 className="text-base font-bold text-slate-900">
          Belum Ada Pesanan Tertunda
        </h3>
        <p className="mt-1.5 text-sm text-slate-500">
          Pesanan yang disimpan sementara di {effectiveSettings.outletName} akan tampil di halaman ini.
        </p>
        <button
          type="button"
          onClick={onGoToPos}
          className="mt-5 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
        >
          Kembali ke Kasir
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {outletBills.map((bill) => {
          const totals = calculateTotals(
            bill.items,
            bill.discount,
            effectiveSettings
          );
          const itemCount = bill.items.reduce((s, i) => s + i.qty, 0);
          const cust = db.customers.find((c) => c.id === bill.customerId);

          return (
            <div
              key={bill.id}
              className="flex flex-col rounded-xl border border-slate-200 bg-white p-5"
            >
              <div className="mb-3 flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">{bill.name}</h3>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {bill.orderType} · {fmtTime(bill.createdAt)} · {itemCount} item
                  </div>
                  {cust && (
                    <div className="mt-1 text-xs font-medium text-blue-600">
                      Pelanggan: {cust.name}
                    </div>
                  )}
                </div>
              </div>

              <div className="mb-3 flex-1 space-y-1.5 border-y border-slate-100 py-3 text-xs">
                {bill.items.map((it, idx) => (
                  <div key={idx} className="flex justify-between gap-2 text-slate-700">
                    <span>
                      {it.qty}x {it.name}
                      {it.variantName ? ` (${it.variantName})` : ''}
                    </span>
                    <span className="font-mono-num shrink-0 font-medium">
                      {rp(it.unitPrice * it.qty)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mb-4 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">
                  Total Tagihan
                </span>
                <span className="font-mono-num text-lg font-extrabold text-blue-600">
                  {rp(totals.total)}
                </span>
              </div>

              <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
                <button
                  type="button"
                  onClick={() => onLoadBill(bill)}
                  className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
                >
                  Buka / Bayar
                </button>
                <button
                  type="button"
                  onClick={() => openSplitDialog(bill)}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Split className="h-3.5 w-3.5" />
                  Split Bill
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(bill)}
                  title="Hapus Bill"
                  className="flex items-center justify-center rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {splitTarget && (
        <Modal
          title="Split Bill (Pisah Tagihan)"
          onClose={() => setSplitTarget(null)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setSplitTarget(null)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={confirmSplit}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Muat Item Terpilih ke Kasir
              </button>
            </>
          }
        >
          <p className="mb-3 text-xs text-slate-600">
            Pilih jumlah item dari <strong>{splitTarget.name}</strong> yang ingin dibayar terpisah:
          </p>
          <div className="space-y-2">
            {splitTarget.items.map((it, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between rounded-lg border border-slate-200 p-3"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {it.name}
                  </div>
                  <div className="font-mono-num text-xs text-slate-500">
                    Tersedia: {it.qty} · {rp(it.unitPrice)}
                  </div>
                </div>
                <div className="inline-flex items-center overflow-hidden rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() =>
                      setSplitQtys((prev) =>
                        prev.map((q, i) => (i === idx ? Math.max(0, q - 1) : q))
                      )
                    }
                    className="flex h-8 w-8 items-center justify-center hover:bg-slate-100"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="font-mono-num w-8 text-center text-xs font-bold">
                    {splitQtys[idx] || 0}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSplitQtys((prev) =>
                        prev.map((q, i) =>
                          i === idx ? Math.min(it.qty, q + 1) : q
                        )
                      )
                    }
                    className="flex h-8 w-8 items-center justify-center hover:bg-slate-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Modal>
      )}

      {deleteTarget && (
        <Modal
          title="Hapus Open Bill?"
          size="sm"
          onClose={() => setDeleteTarget(null)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteBill(deleteTarget.id);
                  setDeleteTarget(null);
                }}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                Hapus Bill
              </button>
            </>
          }
        >
          <p className="text-sm text-slate-600">
            Pesanan tersimpan <strong>{deleteTarget.name}</strong> akan dihapus permanen.
          </p>
        </Modal>
      )}
    </>
  );
};
