import React, { useState, useEffect } from 'react';
import {
  Printer,
  Eye,
  X,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  Truck,
  RefreshCw,
  Send,
  RotateCcw,
} from 'lucide-react';
import {
  formatAdvancePaymentMethod,
  formatVerificationStatus,
} from '../utils/advancePayment';
import { formatZoneLabel } from '../utils/checkout';
import {
  formatCourierStatusLabel,
  getCourierStatusTone,
} from './SteadfastCourierManager';

interface OrderItem {
  id: number;
  product_name: string;
  brand_name: string;
  selected_size: string;
  selected_color?: string | null;
  chosen_size?: string | null;
  quantity: number;
  unit_price: number;
  line_total: number;
}

interface Order {
  id: number;
  order_number: string;
  order_type?: 'standard' | 'booking' | 'full_payment';
  advance_percentage?: number;
  customer_name: string;
  customer_phone: string;
  whatsapp_number?: string;
  customer_email?: string;
  shipping_address: string;
  city_zone: string;
  subtotal: number;
  discount: number;
  delivery_fee: number;
  total_amount: number;
  advance_amount?: number;
  remaining_cod_amount?: number;
  payment_method: string;
  sender_number?: string;
  payment_status: string;
  transaction_ref?: string;
  payment_note?: string;
  payment_verification_status?: 'pending_verification' | 'verified' | 'rejected';
  payment_verified_at?: string | null;
  payment_verified_by?: string | null;
  payment_rejection_reason?: string | null;
  order_status: 'pending' | 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled';
  tracking_number?: string;
  internal_notes?: string;
  created_at: string;
  items?: OrderItem[];
  steadfast_shipment_id?: number | null;
  steadfast_consignment_id?: string | null;
  steadfast_tracking_code?: string | null;
  steadfast_courier_status?: string | null;
  steadfast_submission_status?: 'pending' | 'submitted' | 'failed' | null;
  steadfast_submitted_at?: string | null;
  steadfast_last_tracked_at?: string | null;
  steadfast_error_message?: string | null;
}

interface OrderManagerProps {
  csrfToken: string;
}

const PAGE_SIZE = 15;

