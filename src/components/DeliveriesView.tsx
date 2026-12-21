import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import type {
  DeliveryRecord,
  DeliveryStatus,
  DeliverySummaryResponse,
  ErrorEnvelope,
  PageResponse,
  TrackerConfigResponse,
} from '../types/tracker';

const STATUS_OPTIONS: DeliveryStatus[] = [
  'PLACED',
  'PREPARING',
  'PICKED_UP',
  'IN_TRANSIT',
  'DELIVERED',
  'CANCELLED',
];

const NEXT_STATUS: Record<DeliveryStatus, DeliveryStatus | null> = {
  PLACED: 'PREPARING',
  PREPARING: 'PICKED_UP',
  PICKED_UP: 'IN_TRANSIT',
  IN_TRANSIT: 'DELIVERED',
  DELIVERED: null,
  CANCELLED: null,
};

const CITY_OPTIONS = [
  'Seattle', 'Austin', 'Chicago', 'Denver', 'Boston',
  'Portland', 'Atlanta', 'San Diego', 'Minneapolis', 'Nashville',
];

const STATUS_LABEL: Record<DeliveryStatus, { text: string; color: string }> = {
  PLACED: { text: 'Placed', color: 'text-slate-700' },
  PREPARING: { text: 'Preparing', color: 'text-[#0F4C81]' },
  PICKED_UP: { text: 'Picked Up', color: 'text-[#0F4C81]' },
  IN_TRANSIT: { text: 'In Transit', color: 'text-amber-700' },
  DELIVERED: { text: 'Delivered', color: 'text-emerald-700' },
  CANCELLED: { text: 'Cancelled', color: 'text-red-700' },
};

interface Props {
  config: TrackerConfigResponse | null;
  onDatasetChanged: () => void;
}

