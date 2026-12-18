'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useApp } from '@/context/AppContext';
import {
  canCancelOrders,
  canManageInventory,
  canUsePos,
  canViewFullOwnerDashboard,
  ROLE_LABELS,
} from '@/lib/auth/roles';
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Copy,
  Info,
  Loader2,
  Printer,
  ReceiptText,
  RefreshCw,
  Search,
  ShieldAlert,
  ShoppingCart,
  X,
} from 'lucide-react';
import {
  extractCustomerNameFromNotes,
  formatReceiptWhatsApp,
  printThermalReceipt,
} from '@/lib/pos-receipt';
import type { Order, OrderStatusValue, RestoredStockItem } from '@/types';
import { DonutChart, InfoTooltip, type DonutSlice } from './ChartPrimitives';
import {
  ANALYTICS_PERIOD_OPTIONS,
  computeFinancialSummary,
  computeForecastSummary,
  computeMenuProfitabilitySummary,
  computeRecentOrdersSummary,
  computeStockHealthSummary,
  formatCompactRupiah,
  formatIsoDateId,
  formatPercent,
  formatRupiah,
  PAYMENT_METHOD_LABELS,
  type AnalyticsPeriod,
  type OwnerDashboardAnalytics,
  type RecentOrdersSummary,
} from './dashboardMetrics';

function DetailsPanelLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Memuat panel analitik lengkap"
      className="space-y-6"
    >
      <div className="rounded-2xl border border-line bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-2">
            <div className="h-5 w-48 rounded-lg bg-surface-hover animate-pulse motion-reduce:animate-none" />
            <div className="h-4 w-72 max-w-full rounded-lg bg-surface-muted animate-pulse motion-reduce:animate-none" />
          </div>
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={idx}
                className="h-11 w-24 rounded-xl bg-surface-muted border border-line animate-pulse motion-reduce:animate-none"
              />
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="h-24 rounded-xl bg-canvas border border-line/80 animate-pulse motion-reduce:animate-none"
            />
          ))}
        </div>
        <div className="h-56 rounded-xl bg-surface-muted/80 border border-line/70 animate-pulse motion-reduce:animate-none" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="h-64 rounded-2xl border border-line bg-white animate-pulse motion-reduce:animate-none" />
        <div className="h-64 rounded-2xl border border-line bg-white animate-pulse motion-reduce:animate-none" />
      </div>
      <span className="sr-only">Memuat panel analitik lengkap...</span>
    </div>
  );
}

const DashboardDetailsPanel = dynamic(() => import('./DashboardDetailsPanel'), {
  ssr: false,
  loading: () => <DetailsPanelLoadingFallback />,
});

const PAYMENT_METHOD_BADGES: Record<Order['paymentMethod'], string> = {
  qris: 'bg-coffee text-white border-coffee',
  cash: 'bg-status-success-bg text-status-success-text border-status-success-border',
  transfer: 'bg-status-warning-bg text-status-warning-text border-status-warning-border',
};

const ORDER_STATUS_META: Record<
  OrderStatusValue,
  { label: string; badgeClass: string }
> = {
  COMPLETED: {
    label: 'Selesai',
    badgeClass:
      'bg-status-success-bg text-status-success-text border-status-success-border',
  },
  CANCELLED: {
    label: 'Dibatalkan',
    badgeClass:
      'bg-status-danger-bg text-status-danger-text border-status-danger-border',
  },
  PENDING: {
    label: 'Menunggu',
    badgeClass:
      'bg-status-warning-bg text-status-warning-text border-status-warning-border',
  },
  PAID_RESERVED: {
    label: 'Dibayar',
    badgeClass:
      'bg-status-warning-bg text-status-warning-text border-status-warning-border',
  },
  PROCESSING: {
    label: 'Diproses',
    badgeClass: 'bg-surface-muted text-ink border-line-strong',
  },
};

type TransactionStatusFilter = 'all' | 'COMPLETED' | 'IN_PROGRESS' | 'CANCELLED';

const STATUS_FILTER_OPTIONS: readonly {
  value: TransactionStatusFilter;
  label: string;
}[] = [
  { value: 'all', label: 'Semua' },
  { value: 'COMPLETED', label: 'Selesai' },
  { value: 'IN_PROGRESS', label: 'Proses' },
  { value: 'CANCELLED', label: 'Dibatalkan' },
] as const;

function parseCancellationNote(notes?: string): string | null {
  if (!notes) return null;
  const cleaned = notes.replace(/\[idem:[^\]]*\]/gi, '').trim();
  if (!cleaned) return null;

  const voidMatch = cleaned.match(/\[VOID:([^\]]+)\]\s*(.*)/i);
  if (voidMatch) {
    const actor = voidMatch[1]?.trim();
    const reason = voidMatch[2]?.trim();
    if (actor && reason) return `Dibatalkan oleh ${actor}: ${reason}`;
    if (actor) return `Dibatalkan oleh ${actor}`;
    if (reason) return `Alasan pembatalan: ${reason}`;
  }

  return cleaned;
}

interface CancelOrderModalProps {
  order: Order | null;
  reason: string;
  isSubmitting: boolean;
  error: string | null;
  onChangeReason: (value: string) => void;
  onConfirm: () => void;
  onClose: () => void;
}

