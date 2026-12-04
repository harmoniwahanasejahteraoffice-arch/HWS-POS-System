import React, { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { Customer, PosDatabase } from '../types/pos';
import { rp, uid } from '../utils/format';
import { Modal } from './Modal';

interface CustomersViewProps {
  db: PosDatabase;
  onSaveCustomer: (customer: Customer, isNew: boolean) => void;
  onDeleteCustomer: (id: string) => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

const SALES_CHANNELS = [
  'Beli di Toko',
  'WhatsApp / Chat',
  'Marketplace (Shopee / Tokopedia)',
  'TikTok Shop',
  'Instagram',
  'Pengiriman / Kurir',
  'Reseller / Grosir',
  'Lainnya',
];

export const CustomersView: React.FC<CustomersViewProps> = ({
  db,
  onSaveCustomer,
  onDeleteCustomer,
  onToast,
}) => {
  const [search, setSearch] = useState('');
  const [outletFilter, setOutletFilter] = useState<string>('ALL');
  const [channelFilter, setChannelFilter] = useState<string>('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [originOutletId, setOriginOutletId] = useState(db.activeOutletId);
  const [salesChannel, setSalesChannel] = useState('Beli di Toko');
  const [points, setPoints] = useState(0);

  const availableChannels = useMemo(() => {
    const set = new Set<string>(SALES_CHANNELS);
    db.customers.forEach((c) => {
      if (c.salesChannel) set.add(c.salesChannel);
    });
    return Array.from(set);
  }, [db.customers]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.customers.filter((c) => {
      const custOutlet = c.originOutletId || db.activeOutletId;
      const custChannel = c.salesChannel || 'Beli di Toko';
      const matchOutlet = outletFilter === 'ALL' || custOutlet === outletFilter;
      const matchChannel =
        channelFilter === 'ALL' || custChannel === channelFilter;
      const matchQ =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        custChannel.toLowerCase().includes(q);
      return matchOutlet && matchChannel && matchQ;
    });
  }, [db.customers, db.activeOutletId, search, outletFilter, channelFilter]);

  const openForm = (c?: Customer) => {
    if (c) {
      setEditing(c);
      setName(c.name);
      setPhone(c.phone);
      setEmail(c.email);
      setOriginOutletId(c.originOutletId || db.activeOutletId);
      setSalesChannel(c.salesChannel || 'Beli di Toko');
      setPoints(c.points);
    } else {
      setEditing(null);
      setName('');
      setPhone('');
      setEmail('');
      setOriginOutletId(db.activeOutletId);
      setSalesChannel('Beli di Toko');
      setPoints(0);
    }
    setFormOpen(true);
  };

  const handleSave = () => {
    if (!name.trim()) {
      onToast('Nama pelanggan wajib diisi.', 'error');
      return;
    }
    const cust: Customer = editing
      ? {
          ...editing,
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          originOutletId,
          salesChannel: salesChannel.trim() || 'Beli di Toko',
          points: Math.max(0, points),
        }
      : {
          id: uid('cust'),
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          originOutletId,
          salesChannel: salesChannel.trim() || 'Beli di Toko',
          points: 0,
          visits: 0,
          totalSpent: 0,
        };
    onSaveCustomer(cust, !editing);
    setFormOpen(false);
  };

  const getOutletDisplay = (outletId?: string) => {
    if (!outletId) return 'Outlet Utama';
    const found = db.outlets.find((o) => o.id === outletId);
    return found ? `${found.name} (${found.code})` : outletId;
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <h3 className="mr-2 text-sm font-bold text-slate-900 whitespace-nowrap">
            Database Pelanggan ({filteredCustomers.length})
          </h3>
          <div className="relative min-w-[180px] flex-1 max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, HP, channel..."
              className="h-9 w-full rounded-lg border border-slate-200 pr-3 pl-9 text-xs focus:border-blue-600 focus:outline-none"
            />
          </div>
          <select
            value={outletFilter}
            onChange={(e) => setOutletFilter(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
          >
            <option value="ALL">Semua Asal Outlet</option>
            {db.outlets.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} ({o.code})
              </option>
            ))}
          </select>
          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
          >
            <option value="ALL">Semua Sales Channel</option>
            {availableChannels.map((ch) => (
              <option key={ch} value={ch}>
                {ch}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => openForm()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Tambah Pelanggan
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
            <tr>
              <th className="px-4 py-3 font-semibold">Nama Pelanggan</th>
              <th className="px-4 py-3 font-semibold">No. HP / WhatsApp</th>
              <th className="px-4 py-3 font-semibold">Email</th>
              <th className="px-4 py-3 font-semibold">Asal Outlet / Sales Channel</th>
              <th className="px-4 py-3 text-right font-semibold">Kunjungan</th>
              <th className="px-4 py-3 text-right font-semibold">Poin Loyalitas</th>
              <th className="px-4 py-3 text-right font-semibold">Total Belanja</th>
              <th className="px-4 py-3 text-right font-semibold">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredCustomers.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                  Belum ada data pelanggan yang sesuai filter.
                </td>
              </tr>
            ) : (
              filteredCustomers.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-semibold text-slate-900">
                    {c.name}
                  </td>
                  <td className="font-mono-num px-4 py-3 text-slate-600">
                    {c.phone || '-'}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{c.email || '-'}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-800">
                      {getOutletDisplay(c.originOutletId)}
                    </div>
                    <div className="text-[11px] font-medium text-blue-600">
                      {c.salesChannel || 'Beli di Toko'}
                    </div>
                  </td>
                  <td className="font-mono-num px-4 py-3 text-right">
                    {c.visits || 0}x
                  </td>
                  <td className="font-mono-num px-4 py-3 text-right font-bold text-blue-600">
                    {c.points || 0} poin
                  </td>
                  <td className="font-mono-num px-4 py-3 text-right font-bold text-slate-900">
                    {rp(c.totalSpent || 0)}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openForm(c)}
                      className="mr-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCustomer(c.id)}
                      className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                    >
                      Hapus
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {formOpen && (
        <Modal
          title={editing ? 'Edit Pelanggan' : 'Tambah Pelanggan'}
          size="sm"
          onClose={() => setFormOpen(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Simpan
              </button>
            </>
          }
        >
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Nama Lengkap*
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                No. HP / WhatsApp
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Asal Outlet
              </label>
              <select
                value={originOutletId}
                onChange={(e) => setOriginOutletId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              >
                {db.outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Sales Channel
              </label>
              <select
                value={salesChannel}
                onChange={(e) => setSalesChannel(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              >
                {availableChannels.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
            </div>
            {editing && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Poin Loyalitas
                </label>
                <input
                  type="number"
                  min={0}
                  value={points}
                  onChange={(e) => setPoints(parseInt(e.target.value, 10) || 0)}
                  className="font-mono-num w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
};