export function DeliveriesView({ config, onDatasetChanged }: Props) {
  const [query, setQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [status, setStatus] = useState('');
  const [city, setCity] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(25);
  const [strictBounds, setStrictBounds] = useState(false);

  const [data, setData] = useState<PageResponse<DeliveryRecord> | null>(null);
  const [summary, setSummary] = useState<DeliverySummaryResponse | null>(null);
  const [error, setError] = useState<ErrorEnvelope | null>(null);
  const [loading, setLoading] = useState(true);
  const [mutating, setMutating] = useState(false);
  const [showCreate, setShowCreate] = useState(false);

  const [newCustomer, setNewCustomer] = useState('Elena Brooks');
  const [newRestaurant, setNewRestaurant] = useState('Harbor Noodle Bar');
  const [newCourier, setNewCourier] = useState('David Sato');
  const [newCity, setNewCity] = useState('Seattle');
  const [newCuisine, setNewCuisine] = useState('Japanese');
  const [newAmount, setNewAmount] = useState('42.50');
  const [newEta, setNewEta] = useState('28');
  const [newDistance, setNewDistance] = useState('4.6');

  async function fetchSummary() {
    const res = await fetch('/api/v1/deliveries/summary');
    if (res.ok) {
      setSummary(await res.json());
    }
  }

  async function fetchPage(targetPage = page) {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (appliedQuery) params.set('q', appliedQuery);
    if (status) params.set('status', status);
    if (city) params.set('city', city);
    if (minAmount) params.set('minAmount', minAmount);
    if (maxAmount) params.set('maxAmount', maxAmount);
    params.set('sortBy', sortBy);
    params.set('sortDir', sortDir);
    params.set('page', String(targetPage));
    params.set('size', String(size));
    if (strictBounds) params.set('strictBounds', 'true');

    try {
      const res = await fetch(`/api/v1/deliveries?${params.toString()}`);
      const payload = await res.json();
      if (!res.ok) {
        setError(payload as ErrorEnvelope);
      } else {
        setData(payload as PageResponse<DeliveryRecord>);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchPage(page);
  }, [appliedQuery, status, city, minAmount, maxAmount, sortBy, sortDir, page, size, strictBounds]);

  useEffect(() => {
    void fetchSummary();
  }, []);

  function applySearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(0);
    setAppliedQuery(query);
  }

  function clearFilters() {
    setQuery('');
    setAppliedQuery('');
    setStatus('');
    setCity('');
    setMinAmount('');
    setMaxAmount('');
    setSortBy('createdAt');
    setSortDir('desc');
    setPage(0);
    setStrictBounds(false);
    setError(null);
  }

  async function handleDatasetToggle(mode: 'empty' | 'reset') {
    setMutating(true);
    try {
      await fetch(`/api/v1/diagnostics/${mode}`, { method: 'POST' });
      setPage(0);
      await Promise.all([fetchPage(0), fetchSummary()]);
      onDatasetChanged();
    } finally {
      setMutating(false);
    }
  }

  async function handleAdvance(record: DeliveryRecord) {
    const next = NEXT_STATUS[record.status];
    if (!next) return;
    setMutating(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/deliveries/${record.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: next }),
      });
      if (!res.ok) {
        setError(await res.json());
      } else {
        await Promise.all([fetchPage(page), fetchSummary()]);
      }
    } finally {
      setMutating(false);
    }
  }

  async function handleDelete(id: string) {
    setMutating(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/deliveries/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        setError(await res.json());
      } else {
        await Promise.all([fetchPage(page), fetchSummary()]);
        onDatasetChanged();
      }
    } finally {
      setMutating(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setMutating(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/deliveries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: newCustomer,
          restaurantName: newRestaurant,
          courierName: newCourier,
          city: newCity,
          cuisine: newCuisine,
          totalAmount: Number(newAmount),
          etaMinutes: Number(newEta),
          distanceKm: Number(newDistance),
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload as ErrorEnvelope);
      } else {
        setShowCreate(false);
        setPage(0);
        await Promise.all([fetchPage(0), fetchSummary()]);
        onDatasetChanged();
      }
    } finally {
      setMutating(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Delivery Records
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Indexed 35,000-record dataset with upfront input validation, correlation headers, and nanosecond query timing.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={mutating}
            onClick={() => handleDatasetToggle(summary && summary.totalRecords === 0 ? 'reset' : 'empty')}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            {summary && summary.totalRecords === 0 ? 'Restore 35,000 Records' : 'Test Empty Dataset'}
          </button>
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F4C81] rounded-lg hover:bg-[#0c3d68] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {showCreate ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            {showCreate ? 'Close Form' : 'New Delivery'}
          </button>
        </div>
      </div>

      {/* Flat single-elevation KPI summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs text-slate-500">Total records</p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {summary ? summary.totalRecords.toLocaleString() : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Cap {config ? config.maxDatasetCapacity.toLocaleString() : '50,000'}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Last query duration</p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {data ? `${data.timing.durationMs.toFixed(2)} ms` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Budget {data ? `${data.timing.budgetMs} ms` : '80 ms'}
            {data && (
              <>
                {' · '}
                <span className={data.timing.withinBudget ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
                  {data.timing.withinBudget ? 'Within budget' : 'Over budget'}
                </span>
              </>
            )}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Average order value</p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {summary ? `$${summary.averageOrderAmount.toFixed(2)}` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Active ETA {summary ? `${summary.averageEtaMinutes.toFixed(1)} min` : '—'}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Correlation header</p>
          <p className="mt-1 text-sm font-mono font-medium text-slate-900 truncate" title={data?.correlationId}>
            {data?.correlationId ?? '—'}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Header {config?.correlationHeader ?? 'X-Correlation-ID'}
          </p>
        </div>
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Create delivery record</h2>
            <span className="text-xs text-slate-500">Validated via CreateDeliveryRequest rules</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <label className="text-xs text-slate-600 space-y-1">
              <span>Customer name</span>
              <input
                value={newCustomer}
                onChange={(e) => setNewCustomer(e.target.value)}
                className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]/30"
              />
            </label>
            <label className="text-xs text-slate-600 space-y-1">
              <span>Restaurant</span>
              <input
                value={newRestaurant}
                onChange={(e) => setNewRestaurant(e.target.value)}
                className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]/30"
              />
            </label>
            <label className="text-xs text-slate-600 space-y-1">
              <span>Courier</span>
              <input
                value={newCourier}
                onChange={(e) => setNewCourier(e.target.value)}
                className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]/30"
              />
            </label>
            <label className="text-xs text-slate-600 space-y-1">
              <span>City</span>
              <select
                value={newCity}
                onChange={(e) => setNewCity(e.target.value)}
                className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]/30"
              >
                {CITY_OPTIONS.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="text-xs text-slate-600 space-y-1">
              <span>Cuisine</span>
              <input
                value={newCuisine}
                onChange={(e) => setNewCuisine(e.target.value)}
                className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]/30"
              />
            </label>
            <label className="text-xs text-slate-600 space-y-1">
              <span>Total amount ($)</span>
              <input
                type="number"
                step="0.01"
                value={newAmount}
                onChange={(e) => setNewAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]/30"
              />
            </label>
            <label className="text-xs text-slate-600 space-y-1">
              <span>ETA (minutes)</span>
              <input
                type="number"
                value={newEta}
                onChange={(e) => setNewEta(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]/30"
              />
            </label>
            <label className="text-xs text-slate-600 space-y-1">
              <span>Distance (km)</span>
              <input
                type="number"
                step="0.1"
                value={newDistance}
                onChange={(e) => setNewDistance(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]/30"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={mutating}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F4C81] rounded-lg hover:bg-[#0c3d68] cursor-pointer disabled:opacity-50"
            >
              Save Record
            </button>
          </div>
        </form>
      )}

      {/* Filter toolbar */}
      <form onSubmit={applySearch} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="md:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ID, customer, restaurant (max ${config?.maxQueryLength ?? 120} chars)`}
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]/30"
            />
          </div>
          <select
            value={status}
            onChange={(e) => { setStatus(e.target.value); setPage(0); }}
            className="md:col-span-2 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
          >
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>{STATUS_LABEL[s].text}</option>
            ))}
          </select>
          <select
            value={city}
            onChange={(e) => { setCity(e.target.value); setPage(0); }}
            className="md:col-span-2 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
          >
            <option value="">All cities</option>
            {CITY_OPTIONS.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <input
            value={minAmount}
            onChange={(e) => { setMinAmount(e.target.value); setPage(0); }}
            placeholder="Min $"
            className="md:col-span-1 px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
          />
          <input
            value={maxAmount}
            onChange={(e) => { setMaxAmount(e.target.value); setPage(0); }}
            placeholder="Max $"
            className="md:col-span-1 px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
          />
          <div className="md:col-span-2 flex gap-2">
            <button
              type="submit"
              className="flex-1 px-3 py-2 text-xs font-medium text-white bg-[#0F4C81] rounded-lg hover:bg-[#0c3d68] whitespace-nowrap cursor-pointer"
            >
              Search
            </button>
            <button
              type="button"
              onClick={clearFilters}
              title="Reset filters"
              className="px-2.5 py-2 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-slate-600 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-1.5">
              <span>Sort by</span>
              <select
                value={sortBy}
                onChange={(e) => { setSortBy(e.target.value); setPage(0); }}
                className="px-2 py-1 text-xs bg-slate-50 border border-slate-200 rounded text-slate-900"
              >
                <option value="createdAt">Created time</option>
                <option value="totalAmount">Order amount</option>
                <option value="etaMinutes">ETA minutes</option>
                <option value="distanceKm">Distance km</option>
                <option value="city">City</option>
                <option value="status">Status</option>
                <option value="orderNumber">Order number</option>
              </select>
            </label>
            <label className="inline-flex items-center gap-1.5">
              <span>Direction</span>
              <select
                value={sortDir}
                onChange={(e) => { setSortDir(e.target.value as 'asc' | 'desc'); setPage(0); }}
                className="px-2 py-1 text-xs bg-slate-50 border border-slate-200 rounded text-slate-900"
              >
                <option value="desc">Descending</option>
                <option value="asc">Ascending</option>
              </select>
            </label>
            <label className="inline-flex items-center gap-1.5">
              <span>Page size</span>
              <select
                value={size}
                onChange={(e) => { setSize(Number(e.target.value)); setPage(0); }}
                className="px-2 py-1 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded text-slate-900"
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
                <option value={200}>200</option>
              </select>
            </label>
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={strictBounds}
              onChange={(e) => setStrictBounds(e.target.checked)}
              className="rounded border-slate-300 text-[#0F4C81]"
            />
            <span>Strict page bounds (return 400 past last page)</span>
          </label>
        </div>
      </form>

      {error && (
        <div className="bg-red-50/70 border border-red-200 rounded-xl p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <div className="font-semibold text-red-900">
              HTTP {error.status} · {error.errorCode} — {error.title}
            </div>
            <span className="text-xs font-mono text-red-800">{error.correlationId}</span>
          </div>
          <p className="text-sm text-red-800">{error.detail}</p>
          {error.fieldErrors && error.fieldErrors.length > 0 && (
            <ul className="text-xs font-mono text-red-900 space-y-1 pt-1">
              {error.fieldErrors.map((fe, idx) => (
                <li key={`${fe.field}-${idx}`}>
                  {fe.field} ({fe.code}): {fe.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* High-density data table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4">Delivery ID</th>
                <th className="py-2.5 px-4">Customer</th>
                <th className="py-2.5 px-4">Restaurant</th>
                <th className="py-2.5 px-4">City</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Amount</th>
                <th className="py-2.5 px-4 text-right">ETA</th>
                <th className="py-2.5 px-4 text-right">Distance</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading && (
                Array.from({ length: 8 }).map((_, idx) => (
                  <tr key={idx} className="h-10">
                    {Array.from({ length: 9 }).map((__, col) => (
                      <td key={col} className="px-4 py-2">
                        <div className="h-3.5 bg-slate-100 rounded animate-pulse" />
                      </td>
                    ))}
                  </tr>
                ))
              )}

              {!loading && data && data.content.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-16 px-4 text-center">
                    <p className="text-sm font-medium text-slate-900">No delivery records matched</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {summary?.totalRecords === 0
                        ? 'The dataset is currently empty (0 records). Restore the deterministic 35,000-record dataset to continue.'
                        : 'Try clearing active filters or expanding your price range.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => (summary?.totalRecords === 0 ? handleDatasetToggle('reset') : clearFilters())}
                      className="mt-4 px-4 py-2 text-xs font-medium text-white bg-[#0F4C81] rounded-lg hover:bg-[#0c3d68] cursor-pointer"
                    >
                      {summary?.totalRecords === 0 ? 'Restore 35,000 Records' : 'Reset Filters'}
                    </button>
                  </td>
                </tr>
              )}

              {!loading && data && data.content.map((row) => {
                const st = STATUS_LABEL[row.status];
                const nextState = NEXT_STATUS[row.status];
                return (
                  <tr key={row.id} className="h-10 hover:bg-slate-50/70 transition-colors">
                    <td className="py-2 px-4 font-mono text-xs text-slate-900 whitespace-nowrap">
                      {row.id}
                    </td>
                    <td className="py-2 px-4 text-slate-900 whitespace-nowrap">{row.customerName}</td>
                    <td className="py-2 px-4 text-slate-700 whitespace-nowrap">
                      {row.restaurantName}
                      <span className="text-slate-400"> · {row.cuisine}</span>
                    </td>
                    <td className="py-2 px-4 text-slate-600 whitespace-nowrap">{row.city}</td>
                    <td className={`py-2 px-4 text-xs font-medium whitespace-nowrap ${st.color}`}>
                      {st.text}
                    </td>
                    <td className="py-2 px-4 font-mono tabular-nums text-right text-slate-900 whitespace-nowrap">
                      ${row.totalAmount.toFixed(2)}
                    </td>
                    <td className="py-2 px-4 font-mono tabular-nums text-right text-slate-600 whitespace-nowrap">
                      {row.status === 'DELIVERED' ? '—' : `${row.etaMinutes} min`}
                    </td>
                    <td className="py-2 px-4 font-mono tabular-nums text-right text-slate-600 whitespace-nowrap">
                      {row.distanceKm.toFixed(1)} km
                    </td>
                    <td className="py-2 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {nextState && (
                          <button
                            type="button"
                            disabled={mutating}
                            onClick={() => handleAdvance(row)}
                            className="text-xs font-medium text-[#0F4C81] hover:underline cursor-pointer disabled:opacity-40"
                          >
                            Advance
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={mutating}
                          onClick={() => handleDelete(row.id)}
                          aria-label={`Delete ${row.id}`}
                          className="text-slate-400 hover:text-red-700 transition-colors cursor-pointer disabled:opacity-40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Pagination bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-slate-200 bg-slate-50/50 text-xs text-slate-600">
          <div className="tabular-nums">
            {data
              ? `Showing ${data.empty ? 0 : data.page * data.size + 1}–${data.page * data.size + data.content.length} of ${data.totalElements.toLocaleString()} records · Page ${data.totalPages === 0 ? 0 : data.page + 1} of ${data.totalPages.toLocaleString()}`
              : 'Loading records...'}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!data || data.first || loading}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Previous
            </button>
            <button
              type="button"
              disabled={!data || data.last || loading}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