function CancelOrderModal({
  order,
  reason,
  isSubmitting,
  error,
  onChangeReason,
  onConfirm,
  onClose,
}: CancelOrderModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!order) return;
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(focusTimer);
  }, [order]);

  useEffect(() => {
    if (!order) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [order, isSubmitting, onClose]);

  if (!order) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-order-modal-title"
      aria-describedby="cancel-order-modal-desc"
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-xl bg-surface p-5 sm:p-6 shadow-xl border border-line space-y-4 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-lg flex items-center justify-center shrink-0 border bg-status-danger-bg text-status-danger-text border-status-danger-border">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3
                id="cancel-order-modal-title"
                className="font-display text-base font-semibold text-ink leading-snug"
              >
                Batalkan Transaksi
              </h3>
              <p className="text-xs font-mono text-ink-muted truncate">
                {order.id} &middot; {order.timestamp} WIB
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Tutup dialog pembatalan"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50 transition-colors motion-reduce:transition-none"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p
          id="cancel-order-modal-desc"
          className="text-xs sm:text-sm text-ink-secondary leading-relaxed"
        >
          Status transaksi ini akan diubah menjadi{' '}
          <strong className="font-semibold text-status-danger-text">
            Dibatalkan (CANCELLED)
          </strong>{' '}
          dan stok bahan baku yang terpotong akan dikembalikan otomatis ke inventori.
        </p>

        <div className="rounded-lg border border-line bg-canvas p-3.5 space-y-2.5 text-xs tabular-nums">
          <div className="flex items-center justify-between gap-2 text-ink-secondary pb-2 border-b border-line">
            <span>
              Kasir: <strong className="text-ink">{order.cashierName}</strong>
            </span>
            <span className="font-semibold text-ink">
              {PAYMENT_METHOD_LABELS[order.paymentMethod]}
            </span>
          </div>
          <ul className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
            {order.items.map((item, idx) => (
              <li
                key={`cancel-item-${order.id}-${item.menuItemId}-${idx}`}
                className="flex items-baseline justify-between gap-2 text-ink-secondary"
              >
                <span className="min-w-0 break-words text-ink">
                  {item.quantity}x {item.menuItemName}
                </span>
                <span className="font-mono font-semibold text-ink shrink-0">
                  {formatRupiah(item.subtotal)}
                </span>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-line text-sm">
            <span className="font-semibold text-ink-secondary">Total Transaksi</span>
            <strong className="font-mono font-bold text-ink">
              {formatRupiah(order.totalAmount)}
            </strong>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="cancel-order-reason"
              className="text-xs font-semibold text-ink-secondary"
            >
              Alasan pembatalan (opsional)
            </label>
            <span className="text-xs font-mono text-ink-muted tabular-nums">
              {reason.length}/200
            </span>
          </div>
          <input
            ref={inputRef}
            id="cancel-order-reason"
            type="text"
            maxLength={200}
            value={reason}
            disabled={isSubmitting}
            onChange={(e) => onChangeReason(e.target.value)}
            placeholder="Contoh: salah input menu atau batal oleh pelanggan"
            className="min-h-[44px] w-full rounded-lg border border-ink-muted/75 bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted disabled:bg-surface-muted disabled:cursor-not-allowed focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition-colors"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-status-danger-border bg-status-danger-bg px-3.5 py-2.5 text-xs font-medium text-status-danger-text flex items-start gap-2"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="min-h-[44px] sm:w-auto sm:px-5 rounded-lg border border-ink-muted/75 bg-surface py-2.5 text-xs font-semibold text-ink-secondary hover:bg-surface-muted hover:text-ink disabled:cursor-not-allowed disabled:opacity-50 transition-colors motion-reduce:transition-none"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting}
            className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-status-danger-text px-4 py-2.5 text-xs font-semibold text-brand-text hover:opacity-90 active:opacity-80 disabled:cursor-not-allowed disabled:opacity-60 transition motion-reduce:transition-none shadow-xs"
          >
            {isSubmitting ? (
              <>
                <Loader2
                  className="h-4 w-4 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
                <span>Membatalkan...</span>
              </>
            ) : (
              <span>Ya, Batalkan &amp; Kembalikan Stok</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

interface RecentTransactionsTableProps {
  orders: Order[];
  summary: RecentOrdersSummary;
  paymentFilter: 'all' | Order['paymentMethod'];
  onChangePaymentFilter: (method: 'all' | Order['paymentMethod']) => void;
  onNavigate: (tab: string) => void;
  canOpenPos: boolean;
  canCancelOrders: boolean;
  showFinancialDetails: boolean;
  onCancelOrder: (
    orderId: string,
    reason?: string
  ) => Promise<{
    success: boolean;
    message: string;
    order?: Order;
    restoredItems?: RestoredStockItem[];
  }>;
  onOrderCancelled: () => void;
  pushToast: (
    toast: { status: 'processing' | 'success' | 'error' | 'info'; title: string; message?: string },
    durationMs?: number
  ) => string;
  updateToast: (
    id: string,
    data: Partial<{ status: 'processing' | 'success' | 'error' | 'info'; title: string; message?: string }>,
    durationMs?: number
  ) => void;
}

function RecentTransactionsTable({
  orders,
  summary,
  paymentFilter,
  onChangePaymentFilter,
  onNavigate,
  canOpenPos,
  canCancelOrders,
  showFinancialDetails,
  onCancelOrder,
  onOrderCancelled,
  pushToast,
  updateToast,
}: RecentTransactionsTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<TransactionStatusFilter>('all');
  const [visibleLimit, setVisibleLimit] = useState<5 | 15 | 50>(5);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);

  const [cancelTargetOrder, setCancelTargetOrder] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const openCancelModal = (order: Order) => {
    setCancelTargetOrder(order);
    setCancelReason('');
    setCancelError(null);
  };

  const closeCancelModal = useCallback(() => {
    if (isCancelling) return;
    setCancelTargetOrder(null);
    setCancelReason('');
    setCancelError(null);
  }, [isCancelling]);

  const handleConfirmCancelOrder = async () => {
    if (!cancelTargetOrder || isCancelling) return;

    const targetOrder = cancelTargetOrder;
    const trimmedReason = cancelReason.trim();
    setIsCancelling(true);
    setCancelError(null);

    const toastId = pushToast(
      {
        status: 'processing',
        title: 'Membatalkan transaksi...',
        message: `Memproses pembatalan dan pengembalian stok untuk ${targetOrder.id}`,
      },
      0
    );

    try {
      const result = await onCancelOrder(
        targetOrder.id,
        trimmedReason ? trimmedReason : undefined
      );

      if (!result.success) {
        const errMsg =
          result.message || 'Gagal membatalkan transaksi. Silakan coba lagi.';
        setCancelError(errMsg);
        updateToast(
          toastId,
          {
            status: 'error',
            title: 'Pembatalan transaksi gagal',
            message: errMsg,
          },
          5000
        );
        return;
      }

      const restoredCount = result.restoredItems?.length ?? 0;
      const successMsg =
        restoredCount > 0
          ? `${targetOrder.id} dibatalkan. ${restoredCount} bahan baku dikembalikan otomatis ke inventori.`
          : `${targetOrder.id} berhasil dibatalkan.`;

      updateToast(
        toastId,
        {
          status: 'success',
          title: 'Transaksi dibatalkan',
          message: successMsg,
        },
        5000
      );

      setCancelTargetOrder(null);
      setCancelReason('');
      setCancelError(null);
      onOrderCancelled();
    } catch (err) {
      const errMsg =
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat membatalkan transaksi.';
      setCancelError(errMsg);
      updateToast(
        toastId,
        {
          status: 'error',
          title: 'Pembatalan transaksi gagal',
          message: errMsg,
        },
        5000
      );
    } finally {
      setIsCancelling(false);
    }
  };

  const handleReprintOrder = (order: Order) => {
    printThermalReceipt({
      order,
      customerName: extractCustomerNameFromNotes(order.notes),
      isReprint: true,
    });
  };

  const handleCopyOrderReceipt = async (order: Order) => {
    const text = formatReceiptWhatsApp({
      order,
      customerName: extractCustomerNameFromNotes(order.notes),
      isReprint: true,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedOrderId(order.id);
      window.setTimeout(() => {
        setCopiedOrderId((prev) => (prev === order.id ? null : prev));
      }, 2500);
    } catch {
      pushToast(
        {
          status: 'error',
          title: 'Gagal menyalin struk',
          message: 'Akses clipboard tidak tersedia di browser ini.',
        },
        4000
      );
    }
  };

  const cancelledCount = orders.filter(
    (order) => (order.status ?? 'COMPLETED') === 'CANCELLED'
  ).length;
  const activeCount = orders.filter(
    (order) => (order.status ?? 'COMPLETED') === 'COMPLETED'
  ).length;
  const inProgressCount = Math.max(0, orders.length - activeCount - cancelledCount);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredOrders = orders.filter((order) => {
    const orderStatus: OrderStatusValue = order.status ?? 'COMPLETED';
    const matchStatus =
      statusFilter === 'all' ||
      (statusFilter === 'IN_PROGRESS'
        ? orderStatus !== 'COMPLETED' && orderStatus !== 'CANCELLED'
        : orderStatus === statusFilter);
    if (!matchStatus) return false;

    const matchPayment =
      paymentFilter === 'all' || order.paymentMethod === paymentFilter;
    if (!matchPayment) return false;
    if (!normalizedQuery) return true;

    return (
      order.id.toLowerCase().includes(normalizedQuery) ||
      order.cashierName.toLowerCase().includes(normalizedQuery) ||
      order.items.some((i) => i.menuItemName.toLowerCase().includes(normalizedQuery))
    );
  });

  const visibleOrders = filteredOrders.slice(0, visibleLimit);
  const hasActiveFilters =
    paymentFilter !== 'all' ||
    statusFilter !== 'all' ||
    searchQuery.trim().length > 0;

  const toggleExpand = (orderId: string) => {
    setExpandedOrderId((prev) => (prev === orderId ? null : orderId));
  };

  return (
    <section
      aria-label="Daftar Transaksi Terbaru"
      className="rounded-2xl border border-line bg-white p-5 sm:p-7 space-y-5"
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-bold text-ink tracking-tight">
                Daftar Transaksi Terbaru
              </h2>
              <span className="rounded-lg bg-status-warning-bg border border-status-warning-border px-2.5 py-0.5 text-xs font-semibold text-coffee tabular-nums">
                {orders.length} Transaksi Terakhir
              </span>
              {cancelledCount > 0 && (
                <span className="rounded-lg bg-status-danger-bg border border-status-danger-border px-2.5 py-0.5 text-xs font-semibold text-status-danger-text tabular-nums">
                  {cancelledCount} Dibatalkan
                </span>
              )}
            </div>
            <p className="text-sm sm:text-base text-ink-muted mt-1">
              {showFinancialDetails
                ? canCancelOrders
                  ? 'Klik nomor transaksi untuk melihat rincian menu, modal per cup, untung kotor, atau membatalkan transaksi.'
                  : 'Klik nomor transaksi untuk melihat rincian menu, modal per cup, untung kotor, atau mencetak ulang struk.'
                : canCancelOrders
                  ? 'Klik nomor transaksi untuk melihat rincian menu, nama kasir, cetak ulang struk, atau membatalkan transaksi.'
                  : 'Klik nomor transaksi untuk melihat rincian menu, nama kasir, atau mencetak ulang struk.'}
            </p>
            {orders.length > 0 && showFinancialDetails && (
              <p className="text-xs text-ink-muted mt-1.5 tabular-nums">
                Ringkasan sampel aktif:{' '}
                <strong className="font-semibold text-ink">
                  {activeCount} transaksi
                </strong>{' '}
                &middot; Penjualan{' '}
                <strong className="font-semibold text-ink">
                  {formatRupiah(summary.sampleTotalAmount)}
                </strong>{' '}
                &middot; Margin kotor{' '}
                <strong
                  className={`font-semibold ${
                    summary.sampleGrossMarginPct < 0
                      ? 'text-status-danger-text'
                      : 'text-accent'
                  }`}
                >
                  {formatPercent(summary.sampleGrossMarginPct)}
                </strong>
                {cancelledCount > 0 || inProgressCount > 0
                  ? ' (hanya transaksi berstatus Selesai).'
                  : '.'}
              </p>
            )}
          </div>
          <InfoTooltip
            label="Penjelasan daftar transaksi terbaru"
            content={
              canCancelOrders
                ? 'Menampilkan maksimal 50 transaksi terbaru beserta status pesanan nyata (Selesai atau Dibatalkan). Kasir dan Developer dapat melakukan pembatalan (void) atomik untuk transaksi berstatus Selesai agar stok bahan baku dikembalikan otomatis ke inventori. Subtotal penjualan dan margin sampel hanya menghitung transaksi aktif.'
                : 'Menampilkan maksimal 50 transaksi terbaru beserta status pesanan nyata (Selesai atau Dibatalkan) untuk pemantauan dan cetak ulang struk. Pembatalan transaksi (void) dibatasi khusus untuk peran Kasir dan Developer. Subtotal penjualan dan margin sampel hanya menghitung transaksi aktif.'
            }
          />
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 min-w-0">
            <div className="relative w-full sm:w-64">
              <label htmlFor="dashboard-tx-search" className="sr-only">
                Cari nomor transaksi, menu, atau kasir
              </label>
              <Search
                className="h-4 w-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="dashboard-tx-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nomor, menu, atau kasir..."
<<<<<<< Updated upstream
                className="min-h-[44px] w-full rounded-xl border border-line-strong bg-white pl-10 pr-3.5 py-2 text-base sm:text-sm text-ink placeholder:text-ink-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
=======
                className="min-h-[44px] w-full rounded-xl border border-ink-muted/75 bg-white pl-10 pr-3.5 py-2 text-base sm:text-sm text-ink placeholder:text-ink-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
>>>>>>> Stashed changes
              />
            </div>

            <div
              role="group"
              aria-label="Saring status transaksi"
              className="inline-flex flex-wrap items-center rounded-xl border border-line bg-surface-muted p-1 gap-1 self-start sm:self-auto"
            >
              {STATUS_FILTER_OPTIONS.map((opt) => {
                const isActive = statusFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setStatusFilter(opt.value)}
<<<<<<< Updated upstream
                    className={`min-h-[44px] sm:min-h-[36px] cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
=======
                    className={`min-h-[44px] cursor-pointer rounded-lg px-3 py-2 text-xs font-semibold transition motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
>>>>>>> Stashed changes
                      isActive
                        ? 'bg-coffee text-white shadow-xs'
                        : 'text-ink-secondary hover:bg-white hover:text-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2">
              <label htmlFor="dashboard-tx-rows" className="text-sm font-medium text-ink-secondary">
                Tampilkan
              </label>
              <select
                id="dashboard-tx-rows"
                value={visibleLimit}
                onChange={(e) => setVisibleLimit(Number(e.target.value) as 5 | 15 | 50)}
<<<<<<< Updated upstream
                className="min-h-[44px] cursor-pointer rounded-xl border border-line-strong bg-white px-3 py-2 text-sm font-medium text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
=======
                className="min-h-[44px] cursor-pointer rounded-xl border border-ink-muted/75 bg-white px-3 py-2 text-sm font-medium text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
>>>>>>> Stashed changes
              >
                <option value={5}>5 baris</option>
                <option value={15}>15 baris</option>
                <option value={50}>Semua ({filteredOrders.length})</option>
              </select>
            </div>

              {canOpenPos && (
              <button
                type="button"
                onClick={() => onNavigate('pos')}
                className="min-h-[44px] cursor-pointer inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition motion-reduce:transition-none"
              >
                <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                <span>Buka Kasir</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Active Cross-Filter Banner */}
      {hasActiveFilters && (
        <div className="flex flex-wrap items-center gap-2.5 text-sm">
          <span className="text-ink-muted font-medium">Saringan aktif:</span>
          {statusFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className="min-h-[44px] cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-surface-muted border border-line-strong px-3.5 py-2 text-sm font-semibold text-ink hover:bg-surface-hover active:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition motion-reduce:transition-none"
            >
              <span>
                Status:{' '}
                {statusFilter === 'IN_PROGRESS'
                  ? 'Dalam Proses'
                  : ORDER_STATUS_META[statusFilter].label}
              </span>
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          {paymentFilter !== 'all' && (
            <button
              type="button"
              onClick={() => onChangePaymentFilter('all')}
              className="min-h-[44px] cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-surface-muted border border-line-strong px-3.5 py-2 text-sm font-semibold text-ink hover:bg-surface-hover active:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition motion-reduce:transition-none"
            >
              <span>Cara bayar: {PAYMENT_METHOD_LABELS[paymentFilter]}</span>
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          {searchQuery.trim() && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="min-h-[44px] cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-surface-muted border border-line-strong px-3.5 py-2 text-sm font-semibold text-ink hover:bg-surface-hover active:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition motion-reduce:transition-none"
            >
              <span>Kata kunci: &ldquo;{searchQuery.trim()}&rdquo;</span>
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <span className="text-sm text-ink-muted tabular-nums ml-auto">
            {filteredOrders.length} transaksi cocok
          </span>
        </div>
      )}

      {visibleOrders.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong py-12 px-4 text-center space-y-3">
          <ReceiptText className="h-8 w-8 text-ink-muted mx-auto" aria-hidden="true" />
          <p className="text-base font-semibold text-ink">
            {hasActiveFilters
              ? 'Tidak ada transaksi yang cocok dengan saringan atau pencarian Anda.'
              : 'Belum ada transaksi terbaru yang tercatat.'}
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                onChangePaymentFilter('all');
                setSearchQuery('');
              }}
<<<<<<< Updated upstream
              className="min-h-[44px] cursor-pointer rounded-xl border border-line-strong bg-white px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas active:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition motion-reduce:transition-none"
=======
              className="min-h-[44px] cursor-pointer rounded-xl border border-ink-muted/75 bg-white px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas active:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition motion-reduce:transition-none"
>>>>>>> Stashed changes
            >
              Hapus Semua Saringan
            </button>
          ) : canOpenPos ? (
            <button
              type="button"
              onClick={() => onNavigate('pos')}
              className="min-h-[44px] cursor-pointer inline-flex items-center justify-center gap-2 rounded-xl bg-brand px-5 py-2 text-sm font-semibold text-white hover:bg-brand-hover active:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition motion-reduce:transition-none"
            >
              <ShoppingCart className="h-4 w-4" aria-hidden="true" />
              <span>Mulai Transaksi di Kasir</span>
            </button>
          ) : null}
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto min-w-0">
            <table className="w-full table-auto text-left text-sm">
              <thead>
                <tr className="border-b-2 border-line text-ink-muted font-bold text-xs uppercase tracking-wide">
                  <th className="py-3 pl-0 pr-2">No. Transaksi</th>
                  <th className="py-3 px-2">Waktu (WIB)</th>
                  <th className="py-3 px-2">Menu Dipesan</th>
                  <th className="py-3 px-2">Status</th>
                  <th className="py-3 px-2">Cara Bayar</th>
                  <th className="py-3 px-2 text-right whitespace-nowrap">Total</th>
                  {showFinancialDetails && (
                    <>
                      <th className="py-3 px-2 text-right">Untung Kotor</th>
                      <th className="py-3 pl-2 pr-0 text-center">Modal Bahan</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visibleOrders.map((order) => {
                  const isExpanded = expandedOrderId === order.id;
                  const orderStatus: OrderStatusValue = order.status ?? 'COMPLETED';
                  const statusMeta =
                    ORDER_STATUS_META[orderStatus] ?? ORDER_STATUS_META.COMPLETED;
                  const isCancelled = orderStatus === 'CANCELLED';
                  const isCompleted = orderStatus === 'COMPLETED';
                  const cancellationNote = isCancelled
                    ? parseCancellationNote(order.notes)
                    : null;
                  const orderMargin = isCompleted
                    ? order.totalAmount - order.totalHPP
                    : 0;
                  const orderMarginPct =
                    isCompleted && order.totalAmount > 0
                      ? (orderMargin / order.totalAmount) * 100
                      : 0;
                  const isTight = orderMarginPct < 65;

                  return (
                    <React.Fragment key={order.id}>
                      <tr
                        className={`transition motion-reduce:transition-none ${
                          isCancelled
                            ? 'bg-canvas/70 hover:bg-surface-muted/80'
                            : 'hover:bg-canvas'
                        }`}
                      >
                        <td className="py-2.5 pl-0 pr-2 font-mono text-xs font-semibold text-ink whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => toggleExpand(order.id)}
                            aria-expanded={isExpanded}
                            className="min-h-[44px] cursor-pointer inline-flex items-center gap-1.5 hover:text-coffee focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent rounded-lg px-1 -mx-1"
                          >
                            {isExpanded ? (
                              <ChevronUp className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
                            )}
                            <span className={isCancelled ? 'text-ink-muted' : ''}>
                              {order.id}
                            </span>
                          </button>
                        </td>
                        <td className="py-2.5 px-2 whitespace-nowrap text-xs text-ink-secondary tabular-nums">
                          {order.timestamp}
                        </td>
                        <td className="py-2.5 px-2">
                          <span
                            className={`font-medium line-clamp-2 leading-snug ${
                              isCancelled ? 'text-ink-muted' : 'text-ink'
                            }`}
                          >
                            {order.items
                              .map((i) => `${i.quantity}x ${i.menuItemName}`)
                              .join(', ')}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 whitespace-nowrap">
                          <span
                            className={`inline-flex rounded-lg border px-2 py-1 font-semibold text-xs ${statusMeta.badgeClass}`}
                          >
                            {statusMeta.label}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 whitespace-nowrap">
                          <span
                            className={`inline-flex rounded-lg border px-2 py-1 font-semibold text-xs ${PAYMENT_METHOD_BADGES[order.paymentMethod]}`}
                          >
                            {PAYMENT_METHOD_LABELS[order.paymentMethod]}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap">
                          {isCancelled ? (
                            <div className="inline-flex flex-col items-end leading-tight">
                              <span className="text-xs font-medium text-ink-muted line-through">
                                {formatRupiah(order.totalAmount)}
                              </span>
                              <span className="text-xs font-semibold text-ink-muted">
                                Rp 0
                              </span>
                            </div>
                          ) : (
                            <span className="font-bold text-ink">
                              {formatRupiah(order.totalAmount)}
                            </span>
                          )}
                        </td>
                        {showFinancialDetails && (
                          <>
                            <td className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap">
                              {isCancelled ? (
                                <span className="text-xs font-semibold text-ink-muted">
                                  Rp 0
                                </span>
                              ) : !isCompleted ? (
                                <span className="text-xs font-semibold text-ink-muted">
                                  -
                                </span>
                              ) : (
                                <div className="inline-flex items-center gap-2">
                                  <div className="w-14 h-2 rounded-full bg-surface-hover overflow-hidden hidden 2xl:block">
                                    <div
                                      className={`h-full rounded-full ${
                                        orderMarginPct < 0
                                          ? 'bg-status-danger-text'
                                          : isTight
                                            ? 'bg-coffee'
                                            : 'bg-brand'
                                      }`}
                                      style={{
                                        width: `${Math.min(100, Math.max(0, orderMarginPct))}%`,
                                      }}
                                    />
                                  </div>
                                  <span
                                    className={`font-bold ${
                                      orderMarginPct < 0
                                        ? 'text-status-danger-text'
                                        : isTight
                                          ? 'text-coffee'
                                          : 'text-accent'
                                    }`}
                                  >
                                    {formatPercent(orderMarginPct)}
                                  </span>
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 pl-2 pr-0 text-center whitespace-nowrap">
                              {isCancelled ? (
                                <span className="inline-flex rounded-lg bg-surface-muted px-2 py-1 text-xs font-semibold text-ink-secondary border border-line">
                                  Dikembalikan
                                </span>
                              ) : !isCompleted ? (
                                <span className="inline-flex rounded-lg bg-surface-muted px-2 py-1 text-xs font-semibold text-ink-secondary border border-line">
                                  Proses
                                </span>
                              ) : order.totalHPP > 0 ? (
                                <span className="inline-flex rounded-lg bg-surface-muted px-2 py-1 text-xs font-semibold text-ink-secondary border border-line">
                                  Tercatat
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-lg bg-status-warning-bg px-2 py-1 text-xs font-semibold text-coffee border border-status-warning-border">
                                  <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                  Rp 0
                                </span>
                              )}
                            </td>
                          </>
                        )}
                      </tr>

                      {isExpanded && (
<<<<<<< Updated upstream
                        <tr className="bg-canvas">
                          <td colSpan={showFinancialDetails ? 8 : 6} className="px-5 py-4">
                            <div className="rounded-xl border border-line bg-white p-4 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-secondary pb-2.5 border-b border-line tabular-nums">
=======
                        <tr className="bg-canvas/75">
                          <td colSpan={showFinancialDetails ? 8 : 6} className="px-4 sm:px-5 py-4">
                            <div className="space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2.5 text-sm text-ink-secondary pb-3 border-b border-line tabular-nums">
>>>>>>> Stashed changes
                                <div className="flex flex-wrap items-center gap-2">
                                  <span>
                                    Kasir:{' '}
                                    <strong className="text-ink">
                                      {order.cashierName}
                                    </strong>
                                  </span>
                                  <span
                                    className={`inline-flex rounded-lg border px-2 py-0.5 font-semibold text-xs ${statusMeta.badgeClass}`}
                                  >
                                    {statusMeta.label}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  {showFinancialDetails && isCompleted && (
                                    <span className="mr-1">
                                      Modal bahan{' '}
                                      <strong className="text-coffee">
                                        {formatRupiah(order.totalHPP)}
                                      </strong>{' '}
                                      &middot; Untung kotor{' '}
                                      <strong
                                        className={
                                          orderMargin < 0 ? 'text-status-danger-text' : 'text-accent'
                                        }
                                      >
                                        {formatRupiah(orderMargin)} ({formatPercent(orderMarginPct)})
                                      </strong>
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleReprintOrder(order)}
<<<<<<< Updated upstream
                                    className="min-h-[36px] cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-white px-2.5 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition motion-reduce:transition-none"
=======
                                    className="min-h-[44px] cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-ink-muted/75 bg-white px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition motion-reduce:transition-none"
>>>>>>> Stashed changes
                                  >
                                    <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Cetak Ulang</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyOrderReceipt(order)}
<<<<<<< Updated upstream
                                    className="min-h-[36px] cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-white px-2.5 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition motion-reduce:transition-none"
=======
                                    className="min-h-[44px] cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-ink-muted/75 bg-white px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition motion-reduce:transition-none"
>>>>>>> Stashed changes
                                  >
                                    {copiedOrderId === order.id ? (
                                      <>
                                        <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                                        <span className="text-accent">Tersalin!</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                        <span>Salin WA</span>
                                      </>
                                    )}
                                  </button>
                                  {canCancelOrders && orderStatus === 'COMPLETED' && (
                                    <button
                                      type="button"
<<<<<<< Updated upstream
                                      onClick={() => openCancelModal(order)}
                                      className="min-h-[36px] cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-status-danger-border bg-status-danger-bg px-2.5 py-1.5 text-xs font-semibold text-status-danger-text hover:bg-status-danger-bg active:bg-status-danger-border/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition motion-reduce:transition-none"
=======
                                      disabled={completingOrderId !== null}
                                      onClick={() => void handleCompleteOrder(order)}
                                      className="min-h-[44px] cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-status-success-border bg-status-success-bg px-3 py-2 text-xs font-semibold text-status-success-text hover:bg-status-success-border/45 hover:border-accent active:bg-status-success-border/60 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition motion-reduce:transition-none"
                                    >
                                      {isCompletingThis ? (
                                        <>
                                          <Loader2
                                            className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                                            aria-hidden="true"
                                          />
                                          <span>Menyelesaikan...</span>
                                        </>
                                      ) : (
                                        <>
                                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                          <span>Selesaikan Pesanan</span>
                                        </>
                                      )}
                                    </button>
                                  )}
                                  {canCancelOrders && (isCompleted || isInProgress) && (
                                    <button
                                      type="button"
                                      disabled={isCompletingThis}
                                      onClick={() => openCancelModal(order)}
                                      className="min-h-[44px] cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-status-danger-border bg-status-danger-bg px-3 py-2 text-xs font-semibold text-status-danger-text hover:bg-status-danger-border/50 hover:border-coffee active:bg-status-danger-border/65 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition motion-reduce:transition-none"
>>>>>>> Stashed changes
                                    >
                                      <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>Batalkan Transaksi</span>
                                    </button>
                                  )}
                                </div>
                              </div>

                              {isCancelled && (
                                <div className="rounded-lg border border-status-danger-border bg-status-danger-bg px-3.5 py-2.5 text-xs text-status-danger-text flex items-start gap-2.5">
                                  <Ban className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                                  <div className="space-y-0.5 min-w-0">
                                    <p className="font-semibold">
                                      Transaksi Dibatalkan (Void), tidak dihitung dalam penjualan aktif.
                                    </p>
                                    <p className="break-words">
                                      {cancellationNote ??
                                        'Stok bahan baku terkait telah dikembalikan ke inventori.'}
                                    </p>
                                  </div>
                                </div>
                              )}

                              <ul className="divide-y divide-line">
                                {order.items.map((item, idx) => {
                                  const itemGrossProfit =
                                    item.subtotal - item.hppPerUnit * item.quantity;
                                  return (
                                    <li
                                      key={`${order.id}-${item.menuItemId}-${idx}`}
<<<<<<< Updated upstream
                                      className="flex items-start justify-between gap-3 rounded-lg bg-canvas px-3.5 py-2.5 text-sm border border-line/70 tabular-nums"
=======
                                      className="flex items-start justify-between gap-4 py-2.5 first:pt-0.5 last:pb-0.5 text-sm tabular-nums"
>>>>>>> Stashed changes
                                    >
                                      <div className="space-y-0.5 min-w-0">
                                        <p className="font-semibold text-ink break-words">
                                          {item.quantity}x {item.menuItemName}
                                        </p>
                                        <p className="text-xs text-ink-muted">
                                          Harga {formatRupiah(item.unitPrice)}
                                          {showFinancialDetails && isCompleted && (
                                            <>
                                              {' '}&middot; Modal/cup {formatRupiah(item.hppPerUnit)}{' '}
                                              &middot; Untung kotor{' '}
                                              <strong
                                                className={
                                                  itemGrossProfit < 0
                                                    ? 'text-status-danger-text'
                                                    : 'text-accent'
                                                }
                                              >
                                                {formatRupiah(itemGrossProfit)}
                                              </strong>
                                            </>
                                          )}
                                        </p>
                                      </div>
                                      <span
                                        className={`font-bold shrink-0 ${
                                          isCancelled
                                            ? 'text-ink-muted line-through'
                                            : 'text-ink'
                                        }`}
                                      >
                                        {formatRupiah(item.subtotal)}
                                      </span>
                                    </li>
                                  );
                                })}
                              </ul>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {visibleOrders.map((order) => {
              const isExpanded = expandedOrderId === order.id;
              const orderStatus: OrderStatusValue = order.status ?? 'COMPLETED';
              const statusMeta =
                ORDER_STATUS_META[orderStatus] ?? ORDER_STATUS_META.COMPLETED;
              const isCancelled = orderStatus === 'CANCELLED';
              const isCompleted = orderStatus === 'COMPLETED';
              const cancellationNote = isCancelled
                ? parseCancellationNote(order.notes)
                : null;
              const orderMargin = isCompleted
                ? order.totalAmount - order.totalHPP
                : 0;
              const orderMarginPct =
                isCompleted && order.totalAmount > 0
                  ? (orderMargin / order.totalAmount) * 100
                  : 0;
              const isTight = orderMarginPct < 65;

              return (
                <div
                  key={order.id}
                  className={`rounded-xl border border-line p-4 space-y-2.5 ${
                    isCancelled ? 'bg-canvas/70' : 'bg-canvas'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleExpand(order.id)}
                    aria-expanded={isExpanded}
                    className="min-h-[44px] w-full cursor-pointer text-left space-y-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent rounded-lg"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`font-mono text-sm font-bold inline-flex items-center gap-1.5 ${
                          isCancelled ? 'text-ink-muted' : 'text-ink'
                        }`}
                      >
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                        )}
                        {order.id}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-lg border px-2 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                        <span
                          className={`rounded-lg border px-2 py-0.5 text-xs font-semibold ${PAYMENT_METHOD_BADGES[order.paymentMethod]}`}
                        >
                          {PAYMENT_METHOD_LABELS[order.paymentMethod]}
                        </span>
                      </div>
                    </div>
                    <p className="text-xs text-ink-muted tabular-nums">
                      {order.timestamp} WIB &middot; Kasir {order.cashierName}
                    </p>
                    <p
                      className={`text-sm font-medium break-words ${
                        isCancelled ? 'text-ink-muted' : 'text-ink'
                      }`}
                    >
                      {order.items
                        .map((i) => `${i.quantity}x ${i.menuItemName}`)
                        .join(', ')}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line text-sm tabular-nums">
                      {isCancelled ? (
                        <div className="inline-flex items-center gap-2">
                          <span className="text-xs font-medium text-ink-muted line-through">
                            {formatRupiah(order.totalAmount)}
                          </span>
                          <strong className="text-ink-muted">Rp 0</strong>
                        </div>
                      ) : (
                        <strong className="text-ink">
                          {formatRupiah(order.totalAmount)}
                        </strong>
                      )}
                      {showFinancialDetails && (
                        <div className="flex items-center gap-2">
                          {isCancelled ? (
                            <span className="rounded-md bg-surface-hover/80 px-2 py-0.5 text-xs font-semibold text-ink-secondary">
                              Stok Dikembalikan
                            </span>
                          ) : !isCompleted ? (
                            <span className="rounded-md bg-surface-hover/80 px-2 py-0.5 text-xs font-semibold text-ink-secondary">
                              Menunggu selesai
                            </span>
                          ) : (
                            <>
                              <span
                                className={`font-bold ${
                                  orderMarginPct < 0
                                    ? 'text-status-danger-text'
                                    : isTight
                                      ? 'text-coffee'
                                      : 'text-accent'
                                }`}
                              >
                                Untung kotor {formatPercent(orderMarginPct)}
                              </span>
                              {order.totalHPP > 0 ? (
                                <span className="rounded-md bg-surface-hover/80 px-2 py-0.5 text-xs font-semibold text-ink-secondary">
                                  Tercatat
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-md bg-status-warning-bg border border-status-warning-border px-2 py-0.5 text-xs font-semibold text-coffee">
                                  <AlertCircle className="h-3 w-3" aria-hidden="true" />
                                  Rp 0
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="pt-2.5 border-t border-line space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleReprintOrder(order)}
<<<<<<< Updated upstream
                          className="min-h-[44px] flex-1 cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-white px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition motion-reduce:transition-none"
=======
                          className="min-h-[44px] flex-1 cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-lg border border-ink-muted/75 bg-white px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition motion-reduce:transition-none"
>>>>>>> Stashed changes
                        >
                          <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Cetak Ulang Struk</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyOrderReceipt(order)}
<<<<<<< Updated upstream
                          className="min-h-[44px] flex-1 cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-white px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition motion-reduce:transition-none"
=======
                          className="min-h-[44px] flex-1 cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-lg border border-ink-muted/75 bg-white px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition motion-reduce:transition-none"
>>>>>>> Stashed changes
                        >
                          {copiedOrderId === order.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                              <span className="text-accent">Tersalin!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Salin Struk WA</span>
                            </>
                          )}
                        </button>
                      </div>

<<<<<<< Updated upstream
                      {canCancelOrders && orderStatus === 'COMPLETED' ? (
                        <button
                          type="button"
                          onClick={() => openCancelModal(order)}
                          className="min-h-[44px] w-full cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-lg border border-status-danger-border bg-status-danger-bg px-3 py-2 text-xs font-semibold text-status-danger-text hover:bg-status-danger-bg active:bg-status-danger-border/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition motion-reduce:transition-none"
=======
                      {canCancelOrders && isInProgress ? (
                        <div className="flex flex-col sm:flex-row gap-2">
                          <button
                            type="button"
                            disabled={completingOrderId !== null}
                            onClick={() => void handleCompleteOrder(order)}
                            className="min-h-[44px] flex-1 cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-lg border border-status-success-border bg-status-success-bg px-3 py-2 text-xs font-semibold text-status-success-text hover:bg-status-success-border/45 hover:border-accent active:bg-status-success-border/60 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition motion-reduce:transition-none"
                          >
                            {isCompletingThis ? (
                              <>
                                <Loader2
                                  className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                                  aria-hidden="true"
                                />
                                <span>Menyelesaikan...</span>
                              </>
                            ) : (
                              <>
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Selesaikan Pesanan</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={isCompletingThis}
                            onClick={() => openCancelModal(order)}
                            className="min-h-[44px] flex-1 cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-lg border border-status-danger-border bg-status-danger-bg px-3 py-2 text-xs font-semibold text-status-danger-text hover:bg-status-danger-border/50 hover:border-coffee active:bg-status-danger-border/65 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition motion-reduce:transition-none"
                          >
                            <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Batalkan Transaksi</span>
                          </button>
                        </div>
                      ) : canCancelOrders && orderStatus === 'COMPLETED' ? (
                        <button
                          type="button"
                          onClick={() => openCancelModal(order)}
                          className="min-h-[44px] w-full cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-lg border border-status-danger-border bg-status-danger-bg px-3 py-2 text-xs font-semibold text-status-danger-text hover:bg-status-danger-border/50 hover:border-coffee active:bg-status-danger-border/65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition motion-reduce:transition-none"
>>>>>>> Stashed changes
                        >
                          <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Batalkan Transaksi</span>
                        </button>
                      ) : isCancelled ? (
                        <div className="rounded-lg border border-status-danger-border bg-status-danger-bg px-3 py-2.5 text-xs text-status-danger-text flex items-start gap-2">
                          <Ban className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                          <div className="space-y-0.5 min-w-0">
                            <p className="font-semibold">
                              Transaksi Dibatalkan (Void), tidak dihitung dalam penjualan aktif.
                            </p>
                            <p className="break-words">
                              {cancellationNote ??
                                'Stok bahan baku terkait telah dikembalikan ke inventori.'}
                            </p>
                          </div>
                        </div>
                      ) : null}

                      {showFinancialDetails && isCompleted && (
                        <p className="text-xs text-ink-secondary tabular-nums">
                          Modal bahan{' '}
                          <strong className="text-coffee">{formatRupiah(order.totalHPP)}</strong>{' '}
                          &middot; Untung kotor{' '}
                          <strong
                            className={orderMargin < 0 ? 'text-status-danger-text' : 'text-accent'}
                          >
                            {formatRupiah(orderMargin)}
                          </strong>
                        </p>
                      )}
                      {order.items.map((item, idx) => {
                        const itemGrossProfit =
                          item.subtotal - item.hppPerUnit * item.quantity;
                        return (
                          <div
                            key={`${order.id}-mob-${item.menuItemId}-${idx}`}
                            className="rounded-lg bg-white px-3 py-2.5 text-xs border border-line tabular-nums space-y-1"
                          >
                            <div className="flex items-baseline justify-between gap-2">
                              <p className="font-semibold text-ink text-sm break-words">
                                {item.quantity}x {item.menuItemName}
                              </p>
                              <span
                                className={`font-bold shrink-0 text-sm ${
                                  isCancelled
                                    ? 'text-ink-muted line-through'
                                    : 'text-ink'
                                }`}
                              >
                                {formatRupiah(item.subtotal)}
                              </span>
                            </div>
                            <p className="text-ink-muted leading-relaxed">
                              Harga {formatRupiah(item.unitPrice)}
                              {showFinancialDetails && isCompleted && (
                                <>
                                  {' '}&middot; Modal/cup {formatRupiah(item.hppPerUnit)}{' '}
                                  &middot; Untung kotor{' '}
                                  <strong
                                    className={
                                      itemGrossProfit < 0
                                        ? 'text-status-danger-text'
                                        : 'text-accent'
                                    }
                                  >
                                    {formatRupiah(itemGrossProfit)}
                                  </strong>
                                </>
                              )}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {canCancelOrders && (
        <CancelOrderModal
          order={cancelTargetOrder}
          reason={cancelReason}
          isSubmitting={isCancelling}
          error={cancelError}
          onChangeReason={setCancelReason}
          onConfirm={() => void handleConfirmCancelOrder()}
          onClose={closeCancelModal}
        />
      )}
    </section>
  );
}

async function requestOwnerAnalytics(
  targetPeriod: AnalyticsPeriod,
  signal: AbortSignal
): Promise<OwnerDashboardAnalytics> {
  const response = await fetch(
    `/api/analytics/dashboard?period=${encodeURIComponent(targetPeriod)}`,
    {
      cache: 'no-store',
      signal,
    }
  );

  if (!response.ok) {
    let errorMessage = 'Gagal memuat laporan analitik pemilik. Silakan coba lagi.';
    try {
      const errBody = (await response.json()) as {
        error?: string | { message?: string };
        message?: string;
      };
      if (typeof errBody?.error === 'string' && errBody.error) {
        errorMessage = errBody.error;
      } else if (
        errBody?.error &&
        typeof errBody.error === 'object' &&
        errBody.error.message
      ) {
        errorMessage = errBody.error.message;
      } else if (errBody?.message) {
        errorMessage = errBody.message;
      }
    } catch {
      // Fallback to default message when error response is non-JSON
    }
    throw new Error(errorMessage);
  }

  return (await response.json()) as OwnerDashboardAnalytics;
}

export default function DashboardView() {
  const {
    currentUser,
    ingredients,
    menuItems,
    orders,
    opnameRecords,
    dashboardStats,
    lowStockAlerts,
    calculateMenuHPP,
    getAIForecasts,
    setActiveTab,
    refreshPosData,
    refreshForecasts,
    cancelOrder,
    pushToast,
    updateToast,
  } = useApp();

  const isFullOwnerView = currentUser
    ? canViewFullOwnerDashboard(currentUser.role)
    : false;
  const canOpenPos = currentUser ? canUsePos(currentUser.role) : false;
  const canVoidOrders = currentUser ? canCancelOrders(currentUser.role) : false;
  const canOpenInventory = currentUser
    ? canManageInventory(currentUser.role)
    : false;

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [hoveredFinSlice, setHoveredFinSlice] = useState<string | null>(null);
  const [selectedFinSlice, setSelectedFinSlice] = useState<string | null>(null);
  const [paymentFilter, setPaymentFilter] = useState<'all' | Order['paymentMethod']>('all');
  const [showDetailedAnalytics, setShowDetailedAnalytics] = useState(false);
  const [showAuditNotes, setShowAuditNotes] = useState(false);

  const [analyticsPeriod, setAnalyticsPeriod] = useState<AnalyticsPeriod>('30d');
  const [analytics, setAnalytics] = useState<OwnerDashboardAnalytics | null>(null);
  const [isAnalyticsLoading, setIsAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const analyticsAbortRef = useRef<AbortController | null>(null);
  const hasRequestedAnalyticsRef = useRef(false);
  const loadedPeriodRef = useRef<AnalyticsPeriod | null>(null);
  const inFlightPeriodRef = useRef<AnalyticsPeriod | null>(null);

  useEffect(() => {
    return () => {
      analyticsAbortRef.current?.abort();
      analyticsAbortRef.current = null;
      inFlightPeriodRef.current = null;
    };
  }, []);

  const fetchAnalytics = useCallback(async (targetPeriod: AnalyticsPeriod) => {
    analyticsAbortRef.current?.abort();
    const controller = new AbortController();
    analyticsAbortRef.current = controller;
    hasRequestedAnalyticsRef.current = true;
    inFlightPeriodRef.current = targetPeriod;

    setIsAnalyticsLoading(true);
    setAnalyticsError(null);

    try {
      const data = await requestOwnerAnalytics(targetPeriod, controller.signal);
      if (analyticsAbortRef.current === controller) {
        setAnalytics(data);
        loadedPeriodRef.current = targetPeriod;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      if (analyticsAbortRef.current === controller) {
        setAnalyticsError(
          err instanceof Error
            ? err.message
            : 'Gagal memuat laporan analitik pemilik. Silakan coba lagi.'
        );
      }
    } finally {
      if (analyticsAbortRef.current === controller) {
        inFlightPeriodRef.current = null;
        setIsAnalyticsLoading(false);
      }
    }
  }, []);

  const handleToggleDetailedAnalytics = () => {
    const nextOpen = !showDetailedAnalytics;
    setShowDetailedAnalytics(nextOpen);
    if (
      nextOpen &&
      loadedPeriodRef.current !== analyticsPeriod &&
      inFlightPeriodRef.current !== analyticsPeriod
    ) {
      void fetchAnalytics(analyticsPeriod);
    }
  };

  const handleChangePeriod = useCallback(
    (nextPeriod: AnalyticsPeriod) => {
      if (nextPeriod === analyticsPeriod) return;
      setAnalyticsPeriod(nextPeriod);
      void fetchAnalytics(nextPeriod);
    },
    [analyticsPeriod, fetchAnalytics]
  );

  const handleRetryAnalytics = useCallback(() => {
    void fetchAnalytics(analyticsPeriod);
  }, [analyticsPeriod, fetchAnalytics]);

  const activeRecentOrders = orders.filter(
    (order) => (order.status ?? 'COMPLETED') === 'COMPLETED'
  );
  const cancelledRecentCount = orders.filter(
    (order) => (order.status ?? 'COMPLETED') === 'CANCELLED'
  ).length;
  const inProgressRecentCount = Math.max(
    0,
    orders.length - activeRecentOrders.length - cancelledRecentCount
  );

  const ingSignature = ingredients
    .map((i) => `${i.id}:${i.stock}:${i.costPerUnit}`)
    .join('|');
  const menuSignature = menuItems
    .map((m) => `${m.id}:${m.price}:${m.recipe.length}`)
    .join('|');

  const dataSyncSignature = `${dashboardStats.totalOrdersCount}:${dashboardStats.completedOrdersCount}:${dashboardStats.totalRevenue}:${orders[0]?.id ?? ''}:${cancelledRecentCount}:${opnameRecords.length}:${opnameRecords[0]?.id ?? ''}:${ingSignature}:${menuSignature}`;
  const prevDataSyncRef = useRef(dataSyncSignature);

  useEffect(() => {
    if (prevDataSyncRef.current === dataSyncSignature) return;
    prevDataSyncRef.current = dataSyncSignature;
    loadedPeriodRef.current = null;
    if (!isFullOwnerView || !showDetailedAnalytics) return;

    const timer = setTimeout(() => {
      void fetchAnalytics(analyticsPeriod);
    }, 0);
    return () => clearTimeout(timer);
  }, [dataSyncSignature, isFullOwnerView, showDetailedAnalytics, analyticsPeriod, fetchAnalytics]);

  const handleOrderCancelled = useCallback(() => {
    loadedPeriodRef.current = null;
    if (isFullOwnerView && showDetailedAnalytics) {
      void fetchAnalytics(analyticsPeriod);
    }
  }, [isFullOwnerView, showDetailedAnalytics, analyticsPeriod, fetchAnalytics]);

  const forecasts = isFullOwnerView ? getAIForecasts() : [];

  const financial = computeFinancialSummary(dashboardStats, orders);
  const stockSummary = computeStockHealthSummary(ingredients, forecasts);
  const forecastSummary = isFullOwnerView
    ? computeForecastSummary(forecasts, ingredients)
    : {
        criticalCount: 0,
        warningCount: 0,
        safeCount: 0,
        actionableCount: 0,
        unquantifiedActionableCount: 0,
        totalEstimatedRestockCost: 0,
        rows: [],
      };
  const menuSummary = isFullOwnerView
    ? computeMenuProfitabilitySummary(menuItems, calculateMenuHPP)
    : {
        activeCount: 0,
        avgGrossMarginPct: 0,
        lowestMarginMenu: null,
        highestMarginMenu: null,
        menus: [],
        categories: [],
      };
  const recentOrdersSummary = computeRecentOrdersSummary(activeRecentOrders);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      const tasks: Promise<unknown>[] = [refreshPosData()];
      if (isFullOwnerView) {
        tasks.push(refreshForecasts(false));
      }
      const shouldRefreshAnalytics =
        isFullOwnerView && (showDetailedAnalytics || hasRequestedAnalyticsRef.current);
      if (shouldRefreshAnalytics) {
        tasks.push(fetchAnalytics(analyticsPeriod));
      }
      await Promise.all(tasks);
    } finally {
      setIsRefreshing(false);
    }
  };

  const activePeriodLabel =
    analytics?.availablePeriods?.find((opt) => opt.value === analyticsPeriod)?.label ??
    ANALYTICS_PERIOD_OPTIONS.find((opt) => opt.value === analyticsPeriod)?.label ??
    analytics?.periodLabel ??
    '30 Hari';

  const finSlices: DonutSlice[] = [
    {
      id: 'gross-profit',
      label: 'Laba Kotor',
      value: Math.max(0, financial.grossProfit),
      sharePct: financial.grossMarginPct,
<<<<<<< Updated upstream
      color: '#347653',
=======
      color: '#A7C99B',
>>>>>>> Stashed changes
      formattedValue: formatRupiah(financial.grossProfit),
    },
    {
      id: 'hpp',
      label: 'Modal Bahan (HPP Resep)',
      value: Math.max(0, financial.totalHPP),
      sharePct: financial.hppRatioPct,
<<<<<<< Updated upstream
      color: '#8D5B42',
=======
      color: '#6B422F',
>>>>>>> Stashed changes
      formattedValue: formatRupiah(financial.totalHPP),
    },
  ];

  const activeFinSliceId = hoveredFinSlice ?? selectedFinSlice;
  const activeFinSlice = finSlices.find((s) => s.id === activeFinSliceId) ?? null;

  const handleToggleFinSlice = (id: string) => {
    setSelectedFinSlice((prev) => (prev === id ? null : id));
  };

  const prioritizedLowNames = stockSummary.rows
    .filter((r) => r.severity === 'emergency' || r.severity === 'low')
    .map((r) => r.ingredient.name);
  const alertPreview = prioritizedLowNames.slice(0, 3);
  const remainingLowCount = Math.max(0, prioritizedLowNames.length - alertPreview.length);

  const stockTotal = Math.max(1, stockSummary.totalCount);
  const emergencyPct = (stockSummary.emergencyCount / stockTotal) * 100;
  const warningLowPct = (stockSummary.warningOnlyLowCount / stockTotal) * 100;
  const safePct = (stockSummary.safeCount / stockTotal) * 100;

  const forecastTotal = Math.max(
    1,
    forecastSummary.criticalCount + forecastSummary.warningCount + forecastSummary.safeCount
  );
  const critUrgPct = (forecastSummary.criticalCount / forecastTotal) * 100;
  const warnUrgPct = (forecastSummary.warningCount / forecastTotal) * 100;
  const safeUrgPct = (forecastSummary.safeCount / forecastTotal) * 100;

  const hasFinancialData = financial.totalRevenue > 0 || financial.completedOrdersCount > 0;
  const donutCenterLabel = !hasFinancialData
    ? 'Belum ada data'
    : activeFinSlice
      ? activeFinSlice.id === 'hpp'
        ? 'Modal Bahan'
        : activeFinSlice.label
      : 'Laba Kotor';

  return (
    <div className="space-y-8">
      {/* Outlet Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-1">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-accent">
              Outlet UPN Jakarta
              {currentUser
                ? ` · ${currentUser.fullName} (${ROLE_LABELS[currentUser.role]})`
                : ''}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-coffee mt-0.5">
              {isFullOwnerView
                ? 'Ringkasan Outlet BeskaBean'
                : 'Dashboard Operasional Kasir'}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={isRefreshing}
            aria-label="Muat ulang data terbaru"
            title="Muat ulang data terbaru"
            className="inline-flex min-h-[44px] min-w-[44px] h-11 w-11 cursor-pointer items-center justify-center rounded-xl border border-line bg-surface text-ink-secondary hover:bg-canvas hover:text-coffee disabled:cursor-not-allowed disabled:opacity-50 transition motion-reduce:transition-none"
          >
            <RefreshCw
              className={`h-4 w-4 ${isRefreshing ? 'animate-spin motion-reduce:animate-none' : ''}`}
              aria-hidden="true"
            />
          </button>

          {canOpenInventory && (
            <button
              type="button"
              onClick={() => setActiveTab('inventory')}
              className="min-h-[44px] cursor-pointer inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2 text-sm font-semibold text-coffee hover:bg-canvas transition motion-reduce:transition-none"
            >
              <ClipboardCheck className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>Cek Stok</span>
            </button>
          )}

          {canOpenPos && (
            <button
              type="button"
              onClick={() => setActiveTab('pos')}
              className="min-h-[44px] cursor-pointer inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2 text-sm font-semibold text-brand-text hover:bg-brand-hover transition shadow-xs motion-reduce:transition-none"
            >
              <ShoppingCart className="h-4 w-4" aria-hidden="true" />
              <span>Kasir POS</span>
            </button>
          )}
        </div>
      </header>

      {/* High-Contrast Stock Alert Banner */}
      {lowStockAlerts.length > 0 && (
        <section
          role="alert"
          aria-label="Peringatan stok bahan menipis"
          className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-2xl border border-status-danger-border bg-status-danger-bg px-5 py-4 text-status-danger-text"
        >
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <div className="rounded-xl bg-status-danger-bg p-2.5 text-status-danger-text shrink-0">
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-base font-bold text-status-danger-text tabular-nums">
                  {lowStockAlerts.length} dari {ingredients.length} Bahan di Bawah Batas Aman
                </h2>
                {stockSummary.emergencyCount > 0 && (
                  <span className="rounded-lg bg-status-danger-text px-2.5 py-0.5 text-xs font-bold text-white tabular-nums">
                    {stockSummary.emergencyCount} Kritis (&le;65%)
                  </span>
                )}
              </div>
              <p className="text-sm text-status-danger-text mt-1">
                Perlu segera dicek: <strong>{alertPreview.join(', ')}</strong>
                {remainingLowCount > 0 ? ` dan ${remainingLowCount} bahan lainnya.` : '.'}
              </p>
            </div>
          </div>

          {canOpenInventory && (
            <button
              type="button"
              onClick={() => setActiveTab('inventory')}
<<<<<<< Updated upstream
              className="min-h-[44px] shrink-0 cursor-pointer inline-flex items-center justify-center rounded-xl bg-status-danger-text px-5 py-2 text-sm font-semibold text-white hover:bg-status-danger-text active:bg-coffee-hover focus-visible:outline-2 focus-visible:outline-coffee transition motion-reduce:transition-none self-start md:self-auto"
=======
              className="min-h-[44px] shrink-0 cursor-pointer inline-flex items-center justify-center rounded-xl bg-status-danger-text px-5 py-2 text-sm font-semibold text-white hover:bg-coffee active:bg-coffee-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coffee transition motion-reduce:transition-none self-start md:self-auto"
>>>>>>> Stashed changes
            >
              Cek Stok Sekarang
            </button>
          )}
        </section>
      )}

      {!isFullOwnerView && (
        <section
          aria-label="Ringkasan Operasional Shift Kasir"
          className="grid grid-cols-1 sm:grid-cols-3 gap-4"
        >
          <article className="rounded-2xl border border-line bg-white p-5 space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Pesanan Selesai
            </p>
            <p className="text-3xl font-bold text-ink tabular-nums">
              {financial.completedOrdersCount.toLocaleString('id-ID')}
            </p>
            <p className="text-xs text-ink-muted">
              Tingkat selesai {formatPercent(financial.completionRatePct)} dari{' '}
              {financial.totalOrdersCount.toLocaleString('id-ID')} pesanan
            </p>
          </article>

          <article className="rounded-2xl border border-line bg-white p-5 space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Menu Aktif Siap Jual
            </p>
            <p className="text-3xl font-bold text-ink tabular-nums">
              {menuItems.filter((m) => m.available).length} / {menuItems.length}
            </p>
            <p className="text-xs text-ink-muted">
              Tersedia untuk transaksi di layar Kasir POS
            </p>
          </article>

          <article className="rounded-2xl border border-line bg-white p-5 space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Transaksi Aktif Terbaru
            </p>
            <p className="text-3xl font-bold text-ink tabular-nums">
              {activeRecentOrders.length}
            </p>
            <p className="text-xs text-ink-muted tabular-nums">
              Rata-rata struk aktif{' '}
              {activeRecentOrders.length > 0
                ? formatRupiah(
                    recentOrdersSummary.sampleTotalAmount /
                      activeRecentOrders.length
                  )
                : 'Rp 0'}
              {cancelledRecentCount > 0 || inProgressRecentCount > 0
                ? ` (${[
                    cancelledRecentCount > 0 ? `${cancelledRecentCount} dibatalkan` : null,
                    inProgressRecentCount > 0 ? `${inProgressRecentCount} proses` : null,
                  ]
                    .filter(Boolean)
                    .join(', ')})`
                : ''}
            </p>
          </article>
        </section>
      )}

      {/* Hero Focal Point: Unified Financial & Margin Overview (Owner & Developer only) */}
      {isFullOwnerView && (
      <section
        aria-label="Ringkasan Total Penjualan, Laba Kotor, dan Modal Bahan"
        className="rounded-2xl border border-line bg-white p-6 sm:p-8"
      >
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.5fr)_minmax(310px,1fr)] gap-7 xl:gap-8 items-center">
          {/* Left: Primary Readable Figures */}
          <div className="min-w-0 space-y-6">
            <div>
              <div className="flex items-center gap-1">
                <h2 className="text-base font-semibold text-ink-secondary">
                  Total Penjualan
                </h2>
                <InfoTooltip
                  label="Penjelasan total penjualan, laba kotor, dan modal bahan"
                  align="left"
                  content="Total Penjualan adalah seluruh uang masuk dari pesanan selesai setelah dipotong diskon. Laba Kotor adalah sisa penjualan setelah dikurangi Modal Bahan (HPP Resep), yaitu biaya bahan sesuai takaran resep di sistem. Angka Laba Kotor ini belum memotong komisi Online Delivery 20%, biaya kemasan tambahan, dan selisih susut bahan (waste atau opname)."
                />
              </div>
              <p className="mt-1 text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-tight text-ink tabular-nums leading-tight">
                {formatRupiah(financial.totalRevenue)}
              </p>
              <p className="mt-1.5 text-sm sm:text-base text-ink-muted tabular-nums">
                {!hasFinancialData
                  ? 'Belum ada pesanan selesai yang tercatat.'
                  : financial.isUsingFallbackOrders
                    ? `Dari ${financial.completedOrdersCount.toLocaleString('id-ID')} transaksi sampel terbaru setelah diskon`
                    : `Dari ${financial.completedOrdersCount.toLocaleString('id-ID')} pesanan selesai setelah diskon`}
              </p>
            </div>

            {/* 3 Key Figures separated by hairlines */}
            <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1.25fr)_minmax(0,1.1fr)] sm:grid-rows-[auto_auto_auto_auto] gap-y-5 sm:gap-y-0 sm:gap-x-4 pt-5 border-t border-line">
              <div className="sm:row-span-4 sm:grid sm:grid-rows-subgrid">
                <p className="text-sm font-semibold text-ink-secondary self-end leading-snug">
                  Laba Kotor
                </p>
                <p
                  className={`mt-1 text-xl xl:text-2xl font-bold tabular-nums leading-tight whitespace-nowrap ${
                    financial.grossProfit < 0 ? 'text-status-danger-text' : 'text-accent'
                  }`}
                >
                  {formatCompactRupiah(financial.grossProfit)}
                </p>
                <p
                  className={`text-sm font-semibold tabular-nums mt-1 whitespace-nowrap ${
                    financial.grossMarginPct < 0 ? 'text-status-danger-text' : 'text-status-success-text'
                  }`}
                >
                  Porsi {formatPercent(financial.grossMarginPct)}
                </p>
                <p className="text-xs text-ink-muted leading-snug mt-1">
                  Sisa penjualan setelah biaya bahan resep
                </p>
              </div>

              <div className="sm:row-span-4 sm:grid sm:grid-rows-subgrid sm:border-l sm:border-line sm:pl-4">
                <p className="text-sm font-semibold text-ink-secondary self-end leading-snug">
                  Modal Bahan (HPP Resep)
                </p>
                <p className="mt-1 text-xl xl:text-2xl font-bold text-coffee tabular-nums leading-tight whitespace-nowrap">
                  {formatCompactRupiah(financial.totalHPP)}
                </p>
                <p className="text-sm font-semibold text-coffee tabular-nums mt-1 whitespace-nowrap">
                  Porsi {formatPercent(financial.hppRatioPct)}
                </p>
                <p className="text-xs text-ink-muted leading-snug mt-1">
                  Biaya bahan sesuai takaran resep
                </p>
              </div>

              <div className="sm:row-span-4 sm:grid sm:grid-rows-subgrid sm:border-l sm:border-line sm:pl-4">
                <p className="text-sm font-semibold text-ink-secondary self-end leading-snug">
                  Pesanan Selesai
                </p>
                <p className="mt-1 text-xl xl:text-2xl font-bold text-ink tabular-nums leading-tight whitespace-nowrap">
                  {financial.completedOrdersCount.toLocaleString('id-ID')}
                </p>
                <p className="text-sm font-semibold text-ink-secondary tabular-nums mt-1">
                  Rata-rata{' '}
                  <span className="whitespace-nowrap">
                    {formatRupiah(financial.averageOrderValue)}
                  </span>
                </p>
                <p className="text-xs text-ink-muted leading-snug mt-1">
                  Rata-rata belanja per transaksi
                </p>
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm tabular-nums">
                <span className="font-semibold text-ink-secondary">Pesanan Berhasil Diselesaikan</span>
                <span className="font-bold text-ink">
                  {formatPercent(financial.completionRatePct)}{' '}
                  <span className="font-normal text-ink-muted">
                    {financial.totalOrdersCount === 0
                      ? '(belum ada pesanan tercatat)'
                      : `(${financial.completedOrdersCount.toLocaleString('id-ID')} dari ${financial.totalOrdersCount.toLocaleString('id-ID')} pesanan${
                          financial.nonCompletedOrdersCount > 0
                            ? `, ${financial.nonCompletedOrdersCount.toLocaleString('id-ID')} batal/proses`
                            : ', semua selesai'
                        })`}
                  </span>
                </span>
              </div>
              <div
                className="h-3.5 w-full rounded-full bg-surface-muted overflow-hidden flex border border-line"
                role="img"
                aria-label={
                  financial.totalOrdersCount === 0
                    ? 'Belum ada pesanan tercatat'
                    : `${formatPercent(financial.completionRatePct)} pesanan berhasil diselesaikan`
                }
              >
                {financial.totalOrdersCount > 0 && financial.completedOrdersCount > 0 && (
                  <div
                    className="h-full bg-coffee"
                    style={{ width: `${Math.min(100, financial.completionRatePct)}%` }}
                  />
                )}
                {financial.totalOrdersCount > 0 && financial.nonCompletedOrdersCount > 0 && (
                  <div
                    className="h-full bg-status-danger-text"
                    style={{ width: `${Math.max(0, 100 - financial.completionRatePct)}%` }}
                  />
                )}
              </div>
              <p className="text-xs text-ink-muted leading-relaxed pt-1">
                Catatan: Laba Kotor belum memotong komisi Online Delivery 20%, biaya kemasan tambahan, dan selisih susut bahan (waste atau opname).
              </p>
            </div>
          </div>

          {/* Right: Large Interactive Margin Donut */}
          <div className="flex flex-col items-center gap-5 lg:border-l lg:border-line lg:pl-7">
            <DonutChart
              slices={finSlices}
              size={220}
              strokeWidth={28}
              centerPrimary={
                activeFinSlice
                  ? formatPercent(activeFinSlice.sharePct)
                  : formatPercent(financial.grossMarginPct)
              }
              centerSecondary={donutCenterLabel}
              ariaLabel={`Pembagian penjualan: Laba Kotor ${formatPercent(financial.grossMarginPct)}, Modal Bahan ${formatPercent(financial.hppRatioPct)}`}
              activeId={activeFinSliceId}
              onHoverChange={setHoveredFinSlice}
              onSelectSlice={handleToggleFinSlice}
            />

            <div className="w-full space-y-2.5">
              {finSlices.map((slice) => {
                const isActive = activeFinSliceId === slice.id;
                const isPinned = selectedFinSlice === slice.id;
                return (
                  <button
                    key={slice.id}
                    type="button"
                    aria-pressed={isPinned}
                    onMouseEnter={() => setHoveredFinSlice(slice.id)}
                    onMouseLeave={() => setHoveredFinSlice(null)}
                    onFocus={() => setHoveredFinSlice(slice.id)}
                    onBlur={() => setHoveredFinSlice(null)}
                    onClick={() => handleToggleFinSlice(slice.id)}
                    className={`min-h-[48px] flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-left text-sm transition motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-accent ${
                      isActive
                        ? 'border-ink-muted bg-surface-muted'
                        : 'border-line bg-canvas hover:bg-surface-muted'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5 font-semibold text-ink leading-snug">
                      <span
                        className="h-3.5 w-3.5 rounded-full shrink-0 border border-ink-muted/75"
                        style={{ backgroundColor: slice.color }}
                        aria-hidden="true"
                      />
                      <span>{slice.label}</span>
                    </span>
                    <span className="tabular-nums text-right shrink-0 leading-tight">
                      <strong className="block text-ink">{slice.formattedValue}</strong>
                      <span className="block text-xs font-semibold text-ink-muted mt-0.5">
                        {formatPercent(slice.sharePct)} dari penjualan
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>
      )}

      {/* Two Operational Pulse Cards */}
      <section
        aria-label="Ringkasan Kondisi Stok dan Perkiraan Belanja Bahan"
        className={`grid grid-cols-1 ${isFullOwnerView ? 'md:grid-cols-2' : ''} gap-6`}
      >
        {/* Pulse A: Stock Health */}
        <article className="rounded-2xl border border-line bg-white p-6 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-ink">Kondisi Stok Bahan</h2>
              <p className="text-sm text-ink-muted mt-0.5">
                Perbandingan stok gudang dengan Batas Aman Stok
              </p>
            </div>
            <InfoTooltip
              label="Penjelasan kondisi stok dan batas aman"
              content="Batas Aman Stok (di sistem disebut ROP atau Reorder Point) adalah jumlah minimal bahan sebelum perlu dipesan ulang. Status Kritis berarti stok tinggal 65% atau kurang dari batas aman, Menipis di antara 65% sampai 100%, dan Aman di atas 100%. Perhitungan memakai stok siap pakai (stok fisik dikurangi stok terpesan jika ada)."
            />
          </div>

          <div className="flex flex-wrap items-baseline justify-between gap-3 tabular-nums">
            <p className="text-3xl font-bold text-ink">
              {stockSummary.safeCount} / {stockSummary.totalCount}{' '}
              <span className="text-base font-semibold text-ink-muted">Bahan Aman</span>
            </p>
            <span
              className={`text-sm font-bold ${
                stockSummary.totalCount === 0
                  ? 'text-ink-muted'
                  : stockSummary.lowCount > 0
                    ? 'text-status-danger-text'
                    : 'text-accent'
              }`}
            >
              {stockSummary.totalCount === 0
                ? 'Belum ada data bahan'
                : stockSummary.lowCount > 0
                  ? `${stockSummary.lowCount} perlu dipesan`
                  : 'Semua stok aman'}
            </span>
          </div>

          <div
            className="h-3.5 w-full rounded-full bg-surface-muted overflow-hidden flex gap-0.5"
            role="img"
            aria-label={`${stockSummary.emergencyCount} bahan kritis, ${stockSummary.warningOnlyLowCount} bahan menipis, ${stockSummary.safeCount} bahan aman`}
          >
            {emergencyPct > 0 && (
              <div className="h-full bg-status-danger-text rounded-l-full" style={{ width: `${emergencyPct}%` }} />
            )}
            {warningLowPct > 0 && (
              <div className="h-full bg-coffee" style={{ width: `${warningLowPct}%` }} />
            )}
            {safePct > 0 && (
              <div className="h-full bg-brand rounded-r-full" style={{ width: `${safePct}%` }} />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-sm text-ink-secondary tabular-nums">
            <span>
              <strong className="text-status-danger-text">{stockSummary.emergencyCount}</strong> kritis &middot;{' '}
              <strong className="text-coffee">{stockSummary.warningOnlyLowCount}</strong> menipis &middot;{' '}
              <strong className="text-accent">{stockSummary.safeCount}</strong> aman
            </span>
            {isFullOwnerView && (
              <span className="font-bold text-ink">
                Nilai stok: {formatRupiah(stockSummary.totalInventoryValue)}
              </span>
            )}
          </div>
        </article>

        {/* Pulse B: Automatic Restock Estimate (Owner & Developer only) */}
        {isFullOwnerView && (
        <article className="rounded-2xl border border-line bg-white p-6 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-ink">Perkiraan Otomatis Belanja Stok</h2>
              <p className="text-sm text-ink-muted mt-0.5">
                Dihitung dari rata-rata pemakaian bahan harian
              </p>
            </div>
            <InfoTooltip
              label="Penjelasan perkiraan otomatis belanja stok"
              content="Perkiraan belanja stok menggunakan model prediksi permintaan (atau fallback safety-stock berbasis rata-rata pemakaian harian dan lead time supplier). Bahan ditandai Kritis jika perkiraan habis menyentuh lead time supplier atau stok tersedia menyentuh Batas Aman Stok (ROP)."
            />
          </div>

          <div className="flex flex-wrap items-baseline justify-between gap-3 tabular-nums">
            <p className="text-3xl font-bold text-ink">
              {forecastSummary.criticalCount}{' '}
              <span
                className={`text-base font-semibold ${
                  forecastSummary.rows.length === 0
                    ? 'text-ink-muted'
                    : forecastSummary.criticalCount > 0
                      ? 'text-status-danger-text'
                      : 'text-accent'
                }`}
              >
                Bahan Kritis
              </span>
            </p>
            <span
              className={`text-sm font-bold ${
                forecastSummary.actionableCount > 0 &&
                forecastSummary.totalEstimatedRestockCost <= 0
                  ? 'text-coffee'
                  : 'text-ink'
              }`}
            >
              {forecastSummary.rows.length === 0
                ? 'Belum ada data prediksi'
                : forecastSummary.actionableCount > 0 &&
                    forecastSummary.totalEstimatedRestockCost <= 0
                  ? 'Perlu cek qty belanja'
                  : `Perkiraan ${formatCompactRupiah(forecastSummary.totalEstimatedRestockCost)}`}
            </span>
          </div>

          <div
            className="h-3.5 w-full rounded-full bg-surface-muted overflow-hidden flex gap-0.5"
            role="img"
            aria-label={`${forecastSummary.criticalCount} bahan kritis, ${forecastSummary.warningCount} bahan waspada, ${forecastSummary.safeCount} bahan aman`}
          >
            {critUrgPct > 0 && (
              <div className="h-full bg-status-danger-text rounded-l-full" style={{ width: `${critUrgPct}%` }} />
            )}
            {warnUrgPct > 0 && (
              <div className="h-full bg-coffee" style={{ width: `${warnUrgPct}%` }} />
            )}
            {safeUrgPct > 0 && (
              <div className="h-full bg-brand rounded-r-full" style={{ width: `${safeUrgPct}%` }} />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm tabular-nums">
            <span className="text-ink-secondary">
              <strong className="text-coffee">{forecastSummary.warningCount}</strong> waspada &middot;{' '}
              <strong className="text-accent">{forecastSummary.safeCount}</strong> aman
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('forecast')}
              className="min-h-[44px] inline-flex items-center px-2 -mr-2 cursor-pointer font-bold text-ink underline underline-offset-4 hover:text-coffee focus-visible:outline-2 focus-visible:outline-accent rounded-lg transition motion-reduce:transition-none"
            >
              Lihat Rencana Belanja
            </button>
          </div>
        </article>
        )}
      </section>

      {/* Single Collapsible Section: Comprehensive Owner Analytics (Owner & Developer only) */}
      {isFullOwnerView && (
      <section
        aria-label="Analitik Lengkap dan Ringkasan Operasional"
        className="rounded-2xl border border-line bg-white"
      >
        <button
          type="button"
          onClick={handleToggleDetailedAnalytics}
          aria-expanded={showDetailedAnalytics}
          aria-controls="dashboard-detailed-analytics-panel"
          className={`min-h-[56px] w-full cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 sm:px-6 py-4 text-left hover:bg-canvas active:bg-surface-muted/80 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent transition motion-reduce:transition-none ${
            showDetailedAnalytics ? 'rounded-t-2xl' : 'rounded-2xl'
          }`}
        >
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-ink border border-line">
              <BarChart3 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-ink tracking-tight">
                  Analitik Lengkap &amp; Ringkasan Operasional
                </h2>
                <span className="rounded-lg border border-line bg-surface-muted px-2.5 py-0.5 text-xs font-semibold text-ink-secondary">
                  {activePeriodLabel}
                </span>
              </div>
              <p className="text-sm text-ink-muted mt-0.5 leading-snug">
                Tren keuangan, jam ramai, cara pesan, menu terlaris, kebocoran bahan, stok, margin menu, belanja stok, dan cara bayar.
              </p>
            </div>
          </div>

<<<<<<< Updated upstream
          <span className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl border border-line-strong bg-white px-4 py-2 text-sm font-semibold text-ink self-start sm:self-center">
=======
          <span className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl border border-ink-muted/75 bg-white px-4 py-2 text-sm font-semibold text-ink self-start sm:self-center">
>>>>>>> Stashed changes
            <span>{showDetailedAnalytics ? 'Sembunyikan' : 'Tampilkan Semua'}</span>
            {showDetailedAnalytics ? (
              <ChevronUp className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
            )}
          </span>
        </button>

        {showDetailedAnalytics && (
          <div
            id="dashboard-detailed-analytics-panel"
            className="border-t border-line bg-canvas/70 p-3 sm:p-5 rounded-b-2xl"
          >
            <DashboardDetailsPanel
              analytics={analytics}
              period={analyticsPeriod}
              onChangePeriod={handleChangePeriod}
              isLoading={isAnalyticsLoading}
              error={analyticsError}
              onRetry={handleRetryAnalytics}
              stockSummary={stockSummary}
              menuSummary={menuSummary}
              forecastSummary={forecastSummary}
              recentOrdersSummary={recentOrdersSummary}
              paymentFilter={paymentFilter}
              onChangePaymentFilter={setPaymentFilter}
              onNavigate={setActiveTab}
            />
          </div>
        )}
      </section>
      )}

      {/* Recent Transactions Table */}
      <RecentTransactionsTable
        orders={orders}
        summary={recentOrdersSummary}
        paymentFilter={paymentFilter}
        onChangePaymentFilter={setPaymentFilter}
        onNavigate={setActiveTab}
        canOpenPos={canOpenPos}
        canCancelOrders={canVoidOrders}
        showFinancialDetails={isFullOwnerView}
        onCancelOrder={cancelOrder}
        onOrderCancelled={handleOrderCancelled}
        pushToast={pushToast}
        updateToast={updateToast}
      />

      {/* Collapsible Data & Formula Reference Footer (Owner & Developer only) */}
      {isFullOwnerView && (
      <footer className="flex flex-col items-end pt-2">
        <button
          type="button"
          onClick={() => setShowAuditNotes((prev) => !prev)}
          aria-expanded={showAuditNotes}
<<<<<<< Updated upstream
          className="min-h-[44px] cursor-pointer inline-flex items-center gap-2 rounded-xl border border-line-strong bg-white px-4 py-2 text-sm font-semibold text-ink-secondary hover:bg-canvas active:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent transition motion-reduce:transition-none"
=======
          className="min-h-[44px] cursor-pointer inline-flex items-center gap-2 rounded-xl border border-ink-muted/75 bg-white px-4 py-2 text-sm font-semibold text-ink-secondary hover:bg-canvas active:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent transition motion-reduce:transition-none"
>>>>>>> Stashed changes
        >
          <Info className="h-4 w-4 text-ink-muted" aria-hidden="true" />
          <span>Cara Hitung &amp; Catatan Data</span>
          {showAuditNotes ? (
            <ChevronUp className="h-4 w-4 text-ink-muted" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 text-ink-muted" aria-hidden="true" />
          )}
        </button>

        {showAuditNotes && (
          <div className="mt-3 w-full rounded-2xl border border-line bg-white p-6 grid grid-cols-1 md:grid-cols-3 gap-6 text-sm leading-relaxed text-ink-secondary">
            <div>
              <p className="font-bold text-ink mb-1.5">1. Penjualan, Modal Bahan, dan Laba</p>
              <p>
                Total Penjualan di bagian atas menjumlahkan seluruh pesanan berstatus selesai setelah potongan diskon. Modal Bahan (HPP Resep) dihitung dari takaran resep di sistem, sehingga belum mencakup bahan terbuang (waste) atau selisih cek stok (opname). Laba Kotor pada ringkasan utama belum memotong komisi Online Delivery 20% dan biaya kemasan tambahan, sedangkan Untung Bersih pada Analisis Pemilik sudah memperhitungkan kedua potongan tersebut.
              </p>
            </div>
            <div>
              <p className="font-bold text-ink mb-1.5">2. Kondisi Stok &amp; Perkiraan Belanja</p>
              <p>
                Status stok membandingkan stok siap pakai (stok fisik dikurangi stok cadangan/terpesan dari server) terhadap Batas Aman Stok (ROP). Perkiraan belanja dihitung oleh layanan prediksi permintaan (ML) dengan fallback rumus safety-stock berbasis rata-rata pemakaian harian, lead time supplier, dan Batas Aman Stok (ROP) saat layanan ML tidak tersedia.
              </p>
            </div>
            <div>
              <p className="font-bold text-ink mb-1.5">3. Sumber Data Analitik &amp; Transaksi Terbaru</p>
              <p>
                Tren Keuangan, Jam Ramai, Pola Hari, Cara Pesan, Menu Terlaris, dan Kebocoran Bahan dibaca langsung dari server (/api/analytics/dashboard) berdasarkan pesanan selesai. Khusus analisis kebocoran bahan,{' '}
                {analytics?.shrinkage.logCoverageEnd
                  ? `catatan log gudang (inventory_logs) tercatat hingga ${formatIsoDateId(analytics.shrinkage.logCoverageEnd)}.`
                    : analytics
                    ? 'catatan log gudang (inventory_logs) belum tersedia pada periode yang dipilih.'
                    : 'catatan log gudang (inventory_logs) mencakup riwayat pemakaian, bahan terbuang, dan selisih opname yang tersedia di server.'}{' '}
                Sementara itu, Daftar Transaksi Terbaru dan ringkasan Cara Bayar Pelanggan tetap menampilkan sampel 50 transaksi terakhir dari /api/pos/bootstrap.
              </p>
            </div>
          </div>
        )}
      </footer>
      )}
    </div>
  );
}