export const OrderManager: React.FC<OrderManagerProps> = ({ csrfToken }) => {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [verificationFilter, setVerificationFilter] = useState<string>('');
  const [orderTypeFilter, setOrderTypeFilter] = useState<string>('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [printableOrder, setPrintableOrder] = useState<Order | null>(null);
  const [updating, setUpdating] = useState(false);

  // Payment rejection UI state inside order detail modal
  const [rejectDraftOpen, setRejectDraftOpen] = useState(false);
  const [rejectionReasonInput, setRejectionReasonInput] = useState('');
  const [verificationActionError, setVerificationActionError] = useState<string | null>(null);
  const [steadfastBusyId, setSteadfastBusyId] = useState<number | null>(null);
  const [steadfastNotice, setSteadfastNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const fetchOrders = async (searchOverride?: string) => {
    setLoading(true);
    try {
      let url = '/api/admin/orders.php';
      const params = new URLSearchParams();
      if (statusFilter) params.append('status', statusFilter);
      if (verificationFilter) params.append('verification_status', verificationFilter);
      if (orderTypeFilter) params.append('order_type', orderTypeFilter);
      const effectiveSearch = searchOverride !== undefined ? searchOverride : search;
      if (effectiveSearch.trim()) params.append('search', effectiveSearch.trim());
      if (params.toString()) url += '?' + params.toString();

      const res = await fetch(url, {
        headers: { 'X-CSRF-Token': csrfToken }
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setOrders(data.data);
      }
    } catch (e) {
      console.error('Failed to fetch orders', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setPage(1);
    fetchOrders();
  }, [statusFilter, verificationFilter, orderTypeFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    fetchOrders(search);
  };

  const handleSelectOrder = async (orderId: number): Promise<Order | null> => {
    setRejectDraftOpen(false);
    setRejectionReasonInput('');
    setVerificationActionError(null);
    try {
      const res = await fetch(`/api/admin/orders.php?id=${orderId}`, {
        headers: { 'X-CSRF-Token': csrfToken }
      });
      const data = await res.json();
      if (data.success && data.data) {
        setSelectedOrder(data.data);
        return data.data as Order;
      }
    } catch (e) {
      console.error('Error loading order details', e);
    }
    return null;
  };

  const handleUpdateStatus = async (orderId: number, newStatus: string) => {
    setUpdating(true);
    try {
      const res = await fetch(`/api/admin/orders.php?id=${orderId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({ order_status: newStatus })
      });
      const data = await res.json();
      if (data.success) {
        fetchOrders();
        if (selectedOrder && selectedOrder.id === orderId) {
          setSelectedOrder({
            ...selectedOrder,
            ...(data.data || {}),
            order_status: newStatus as any,
          });
        }
      }
    } catch {
      setVerificationActionError('Error updating order status.');
    } finally {
      setUpdating(false);
    }
  };

  const handleUpdatePaymentVerification = async (
    orderId: number,
    nextStatus: 'pending_verification' | 'verified' | 'rejected',
    reason?: string
  ) => {
    setVerificationActionError(null);
    if (nextStatus === 'rejected' && (!reason || !reason.trim())) {
      setVerificationActionError('Please enter a reason before rejecting this advance payment.');
      return;
    }

    setUpdating(true);
    try {
      const res = await fetch(`/api/admin/orders.php?id=${orderId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
          payment_verification_status: nextStatus,
          payment_rejection_reason: nextStatus === 'rejected' ? reason?.trim() : undefined,
        })
      });
      const data = await res.json();
      if (data.success) {
        setRejectDraftOpen(false);
        setRejectionReasonInput('');
        fetchOrders();
        if (selectedOrder && selectedOrder.id === orderId) {
          setSelectedOrder({
            ...selectedOrder,
            ...(data.data || {}),
            payment_verification_status: nextStatus,
            payment_rejection_reason: nextStatus === 'rejected' ? reason?.trim() || null : null,
          });
        }
      } else {
        setVerificationActionError(data.error || 'Could not update payment verification.');
      }
    } catch {
      setVerificationActionError('Network error while updating verification status.');
    } finally {
      setUpdating(false);
    }
  };

  const handleSendToSteadfast = async (orderId: number) => {
    setSteadfastNotice(null);
    setSteadfastBusyId(orderId);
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
        setSteadfastNotice({
          type: 'success',
          text: data.message || 'Submitted to Steadfast Courier.',
        });
      } else {
        setSteadfastNotice({
          type: 'error',
          text: data.error || 'Failed to submit order to Steadfast.',
        });
      }
      await fetchOrders();
      if (selectedOrder && selectedOrder.id === orderId) {
        await handleSelectOrder(orderId);
      }
    } catch {
      setSteadfastNotice({
        type: 'error',
        text: 'Network error while sending order to Steadfast.',
      });
    } finally {
      setSteadfastBusyId(null);
    }
  };

  const handleRefreshSteadfastStatus = async (orderId: number) => {
    setSteadfastNotice(null);
    setSteadfastBusyId(orderId);
    try {
      const res = await fetch('/api/admin/steadfast.php', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({
          action: 'sync_status',
          order_id: orderId,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setSteadfastNotice({
          type: 'success',
          text: data.message || 'Steadfast tracking status updated.',
        });
      } else {
        setSteadfastNotice({
          type: 'error',
          text: data.error || 'Failed to refresh tracking status.',
        });
      }
      await fetchOrders();
      if (selectedOrder && selectedOrder.id === orderId) {
        await handleSelectOrder(orderId);
      }
    } catch {
      setSteadfastNotice({
        type: 'error',
        text: 'Network error while syncing Steadfast tracking status.',
      });
    } finally {
      setSteadfastBusyId(null);
    }
  };

  const statusBadges: Record<string, string> = {
    pending:
      'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-900/60',
    confirmed:
      'bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-900/60',
    processing:
      'bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-900/60',
    shipped:
      'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-900/60',
    delivered:
      'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60',
    cancelled:
      'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-900/60'
  };

  const verificationBadgeClasses = {
    pending:
      'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-900/60',
    verified:
      'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60',
    rejected:
      'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-900/60',
  };

  const getOrderSplit = (o: Order) => {
    const isBooking = o.order_type === 'booking';
    const isFullPayment = o.order_type === 'full_payment';
    const total = Number(o.total_amount || 0);
    const advPct = isFullPayment ? Number(o.advance_percentage || 100) : isBooking ? Number(o.advance_percentage || 30) : 0;
    const advance =
      o.advance_amount !== undefined && o.advance_amount !== null
        ? Math.max(0, Number(o.advance_amount))
        : isFullPayment
        ? total
        : isBooking
        ? Math.round(total * (advPct / 100) * 100) / 100
        : Math.max(0, Number(o.delivery_fee || 0));
    const remaining =
      o.remaining_cod_amount !== undefined && o.remaining_cod_amount !== null
        ? Math.max(0, Number(o.remaining_cod_amount))
        : Math.max(0, total - advance);
    return { isBooking, isFullPayment, advPct, total, advance, remaining };
  };

  const totalPages = Math.max(1, Math.ceil(orders.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginatedOrders = orders.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="pb-5 border-b border-zinc-200/80 dark:border-zinc-800/80 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-semibold text-zinc-950 dark:text-zinc-100 tracking-tight">
              Customer Orders &amp; Advance Payment Verification
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Verify location-based delivery advance transfers, review transaction IDs, manage fulfillment, and print invoices
            </p>
          </div>

          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Order #, phone, sender, TrxID..."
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
        </div>

        {/* Dedicated Filters: Order Type + Payment Verification + Order Status */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap items-center gap-1 bg-zinc-100 dark:bg-zinc-900 p-1 rounded-lg border border-zinc-200/80 dark:border-zinc-800">
              {[
                { value: '', label: 'All Types' },
                { value: 'booking', label: 'Booking (30%)' },
                { value: 'full_payment', label: '100% Full Paid' },
                { value: 'standard', label: 'Regular COD' },
              ].map((item) => (
                <button
                  key={item.value || 'all-types'}
                  type="button"
                  onClick={() => setOrderTypeFilter(item.value)}
                  className={`px-2.5 py-1 text-xs rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    orderTypeFilter === item.value
                      ? 'bg-[#E10600] text-white font-semibold shadow-2xs'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 font-medium'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="inline-flex flex-wrap items-center gap-1 bg-zinc-100 dark:bg-zinc-900 p-1 rounded-lg border border-zinc-200/80 dark:border-zinc-800">
              {[
                { value: '', label: 'All Payments' },
                { value: 'pending_verification', label: 'Awaiting Verification' },
                { value: 'verified', label: 'Verified' },
                { value: 'rejected', label: 'Rejected' },
              ].map((item) => (
                <button
                  key={item.value || 'all-pay'}
                  type="button"
                  onClick={() => setVerificationFilter(item.value)}
                  className={`px-2.5 py-1 text-xs rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    verificationFilter === item.value
                      ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 font-semibold shadow-2xs'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 font-medium'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 bg-zinc-100 dark:bg-zinc-900 p-1 rounded-lg border border-zinc-200/80 dark:border-zinc-800 self-start">
            {['', 'pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'].map((st) => (
              <button
                key={st || 'all-ord'}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 text-xs rounded-md capitalize transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white font-semibold shadow-2xs'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 font-medium'
                }`}
              >
                {st === '' ? 'All Statuses' : st}
              </button>
            ))}
          </div>
        </div>
      </div>

      {steadfastNotice && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-2 ${
            steadfastNotice.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60 text-emerald-900 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60 text-rose-900 dark:text-rose-200'
          }`}
        >
          <span className="font-medium">{steadfastNotice.text}</span>
          <button
            type="button"
            onClick={() => setSteadfastNotice(null)}
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Orders Table */}
      <div className="bg-white dark:bg-[#111113] border border-zinc-200/80 dark:border-zinc-800/80 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-zinc-900 dark:text-zinc-100">
            <thead className="bg-zinc-50/80 dark:bg-zinc-900/60 text-zinc-500 dark:text-zinc-400 uppercase tracking-wider text-[11px] font-medium border-b border-zinc-200/80 dark:border-zinc-800/80">
              <tr>
                <th className="py-3 px-4 font-medium">Order #</th>
                <th className="py-3 px-4 font-medium">Customer</th>
                <th className="py-3 px-4 font-medium">Payment Proof</th>
                <th className="py-3 px-4 font-medium text-right">Total / COD</th>
                <th className="py-3 px-4 font-medium">Payment Verification</th>
                <th className="py-3 px-4 font-medium">Order Status</th>
                <th className="py-3 px-4 font-medium">Date</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
              {loading ? (
                [...Array(5)].map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={8} className="py-4 px-4">
                      <div className="h-4 bg-zinc-100 dark:bg-zinc-800 rounded w-full" />
                    </td>
                  </tr>
                ))
              ) : paginatedOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center">
                    <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      No orders found
                    </p>
                    <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-1">
                      No orders match the selected filters.
                    </p>
                  </td>
                </tr>
              ) : (
                paginatedOrders.map((o) => {
                  const vInfo = formatVerificationStatus(o.payment_verification_status);
                  const split = getOrderSplit(o);
                  return (
                    <tr
                      key={o.id}
                      className="hover:bg-zinc-50/70 dark:hover:bg-zinc-900/50 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-zinc-950 dark:text-zinc-100 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span>{o.order_number}</span>
                          {split.isBooking && (
                            <span className="inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider rounded bg-[#E10600]/10 text-[#E10600] border border-[#E10600]/30">
                              BOOKING
                            </span>
                          )}
                          {split.isFullPayment && (
                            <span className="inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                              100% PAID
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-medium text-zinc-900 dark:text-zinc-100 block whitespace-nowrap">
                          {o.customer_name}
                        </span>
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono tabular-nums block whitespace-nowrap">
                          {o.customer_phone}
                        </span>
                        {(o.items || []).some((it) => it.selected_color || it.chosen_size) && (
                          <div className="mt-1.5 flex flex-wrap gap-1 max-w-[240px]">
                            {(o.items || []).map((it, idx) =>
                              it.selected_color || it.chosen_size ? (
                                <span
                                  key={it.id || idx}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium rounded bg-zinc-100 dark:bg-zinc-800/90 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700"
                                  title={`${it.product_name} (${it.selected_size})`}
                                >
                                  {(o.items || []).length > 1 && (
                                    <span className="text-zinc-400 dark:text-zinc-500 truncate max-w-[72px]">
                                      {it.product_name}:
                                    </span>
                                  )}
                                  {it.selected_color && <span>Color: {it.selected_color}</span>}
                                  {it.selected_color && it.chosen_size && <span>·</span>}
                                  {it.chosen_size && <span>Size: {it.chosen_size}</span>}
                                </span>
                              ) : null
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-medium text-zinc-800 dark:text-zinc-200 block">
                          {formatAdvancePaymentMethod(o.payment_method)}
                        </span>
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
                          {o.transaction_ref ? `Ref: ${o.transaction_ref}` : 'No ref'}
                          {o.sender_number ? ` · ${o.sender_number}` : ''}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="font-semibold text-zinc-950 dark:text-zinc-100 block">
                          ৳ {split.total.toLocaleString()}
                        </span>
                        <span className="text-[10px] text-zinc-500 dark:text-zinc-400 block">
                          {split.isFullPayment
                            ? `100% Adv ৳${split.advance.toLocaleString()} · Due ৳0`
                            : split.isBooking
                            ? `Adv (${split.advPct}%) ৳${split.advance.toLocaleString()} · Bal ৳${split.remaining.toLocaleString()}`
                            : `${formatZoneLabel(o.city_zone)} · Adv ৳${split.advance} · COD ৳${split.remaining.toLocaleString()}`}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium border rounded-md ${
                            verificationBadgeClasses[vInfo.tone]
                          }`}
                        >
                          {vInfo.tone === 'verified' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : vInfo.tone === 'rejected' ? (
                            <XCircle className="w-3 h-3" />
                          ) : (
                            <Clock className="w-3 h-3" />
                          )}
                          <span>
                            {split.isFullPayment && vInfo.tone === 'verified'
                              ? 'Paid 100%'
                              : split.isBooking && vInfo.tone === 'verified'
                              ? 'Advance Paid'
                              : vInfo.label}
                          </span>
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 text-[11px] capitalize font-medium border rounded-md ${
                            statusBadges[o.order_status] ||
                            'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                          }`}
                        >
                          {o.order_status}
                        </span>
                        {o.steadfast_submission_status === 'submitted' && o.steadfast_consignment_id && (
                          <div className="mt-1 flex items-center gap-1">
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium border rounded ${getCourierStatusTone(
                                o.steadfast_courier_status
                              )}`}
                              title={`Steadfast CID: ${o.steadfast_consignment_id}`}
                            >
                              <Truck className="w-2.5 h-2.5" />
                              <span>{formatCourierStatusLabel(o.steadfast_courier_status)}</span>
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-zinc-400 dark:text-zinc-500 text-[11px] font-mono tabular-nums whitespace-nowrap">
                        {o.created_at}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {o.steadfast_submission_status === 'submitted' && o.steadfast_consignment_id ? (
                            <button
                              type="button"
                              disabled={steadfastBusyId === o.id}
                              onClick={() => handleRefreshSteadfastStatus(o.id)}
                              className="p-1.5 rounded-md text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40 transition-colors cursor-pointer disabled:opacity-40"
                              title={`Refresh Steadfast Tracking (CID: ${o.steadfast_consignment_id})`}
                            >
                              <RefreshCw className={`w-3.5 h-3.5 ${steadfastBusyId === o.id ? 'animate-spin' : ''}`} />
                            </button>
                          ) : o.order_status !== 'cancelled' ? (
                            <button
                              type="button"
                              disabled={steadfastBusyId === o.id}
                              onClick={() => handleSendToSteadfast(o.id)}
                              className={`h-7 px-2 rounded-md text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 transition-colors ${
                                o.steadfast_submission_status === 'failed'
                                  ? 'bg-amber-600 hover:bg-amber-700 text-white'
                                  : 'border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200'
                              }`}
                              title={
                                o.steadfast_submission_status === 'failed'
                                  ? `Retry Steadfast (${o.steadfast_error_message || 'Previous attempt failed'})`
                                  : 'Send to Steadfast Courier'
                              }
                            >
                              {o.steadfast_submission_status === 'failed' ? (
                                <RotateCcw className="w-3 h-3" />
                              ) : (
                                <Send className="w-3 h-3" />
                              )}
                              <span>
                                {steadfastBusyId === o.id
                                  ? '...'
                                  : o.steadfast_submission_status === 'failed'
                                  ? 'Retry'
                                  : 'Steadfast'}
                              </span>
                            </button>
                          ) : null}
                          <button
                            onClick={() => handleSelectOrder(o.id)}
                            className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                            title="View & Verify Order"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={async () => {
                              const fullOrder = await handleSelectOrder(o.id);
                              setPrintableOrder(fullOrder || o);
                            }}
                            className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                            title="Print Invoice"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {orders.length > PAGE_SIZE && (
          <div className="px-4 py-3 border-t border-zinc-200/80 dark:border-zinc-800/80 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <span className="tabular-nums">
              Showing {(currentPage - 1) * PAGE_SIZE + 1}–
              {Math.min(currentPage * PAGE_SIZE, orders.length)} of {orders.length}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-7 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              <span className="px-2 font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-7 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Order Details & Payment Verification Modal */}
      {selectedOrder && !printableOrder && (() => {
        const vInfo = formatVerificationStatus(selectedOrder.payment_verification_status);
        const split = getOrderSplit(selectedOrder);

        return (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-zinc-950/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="relative w-full max-w-2xl bg-white dark:bg-[#111113] border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-2xl overflow-hidden text-zinc-900 dark:text-zinc-100 my-8">
              <div className="flex items-center justify-between border-b border-zinc-200/80 dark:border-zinc-800 px-6 py-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                      {split.isFullPayment
                        ? '100% Full Payment Details & Verification'
                        : split.isBooking
                        ? 'Pre-Order Booking Details & Verification'
                        : 'Order Details & Verification'}
                    </span>
                    {split.isBooking && (
                      <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider rounded bg-[#E10600] text-white">
                        BOOKING
                      </span>
                    )}
                    {split.isFullPayment && (
                      <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider rounded bg-emerald-600 text-white">
                        100% PAID
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-mono font-semibold text-zinc-950 dark:text-zinc-100 mt-0.5">
                    {selectedOrder.order_number}
                  </h3>
                </div>
                <button
                  onClick={() => setSelectedOrder(null)}
                  className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-950 hover:bg-zinc-100 dark:hover:text-white dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
                {/* Customer & Shipping */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-zinc-50 dark:bg-zinc-900/50 p-4 rounded-lg border border-zinc-200/80 dark:border-zinc-800">
                  <div className="space-y-1">
                    <p className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                      Customer Info
                    </p>
                    <p className="font-semibold text-zinc-950 dark:text-zinc-100">
                      {selectedOrder.customer_name}
                    </p>
                    <p className="text-zinc-600 dark:text-zinc-300 font-mono tabular-nums">
                      {selectedOrder.customer_phone}
                    </p>
                    {selectedOrder.whatsapp_number && (
                      <p className="text-zinc-600 dark:text-zinc-300 font-mono tabular-nums">
                        WhatsApp: {selectedOrder.whatsapp_number}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                      Shipping Address
                    </p>
                    <p className="text-zinc-900 dark:text-zinc-100">
                      {selectedOrder.shipping_address}
                    </p>
                    <p className="text-zinc-500 dark:text-zinc-400 text-[11px]">
                      Location: {formatZoneLabel(selectedOrder.city_zone)}
                    </p>
                  </div>
                </div>

                {/* Advance Payment Verification Panel */}
                <div className="bg-zinc-50 dark:bg-zinc-900/50 p-4 rounded-lg border border-zinc-200/80 dark:border-zinc-800 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">
                        {split.isFullPayment
                          ? `100% Full Payment Proof (৳${split.advance.toLocaleString()})`
                          : split.isBooking
                          ? `Booking Advance Proof (${split.advPct}% · ৳${split.advance.toLocaleString()})`
                          : `Delivery Advance Proof (৳${split.advance.toLocaleString()} · ${formatZoneLabel(selectedOrder.city_zone)})`}
                      </p>
                      <p className="text-sm font-semibold text-zinc-950 dark:text-zinc-100 mt-0.5">
                        {formatAdvancePaymentMethod(selectedOrder.payment_method)}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border rounded-md ${
                        verificationBadgeClasses[vInfo.tone]
                      }`}
                    >
                      {vInfo.tone === 'verified' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : vInfo.tone === 'rejected' ? (
                        <XCircle className="w-3.5 h-3.5" />
                      ) : (
                        <Clock className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {split.isFullPayment && vInfo.tone === 'verified'
                          ? 'Paid 100%'
                          : split.isBooking && vInfo.tone === 'verified'
                          ? 'Advance Paid'
                          : vInfo.label}
                      </span>
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs border-t border-zinc-200/70 dark:border-zinc-800 pt-3">
                    <div>
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">
                        Sender Number
                      </span>
                      <span className="font-mono font-semibold text-zinc-950 dark:text-zinc-100 tabular-nums">
                        {selectedOrder.sender_number || 'Not applicable / N/A'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">
                        Transaction ID / Bank Reference
                      </span>
                      <span className="font-mono font-semibold text-zinc-950 dark:text-zinc-100">
                        {selectedOrder.transaction_ref || '—'}
                      </span>
                    </div>
                    {selectedOrder.payment_note && (
                      <div className="sm:col-span-2">
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">
                          Customer Payment Note
                        </span>
                        <span className="text-zinc-800 dark:text-zinc-200">
                          {selectedOrder.payment_note}
                        </span>
                      </div>
                    )}
                    {selectedOrder.payment_verified_at && (
                      <div className="sm:col-span-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                        Reviewed by <strong>{selectedOrder.payment_verified_by || 'admin'}</strong> at{' '}
                        <span className="font-mono">{selectedOrder.payment_verified_at}</span>
                      </div>
                    )}
                    {selectedOrder.payment_rejection_reason && (
                      <div className="sm:col-span-2 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 rounded-md p-2.5 text-rose-800 dark:text-rose-200">
                        <strong>Rejection Reason:</strong> {selectedOrder.payment_rejection_reason}
                      </div>
                    )}
                  </div>

                  {verificationActionError && (
                    <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                      {verificationActionError}
                    </p>
                  )}

                  {/* Admin Manual Verification Buttons */}
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-200/70 dark:border-zinc-800">
                    <button
                      type="button"
                      disabled={updating || selectedOrder.payment_verification_status === 'verified'}
                      onClick={() =>
                        handleUpdatePaymentVerification(selectedOrder.id, 'verified')
                      }
                      className="h-8 px-3 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer transition-colors"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Verify Payment</span>
                    </button>

                    <button
                      type="button"
                      disabled={updating}
                      onClick={() => {
                        setRejectDraftOpen((open) => !open);
                        setVerificationActionError(null);
                      }}
                      className="h-8 px-3 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer transition-colors"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject Payment</span>
                    </button>

                    <button
                      type="button"
                      disabled={
                        updating ||
                        selectedOrder.payment_verification_status === 'pending_verification'
                      }
                      onClick={() =>
                        handleUpdatePaymentVerification(selectedOrder.id, 'pending_verification')
                      }
                      className="h-8 px-3 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer transition-colors"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      <span>Pending Verification</span>
                    </button>
                  </div>

                  {rejectDraftOpen && (
                    <div className="pt-2 space-y-2">
                      <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                        Rejection Reason *
                      </label>
                      <textarea
                        rows={2}
                        value={rejectionReasonInput}
                        onChange={(e) => setRejectionReasonInput(e.target.value)}
                        placeholder="e.g. Transaction ID not found in statement or amount mismatch"
                        className="w-full rounded-md bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 p-2.5 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-rose-500"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={updating}
                          onClick={() =>
                            handleUpdatePaymentVerification(
                              selectedOrder.id,
                              'rejected',
                              rejectionReasonInput
                            )
                          }
                          className="h-8 px-3 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                        >
                          Confirm Reject
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectDraftOpen(false);
                            setVerificationActionError(null);
                          }}
                          className="h-8 px-3 rounded-md border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Change Fulfillment Status Controls */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-zinc-50 dark:bg-zinc-900/50 p-4 rounded-lg border border-zinc-200/80 dark:border-zinc-800">
                  <span className="text-xs text-zinc-600 dark:text-zinc-300 font-medium">
                    Update Fulfillment Status
                  </span>
                  <select
                    value={selectedOrder.order_status}
                    onChange={(e) => handleUpdateStatus(selectedOrder.id, e.target.value)}
                    disabled={updating}
                    className="h-9 rounded-md bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 text-xs px-3 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400 uppercase font-mono cursor-pointer"
                  >
                    <option value="pending">PENDING</option>
                    <option value="confirmed">CONFIRMED</option>
                    <option value="processing">PROCESSING</option>
                    <option value="shipped">SHIPPED</option>
                    <option value="delivered">DELIVERED</option>
                    <option value="cancelled">CANCELLED (RESTORE STOCK)</option>
                  </select>
                </div>

                {/* Steadfast Courier Dispatch & Tracking Card */}
                <div className="bg-zinc-50 dark:bg-zinc-900/50 p-4 rounded-lg border border-zinc-200/80 dark:border-zinc-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Truck className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
                      <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        Steadfast Courier Dispatch
                      </span>
                    </div>
                    {selectedOrder.steadfast_submission_status === 'submitted' &&
                    selectedOrder.steadfast_consignment_id ? (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium border rounded-md ${getCourierStatusTone(
                          selectedOrder.steadfast_courier_status
                        )}`}
                      >
                        {formatCourierStatusLabel(selectedOrder.steadfast_courier_status)}
                      </span>
                    ) : selectedOrder.steadfast_submission_status === 'failed' ? (
                      <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-medium border rounded-md bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-900/60">
                        Previous Submission Failed
                      </span>
                    ) : (
                      <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                        Not yet dispatched
                      </span>
                    )}
                  </div>

                  {selectedOrder.steadfast_submission_status === 'submitted' &&
                  selectedOrder.steadfast_consignment_id ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-200/70 dark:border-zinc-800 text-xs">
                      <div className="space-y-0.5 font-mono">
                        <p className="text-zinc-800 dark:text-zinc-200">
                          Consignment ID: <strong>{selectedOrder.steadfast_consignment_id}</strong>
                        </p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          Tracking Code: {selectedOrder.steadfast_tracking_code || '—'} · Last Synced:{' '}
                          {selectedOrder.steadfast_last_tracked_at || selectedOrder.steadfast_submitted_at || '—'}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={steadfastBusyId === selectedOrder.id}
                        onClick={() => handleRefreshSteadfastStatus(selectedOrder.id)}
                        className="h-8 px-3 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${steadfastBusyId === selectedOrder.id ? 'animate-spin' : ''}`}
                        />
                        <span>Refresh Tracking</span>
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-200/70 dark:border-zinc-800">
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {selectedOrder.steadfast_error_message ? (
                          <span className="text-rose-600 dark:text-rose-400 font-medium">
                            Last Error: {selectedOrder.steadfast_error_message}
                          </span>
                        ) : (
                          <span>
                            Ready to book consignment with COD amount ৳ {split.remaining.toLocaleString()}.
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={steadfastBusyId === selectedOrder.id || selectedOrder.order_status === 'cancelled'}
                        onClick={() => handleSendToSteadfast(selectedOrder.id)}
                        className={`h-8 px-3 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 transition-colors ${
                          selectedOrder.steadfast_submission_status === 'failed'
                            ? 'bg-amber-600 hover:bg-amber-700 text-white'
                            : 'bg-zinc-950 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-950'
                        }`}
                      >
                        {selectedOrder.steadfast_submission_status === 'failed' ? (
                          <RotateCcw className="w-3.5 h-3.5" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {steadfastBusyId === selectedOrder.id
                            ? 'Submitting...'
                            : selectedOrder.steadfast_submission_status === 'failed'
                            ? 'Retry Send to Steadfast'
                            : 'Send to Steadfast'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Items List */}
                <div>
                  <h4 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-2.5">
                    Items Ordered
                  </h4>
                  <div className="space-y-2">
                    {(selectedOrder.items || []).map((it) => (
                      <div
                        key={it.id}
                        className="flex items-center justify-between p-3 bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200/80 dark:border-zinc-800 rounded-lg text-xs"
                      >
                        <div>
                          <p className="font-medium text-zinc-950 dark:text-zinc-100">
                            {it.brand_name} — {it.product_name}
                          </p>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono tabular-nums mt-0.5">
                            {it.selected_size.toLowerCase() === 'standard' &&
                            (it.selected_color || it.chosen_size)
                              ? `Qty ${it.quantity}`
                              : `${it.selected_size} × ${it.quantity}`}
                          </p>
                          {(it.selected_color || it.chosen_size) && (
                            <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                              {it.selected_color && (
                                <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-medium rounded bg-white dark:bg-zinc-950 text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700">
                                  Color: <strong className="ml-1 font-semibold">{it.selected_color}</strong>
                                </span>
                              )}
                              {it.chosen_size && (
                                <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-medium rounded bg-white dark:bg-zinc-950 text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700">
                                  Size: <strong className="ml-1 font-semibold">{it.chosen_size}</strong>
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                        <p className="font-mono text-zinc-950 dark:text-zinc-100 font-semibold tabular-nums">
                          ৳ {it.line_total}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Financial Summary */}
                <div className="pt-4 border-t border-zinc-200/80 dark:border-zinc-800 space-y-1.5 text-xs">
                  <div className="flex justify-between text-zinc-500 dark:text-zinc-400">
                    <span>{split.isBooking ? 'Original Product Price' : 'Subtotal'}</span>
                    <span className="font-mono tabular-nums">৳ {Number(selectedOrder.subtotal || 0).toLocaleString()}</span>
                  </div>
                  {(!split.isBooking || Number(selectedOrder.delivery_fee || 0) > 0) && (
                    <div className="flex justify-between text-zinc-500 dark:text-zinc-400">
                      <span>Delivery Fee</span>
                      <span className="font-mono tabular-nums">৳ {Number(selectedOrder.delivery_fee || 0).toLocaleString()}</span>
                    </div>
                  )}
                  {selectedOrder.discount > 0 && (
                    <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                      <span>Discount</span>
                      <span className="font-mono tabular-nums">-৳ {Number(selectedOrder.discount).toLocaleString()}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-zinc-900 dark:text-zinc-100 font-semibold pt-1.5 border-t border-zinc-200/70 dark:border-zinc-800">
                    <span>{split.isBooking ? 'Total Booking Value' : 'Total Order Value'}</span>
                    <span className="font-mono tabular-nums">৳ {split.total.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-rose-600 dark:text-rose-400 font-medium">
                    <span>
                      {split.isFullPayment
                        ? `100% Full Payment (${formatAdvancePaymentMethod(selectedOrder.payment_method)})`
                        : split.isBooking
                        ? `Booking Advance (${split.advPct}% · ${formatAdvancePaymentMethod(selectedOrder.payment_method)})`
                        : `Advance Amount (${formatAdvancePaymentMethod(selectedOrder.payment_method)})`}
                    </span>
                    <span className="font-mono tabular-nums">-৳ {split.advance.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-sm font-semibold text-zinc-950 dark:text-zinc-100 pt-2.5 border-t border-zinc-200/80 dark:border-zinc-800">
                    <span>
                      {split.isFullPayment
                        ? 'Due on Delivery'
                        : split.isBooking
                        ? 'Remaining Balance'
                        : 'Remaining COD Amount'}
                    </span>
                    <span className="font-mono text-base tabular-nums">
                      ৳ {split.remaining.toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between px-6 py-4 border-t border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/40">
                <button
                  onClick={() => setPrintableOrder(selectedOrder)}
                  className="h-9 px-4 rounded-md bg-zinc-950 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-950 text-xs font-medium inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Invoice</span>
                </button>
                <button
                  onClick={() => setSelectedOrder(null)}
                  className="h-9 px-4 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-medium cursor-pointer transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Printable Invoice Modal (Always crisp white paper for printing) */}
      {printableOrder && (() => {
        const split = getOrderSplit(printableOrder);
        const vInfo = formatVerificationStatus(printableOrder.payment_verification_status);

        return (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-zinc-950/80 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white text-zinc-950 border border-zinc-200 rounded-xl p-8 max-w-xl w-full shadow-2xl font-sans space-y-6">
              <div className="flex items-start justify-between border-b pb-4 border-zinc-200">
                <div>
                  <h1 className="text-xl font-bold tracking-tight text-zinc-950">SPIDER VERSE</h1>
                  <p className="text-[11px] text-zinc-500 mt-0.5">Official Storefront Dispatch Invoice</p>
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-mono font-semibold uppercase bg-zinc-100 text-zinc-800 px-2 py-1 rounded">
                    {split.isFullPayment
                      ? '100% PAID INVOICE'
                      : split.isBooking
                      ? 'BOOKING INVOICE'
                      : 'INVOICE'}
                  </span>
                  <p className="font-mono text-sm font-bold mt-1.5 text-zinc-950">
                    {printableOrder.order_number}
                  </p>
                  <p className="text-[11px] text-zinc-500 font-mono">{printableOrder.created_at}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <p className="text-[10px] text-zinc-500 uppercase font-semibold tracking-wider">
                    Bill &amp; Deliver To
                  </p>
                  <p className="font-semibold text-zinc-950 mt-1">{printableOrder.customer_name}</p>
                  <p className="font-mono text-zinc-700 tabular-nums">{printableOrder.customer_phone}</p>
                  <p className="text-zinc-600 mt-0.5">{printableOrder.shipping_address}</p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] text-zinc-500 uppercase font-semibold tracking-wider">
                    Payment Info
                  </p>
                  <p className="font-semibold text-zinc-950 mt-1">
                    {formatAdvancePaymentMethod(printableOrder.payment_method)}
                  </p>
                  {printableOrder.transaction_ref && (
                    <p className="font-mono text-[11px] text-zinc-600">
                      Ref: {printableOrder.transaction_ref}
                    </p>
                  )}
                  <p className="font-medium text-zinc-800 mt-0.5">
                    Payment: {vInfo.label}
                  </p>
                  <p className="text-emerald-700 font-medium capitalize mt-0.5">
                    Order: {printableOrder.order_status}
                  </p>
                </div>
              </div>

              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 text-[10px] uppercase text-zinc-500">
                    <th className="py-2 font-medium">Item</th>
                    <th className="py-2 text-center font-medium">Option</th>
                    <th className="py-2 text-center font-medium">Qty</th>
                    <th className="py-2 text-right font-medium">Unit Price</th>
                    <th className="py-2 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  {(printableOrder.items || []).map((it, idx) => (
                    <tr key={idx}>
                      <td className="py-2.5 font-medium text-zinc-900">
                        {it.brand_name} — {it.product_name}
                      </td>
                      <td className="py-2.5 text-center text-zinc-600">
                        {(it.selected_size.toLowerCase() !== 'standard' ||
                          (!it.selected_color && !it.chosen_size)) && (
                          <span>{it.selected_size}</span>
                        )}
                        {(it.selected_color || it.chosen_size) && (
                          <div className="mt-1 flex flex-wrap items-center justify-center gap-1 text-[10px] text-zinc-700">
                            {it.selected_color && (
                              <span className="px-1.5 py-0.5 rounded bg-zinc-100 border border-zinc-200">
                                Color: {it.selected_color}
                              </span>
                            )}
                            {it.chosen_size && (
                              <span className="px-1.5 py-0.5 rounded bg-zinc-100 border border-zinc-200">
                                Size: {it.chosen_size}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 text-center font-mono tabular-nums">{it.quantity}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">৳ {it.unit_price}</td>
                      <td className="py-2.5 text-right font-mono font-semibold tabular-nums">
                        ৳ {it.line_total}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="border-t border-zinc-200 pt-3 text-xs space-y-1.5">
                <div className="flex justify-between text-zinc-600">
                  <span>{split.isBooking ? 'Original Product Price' : 'Subtotal'}</span>
                  <span className="font-mono tabular-nums">৳ {Number(printableOrder.subtotal || 0).toLocaleString()}</span>
                </div>
                {(!split.isBooking || Number(printableOrder.delivery_fee || 0) > 0) && (
                  <div className="flex justify-between text-zinc-600">
                    <span>Delivery Fee</span>
                    <span className="font-mono tabular-nums">৳ {Number(printableOrder.delivery_fee || 0).toLocaleString()}</span>
                  </div>
                )}
                {printableOrder.discount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount</span>
                    <span className="font-mono tabular-nums">-৳ {Number(printableOrder.discount).toLocaleString()}</span>
                  </div>
                )}
                <div className="flex justify-between text-zinc-900 font-semibold pt-1.5 border-t border-zinc-200">
                  <span>{split.isBooking ? 'Total Booking Amount' : 'Total Order Amount'}</span>
                  <span className="font-mono tabular-nums">৳ {split.total.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-rose-700 font-medium">
                  <span>
                    {split.isFullPayment
                      ? `100% Full Payment (${vInfo.tone === 'verified' ? 'Paid 100%' : vInfo.label})`
                      : split.isBooking
                      ? `Booking Advance (${split.advPct}% · ${vInfo.tone === 'verified' ? 'Advance Paid' : vInfo.label})`
                      : `Advance Payment (${vInfo.label})`}
                  </span>
                  <span className="font-mono tabular-nums">-৳ {split.advance.toLocaleString()}</span>
                </div>
                <div className="flex justify-between font-bold text-sm text-zinc-950 pt-2 border-t border-zinc-300">
                  <span>
                    {split.isFullPayment
                      ? 'Due on Delivery'
                      : split.isBooking
                      ? 'Remaining Balance'
                      : 'Remaining Cash on Delivery'}
                  </span>
                  <span className="font-mono tabular-nums">৳ {split.remaining.toLocaleString()}</span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-zinc-200 text-xs print:hidden">
                <button
                  onClick={() => window.print()}
                  className="h-9 px-4 rounded-md bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-medium cursor-pointer transition-colors"
                >
                  Print Official Copy
                </button>
                <button
                  onClick={() => setPrintableOrder(null)}
                  className="h-9 px-4 rounded-md border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 text-xs font-medium cursor-pointer transition-colors"
                >
                  Close Invoice
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
