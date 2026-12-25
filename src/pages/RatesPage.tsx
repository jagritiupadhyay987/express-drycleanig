import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Pencil, Trash2, X, Search, ListPlus } from 'lucide-react';
import { deleteRate, fetchRates, saveRate, seedDefaultRates } from '../lib/store.ts';
import { formatINR } from '../lib/format.ts';
import type { AuthUser, GarmentRate } from '../types.ts';

interface RatesPageProps {
  currentUser: AuthUser;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

const CATEGORIES: GarmentRate['category'][] = [
  'Everyday',
  'Formal',
  'Ethnic',
  'Winter',
  'Home',
  'Other',
];

export function RatesPage({ currentUser, onNotify }: RatesPageProps) {
  const [rates, setRates] = useState<GarmentRate[]>([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<GarmentRate | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<GarmentRate['category']>('Everyday');
  const [rateDryClean, setRateDryClean] = useState('0');
  const [rateWash, setRateWash] = useState('0');
  const [ratePress, setRatePress] = useState('0');
  const [saving, setSaving] = useState(false);

  async function loadRates() {
    setLoading(true);
    try {
      const list = await fetchRates(true);
      setRates(list);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not load rate list.', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadRates();
  }, []);

  async function handleSeedDefaults() {
    setSeeding(true);
    try {
      const added = await seedDefaultRates(currentUser);
      if (added > 0) {
        onNotify(`Loaded ${added} default garment rates.`, 'success');
      } else {
        onNotify('All default garment rates are already in your catalog.', 'success');
      }
      void loadRates();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not load default rates.', 'error');
    } finally {
      setSeeding(false);
    }
  }

  function openAdd() {
    setEditing(null);
    setName('');
    setCategory('Everyday');
    setRateDryClean('0');
    setRateWash('0');
    setRatePress('0');
    setFormOpen(true);
  }

  function openEdit(r: GarmentRate) {
    setEditing(r);
    setName(r.name);
    setCategory(r.category);
    setRateDryClean(String(r.rateDryClean));
    setRateWash(String(r.rateWash));
    setRatePress(String(r.ratePress));
    setFormOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await saveRate(
        {
          name: name.trim(),
          category,
          rateDryClean: Number(rateDryClean) || 0,
          rateWash: Number(rateWash) || 0,
          ratePress: Number(ratePress) || 0,
          isActive: editing ? editing.isActive : true,
        },
        editing ? editing.id : null,
        currentUser
      );
      onNotify(
        editing ? `${name.trim()} rate updated.` : `${name.trim()} added to rate list.`,
        'success'
      );
      setFormOpen(false);
      void loadRates();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save rate.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(r: GarmentRate) {
    try {
      await deleteRate(r.id);
      setRates((prev) => prev.filter((item) => item.id !== r.id));
      onNotify(`${r.name} removed from rate list.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete garment.', 'error');
    }
  }

  const filtered = rates.filter((r) => {
    const matchesSearch = !search.trim() || r.name.toLowerCase().includes(search.toLowerCase());
    const matchesCat = !categoryFilter || r.category === categoryFilter;
    return matchesSearch && matchesCat;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#18181B]">Garment Rate List</h1>
          <p className="text-sm text-[#52525B] mt-0.5">
            Prices auto-fill when creating a bill. Changes apply to new bills only.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {rates.length < 5 ? (
            <button
              type="button"
              disabled={seeding}
              onClick={() => void handleSeedDefaults()}
              className="h-10 px-3.5 flex items-center gap-2 text-sm font-semibold text-[#18181B] bg-white border border-[#D4D4D8] hover:bg-[#F4F4F5] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <ListPlus className="w-4 h-4" />
              <span>{seeding ? 'Loading…' : 'Load Default 25 Rates'}</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={openAdd}
            className="h-10 px-4 flex items-center gap-2 text-sm font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Garment</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-[#E4E4E7] rounded-xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter garments (e.g. saree, blanket, curtain)"
            className="w-full h-11 pl-10 pr-3 text-sm bg-white border border-[#D4D4D8] rounded-lg"
          />
        </div>
        <select
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="h-11 px-3 text-sm bg-white border border-[#D4D4D8] rounded-lg sm:w-44"
        >
          <option value="">All Categories</option>
          {CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white border border-[#E4E4E7] rounded-xl overflow-hidden">
        {loading && rates.length === 0 ? (
          <div className="p-12 text-center text-sm text-[#71717A]">Loading rate list…</div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm font-medium text-[#3F3F46]">
              {rates.length === 0
                ? 'Your cloud rate list is empty right now.'
                : 'No garments match your filter.'}
            </p>
            {rates.length === 0 ? (
              <button
                type="button"
                disabled={seeding}
                onClick={() => void handleSeedDefaults()}
                className="h-10 px-4 inline-flex items-center gap-2 text-sm font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 rounded-lg"
              >
                <ListPlus className="w-4 h-4" />
                <span>{seeding ? 'Loading rates…' : 'Load Default 25 Rates'}</span>
              </button>
            ) : null}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E4E4E7] bg-[#FAFAFA] text-xs text-[#52525B]">
                  <th className="py-2.5 px-4 text-left font-semibold">Garment</th>
                  <th className="py-2.5 px-4 text-left font-semibold hidden sm:table-cell">
                    Category
                  </th>
                  <th className="py-2.5 px-4 text-right font-semibold">Dry Clean</th>
                  <th className="py-2.5 px-4 text-right font-semibold">Wash</th>
                  <th className="py-2.5 px-4 text-right font-semibold">Press</th>
                  <th className="py-2.5 px-4 text-right font-semibold w-24">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F4F5]">
                {filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-[#FAFAFA]">
                    <td className="py-3 px-4 font-medium text-[#18181B]">
                      {r.name}
                      <div className="text-xs text-[#71717A] sm:hidden">{r.category}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#52525B] hidden sm:table-cell">
                      {r.category}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {r.rateDryClean > 0 ? formatINR(r.rateDryClean) : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {r.rateWash > 0 ? formatINR(r.rateWash) : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {r.ratePress > 0 ? formatINR(r.ratePress) : '—'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEdit(r)}
                        aria-label={`Edit ${r.name}`}
                        className="h-8 w-8 inline-flex items-center justify-center text-[#52525B] hover:text-[#18181B] hover:bg-[#F4F4F5] rounded-md"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(r)}
                        aria-label={`Delete ${r.name}`}
                        className="h-8 w-8 inline-flex items-center justify-center text-[#71717A] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md ml-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {formOpen ? (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#D4D4D8] rounded-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E4E4E7] flex items-center justify-between">
              <h2 className="text-base font-bold text-[#18181B]">
                {editing ? 'Edit Garment Rate' : 'Add Garment Rate'}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="h-8 w-8 flex items-center justify-center text-[#52525B] hover:bg-[#F4F4F5] rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#3F3F46] mb-1">
                  Garment Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Silk Saree, Sofa Cover"
                  className="w-full h-11 px-3 text-sm bg-white border border-[#D4D4D8] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as GarmentRate['category'])}
                  className="w-full h-11 px-3 text-sm bg-white border border-[#D4D4D8] rounded-lg"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#3F3F46] mb-1">
                    Dry Clean (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={rateDryClean}
                    onChange={(e) => setRateDryClean(e.target.value)}
                    className="w-full h-11 px-2.5 text-sm font-mono tabular-nums bg-white border border-[#D4D4D8] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3F3F46] mb-1">
                    Wash (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={rateWash}
                    onChange={(e) => setRateWash(e.target.value)}
                    className="w-full h-11 px-2.5 text-sm font-mono tabular-nums bg-white border border-[#D4D4D8] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3F3F46] mb-1">
                    Press (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={ratePress}
                    onChange={(e) => setRatePress(e.target.value)}
                    className="w-full h-11 px-2.5 text-sm font-mono tabular-nums bg-white border border-[#D4D4D8] rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="h-10 px-4 text-sm font-medium text-[#3F3F46] bg-[#F4F4F5] hover:bg-[#E4E4E7] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-10 px-4 text-sm font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 rounded-lg"
                >
                  {saving ? 'Saving…' : 'Save Rate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
