import React, { useEffect, useRef, useState } from 'react';
import { Calendar, ChevronDown } from 'lucide-react';
import { localDateStr } from '../utils/format';

export type DateRangePreset =
  | 'today'
  | 'yesterday'
  | '7d'
  | '30d'
  | 'month'
  | 'all'
  | 'custom';

export interface DateRangeValue {
  preset: DateRangePreset;
  fromDate: string;
  toDate: string;
}

interface DateRangePickerProps {
  value: DateRangeValue;
  onChange: (next: DateRangeValue) => void;
}

const PRESET_OPTIONS: { id: Exclude<DateRangePreset, 'custom'>; label: string }[] = [
  { id: 'today', label: 'Hari Ini' },
  { id: 'yesterday', label: 'Kemarin' },
  { id: '7d', label: '7 Hari Terakhir' },
  { id: '30d', label: '30 Hari Terakhir' },
  { id: 'month', label: 'Bulan Ini' },
  { id: 'all', label: 'Semua Periode' },
];

export function computePresetRange(
  preset: Exclude<DateRangePreset, 'custom'>
): DateRangeValue {
  const now = new Date();
  const today = localDateStr(now);

  if (preset === 'today') {
    return { preset, fromDate: today, toDate: today };
  }
  if (preset === 'yesterday') {
    const d = new Date(now);
    d.setDate(d.getDate() - 1);
    const y = localDateStr(d);
    return { preset, fromDate: y, toDate: y };
  }
  if (preset === '7d') {
    const d = new Date(now);
    d.setDate(d.getDate() - 6);
    return { preset, fromDate: localDateStr(d), toDate: today };
  }
  if (preset === '30d') {
    const d = new Date(now);
    d.setDate(d.getDate() - 29);
    return { preset, fromDate: localDateStr(d), toDate: today };
  }
  if (preset === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { preset, fromDate: localDateStr(start), toDate: today };
  }
  return { preset: 'all', fromDate: '2000-01-01', toDate: today };
}

function formatShortDateId(dateStr: string): string {
  if (!dateStr) return '-';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const DateRangePicker: React.FC<DateRangePickerProps> = ({
  value,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const [draftFrom, setDraftFrom] = useState(value.fromDate);
  const [draftTo, setDraftTo] = useState(value.toDate);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraftFrom(value.fromDate);
    setDraftTo(value.toDate);
  }, [value.fromDate, value.toDate]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const activePresetLabel =
    PRESET_OPTIONS.find((p) => p.id === value.preset)?.label || 'Periode Kustom';

  const displayRange =
    value.preset === 'all'
      ? 'Semua Waktu'
      : value.fromDate === value.toDate
        ? formatShortDateId(value.fromDate)
        : `${formatShortDateId(value.fromDate)} – ${formatShortDateId(value.toDate)}`;

  const handleApplyCustom = () => {
    const safeFrom = draftFrom || localDateStr();
    const safeTo = draftTo || safeFrom;
    if (safeFrom <= safeTo) {
      onChange({ preset: 'custom', fromDate: safeFrom, toDate: safeTo });
    } else {
      onChange({ preset: 'custom', fromDate: safeTo, toDate: safeFrom });
    }
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Pilih periode tanggal laporan"
        className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
          open
            ? 'border-blue-600 bg-blue-50 text-blue-700'
            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
        }`}
      >
        <Calendar className="h-3.5 w-3.5 text-blue-600" />
        <span className="text-slate-900">{activePresetLabel}</span>
        <span className="text-slate-300">|</span>
        <span className="font-mono-num text-slate-600">{displayRange}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div className="absolute left-0 z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-3.5 shadow-lg">
          <div className="mb-2 text-[11px] font-bold tracking-wide text-slate-400 uppercase">
            Pilih Periode Cepat
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {PRESET_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onChange(computePresetRange(opt.id));
                  setOpen(false);
                }}
                className={`rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                  value.preset === opt.id
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="mt-3.5 border-t border-slate-200 pt-3">
            <div className="mb-2 text-[11px] font-bold tracking-wide text-slate-400 uppercase">
              Rentang Tanggal Kustom
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  Dari Tanggal
                </label>
                <input
                  type="date"
                  value={draftFrom}
                  onChange={(e) => setDraftFrom(e.target.value)}
                  className="font-mono-num h-9 w-full rounded-lg border border-slate-200 px-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  Sampai Tanggal
                </label>
                <input
                  type="date"
                  value={draftTo}
                  onChange={(e) => setDraftTo(e.target.value)}
                  className="font-mono-num h-9 w-full rounded-lg border border-slate-200 px-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleApplyCustom}
                className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Terapkan Periode
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
