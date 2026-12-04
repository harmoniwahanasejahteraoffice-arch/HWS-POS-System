import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Link2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { APPS_SCRIPT_TEMPLATE, AppsScriptLink } from '../services/googleSheets';
import { fmtDateTime } from '../utils/format';

interface AppsScriptSyncCardProps {
  title: string;
  defaultTabName: string;
  link: AppsScriptLink | null;
  isSyncing: boolean;
  onConnect: (webhookUrl: string, sheetName: string) => Promise<void>;
  onDisconnect: () => void;
  onToggleAutoSync: (enabled: boolean) => void;
  onPushNow: () => Promise<void>;
  onPullNow?: () => Promise<void>;
  extraActions?: React.ReactNode;
}

export const AppsScriptSyncCard: React.FC<AppsScriptSyncCardProps> = ({
  title,
  defaultTabName,
  link,
  isSyncing,
  onConnect,
  onDisconnect,
  onToggleAutoSync,
  onPushNow,
  onPullNow,
  extraActions,
}) => {
  const [webhookInput, setWebhookInput] = useState('');
  const [tabInput, setTabInput] = useState(defaultTabName);
  const [guideOpen, setGuideOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_TEMPLATE);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/40 p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <span>{title} · 100% Gratis Tanpa Billing</span>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-600">
            Terhubung langsung ke Google Sheet pribadi Anda menggunakan Google Apps Script gratis (tanpa proyek Google Cloud, tanpa API key, tanpa biaya server).
          </p>
        </div>

        <button
          type="button"
          onClick={() => setGuideOpen((v) => !v)}
          className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50"
        >
          {guideOpen ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              Tutup Panduan Script
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              Cara Buat Link Gratis (1 Menit)
            </>
          )}
        </button>
      </div>

      {guideOpen && (
        <div className="space-y-2.5 rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-700">
          <ol className="list-decimal space-y-1 pl-4 text-[11px] leading-relaxed">
            <li>
              Buka Google Sheet Anda di <strong>sheets.google.com</strong> (akun Gmail biasa / gratis).
            </li>
            <li>
              Klik menu <strong>Ekstensi &rarr; Apps Script</strong>, hapus isi editor lalu tempel kode di bawah ini.
            </li>
            <li>
              Klik <strong>Terapkan &rarr; Deployment baru &rarr; Aplikasi web</strong>, atur <em>Yang memiliki akses</em> ke <strong>Siapa saja (Anyone)</strong>, lalu klik <strong>Terapkan</strong>.
            </li>
            <li>
              Salin <strong>URL Aplikasi web</strong> (berakhiran <code className="rounded bg-slate-100 px-1">/exec</code>) dan tempel ke kolom di bawah.
            </li>
          </ol>

          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px] font-semibold text-slate-600">
              Kode Google Apps Script:
            </span>
            <button
              type="button"
              onClick={handleCopyScript}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3 text-emerald-600" />
                  Tersalin
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  Salin Script
                </>
              )}
            </button>
          </div>
          <pre className="max-h-40 overflow-auto rounded-lg border border-slate-200 bg-slate-900 p-2.5 font-mono text-[10px] leading-relaxed text-slate-100">
            {APPS_SCRIPT_TEMPLATE}
          </pre>
        </div>
      )}

      {!link ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="url"
            value={webhookInput}
            onChange={(e) => setWebhookInput(e.target.value)}
            placeholder="Tempel URL Web App Apps Script (https://script.google.com/macros/s/.../exec)"
            className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs focus:border-emerald-600 focus:outline-none"
          />
          <input
            type="text"
            value={tabInput}
            onChange={(e) => setTabInput(e.target.value)}
            placeholder="Nama Tab"
            className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs focus:border-emerald-600 focus:outline-none sm:w-40"
          />
          <button
            type="button"
            disabled={!webhookInput.trim() || isSyncing}
            onClick={() => onConnect(webhookInput, tabInput.trim() || defaultTabName)}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
          >
            <Link2 className="h-3.5 w-3.5" />
            Hubungkan Gratis
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-white p-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-900">{link.label}</span>
              <span className="text-[11px] text-slate-500">Tab: {link.sheetName}</span>
            </div>
            <div className="mt-0.5 truncate text-[10px] text-slate-400 max-w-md">
              {link.webhookUrl}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Sinkronisasi terakhir:{' '}
              <strong className="text-slate-700">
                {link.lastSyncedAt ? fmtDateTime(link.lastSyncedAt) : 'Belum pernah'}
              </strong>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={link.autoSync}
                onChange={(e) => onToggleAutoSync(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              Auto-Sync
            </label>

            {extraActions}

            <button
              type="button"
              disabled={isSyncing}
              onClick={onPushNow}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              Sync ke Sheet
            </button>

            {onPullNow && (
              <button
                type="button"
                disabled={isSyncing}
                onClick={onPullNow}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Tarik dari Sheet
              </button>
            )}

            <button
              type="button"
              onClick={onDisconnect}
              className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
            >
              Putus Link
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
