import React, { useState, useEffect, useCallback } from 'react';
import {
  Truck,
  Send,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Search,
  RotateCcw,
  FileText,
  X,
  PackageCheck,
  Clock,
} from 'lucide-react';
import { formatZoneLabel } from '../utils/checkout';

interface SteadfastConfigStatus {
  configured: boolean;
  base_url: string;
}

interface EligibleOrder {
  id: number;
  order_number: string;
  order_type?: 'standard' | 'booking' | 'full_payment';
  customer_name: string;
  customer_phone: string;
  normalized_phone?: string;
  phone_valid?: boolean;
  phone_error?: string | null;
  shipping_address: string;
  city_zone: string;
  total_amount: number;
  delivery_fee: number;
  advance_amount?: number;
  remaining_cod_amount?: number;
  calculated_cod_amount: number;
  payment_verification_status?: string;
  order_status: string;
  created_at: string;
  shipment_id?: number | null;
  submission_status?: 'pending' | 'submitted' | 'failed' | null;
  error_message?: string | null;
  attempt_count?: number | null;
}

interface SteadfastShipment {
  id: number;
  order_id: number;
  order_number: string;
  invoice: string;
  consignment_id: string | null;
  tracking_code: string | null;
  courier_status: string;
  submission_status: 'pending' | 'submitted' | 'failed';
  recipient_name: string;
  recipient_phone: string;
  recipient_address: string;
  cod_amount: number;
  note?: string | null;
  attempt_count: number;
  api_response?: string | null;
  error_message?: string | null;
  submitted_by?: string | null;
  submitted_at?: string | null;
  last_tracked_at?: string | null;
  created_at: string;
  updated_at: string;
  internal_order_status?: string;
  order_type?: 'standard' | 'booking' | 'full_payment';
  total_amount?: number;
  payment_verification_status?: string;
  city_zone?: string;
}

interface BulkResultItem {
  order_id: number;
  order_number: string;
  status: 'submitted' | 'failed';
  consignment_id: string | null;
  tracking_code: string | null;
  courier_status?: string;
  error: string | null;
}

interface BulkSummary {
  total_requested: number;
  success_count: number;
  failed_count: number;
  results: BulkResultItem[];
}

interface SteadfastCourierManagerProps {
  csrfToken: string;
}

const COURIER_STATUS_LABELS: Record<string, string> = {
  pending: 'Pending',
  in_review: 'In Review',
  delivered: 'Delivered',
  partial_delivered: 'Partial Delivered',
  cancelled: 'Cancelled',
  hold: 'Hold',
  delivered_approval_pending: 'Delivered (Approval Pending)',
  partial_delivered_approval_pending: 'Partial Delivered (Approval Pending)',
  cancelled_approval_pending: 'Cancelled (Approval Pending)',
  unknown_approval_pending: 'Unknown (Approval Pending)',
  unknown: 'Unknown',
  failed: 'Submission Failed',
};

