import React from 'react';
import { CheckCircle2, MessageSquare, Printer } from 'lucide-react';
import { StoreSettings, Transaction } from '../types/pos';
import { fmtDateTime, rp } from '../utils/format';
import { Modal } from './Modal';

interface ReceiptPaperProps {
  trx: Transaction;
  settings: StoreSettings;
  copyLabel?: string;
}

export const ReceiptPaper: React.FC<ReceiptPaperProps> = ({
  trx,
  settings,
  copyLabel,
}) => {
  const is80 = settings.receiptWidth === '80mm';
  const showStoreName = settings.receiptShowStoreName ?? true;
  const showAddress = settings.receiptShowAddress ?? true;
  const showCashier = settings.receiptShowCashier ?? true;
  const showCustomer = settings.receiptShowCustomer ?? true;
  const logoHeightClass =
    settings.receiptLogoSize === 'sm'
      ? 'max-h-12 max-w-[140px]'
      : settings.receiptLogoSize === 'lg'
        ? 'max-h-24 max-w-[240px]'
        : 'max-h-16 max-w-[190px]';

  return (
    <div
      className={`receipt-paper mx-auto rounded-md border border-slate-300 bg-white p-4 font-mono text-[12px] leading-snug text-black shadow-sm ${
        is80 ? 'w80 w-[340px]' : 'w-[285px]'
      }`}
    >
      <div className="text-center">
        {settings.receiptLogo && (
          <div className="mb-2 flex justify-center">
            <img
              src={settings.receiptLogo}
              alt={settings.outletName}
              className={`object-contain ${logoHeightClass} ${
                settings.receiptLogoGrayscale ? 'grayscale contrast-125' : ''
              }`}
            />
          </div>
        )}
        {showStoreName && (
          <div className="text-[15px] font-bold">{settings.storeName}</div>
        )}
        <div className={showStoreName ? '' : 'text-[15px] font-bold'}>
          {settings.outletName}
        </div>
        {showAddress && settings.address && (
          <div className="text-[11px]">{settings.address}</div>
        )}
        {showAddress && settings.phone && (
          <div className="text-[11px]">Telp: {settings.phone}</div>
        )}
        {settings.receiptHeaderNote && (
          <div className="mt-1 whitespace-pre-line text-[11px]">
            {settings.receiptHeaderNote}
          </div>
        )}
      </div>

      <div className="my-2 border-t border-dashed border-slate-500" />

      <div className="flex justify-between gap-2">
        <span>No.</span>
        <span className="font-semibold">{trx.id}</span>
      </div>
      <div className="flex justify-between gap-2">
        <span>Tanggal</span>
        <span>{fmtDateTime(trx.createdAt)}</span>
      </div>
      {showCashier && (
        <>
          <div className="flex justify-between gap-2">
            <span>Kasir</span>
            <span>{trx.cashierName}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Channel</span>
            <span>{trx.orderType}</span>
          </div>
        </>
      )}
      {showCustomer && (
        <div className="flex justify-between gap-2">
          <span>Pelanggan</span>
          <span>{trx.customerName}</span>
        </div>
      )}

      {trx.status === 'VOID' && (
        <div className="my-2 border border-black py-1 text-center font-bold">
          *** TRANSAKSI VOID / BATAL ***
        </div>
      )}

      <div className="my-2 border-t border-dashed border-slate-500" />

      <div className="space-y-1.5">
        {trx.items.map((it, idx) => (
          <div key={idx}>
            <div className="font-bold">
              {it.name} {it.variantName ? `(${it.variantName})` : ''}
            </div>
            {it.modifiers && it.modifiers.length > 0 && (
              <div className="pl-2 text-[11px]">
                + {it.modifiers.map((m) => m.name).join(', ')}
              </div>
            )}
            {it.note && (
              <div className="pl-2 text-[11px]">Catatan: {it.note}</div>
            )}
            <div className="flex justify-between">
              <span className="pl-2">
                {it.qty} x {rp(it.unitPrice)}
              </span>
              <span>{rp(it.lineTotal)}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="my-2 border-t border-dashed border-slate-500" />

      <div className="flex justify-between">
        <span>Subtotal</span>
        <span>{rp(trx.subtotal)}</span>
      </div>
      {trx.discountAmount > 0 && (
        <div className="flex justify-between">
          <span>{trx.discountLabel || 'Diskon'}</span>
          <span>-{rp(trx.discountAmount)}</span>
        </div>
      )}
      {trx.serviceAmount > 0 && (
        <div className="flex justify-between">
          <span>{settings.serviceName}</span>
          <span>{rp(trx.serviceAmount)}</span>
        </div>
      )}
      {trx.taxAmount > 0 && (
        <div className="flex justify-between">
          <span>{settings.taxName}</span>
          <span>{rp(trx.taxAmount)}</span>
        </div>
      )}

      <div className="my-2 border-t border-dashed border-slate-500" />

      <div className="flex justify-between text-[14px] font-bold">
        <span>TOTAL</span>
        <span>{rp(trx.total)}</span>
      </div>
      {trx.payments.map((p, idx) => (
        <div key={idx} className="flex justify-between">
          <span>Bayar ({p.method})</span>
          <span>{rp(p.amount)}</span>
        </div>
      ))}
      <div className="flex justify-between">
        <span>Kembalian</span>
        <span>{rp(trx.change)}</span>
      </div>

      <div className="my-2 border-t border-dashed border-slate-500" />

      <div className="whitespace-pre-line text-center text-[11px]">
        {settings.receiptFooter}
      </div>

      {copyLabel && (
        <div className="mt-2 text-center text-[10px] font-bold tracking-wide uppercase">
          — {copyLabel} —
        </div>
      )}
    </div>
  );
};

interface ReceiptModalProps {
  trx: Transaction;
  settings: StoreSettings;
  isSuccess?: boolean;
  onPrint: (trx: Transaction) => void;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  trx,
  settings,
  isSuccess = false,
  onPrint,
  onClose,
}) => {
  const handleWhatsApp = () => {
    const lines = [
      `*${settings.storeName}*`,
      settings.outletName,
      `No: ${trx.id}`,
      `Tgl: ${fmtDateTime(trx.createdAt)}`,
      '------------------------',
      ...trx.items.map(
        (i) =>
          `${i.qty}x ${i.name}${i.variantName ? ` (${i.variantName})` : ''} = ${rp(i.lineTotal)}`
      ),
      '------------------------',
      `Subtotal: ${rp(trx.subtotal)}`,
      trx.discountAmount > 0 ? `Diskon: -${rp(trx.discountAmount)}` : null,
      trx.serviceAmount > 0 ? `${settings.serviceName}: ${rp(trx.serviceAmount)}` : null,
      trx.taxAmount > 0 ? `${settings.taxName}: ${rp(trx.taxAmount)}` : null,
      `*TOTAL: ${rp(trx.total)}*`,
      `Metode: ${trx.paymentMethod}`,
      'Terima kasih!',
    ]
      .filter(Boolean)
      .join('\n');

    window.open('https://wa.me/?text=' + encodeURIComponent(lines), '_blank', 'noopener,noreferrer');
  };

  return (
    <Modal
      title={isSuccess ? 'Transaksi Selesai' : `Detail Struk · ${trx.id}`}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={handleWhatsApp}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Kirim WA
          </button>
          <button
            type="button"
            onClick={() => onPrint(trx)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Printer className="h-3.5 w-3.5" />
            Cetak Struk ({settings.receiptWidth}
            {settings.receiptCopies === 2 ? ' · 2x' : ''})
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            Selesai
          </button>
        </>
      }
    >
      {isSuccess && (
        <div className="mb-4 text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <h4 className="text-base font-bold text-emerald-700">Pembayaran Berhasil!</h4>
          <p className="mt-1 text-sm text-slate-600">
            Kembalian:{' '}
            <strong className="font-mono-num text-lg text-slate-900">{rp(trx.change)}</strong>
          </p>
        </div>
      )}
      <div className="overflow-x-auto rounded-xl bg-slate-100 p-3">
        <ReceiptPaper trx={trx} settings={settings} />
      </div>
    </Modal>
  );
};
