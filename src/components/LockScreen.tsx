import React, { useEffect, useState } from 'react';
import { Delete, ShieldCheck, Store } from 'lucide-react';
import { Outlet, PosUser } from '../types/pos';

interface LockScreenProps {
  storeName: string;
  storeLogo?: string;
  outlets: Outlet[];
  activeOutletId: string;
  onSelectOutlet: (outletId: string) => void;
  users: PosUser[];
  onUnlock: (user: PosUser) => void;
}

export const LockScreen: React.FC<LockScreenProps> = ({
  storeName,
  storeLogo,
  outlets,
  activeOutletId,
  onSelectOutlet,
  users,
  onUnlock,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  const activeOutlets = outlets.filter((o) => o.isActive);
  const selectableOutlets = activeOutlets.length > 0 ? activeOutlets : outlets;
  const currentOutlet =
    selectableOutlets.find((o) => o.id === activeOutletId) || selectableOutlets[0];

  const submitPin = (val: string) => {
    const matched = users.find((u) => u.pin === val);
    if (!matched) {
      setError('PIN tidak valid. Periksa kembali 4 digit PIN Anda.');
      setTimeout(() => {
        setPin('');
      }, 450);
      return;
    }
    if (
      matched.role !== 'Owner' &&
      matched.outletIds &&
      matched.outletIds.length > 0 &&
      currentOutlet &&
      !matched.outletIds.includes(currentOutlet.id)
    ) {
      setError(`Akun ${matched.name} tidak memiliki akses ke ${currentOutlet.name}.`);
      setTimeout(() => {
        setPin('');
      }, 450);
      return;
    }
    setPin('');
    setError('');
    onUnlock(matched);
  };

  const pressDigit = (d: string) => {
    if (pin.length >= 4) return;
    setError('');
    const next = pin + d;
    setPin(next);
    if (next.length === 4) {
      setTimeout(() => submitPin(next), 90);
    }
  };

  const backspace = () => {
    setError('');
    setPin((p) => p.slice(0, -1));
  };

  const clear = () => {
    setError('');
    setPin('');
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement &&
        document.activeElement.tagName === 'SELECT'
      ) {
        return;
      }
      if (/^[0-9]$/.test(e.key)) pressDigit(e.key);
      else if (e.key === 'Backspace') backspace();
      else if (e.key === 'Escape') clear();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900 p-5">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-2xl">
        <div className="text-center">
          {storeLogo ? (
            <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm">
              <img
                src={storeLogo}
                alt={storeName}
                className="max-h-full max-w-full object-contain"
              />
            </div>
          ) : (
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-xl bg-blue-600 text-lg font-extrabold tracking-tight text-white">
              {(storeName || 'HWS')
                .trim()
                .split(/\s+/)[0]
                ?.slice(0, 3)
                .toUpperCase() || 'HWS'}
            </div>
          )}
          <h1 className="text-xl font-extrabold text-slate-900">{storeName}</h1>
          <div className="mt-3">
            <label className="mb-1 flex items-center justify-center gap-1.5 text-[11px] font-semibold text-slate-500">
              <Store className="h-3.5 w-3.5 text-blue-600" />
              <span>Outlet Aktif</span>
            </label>
            <select
              value={currentOutlet?.id || ''}
              onChange={(e) => {
                setError('');
                onSelectOutlet(e.target.value);
              }}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center text-xs font-semibold text-slate-800 focus:border-blue-600 focus:outline-none"
            >
              {selectableOutlets.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} ({o.code})
                </option>
              ))}
            </select>
          </div>
          <p className="mt-4 text-sm font-medium text-slate-600">
            Masukkan 4 digit PIN Kasir atau Owner
          </p>
        </div>

        <div className="my-5 flex justify-center gap-3.5">
          {[0, 1, 2, 3].map((idx) => {
            const filled = idx < pin.length;
            return (
              <div
                key={idx}
                className={`h-4 w-4 rounded-full border-2 transition-transform duration-150 ${
                  error
                    ? 'border-red-500 bg-red-500'
                    : filled
                      ? 'scale-110 border-blue-600 bg-blue-600'
                      : 'border-slate-300 bg-white'
                }`}
              />
            );
          })}
        </div>

        <div className="mb-3 min-h-[20px] text-center text-xs font-semibold text-red-600">
          {error}
        </div>

        <div className="mx-auto grid max-w-[280px] grid-cols-3 gap-2.5">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => pressDigit(digit)}
              className="h-13 rounded-xl border border-slate-200 bg-slate-50 text-xl font-bold text-slate-900 transition-colors hover:border-blue-300 hover:bg-blue-50 active:scale-95"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            onClick={clear}
            className="h-13 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 active:scale-95"
          >
            Hapus
          </button>
          <button
            type="button"
            onClick={() => pressDigit('0')}
            className="h-13 rounded-xl border border-slate-200 bg-slate-50 text-xl font-bold text-slate-900 transition-colors hover:border-blue-300 hover:bg-blue-50 active:scale-95"
          >
            0
          </button>
          <button
            type="button"
            onClick={backspace}
            aria-label="Hapus satu digit"
            className="flex h-13 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-slate-100 active:scale-95"
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-6 border-t border-slate-200 pt-4">
          <div className="mb-2.5 flex items-center justify-center gap-1.5 text-xs font-medium text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 text-blue-600" />
            <span>Akses Cepat Akun Demo</span>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {users.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => submitPin(u.pin)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700"
              >
                {u.name} · {u.role} ·{' '}
                <span className="font-mono-num font-bold">{u.pin}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