export function formatCourierStatusLabel(status?: string | null): string {
  if (!status) return 'Pending';
  const key = status.toLowerCase();
  if (COURIER_STATUS_LABELS[key]) return COURIER_STATUS_LABELS[key];
  return key
    .split('_')
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

export function getCourierStatusTone(status?: string | null): string {
  const s = (status || '').toLowerCase();
  if (s === 'delivered') {
    return 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60';
  }
  if (s === 'partial_delivered' || s.includes('approval_pending')) {
    return 'bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-900/60';
  }
  if (s === 'cancelled' || s === 'failed') {
    return 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-900/60';
  }
  if (s === 'hold') {
    return 'bg-orange-50 dark:bg-orange-950/40 text-orange-800 dark:text-orange-300 border-orange-200 dark:border-orange-900/60';
  }
  if (s === 'in_review') {
    return 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-900/60';
  }
  return 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-900/60';
}

export const SteadfastCourierManager: React.FC<SteadfastCourierManagerProps> = ({
  csrfToken,
}) => {
  const [activeView, setActiveView] = useState<'eligible' | 'history'>('eligible');
  const [loading, setLoading] = useState(true);
  const [configStatus, setConfigStatus] = useState<SteadfastConfigStatus>({
    configured: false,
    base_url: 'https://portal.packzy.com/api/v1',
  });
  const [eligibleOrders, setEligibleOrders] = useState<EligibleOrder[]>([]);
  const [shipments, setShipments] = useState<SteadfastShipment[]>([]);

  const [search, setSearch] = useState('');
  const [submissionFilter, setSubmissionFilter] = useState('');
  const [courierStatusFilter, setCourierStatusFilter] = useState('');

  const [selectedOrderIds, setSelectedOrderIds] = useState<number[]>([]);
  const [busyOrderId, setBusyOrderId] = useState<number | null>(null);
  const [busyBulk, setBusyBulk] = useState(false);
  const [busySyncId, setBusySyncId] = useState<number | 'all' | null>(null);

  const [bannerNotice, setBannerNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [bulkSummary, setBulkSummary] = useState<BulkSummary | null>(null);
  const [inspectedShipment, setInspectedShipment] = useState<SteadfastShipment | null>(null);

  const fetchSteadfastData = useCallback(
    async (searchOverride?: string) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        const term = searchOverride !== undefined ? searchOverride : search;
        if (term.trim()) params.append('search', term.trim());
        if (submissionFilter) params.append('submission_status', submissionFilter);
        if (courierStatusFilter) params.append('courier_status', courierStatusFilter);

        const url = `/api/admin/steadfast.php${params.toString() ? '?' + params.toString() : ''}`;
        const res = await fetch(url, {
          headers: { 'X-CSRF-Token': csrfToken },
        });
        const data = await res.json();
        if (data.success && data.data) {
          if (data.data.config) setConfigStatus(data.data.config);
          if (Array.isArray(data.data.eligible_orders)) {
            setEligibleOrders(data.data.eligible_orders);
            setSelectedOrderIds((prev) =>
              prev.filter((id) =>
                data.data.eligible_orders.some((o: EligibleOrder) => o.id === id)
              )
            );
          }
          if (Array.isArray(data.data.shipments)) {
            setShipments(data.data.shipments);
          }
        }
      } catch (err) {
        console.error('Failed to load Steadfast data', err);
        setBannerNotice({
          type: 'error',
          text: 'Could not load Steadfast courier records.',
        });
      } finally {
        setLoading(false);
      }
    },
    [csrfToken, search, submissionFilter, courierStatusFilter]
  );

  useEffect(() => {
    fetchSteadfastData();
  }, [submissionFilter, courierStatusFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchSteadfastData(search);
  };

  const toggleSelectOrder = (orderId: number) => {
    setSelectedOrderIds((prev) =>
      prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId]
    );
  };

  const selectableOrders = eligibleOrders.filter((o) => o.phone_valid !== false);
  const allEligibleSelected =
    selectableOrders.length > 0 &&
    selectableOrders.every((o) => selectedOrderIds.includes(o.id));

  const toggleSelectAll = () => {
    if (allEligibleSelected) {
      setSelectedOrderIds([]);
    } else {
      setSelectedOrderIds(selectableOrders.map((o) => o.id));
    }
  };

  const handleSendSingle = async (orderId: number) => {
    setBannerNotice(null);
    setBusyOrderId(orderId);
    try {
      const res = await fetch('/api/admin/steadfast.php', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({
          action: 'send_single',
          order_id: orderId,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setBannerNotice({
          type: 'success',
          text: data.message || 'Order submitted to Steadfast successfully.',
        });
      } else {
        setBannerNotice({
          type: 'error',
          text: data.error || 'Failed to submit order to Steadfast.',
        });
      }
      await fetchSteadfastData();
    } catch {
      setBannerNotice({
        type: 'error',
        text: 'Network error while communicating with Steadfast backend.',
      });
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleBulkSubmit = async () => {
    if (selectedOrderIds.length === 0) return;
    setBannerNotice(null);
    setBulkSummary(null);
    setBusyBulk(true);
    try {
      const res = await fetch('/api/admin/steadfast.php', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({
          action: 'send_bulk',
          order_ids: selectedOrderIds,
        }),
      });
      const data = await res.json();
      if (data.success && data.data) {
        setBulkSummary(data.data as BulkSummary);
        setBannerNotice({
          type: data.data.failed_count > 0 && data.data.success_count === 0 ? 'error' : 'success',
          text: data.message || 'Bulk submission finished.',
        });
        setSelectedOrderIds([]);
      } else {
        setBannerNotice({
          type: 'error',
          text: data.error || 'Bulk Steadfast submission failed.',
        });
      }
      await fetchSteadfastData();
    } catch {
      setBannerNotice({
        type: 'error',
        text: 'Network error during bulk Steadfast submission.',
      });
    } finally {
      setBusyBulk(false);
    }
  };

  const handleSyncStatus = async (opts: { shipmentId?: number; syncAll?: boolean }) => {
    setBannerNotice(null);
    setBusySyncId(opts.syncAll ? 'all' : opts.shipmentId || null);
    try {
      const res = await fetch('/api/admin/steadfast.php', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({
          action: 'sync_status',
          shipment_id: opts.shipmentId,
          sync_all: Boolean(opts.syncAll),
        }),
      });
      const data = await res.json();
      if (data.success) {
        setBannerNotice({
          type: data.data?.failed_count > 0 && data.data?.synced_count === 0 ? 'error' : 'success',
          text: data.message || 'Tracking status synchronized.',
        });
      } else {
        setBannerNotice({
          type: 'error',
          text: data.error || 'Failed to sync courier status.',
        });
      }
      await fetchSteadfastData();
    } catch {
      setBannerNotice({
        type: 'error',
        text: 'Network error while syncing courier tracking status.',
      });
    } finally {
      setBusySyncId(null);
    }
  };

  const submittedCount = shipments.filter((s) => s.submission_status === 'submitted').length;
  const failedCount = shipments.filter((s) => s.submission_status === 'failed').length;
  const deliveredCount = shipments.filter((s) => s.courier_status === 'delivered').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="pb-5 border-b border-zinc-200/80 dark:border-zinc-800/80 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold text-zinc-950 dark:text-zinc-100 tracking-tight">
              Steadfast Courier Dispatch &amp; Tracking
            </h1>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md border ${
                configStatus.configured
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60'
                  : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-900/60'
              }`}
            >
              {configStatus.configured ? (
                <>
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Server API Connected</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-3 h-3" />
                  <span>Credentials Required in Server .env</span>
                </>
              )}
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Book single or bulk consignments, prevent duplicate dispatches, and synchronize live Steadfast delivery statuses
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Order #, CID, tracking, phone..."
                className="h-9 w-56 sm:w-64 rounded-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 pl-8 pr-3 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-500"
              />
            </div>
            <button
              type="submit"
              className="h-9 px-3 rounded-md bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-medium cursor-pointer"
            >
              Search
            </button>
          </form>

          <button
            type="button"
            disabled={busySyncId !== null || !configStatus.configured}
            onClick={() => handleSyncStatus({ syncAll: true })}
            className="h-9 px-3.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busySyncId === 'all' ? 'animate-spin' : ''}`} />
            <span>Sync All Active</span>
          </button>
        </div>
      </div>

      {/* Server Credential Guidance Banner (when .env / config.local.php keys are not yet set) */}
      {!configStatus.configured && (
        <div className="p-4 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div className="space-y-1">
            <p className="font-semibold">
              Steadfast API credentials are not configured on the backend server yet.
            </p>
            <p className="text-[11px] opacity-90">
              Set <code className="font-mono px-1 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50">STEADFAST_API_KEY</code> and{' '}
              <code className="font-mono px-1 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50">STEADFAST_SECRET_KEY</code> inside your server{' '}
              <code className="font-mono">.env</code> or git-ignored <code className="font-mono">config.local.php</code>. Credentials stay strictly server-side and are never stored in browser JavaScript.
            </p>
          </div>
        </div>
      )}

      {/* Operation Result Banner */}
      {bannerNotice && (
        <div
          className={`p-3.5 rounded-lg border text-xs flex items-center justify-between gap-3 ${
            bannerNotice.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60 text-emerald-900 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60 text-rose-900 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {bannerNotice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <XCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
            )}
            <span className="font-medium break-words">{bannerNotice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerNotice(null)}
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Bulk Submission Report Card */}
      {bulkSummary && (
        <div className="bg-white dark:bg-[#111113] border border-zinc-200 dark:border-zinc-800 rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3 text-xs">
              <span className="font-semibold text-zinc-950 dark:text-zinc-100">
                Bulk Submission Summary
              </span>
              <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-mono font-semibold">
                {bulkSummary.success_count} Succeeded
              </span>
              {bulkSummary.failed_count > 0 && (
                <span className="px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-mono font-semibold">
                  {bulkSummary.failed_count} Failed
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setBulkSummary(null)}
              className="text-xs text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
            >
              Dismiss
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-56 overflow-y-auto">
            {bulkSummary.results.map((item) => (
              <div
                key={`${item.order_id}-${item.order_number}`}
                className={`p-2.5 rounded-md border text-xs flex items-start justify-between gap-2 ${
                  item.status === 'submitted'
                    ? 'border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20'
                    : 'border-rose-200/80 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/20'
                }`}
              >
                <div className="min-w-0">
                  <p className="font-mono font-semibold text-zinc-950 dark:text-zinc-100">
                    {item.order_number}
                  </p>
                  {item.status === 'submitted' ? (
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-mono mt-0.5">
                      CID: {item.consignment_id}
                      {item.tracking_code ? ` · Track: ${item.tracking_code}` : ''}
                    </p>
                  ) : (
                    <p className="text-[11px] text-rose-700 dark:text-rose-300 mt-0.5 break-words">
                      {item.error || 'Failed'}
                    </p>
                  )}
                </div>
                <span className="text-[10px] font-mono uppercase font-semibold shrink-0">
                  {item.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-[#111113] border border-zinc-200/80 dark:border-zinc-800/80 rounded-lg p-3.5">
          <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Ready / Retry Queue
          </span>
          <p className="text-xl font-mono font-semibold text-zinc-950 dark:text-zinc-100 mt-1 tabular-nums">
            {eligibleOrders.length}
          </p>
        </div>
        <div className="bg-white dark:bg-[#111113] border border-zinc-200/80 dark:border-zinc-800/80 rounded-lg p-3.5">
          <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Submitted Consignments
          </span>
          <p className="text-xl font-mono font-semibold text-zinc-950 dark:text-zinc-100 mt-1 tabular-nums">
            {submittedCount}
          </p>
        </div>
        <div className="bg-white dark:bg-[#111113] border border-zinc-200/80 dark:border-zinc-800/80 rounded-lg p-3.5">
          <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Delivered Parcels
          </span>
          <p className="text-xl font-mono font-semibold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
            {deliveredCount}
          </p>
        </div>
        <div className="bg-white dark:bg-[#111113] border border-zinc-200/80 dark:border-zinc-800/80 rounded-lg p-3.5">
          <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Failed Attempts
          </span>
          <p className="text-xl font-mono font-semibold text-rose-600 dark:text-rose-400 mt-1 tabular-nums">
            {failedCount}
          </p>
        </div>
      </div>

      {/* View Switcher & Action Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 bg-zinc-100 dark:bg-zinc-900 p-1 rounded-lg border border-zinc-200/80 dark:border-zinc-800 self-start">
          <button
            type="button"
            onClick={() => setActiveView('eligible')}
            className={`px-3 py-1.5 text-xs rounded-md transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
              activeView === 'eligible'
                ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 font-semibold'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 font-medium'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            <span>Eligible Orders ({eligibleOrders.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveView('history')}
            className={`px-3 py-1.5 text-xs rounded-md transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
              activeView === 'history'
                ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 font-semibold'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 font-medium'
            }`}
          >
            <PackageCheck className="w-3.5 h-3.5" />
            <span>Submission &amp; Tracking History ({shipments.length})</span>
          </button>
        </div>

        {activeView === 'eligible' ? (
          <div className="flex items-center gap-2">
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              {selectedOrderIds.length} selected
            </span>
            <button
              type="button"
              disabled={selectedOrderIds.length === 0 || busyBulk || !configStatus.configured}
              onClick={handleBulkSubmit}
              className="h-9 px-3.5 rounded-md bg-[#E10600] hover:bg-[#c50500] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {busyBulk
                  ? 'Sending Bulk...'
                  : `Bulk Send to Steadfast (${selectedOrderIds.length})`}
              </span>
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={submissionFilter}
              onChange={(e) => setSubmissionFilter(e.target.value)}
              className="h-8 rounded-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-2.5 text-xs text-zinc-800 dark:text-zinc-200 cursor-pointer"
            >
              <option value="">All Submissions</option>
              <option value="submitted">Submitted Only</option>
              <option value="failed">Failed Only</option>
            </select>

            <select
              value={courierStatusFilter}
              onChange={(e) => setCourierStatusFilter(e.target.value)}
              className="h-8 rounded-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-2.5 text-xs text-zinc-800 dark:text-zinc-200 cursor-pointer"
            >
              <option value="">All Courier Statuses</option>
              <option value="pending">Pending</option>
              <option value="in_review">In Review</option>
              <option value="delivered">Delivered</option>
              <option value="partial_delivered">Partial Delivered</option>
              <option value="hold">Hold</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
        )}
      </div>

      {/* Table Area */}
      <div className="bg-white dark:bg-[#111113] border border-zinc-200/80 dark:border-zinc-800/80 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          {activeView === 'eligible' ? (
            <table className="w-full text-left text-xs text-zinc-900 dark:text-zinc-100">
              <thead className="bg-zinc-50/80 dark:bg-zinc-900/60 text-zinc-500 dark:text-zinc-400 uppercase tracking-wider text-[11px] font-medium border-b border-zinc-200/80 dark:border-zinc-800/80">
                <tr>
                  <th className="py-3 px-4 w-10">
                    <input
                      type="checkbox"
                      checked={allEligibleSelected}
                      onChange={toggleSelectAll}
                      disabled={selectableOrders.length === 0}
                      aria-label="Select all eligible orders"
                      className="rounded border-zinc-300 dark:border-zinc-700 cursor-pointer"
                    />
                  </th>
                  <th className="py-3 px-4 font-medium">Order #</th>
                  <th className="py-3 px-4 font-medium">Recipient &amp; Address</th>
                  <th className="py-3 px-4 font-medium text-right">COD Amount</th>
                  <th className="py-3 px-4 font-medium">Order Status</th>
                  <th className="py-3 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                {loading ? (
                  [...Array(4)].map((_, idx) => (
                    <tr key={idx} className="animate-pulse">
                      <td colSpan={6} className="py-4 px-4">
                        <div className="h-4 bg-zinc-100 dark:bg-zinc-800 rounded w-full" />
                      </td>
                    </tr>
                  ))
                ) : eligibleOrders.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center">
                      <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        No pending orders waiting for Steadfast dispatch
                      </p>
                      <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-1">
                        All active non-cancelled orders have already been dispatched.
                      </p>
                    </td>
                  </tr>
                ) : (
                  eligibleOrders.map((o) => {
                    const isFailed = o.submission_status === 'failed';
                    const isBusy = busyOrderId === o.id;
                    const phoneInvalid = o.phone_valid === false;

                    return (
                      <tr
                        key={o.id}
                        className="hover:bg-zinc-50/70 dark:hover:bg-zinc-900/50 transition-colors"
                      >
                        <td className="py-3 px-4">
                          <input
                            type="checkbox"
                            disabled={phoneInvalid || busyBulk}
                            checked={selectedOrderIds.includes(o.id)}
                            onChange={() => toggleSelectOrder(o.id)}
                            aria-label={`Select order ${o.order_number}`}
                            className="rounded border-zinc-300 dark:border-zinc-700 cursor-pointer disabled:opacity-35"
                          />
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-semibold text-zinc-950 dark:text-zinc-100">
                              {o.order_number}
                            </span>
                            {o.order_type === 'booking' && (
                              <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold uppercase rounded bg-[#E10600]/10 text-[#E10600] border border-[#E10600]/30">
                                BOOKING
                              </span>
                            )}
                            {o.order_type === 'full_payment' && (
                              <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold uppercase rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                                100% PAID
                              </span>
                            )}
                          </div>
                          <span className="block text-[10px] font-mono text-zinc-400 dark:text-zinc-500 mt-0.5">
                            {o.created_at}
                          </span>
                          {isFailed && (
                            <span className="mt-1 inline-flex items-center gap-1 text-[10px] text-rose-600 dark:text-rose-400 font-medium">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              <span className="truncate max-w-[200px]" title={o.error_message || ''}>
                                Last error: {o.error_message || 'Submission failed'}
                              </span>
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-zinc-900 dark:text-zinc-100">
                            {o.customer_name}
                          </p>
                          <p className="text-[11px] font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
                            {o.normalized_phone || o.customer_phone}{' '}
                            <span className="text-zinc-400">· {formatZoneLabel(o.city_zone)}</span>
                          </p>
                          {phoneInvalid && (
                            <p className="text-[10px] text-rose-600 dark:text-rose-400 mt-0.5">
                              {o.phone_error || 'Invalid BD phone for Steadfast'}
                            </p>
                          )}
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate max-w-xs mt-0.5">
                            {o.shipping_address}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="font-semibold text-zinc-950 dark:text-zinc-100 block">
                            ৳ {Number(o.calculated_cod_amount || 0).toLocaleString()}
                          </span>
                          <span className="text-[10px] text-zinc-400">
                            Total ৳ {Number(o.total_amount || 0).toLocaleString()}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center px-2 py-0.5 text-[11px] capitalize font-medium border rounded-md bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800">
                            {o.order_status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            disabled={isBusy || busyBulk || phoneInvalid || !configStatus.configured}
                            onClick={() => handleSendSingle(o.id)}
                            className={`h-8 px-3 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 transition-colors ${
                              isFailed
                                ? 'bg-amber-600 hover:bg-amber-700 text-white'
                                : 'bg-zinc-950 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-950'
                            }`}
                          >
                            {isFailed ? (
                              <RotateCcw className="w-3.5 h-3.5" />
                            ) : (
                              <Send className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {isBusy ? 'Sending...' : isFailed ? 'Retry Steadfast' : 'Send to Steadfast'}
                            </span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs text-zinc-900 dark:text-zinc-100">
              <thead className="bg-zinc-50/80 dark:bg-zinc-900/60 text-zinc-500 dark:text-zinc-400 uppercase tracking-wider text-[11px] font-medium border-b border-zinc-200/80 dark:border-zinc-800/80">
                <tr>
                  <th className="py-3 px-4 font-medium">Order #</th>
                  <th className="py-3 px-4 font-medium">Consignment / Tracking</th>
                  <th className="py-3 px-4 font-medium">Recipient</th>
                  <th className="py-3 px-4 font-medium text-right">COD</th>
                  <th className="py-3 px-4 font-medium">Courier Status</th>
                  <th className="py-3 px-4 font-medium">Synced / Submitted</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                {loading ? (
                  [...Array(4)].map((_, idx) => (
                    <tr key={idx} className="animate-pulse">
                      <td colSpan={7} className="py-4 px-4">
                        <div className="h-4 bg-zinc-100 dark:bg-zinc-800 rounded w-full" />
                      </td>
                    </tr>
                  ))
                ) : shipments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center">
                      <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        No Steadfast courier history yet
                      </p>
                      <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-1">
                        Submit orders from the Eligible Orders tab or directly inside Orders &amp; Invoices.
                      </p>
                    </td>
                  </tr>
                ) : (
                  shipments.map((s) => {
                    const isSubmitted = s.submission_status === 'submitted';
                    const isSyncing = busySyncId === s.id || busySyncId === 'all';
                    const isRetrying = busyOrderId === s.order_id;

                    return (
                      <tr
                        key={s.id}
                        className="hover:bg-zinc-50/70 dark:hover:bg-zinc-900/50 transition-colors"
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="font-mono font-semibold text-zinc-950 dark:text-zinc-100 block">
                            {s.order_number}
                          </span>
                          <span className="text-[10px] text-zinc-400 dark:text-zinc-500 capitalize">
                            Order: {s.internal_order_status || '—'} · Try #{s.attempt_count}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono whitespace-nowrap">
                          {s.consignment_id ? (
                            <>
                              <span className="font-semibold text-zinc-950 dark:text-zinc-100 block">
                                CID: {s.consignment_id}
                              </span>
                              <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">
                                Track: {s.tracking_code || '—'}
                              </span>
                            </>
                          ) : (
                            <span className="text-rose-600 dark:text-rose-400 text-[11px] font-sans">
                              No Consignment
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-medium text-zinc-900 dark:text-zinc-100 block">
                            {s.recipient_name}
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                            {s.recipient_phone}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                          ৳ {Number(s.cod_amount || 0).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium border rounded-md ${getCourierStatusTone(
                              s.submission_status === 'failed' ? 'failed' : s.courier_status
                            )}`}
                          >
                            {s.submission_status === 'failed' ? (
                              <XCircle className="w-3 h-3" />
                            ) : s.courier_status === 'delivered' ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : (
                              <Clock className="w-3 h-3" />
                            )}
                            <span>
                              {s.submission_status === 'failed'
                                ? 'Failed'
                                : formatCourierStatusLabel(s.courier_status)}
                            </span>
                          </span>
                          {s.error_message && (
                            <p
                              className="text-[10px] text-rose-600 dark:text-rose-400 mt-1 truncate max-w-[200px]"
                              title={s.error_message}
                            >
                              {s.error_message}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-[11px] font-mono text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                          <span className="block">
                            Sent: {s.submitted_at || '—'}
                          </span>
                          <span className="block text-[10px] text-zinc-400 dark:text-zinc-500">
                            Synced: {s.last_tracked_at || '—'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {isSubmitted ? (
                              <button
                                type="button"
                                disabled={isSyncing || !configStatus.configured}
                                onClick={() => handleSyncStatus({ shipmentId: s.id })}
                                className="h-7 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                                title="Refresh live tracking status from Steadfast"
                              >
                                <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
                                <span>Refresh</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isRetrying || !configStatus.configured}
                                onClick={() => handleSendSingle(s.order_id)}
                                className="h-7 px-2.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>{isRetrying ? 'Retrying...' : 'Retry'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setInspectedShipment(s)}
                              className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-800 cursor-pointer"
                              title="Inspect Courier Log / API Response"
                            >
                              <FileText className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Inspect API Response / Error Modal */}
      {inspectedShipment && (
        <div className="fixed inset-0 z-50 bg-zinc-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-white dark:bg-[#111113] border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-2xl overflow-hidden text-xs">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200/80 dark:border-zinc-800">
              <div>
                <p className="text-[11px] text-zinc-400">Steadfast Courier Log</p>
                <h3 className="text-sm font-mono font-semibold text-zinc-950 dark:text-zinc-100">
                  {inspectedShipment.order_number}
                  {inspectedShipment.consignment_id
                    ? ` · CID ${inspectedShipment.consignment_id}`
                    : ''}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectedShipment(null)}
                className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 max-h-[70vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-3 bg-zinc-50 dark:bg-zinc-900/50 p-3 rounded-lg border border-zinc-200/70 dark:border-zinc-800">
                <div>
                  <span className="text-[10px] text-zinc-400 uppercase block">Tracking Code</span>
                  <span className="font-mono font-semibold">{inspectedShipment.tracking_code || '—'}</span>
                </div>
                <div>
                  <span className="text-[10px] text-zinc-400 uppercase block">Courier Status</span>
                  <span className="font-semibold">
                    {formatCourierStatusLabel(inspectedShipment.courier_status)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-zinc-400 uppercase block">Recipient Phone</span>
                  <span className="font-mono">{inspectedShipment.recipient_phone}</span>
                </div>
                <div>
                  <span className="text-[10px] text-zinc-400 uppercase block">COD Amount</span>
                  <span className="font-mono font-semibold">
                    ৳ {Number(inspectedShipment.cod_amount || 0).toLocaleString()}
                  </span>
                </div>
              </div>

              {inspectedShipment.error_message && (
                <div className="p-3 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 text-rose-800 dark:text-rose-200">
                  <strong>Error:</strong> {inspectedShipment.error_message}
                </div>
              )}

              <div>
                <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                  Steadfast API Response Payload
                </p>
                <pre className="p-3 rounded-md bg-zinc-950 text-zinc-100 font-mono text-[11px] overflow-x-auto whitespace-pre-wrap break-all">
                  {inspectedShipment.api_response || 'No raw API response stored.'}
                </pre>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-zinc-200/80 dark:border-zinc-800 flex justify-end">
              <button
                type="button"
                onClick={() => setInspectedShipment(null)}
                className="h-8 px-3.5 rounded-md border border-zinc-200 dark:border-zinc-800 text-xs font-medium cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
