'use client';

import React, { useId, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  CalendarRange,
  PackageCheck,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import type { Order } from '@/types';
import {
  DonutChart,
  HorizontalMetricBar,
  SectionCardHeader,
  type DonutSlice,
} from './ChartPrimitives';
import {
  ANALYTICS_PERIOD_OPTIONS,
  formatCompactRupiah,
  formatDecimal,
  formatPercent,
  formatRupiah,
  formatShortDateId,
  INGREDIENT_CATEGORY_LABELS,
  PAYMENT_METHOD_LABELS,
  type AnalyticsChannelBreakdown,
  type AnalyticsPeakHourPoint,
  type AnalyticsPeriod,
  type AnalyticsTimeSeriesPoint,
  type ForecastSummary,
  type MenuProfitabilitySummary,
  type OwnerDashboardAnalytics,
  type RecentOrdersSummary,
  type ShrinkageAlertLevel,
  type StockHealthRow,
  type StockHealthSummary,
} from './dashboardMetrics';

export interface DashboardDetailsPanelProps {
  analytics: OwnerDashboardAnalytics | null;
  period: AnalyticsPeriod;
  onChangePeriod: (period: AnalyticsPeriod) => void;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  stockSummary: StockHealthSummary;
  menuSummary: MenuProfitabilitySummary;
  forecastSummary: ForecastSummary;
  recentOrdersSummary: RecentOrdersSummary;
  paymentFilter: 'all' | Order['paymentMethod'];
  onChangePaymentFilter: (filter: 'all' | Order['paymentMethod']) => void;
  onNavigate: (tab: string) => void;
}

type StockChartMode = 'rop' | 'days';
type MenuChartMode = 'margin' | 'price-hpp' | 'category';
type MenuSortDir = 'asc' | 'desc';

interface StockTone {
  bar: string;
  text: string;
  badge: string;
  tag: string;
}

const TOP_URGENT_STOCK_LIMIT = 5;
const STOCK_DAYS_MAX = 10;

const PAYMENT_METHOD_COLORS: Record<Order['paymentMethod'], string> = {
  qris: '#6B422F',
  cash: '#347653',
  transfer: '#8D5B42',
};

const CARD_CLASS = 'rounded-2xl border border-line bg-white p-5 sm:p-7';
const FOCUS_STONE = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const TRANSITION = 'transition motion-reduce:transition-none';
const PULSE = 'animate-pulse motion-reduce:animate-none';
const PRIMARY_BTN = `min-h-[44px] w-full sm:w-auto cursor-pointer inline-flex items-center justify-center rounded-xl bg-coffee px-4 py-2.5 text-sm font-semibold text-white hover:bg-coffee-hover active:bg-coffee ${FOCUS_STONE} ${TRANSITION} shrink-0`;

const SHRINKAGE_META: Record<
  ShrinkageAlertLevel,
  {
    label: string;
    thresholdHint: string;
    summaryText: string;
    badgeClass: string;
    valueClass: string;
    panelClass: string;
    activeLight: 'green' | 'amber' | 'red';
  }
> = {
  normal: {
    label: 'Aman',
    thresholdHint: '<= 2,5%',
    summaryText: 'Takaran resep dan stok fisik masih dalam batas wajar.',
    badgeClass: 'border-status-success-border bg-status-success-bg text-status-success-text',
    valueClass: 'text-accent',
    panelClass: 'border-status-success-border bg-status-success-bg/60',
    activeLight: 'green',
  },
  medium: {
    label: 'Perlu Cek Takaran',
    thresholdHint: '2,5% - 3,5%',
    summaryText: 'Periksa kalibrasi takaran bar dan pencatatan bahan terbuang.',
    badgeClass: 'border-status-warning-border bg-status-warning-bg text-ink',
    valueClass: 'text-coffee',
    panelClass: 'border-status-warning-border bg-status-warning-bg/60',
    activeLight: 'amber',
  },
  high: {
    label: 'Prioritas Tinggi',
    thresholdHint: '> 3,5%',
    summaryText: 'Segera audit stok fisik dan sumber kebocoran pada bahan utama.',
    badgeClass: 'border-status-danger-border bg-status-danger-bg text-status-danger-text',
    valueClass: 'text-status-danger-text',
    panelClass: 'border-status-danger-border bg-status-danger-bg/60',
    activeLight: 'red',
  },
};

function formatSignedPercent(value: number, fractionDigits = 1): string {
  return `${value > 0 ? '+' : ''}${formatPercent(value, fractionDigits)}`;
}

function formatAxisRupiah(value: number): string {
  if (value <= 0) return 'Rp 0';
  if (value >= 1_000_000_000) {
    const num = value / 1_000_000_000;
    return `Rp ${num.toLocaleString('id-ID', { minimumFractionDigits: num % 1 === 0 ? 0 : 1, maximumFractionDigits: 1 })} M`;
  }
  if (value >= 1_000_000) {
    const num = value / 1_000_000;
    return `Rp ${num.toLocaleString('id-ID', { minimumFractionDigits: num >= 10 || num % 1 === 0 ? 0 : 1, maximumFractionDigits: num >= 10 ? 0 : 1 })} jt`;
  }
  if (value >= 1_000) return `Rp ${Math.round(value / 1_000).toLocaleString('id-ID')} rb`;
  return `Rp ${Math.round(value).toLocaleString('id-ID')}`;
}

function computeNiceMax(rawMax: number): number {
  if (!Number.isFinite(rawMax) || rawMax <= 0) return 1_000_000;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const normalized = rawMax / magnitude;
  const factor = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((f) => normalized <= f) ?? 10;
  return factor * magnitude;
}

function formatChannelDeductionNote(channel: AnalyticsChannelBreakdown): string {
  const parts: string[] = [];
  if (channel.platformCommission > 0) parts.push(`Komisi 20%: ${formatCompactRupiah(channel.platformCommission)}`);
  if (channel.packagingExtraCost > 0) parts.push(`Kemasan: ${formatCompactRupiah(channel.packagingExtraCost)}`);
  if (channel.discountTotal > 0) parts.push(`Diskon: ${formatCompactRupiah(channel.discountTotal)}`);
  return parts.length > 0 ? parts.join(' · ') : 'Tanpa potongan komisi atau kemasan';
}

function getStockStatusTone(row: StockHealthRow, mode: StockChartMode): StockTone {
  const tones = {
    critical: { bar: '#4A2516', text: 'text-status-danger-text', badge: 'border-status-danger-border bg-status-danger-bg text-status-danger-text', tag: 'Kritis' },
    low: { bar: '#8D5B42', text: 'text-coffee', badge: 'border-status-warning-border bg-status-warning-bg text-ink', tag: 'Menipis' },
    warning: { bar: '#8D5B42', text: 'text-coffee', badge: 'border-status-warning-border bg-status-warning-bg text-ink', tag: 'Waspada' },
    safe: { bar: '#347653', text: 'text-status-success-text', badge: 'border-status-success-border bg-status-success-bg text-status-success-text', tag: 'Aman' },
    unknown: { bar: '#6B4D3E', text: 'text-ink-secondary', badge: 'border-line-strong bg-surface-muted text-ink-secondary', tag: 'Belum terukur' },
  };
  if (mode === 'rop') {
    return row.severity === 'emergency' ? tones.critical : row.severity === 'low' ? tones.low : tones.safe;
  }
  if (row.urgency === 'critical') return tones.critical;
  if (row.urgency === 'warning') return tones.warning;
  if (row.daysUntilDepleted === null) {
    if (row.severity === 'emergency') return tones.critical;
    if (row.severity === 'low') return tones.warning;
    return tones.unknown;
  }
  if (row.urgency === 'safe') return tones.safe;
  const leadTime = Math.max(1, row.ingredient.supplierLeadTimeDays ?? 3);
  if (row.daysUntilDepleted <= leadTime) return tones.critical;
  return row.daysUntilDepleted <= leadTime + 3 ? tones.warning : tones.safe;
}

function onActivateKey(cb: () => void) {
  return (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      cb();
    }
  };
}

function LegendItem({ swatchClass, label, className = '' }: { swatchClass: string; label: React.ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`.trim()}>
      <span className={`shrink-0 ${swatchClass}`} aria-hidden="true" />
      {label}
    </span>
  );
}

function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  variant = 'light',
  containerClassName = 'inline-flex flex-wrap gap-1',
  buttonClassName = 'px-3.5 py-2',
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  variant?: 'light' | 'dark';
  containerClassName?: string;
  buttonClassName?: string;
}) {
  return (
    <div
      className={`rounded-xl bg-surface-muted p-1 border border-line ${containerClassName}`}
      role="group"
      aria-label={ariaLabel}
    >
      {options.map((opt) => {
        const isActive = value === opt.value;
        const activeClass =
          variant === 'dark'
            ? 'bg-coffee text-white shadow-xs'
            : 'bg-white text-ink shadow-xs';
        const idleClass =
          variant === 'dark'
            ? 'text-ink-secondary hover:bg-white hover:text-ink active:bg-surface-hover/70'
            : 'text-ink-secondary hover:text-ink active:bg-surface-hover/70';
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(opt.value)}
            className={`min-h-[44px] cursor-pointer flex items-center justify-center rounded-lg text-sm font-semibold leading-snug text-center ${TRANSITION} ${FOCUS_STONE} ${buttonClassName} ${
              isActive ? activeClass : idleClass
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function ComparisonDeltaPill({ delta, label }: { delta: number | null; label: string }) {
  if (delta === null || !Number.isFinite(delta)) return null;
  const tone =
    delta > 0
      ? 'border-status-success-border bg-status-success-bg text-status-success-text'
      : delta < 0
        ? 'border-status-danger-border bg-status-danger-bg text-status-danger-text'
        : 'border-line bg-surface-muted text-ink-secondary';

  return (
    <span className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-bold ${tone}`}>
      {delta > 0 && <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />}
      {delta < 0 && <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />}
      {formatSignedPercent(delta)} vs {label}
    </span>
  );
}

function CardFooterAction({
  summary,
  buttonLabel,
  onClick,
  summaryClassName = 'text-xs sm:text-sm text-ink-muted',
}: {
  summary: React.ReactNode;
  buttonLabel: string;
  onClick: () => void;
  summaryClassName?: string;
}) {
  return (
    <div className="mt-5 pt-4 border-t border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <p className={summaryClassName}>{summary}</p>
      <button type="button" onClick={onClick} className={PRIMARY_BTN}>
        {buttonLabel}
      </button>
    </div>
  );
}

function EmptyCardState({
  message,
  icon,
  actionLabel,
  onAction,
  actionClassName,
}: {
  message: string;
  icon?: React.ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  actionClassName?: string;
}) {
  return (
    <div className="mt-6 flex flex-col items-center justify-center rounded-xl border border-dashed border-line-strong px-4 py-12 text-center">
      {icon}
      <p className="text-base font-semibold text-ink">{message}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className={
            actionClassName ??
            `mt-4 min-h-[44px] cursor-pointer rounded-xl bg-coffee px-4 py-2.5 text-sm font-semibold text-white hover:bg-coffee-hover active:bg-coffee ${FOCUS_STONE} ${TRANSITION}`
          }
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

function AnalyticsLoadingSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Memuat laporan kinerja outlet">
      <div className={`${CARD_CLASS} space-y-5`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-2">
            <div className={`h-6 w-56 rounded-lg bg-surface-hover ${PULSE}`} />
            <div className={`h-4 w-72 rounded-lg bg-surface-muted ${PULSE}`} />
          </div>
          <div className={`h-7 w-40 rounded-lg bg-surface-muted ${PULSE}`} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-line">
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-2">
              <div className={`h-4 w-28 rounded bg-surface-muted ${PULSE}`} />
              <div className={`h-8 w-44 rounded-lg bg-surface-hover ${PULSE}`} />
              <div className={`h-3.5 w-36 rounded bg-surface-muted ${PULSE}`} />
            </div>
          ))}
        </div>
        <div className={`h-56 w-full rounded-xl bg-surface-muted ${PULSE}`} />
        <div className={`h-12 w-full rounded-xl bg-surface-muted ${PULSE}`} />
      </div>

      <div className={CARD_CLASS}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-3">
            <div className={`h-6 w-52 rounded-lg bg-surface-hover ${PULSE}`} />
            <div className={`h-48 w-full rounded-xl bg-surface-muted ${PULSE}`} />
          </div>
          <div className="lg:col-span-5 space-y-4">
            <div className={`h-24 w-full rounded-xl bg-surface-muted ${PULSE}`} />
            <div className={`h-24 w-full rounded-xl bg-surface-muted ${PULSE}`} />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className={`h-72 rounded-2xl border border-line bg-white p-6 ${PULSE}`} />
        <div className={`h-72 rounded-2xl border border-line bg-white p-6 ${PULSE}`} />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Section 2: Tren Penjualan & Untung Bersih                                  */
/* -------------------------------------------------------------------------- */
function FinanceTrendCard({ analytics }: { analytics: OwnerDashboardAnalytics }) {
  const chartUid = useId().replace(/:/g, '');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const timeSeries = analytics.timeSeries;

  const defaultPoint: AnalyticsTimeSeriesPoint | null = useMemo(() => {
    for (let i = timeSeries.length - 1; i >= 0; i--) {
      if (timeSeries[i].ordersCount > 0 || timeSeries[i].netRevenue > 0) return timeSeries[i];
    }
    return timeSeries[timeSeries.length - 1] ?? null;
  }, [timeSeries]);

  const activePoint =
    timeSeries.find((pt) => pt.key === (hoveredKey ?? selectedKey)) ?? defaultPoint;

  const chart = useMemo(() => {
    const width = 820;
    const height = 276;
    const padLeft = 76;
    const padRight = 32;
    const padTop = 20;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - 40;
    const baselineY = padTop + plotH;

    const maxRaw = Math.max(0, ...timeSeries.map((pt) => Math.max(pt.netRevenue, pt.netProfit)));
    const yMax = computeNiceMax(maxRaw * 1.08);
    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => ({ value: yMax * r, y: baselineY - r * plotH }));

    const count = timeSeries.length;
    const points = timeSeries.map((pt, idx) => ({
      pt,
      idx,
      x: count <= 1 ? padLeft + plotW / 2 : padLeft + (idx / (count - 1)) * plotW,
      revY: baselineY - (Math.max(0, pt.netRevenue) / yMax) * plotH,
      profitY: baselineY - (Math.max(0, pt.netProfit) / yMax) * plotH,
    }));

    const line = (key: 'revY' | 'profitY') =>
      points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p[key].toFixed(1)}`).join(' ');
    const area = (l: string) =>
      points.length > 1
        ? `${l} L ${points[points.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${points[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`
        : '';

    const revLinePath = line('revY');
    const profitLinePath = line('profitY');
    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      plotW,
      plotH,
      baselineY,
      yTicks,
      points,
      revLinePath,
      profitLinePath,
      revAreaPath: area(revLinePath),
      profitAreaPath: area(profitLinePath),
      labelStep: count > 20 ? 5 : count > 13 ? 2 : 1,
    };
  }, [timeSeries]);

  const { summary, previousComparison } = analytics;
  const hasTrendData =
    timeSeries.length > 0 &&
    (summary.completedOrders > 0 ||
      timeSeries.some((pt) => pt.ordersCount > 0 || pt.netRevenue !== 0));

  return (
    <article aria-label="Grafik Tren Penjualan dan Untung Bersih" className={CARD_CLASS}>
      <SectionCardHeader
        title="Tren Penjualan & Untung Bersih"
        subtitle="Perkembangan uang masuk dan sisa untung setelah modal bahan, komisi aplikasi, dan kemasan."
        tooltipLabel="Penjelasan cara hitung untung bersih"
        tooltipContent="Untung Bersih dihitung dari Total Penjualan (pesanan selesai setelah diskon) dikurangi modal bahan sesuai takaran resep, komisi Online Delivery 20% dari penjualan kotor, dan biaya kemasan tambahan (Rp 1.000 untuk Takeaway, Rp 1.500 untuk Online Delivery). Angka ini belum memotong biaya tetap seperti sewa, listrik, gaji, serta kebocoran bahan."
        actions={
          <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm font-semibold text-ink-secondary">
            <LegendItem swatchClass="h-1 w-5 rounded-full bg-coffee" label="Total Penjualan" />
            <LegendItem swatchClass="h-1 w-5 rounded-full bg-brand" label="Untung Bersih" />
          </div>
        }
      />

      <div className="mt-5 grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-line py-4 border-y border-line tabular-nums">
        <div className="pb-4 md:pb-0 md:pr-6 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-ink-secondary">Total Penjualan</p>
            {previousComparison && (
              <ComparisonDeltaPill delta={previousComparison.netRevenueDeltaPct} label={previousComparison.label} />
            )}
          </div>
          <p className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            {formatRupiah(summary.netRevenue)}
          </p>
          <p className="mt-1 text-xs sm:text-sm text-ink-muted">
            {summary.completedOrders.toLocaleString('id-ID')} pesanan selesai &middot; rata-rata{' '}
            {formatRupiah(summary.avgOrderValue)}
          </p>
        </div>

        <div className="py-4 md:py-0 md:px-6 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-ink-secondary">Untung Bersih</p>
            {previousComparison && (
              <ComparisonDeltaPill delta={previousComparison.netProfitDeltaPct} label={previousComparison.label} />
            )}
          </div>
          <p
            className={`mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight ${
              summary.netProfit < 0 ? 'text-status-danger-text' : 'text-accent'
            }`}
          >
            {formatRupiah(summary.netProfit)}
          </p>
          <p className="mt-1 text-xs sm:text-sm text-ink-muted">
            <strong
              className={`font-semibold ${
                summary.netMarginPct < 0 ? 'text-status-danger-text' : 'text-status-success-text'
              }`}
            >
              {formatPercent(summary.netMarginPct)}
            </strong>{' '}
            untung bersih setelah komisi &amp; kemasan
          </p>
        </div>

        <div className="pt-4 md:pt-0 md:pl-6 min-w-0">
          <p className="text-sm font-semibold text-ink-secondary">Potongan Komisi &amp; Kemasan</p>
          <p className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-coffee">
            {formatCompactRupiah(summary.platformCommission + summary.packagingExtraCost)}
          </p>
          <p className="mt-1 text-xs sm:text-sm text-ink-muted">
            Komisi {formatCompactRupiah(summary.platformCommission)} &middot; Kemasan{' '}
            {formatCompactRupiah(summary.packagingExtraCost)}
          </p>
        </div>
      </div>

      {!hasTrendData ? (
        <EmptyCardState message={`Belum ada catatan penjualan pada periode ${analytics.periodLabel}.`} />
      ) : (
        <>
          <div className="mt-5 w-full overflow-hidden">
            <svg
              viewBox={`0 0 ${chart.width} ${chart.height}`}
              role="group"
              aria-label={`Grafik garis Total Penjualan dan Untung Bersih periode ${analytics.periodLabel}`}
              className="w-full h-auto block select-none"
              onMouseLeave={() => setHoveredKey(null)}
            >
              <defs>
                <linearGradient id={`rev-fill-${chartUid}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#6B422F" stopOpacity="0.11" />
                  <stop offset="100%" stopColor="#6B422F" stopOpacity="0.01" />
                </linearGradient>
                <linearGradient id={`profit-fill-${chartUid}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#347653" stopOpacity="0.16" />
                  <stop offset="100%" stopColor="#347653" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {chart.yTicks.map((tick, idx) => (
                <g key={idx}>
                  <line
                    x1={chart.padLeft} y1={tick.y} x2={chart.width - chart.padRight} y2={tick.y}
                    stroke={idx === 0 ? '#CFC3AC' : '#E4DCCB'}
                    strokeWidth={idx === 0 ? 1.25 : 1}
                    strokeDasharray={idx === 0 ? undefined : '4 4'}
                  />
                  <text
                    x={chart.padLeft - 10} y={tick.y + 4} textAnchor="end" fill="#6B4D3E"
                    fontSize="12" fontWeight="600" style={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {formatAxisRupiah(tick.value)}
                  </text>
                </g>
              ))}

              {chart.revAreaPath && <path d={chart.revAreaPath} fill={`url(#rev-fill-${chartUid})`} />}
              {chart.profitAreaPath && <path d={chart.profitAreaPath} fill={`url(#profit-fill-${chartUid})`} />}

              {chart.points.length > 1 && (
                <>
                  <path d={chart.revLinePath} fill="none" stroke="#6B422F" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" />
                  <path d={chart.profitLinePath} fill="none" stroke="#347653" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                </>
              )}

              {chart.points.map((p) => {
                const isActive = activePoint?.key === p.pt.key;
                const isLast = p.idx === chart.points.length - 1;
                const tooCloseToLast =
                  !isLast &&
                  chart.labelStep > 1 &&
                  chart.points.length - 1 - p.idx < Math.max(2, Math.ceil(chart.labelStep * 0.6));
                const showLabel = isLast || (p.idx % chart.labelStep === 0 && !tooCloseToLast);
                const hitWidth = chart.points.length <= 1 ? chart.plotW : chart.plotW / Math.max(1, chart.points.length - 1);
                const rectX = Math.max(chart.padLeft - 8, p.x - hitWidth / 2);
                const rectW = Math.min(chart.width - rectX - 4, Math.max(18, hitWidth));

                return (
                  <g key={p.pt.key}>
                    {isActive && (
                      <line x1={p.x} y1={chart.padTop} x2={p.x} y2={chart.baselineY} stroke="#8A6D5E" strokeWidth="1.25" strokeDasharray="3 3" />
                    )}

                    {(isActive || chart.points.length <= 14) && (
                      <>
                        <circle cx={p.x} cy={p.revY} r={isActive ? 5.5 : 3.5} fill={isActive ? '#6B422F' : '#ffffff'} stroke="#6B422F" strokeWidth={isActive ? 2.5 : 2} />
                        <circle cx={p.x} cy={p.profitY} r={isActive ? 5.5 : 3.5} fill={isActive ? '#347653' : '#ffffff'} stroke="#347653" strokeWidth={isActive ? 2.5 : 2} />
                      </>
                    )}

                    {showLabel && (
                      <text x={p.x} y={chart.height - 12} textAnchor="middle" fill={isActive ? '#6B422F' : '#6B4D3E'} fontSize="12" fontWeight={isActive ? '700' : '500'}>
                        {p.pt.label}
                      </text>
                    )}

                    <rect
                      x={rectX} y={chart.padTop}
                      width={rectW} height={chart.plotH + 22} rx="6" fill="transparent"
                      tabIndex={0} role="button" aria-pressed={selectedKey === p.pt.key}
                      aria-label={`${p.pt.fullLabel}: Penjualan ${formatRupiah(p.pt.netRevenue)}, Untung Bersih ${formatRupiah(p.pt.netProfit)}, ${p.pt.ordersCount} pesanan`}
                      className="cursor-pointer focus:outline-none focus-visible:stroke-coffee focus-visible:stroke-2"
                      onMouseEnter={() => setHoveredKey(p.pt.key)}
                      onFocus={() => setHoveredKey(p.pt.key)}
                      onBlur={() => setHoveredKey(null)}
                      onClick={() => setSelectedKey(p.pt.key)}
                      onKeyDown={onActivateKey(() => setSelectedKey(p.pt.key))}
                    />
                  </g>
                );
              })}
            </svg>
          </div>

          {activePoint && (
            <div
              aria-live="polite"
              className="mt-4 rounded-xl bg-canvas border border-line px-4 py-3.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm tabular-nums"
            >
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                <span className="font-bold text-ink">{activePoint.fullLabel}</span>
                {[
                  { label: 'Penjualan', val: formatRupiah(activePoint.netRevenue), cls: 'text-ink' },
                  {
                    label: 'Untung Kotor',
                    val: formatRupiah(activePoint.grossProfit),
                    cls: activePoint.grossProfit < 0 ? 'text-status-danger-text' : 'text-ink',
                  },
                  {
                    label: 'Untung Bersih',
                    val: formatRupiah(activePoint.netProfit),
                    cls: activePoint.netProfit < 0 ? 'text-status-danger-text' : 'text-accent',
                  },
                  { label: 'Jumlah Pesanan', val: activePoint.ordersCount.toLocaleString('id-ID'), cls: 'text-ink' },
                ].map((m) => (
                  <span key={m.label} className="text-ink-secondary">
                    {m.label}: <strong className={`font-bold ${m.cls}`}>{m.val}</strong>
                  </span>
                ))}
              </div>
              <span className="text-xs text-ink-muted">
                {analytics.granularity === 'day'
                  ? 'Arahkan atau klik titik grafik untuk lihat tanggal lain'
                  : 'Arahkan atau klik titik grafik untuk lihat bulan lain'}
              </span>
            </div>
          )}
        </>
      )}
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/* Section 3: Jam Ramai & Pola Hari                                           */
/* -------------------------------------------------------------------------- */
function PeakHoursAndDayPatternsCard({ analytics }: { analytics: OwnerDashboardAnalytics }) {
  const [selectedHour, setSelectedHour] = useState<number | null>(null);
  const [hoveredHour, setHoveredHour] = useState<number | null>(null);
  const { peakHours, dayPatterns } = analytics;

  const defaultPeakHour: AnalyticsPeakHourPoint | null = useMemo(
    () => (peakHours.length === 0 ? null : peakHours.reduce((best, pt) => (pt.ordersCount > best.ordersCount ? pt : best))),
    [peakHours]
  );

  const activePeakHour =
    peakHours.find((pt) => pt.hour === (hoveredHour ?? selectedHour)) ?? defaultPeakHour;

  const peakChart = useMemo(() => {
    const width = 600;
    const height = 228;
    const padX = 14;
    const padTop = 28;
    const plotW = width - padX * 2;
    const plotH = height - padTop - 34;
    const maxOrders = Math.max(1, ...peakHours.map((h) => h.ordersCount));
    const peakThreshold = maxOrders * 0.8;
    const slotW = plotW / Math.max(1, peakHours.length);
    const barW = Math.min(28, Math.max(14, slotW * 0.62));

    const bars = peakHours.map((item, idx) => {
      const centerX = padX + slotW * idx + slotW / 2;
      const barH = item.ordersCount > 0 ? Math.max(6, (item.ordersCount / maxOrders) * plotH) : 2;
      return {
        item,
        centerX,
        x: centerX - barW / 2,
        y: padTop + plotH - barH,
        barW,
        barH,
        slotW,
        isPeak: item.ordersCount > 0 && item.ordersCount >= peakThreshold,
      };
    });

    return { width, height, baselineY: padTop + plotH, bars };
  }, [peakHours]);

  const weekendDays = dayPatterns.byDayOfWeek.filter((d) => d.isWeekend).map((d) => d.label);
  const weekendRangeLabel =
    weekendDays.length >= 2 ? `${weekendDays[0]} - ${weekendDays[weekendDays.length - 1]}` : 'Akhir Pekan';
  const hasPeakOrderData = peakHours.some((h) => h.ordersCount > 0);
  const hasDayPatternData =
    dayPatterns.weekdayAvgOrders > 0 || dayPatterns.weekendAvgOrders > 0;
  const hasBothDaySides =
    dayPatterns.weekdayAvgOrders > 0 && dayPatterns.weekendAvgOrders > 0;
  const hasPaydayData =
    dayPatterns.paydayAvgOrders > 0 || dayPatterns.normalDayAvgOrders > 0;
  const hasBothPaydaySides =
    dayPatterns.paydayAvgOrders > 0 && dayPatterns.normalDayAvgOrders > 0;
  const maxDowOrders = Math.max(1, ...dayPatterns.byDayOfWeek.map((d) => d.avgDailyOrders));
  const maxPaydayBar = Math.max(1, dayPatterns.paydayAvgOrders, dayPatterns.normalDayAvgOrders);

  return (
    <article aria-label="Jam Ramai dan Pola Hari Penjualan" className={CARD_CLASS}>
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.45fr)_minmax(290px,1fr)] gap-7 items-start">
        <div className="min-w-0">
          <SectionCardHeader
            title="Jam Ramai & Pola Hari"
            subtitle={
              hasPeakOrderData ? (
                <span className="text-ink-secondary">
                  Jam paling ramai sekitar{' '}
                  <strong className="font-bold text-coffee">{dayPatterns.peakHourRangeLabel}</strong>
                </span>
              ) : (
                `Belum ada data transaksi pada periode ${analytics.periodLabel}.`
              )
            }
            tooltipLabel="Penjelasan grafik jam ramai dan pola hari"
            tooltipContent="Grafik batang menampilkan jumlah pesanan per jam operasional (08.00 sampai 21.00 WIB). Warna amber menandai jam tersibuk (>= 80% dari puncak). Pola akhir pekan membandingkan hari ramai (Jumat - Minggu) terhadap hari kerja (Senin - Kamis), sedangkan periode gajian membandingkan tanggal 25 sampai 5 terhadap hari biasa."
          />

          {!hasPeakOrderData ? (
            <EmptyCardState message={`Belum ada distribusi jam ramai pada periode ${analytics.periodLabel}.`} />
          ) : (
            <>
              <div className="mt-4 flex flex-wrap items-center gap-4 text-xs font-semibold text-ink-secondary">
                <LegendItem swatchClass="h-2.5 w-2.5 rounded-sm bg-coffee" label="Jam Puncak" />
                <LegendItem swatchClass="h-2.5 w-2.5 rounded-sm border border-ink-muted bg-line-strong" label="Jam Normal" />
              </div>

              <div className="mt-3 w-full overflow-hidden">
                <svg
                  viewBox={`0 0 ${peakChart.width} ${peakChart.height}`}
                  role="group"
                  aria-label={`Grafik batang jumlah pesanan per jam ${String(peakChart.bars[0]?.item.hour ?? 8).padStart(2, '0')} sampai ${String(peakChart.bars[peakChart.bars.length - 1]?.item.hour ?? 21).padStart(2, '0')} WIB`}
                  className="w-full h-auto block select-none"
                  onMouseLeave={() => setHoveredHour(null)}
                >
                  <line x1={10} y1={peakChart.baselineY} x2={peakChart.width - 10} y2={peakChart.baselineY} stroke="#CFC3AC" strokeWidth="1.25" />

                  {peakChart.bars.map((b) => {
                    const isActive = activePeakHour?.hour === b.item.hour;
                    const fill = b.isPeak ? (isActive ? '#6B422F' : '#8D5B42') : isActive ? '#6B4D3E' : '#B3A286';
                    const stroke = b.isPeak ? '#6B422F' : isActive ? '#6B422F' : '#8A6D5E';
                    const shortHour = String(b.item.hour).padStart(2, '0');

                    return (
                      <g key={b.item.hour}>
                        {(isActive || b.isPeak) && b.item.ordersCount > 0 && (
                          <text
                            x={b.centerX} y={Math.max(14, b.y - 7)} textAnchor="middle"
                            fill={isActive ? '#6B422F' : '#6B422F'} fontSize="11" fontWeight="700"
                            style={{ fontVariantNumeric: 'tabular-nums' }}
                          >
                            {b.item.ordersCount.toLocaleString('id-ID')}
                          </text>
                        )}

                        <rect
                          x={b.x} y={b.y} width={b.barW} height={b.barH} rx="5"
                          fill={fill} stroke={stroke} strokeWidth={isActive ? 1.75 : 0.75}
                          className="transition-colors duration-150 motion-reduce:transition-none"
                        />

                        <text
                          x={b.centerX} y={peakChart.height - 10} textAnchor="middle"
                          fill={isActive ? '#6B422F' : '#6B4D3E'} fontSize="12"
                          fontWeight={isActive || b.isPeak ? '700' : '500'}
                          style={{ fontVariantNumeric: 'tabular-nums' }}
                        >
                          {shortHour}
                        </text>

                        <rect
                          x={b.centerX - b.slotW / 2} y={8} width={b.slotW} height={peakChart.height - 12} rx="6"
                          fill="transparent" tabIndex={0} role="button" aria-pressed={selectedHour === b.item.hour}
                          aria-label={`Pukul ${shortHour}:00 WIB, ${b.item.ordersCount.toLocaleString('id-ID')} pesanan, rata-rata ${formatDecimal(b.item.avgOrdersPerActiveDay, 1)} pesanan per hari, omzet ${formatRupiah(b.item.netRevenue)}`}
                          className="cursor-pointer focus:outline-none focus-visible:stroke-coffee focus-visible:stroke-2"
                          onMouseEnter={() => setHoveredHour(b.item.hour)}
                          onFocus={() => setHoveredHour(b.item.hour)}
                          onBlur={() => setHoveredHour(null)}
                          onClick={() => setSelectedHour(b.item.hour)}
                          onKeyDown={onActivateKey(() => setSelectedHour(b.item.hour))}
                        />
                      </g>
                    );
                  })}
                </svg>
              </div>

              {activePeakHour && (
                <div
                  aria-live="polite"
                  className="mt-3 rounded-xl bg-canvas border border-line px-4 py-3 text-sm text-ink-secondary flex flex-wrap items-center justify-between gap-2 tabular-nums"
                >
                  <span>
                    Pukul{' '}
                    <strong className="font-bold text-ink">
                      {String(activePeakHour.hour).padStart(2, '0')}:00 - {String((activePeakHour.hour + 1) === 24 ? 24 : (activePeakHour.hour + 1) % 24).padStart(2, '0')}:00 WIB
                    </strong>
                    : <strong className="font-bold text-ink">{activePeakHour.ordersCount.toLocaleString('id-ID')} pesanan</strong>{' '}
                    (rata-rata {formatDecimal(activePeakHour.avgOrdersPerActiveDay, 1)}/hari)
                  </span>
                  <span className="font-semibold text-ink">
                    Omzet {formatCompactRupiah(activePeakHour.netRevenue)}
                  </span>
                </div>
              )}
            </>
          )}
        </div>

        <div className="min-w-0 lg:border-l lg:border-line lg:pl-7 divide-y divide-line">
          <div className="pb-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h4 className="text-sm font-bold text-ink">Akhir Pekan vs Hari Kerja</h4>
              <span className="text-xs font-semibold text-ink-muted">Ramai: {weekendRangeLabel}</span>
            </div>

            <p
              className={`mt-2 text-2xl font-bold tracking-tight tabular-nums ${
                !hasBothDaySides
                  ? 'text-ink-muted'
                  : dayPatterns.weekendLiftPct > 0
                    ? 'text-coffee'
                    : 'text-ink'
              }`}
            >
              {!hasDayPatternData
                ? 'Belum ada data'
                : !hasBothDaySides
                  ? 'Belum cukup data pembanding'
                  : dayPatterns.weekendLiftPct > 0
                    ? `${formatSignedPercent(dayPatterns.weekendLiftPct)} lebih ramai di akhir pekan`
                    : dayPatterns.weekendLiftPct < 0
                      ? `${formatSignedPercent(dayPatterns.weekendLiftPct)} dibanding hari kerja`
                      : 'Setara dengan hari kerja'}
            </p>
            <p className="mt-1 text-sm text-ink-muted tabular-nums">
              Rata-rata{' '}
              <strong className="font-semibold text-ink">
                {formatDecimal(dayPatterns.weekendAvgOrders, 1)} pesanan/hari
              </strong>{' '}
              vs {formatDecimal(dayPatterns.weekdayAvgOrders, 1)} di hari kerja.
            </p>

            <div className="mt-4 grid grid-cols-7 gap-2 items-end pt-2" aria-label="Rata-rata pesanan harian dari Senin sampai Minggu">
              {dayPatterns.byDayOfWeek.map((day) => {
                const heightPct = day.avgDailyOrders > 0 ? Math.max(12, Math.round((day.avgDailyOrders / maxDowOrders) * 100)) : 4;
                return (
                  <div
                    key={day.dow}
                    className="flex flex-col items-center gap-1.5 tabular-nums"
                    title={`${day.label}: rata-rata ${formatDecimal(day.avgDailyOrders, 1)} pesanan/hari (${formatCompactRupiah(day.avgDailyRevenue)}/hari)`}
                  >
                    <span className="text-xs font-semibold text-ink-secondary">{formatDecimal(day.avgDailyOrders, 0)}</span>
                    <div className="w-full h-14 flex items-end justify-center">
                      <div
                        className={`w-full max-w-[28px] rounded-t-md ${day.isWeekend ? 'bg-coffee' : 'bg-line-strong border border-ink-muted/60'}`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className={`text-xs font-semibold ${day.isWeekend ? 'text-coffee' : 'text-ink-muted'}`}>{day.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-6">
            <h4 className="text-sm font-bold text-ink">Periode Tanggal Gajian (Tgl 25 - 5)</h4>
            <p
              className={`mt-2 text-2xl font-bold tracking-tight tabular-nums ${
                !hasBothPaydaySides
                  ? 'text-ink-muted'
                  : dayPatterns.paydayLiftPct > 0
                    ? 'text-accent'
                    : dayPatterns.paydayLiftPct < 0
                      ? 'text-status-danger-text'
                      : 'text-ink'
              }`}
            >
              {!hasPaydayData
                ? 'Belum ada data'
                : !hasBothPaydaySides
                  ? 'Belum cukup data pembanding'
                  : dayPatterns.paydayLiftPct === 0
                    ? 'Setara dengan hari biasa'
                    : `${formatSignedPercent(dayPatterns.paydayLiftPct)} dibanding hari biasa`}
            </p>
            <p className="mt-1 text-sm text-ink-muted tabular-nums">
              Rata-rata{' '}
              <strong className="font-semibold text-ink">
                {formatDecimal(dayPatterns.paydayAvgOrders, 1)} pesanan/hari
              </strong>{' '}
              saat gajian vs {formatDecimal(dayPatterns.normalDayAvgOrders, 1)} di hari biasa.
            </p>

            <div className="mt-4 space-y-2.5 text-xs sm:text-sm tabular-nums">
              {[
                {
                  label: 'Tgl Gajian (25 - 5)',
                  val: dayPatterns.paydayAvgOrders,
                  labelCls: 'font-semibold text-ink',
                  valCls: 'font-bold text-accent',
                  barCls: 'bg-brand',
                },
                {
                  label: 'Hari Biasa (6 - 24)',
                  val: dayPatterns.normalDayAvgOrders,
                  labelCls: 'font-medium text-ink-secondary',
                  valCls: 'font-semibold text-ink-secondary',
                  barCls: 'bg-ink-muted',
                },
              ].map((row) => (
                <div key={row.label} className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className={row.labelCls}>{row.label}</span>
                    <span className={row.valCls}>{formatDecimal(row.val, 1)} / hari</span>
                  </div>
                  <HorizontalMetricBar
                    valuePct={row.val > 0 ? Math.max(8, (row.val / maxPaydayBar) * 100) : 0}
                    barClassName={row.barCls}
                    trackClassName="bg-surface-muted"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/* Section 4: Penjualan & Untung per Cara Pesan                               */
/* -------------------------------------------------------------------------- */
function ChannelProfitCard({ analytics }: { analytics: OwnerDashboardAnalytics }) {
  const hasChannelData = analytics.channels.some((c) => c.ordersCount > 0);
  const hasLowMarginChannel = analytics.channels.some(
    (c) => c.ordersCount > 0 && c.netMarginPct < 50
  );
  const dineInChannel = analytics.channels.find((c) => c.channel === 'Dine-in');
  const onlineChannel = analytics.channels.find((c) => c.channel === 'Online Delivery');
  const marginGapPoints =
    dineInChannel && onlineChannel && dineInChannel.ordersCount > 0 && onlineChannel.ordersCount > 0
      ? dineInChannel.netMarginPct - onlineChannel.netMarginPct
      : null;

  return (
    <article aria-label="Penjualan dan Untung Bersih per Cara Pesan" className={CARD_CLASS}>
      <SectionCardHeader
        title="Penjualan & Untung per Cara Pesan"
        subtitle="Perbandingan omzet, total potongan, dan sisa untung bersih untuk Dine-in, Takeaway, dan Online Delivery."
        tooltipLabel="Penjelasan potongan dan untung per cara pesan"
        tooltipContent="Potongan mencakup komisi aplikasi Online Delivery (20% dari penjualan kotor), biaya kemasan tambahan (Rp 1.000/pesanan Takeaway dan Rp 1.500/pesanan Online Delivery), serta diskon transaksi. Sisa Untung Bersih (%) dihitung terhadap omzet bersih masing-masing cara pesan."
        bordered
      />

      {!hasChannelData ? (
        <EmptyCardState message={`Belum ada transaksi per cara pesan pada periode ${analytics.periodLabel}.`} />
      ) : (
        <>
          <div className="divide-y divide-line">
            {analytics.channels.map((ch) => {
              const hasOrders = ch.ordersCount > 0;
              const totalDeductions = ch.platformCommission + ch.packagingExtraCost + ch.discountTotal;
              const grossBase = Math.max(1, ch.grossRevenue);
              const netProfitBarPct = hasOrders
                ? Math.max(0, Math.min(100, (Math.max(0, ch.netProfit) / grossBase) * 100))
                : 0;
              const hppBarPct = hasOrders
                ? Math.max(0, Math.min(100 - netProfitBarPct, (Math.max(0, ch.hppTeoritis) / grossBase) * 100))
                : 0;
              const deductionBarPct = hasOrders
                ? Math.max(0, Math.min(100 - netProfitBarPct - hppBarPct, (totalDeductions / grossBase) * 100))
                : 0;

              const marginTone = !hasOrders
                ? 'text-ink-muted'
                : ch.netMarginPct >= 60
                  ? 'text-accent'
                  : ch.netMarginPct >= 50
                    ? 'text-coffee'
                    : 'text-status-danger-text';
              const marginBadgeTone = !hasOrders
                ? 'border-line bg-surface-muted text-ink-muted'
                : ch.netMarginPct >= 60
                  ? 'border-status-success-border bg-status-success-bg text-status-success-text'
                  : ch.netMarginPct >= 50
                    ? 'border-status-warning-border bg-status-warning-bg text-ink'
                    : 'border-status-danger-border bg-status-danger-bg text-status-danger-text';

              return (
                <div key={ch.channel} className="py-5 grid grid-cols-1 lg:grid-cols-12 gap-4 lg:items-center tabular-nums">
                  <div className="lg:col-span-3 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-base font-bold text-ink">{ch.label}</h4>
                      {ch.channel === 'Online Delivery' && ch.platformCommission > 0 && (
                        <span className="rounded-md border border-status-danger-border bg-status-danger-bg px-2 py-0.5 text-xs font-bold text-status-danger-text">
                          Komisi 20%
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-ink-muted">
                      {ch.ordersCount.toLocaleString('id-ID')} pesanan &middot; {formatPercent(ch.revenueSharePct)} omzet
                    </p>
                  </div>

                  <div className="lg:col-span-9 space-y-3 min-w-0">
                    <HorizontalMetricBar
                      heightClassName="h-4"
                      trackClassName="bg-surface-muted border border-line"
                      ariaLabel={
                        hasOrders
                          ? `${ch.label}: Sisa untung bersih ${formatPercent(ch.netMarginPct)}, potongan ${formatRupiah(totalDeductions)}`
                          : `${ch.label}: Belum ada transaksi`
                      }
                      segments={[
                        { id: 'profit', valuePct: netProfitBarPct, className: ch.netMarginPct < 50 ? 'bg-coffee' : 'bg-brand' },
                        { id: 'hpp', valuePct: hppBarPct, className: 'bg-coffee-hover' },
                        { id: 'deduction', valuePct: deductionBarPct, className: 'bg-status-danger-text' },
                      ]}
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-ink-muted">Omzet</p>
                        <p className="mt-0.5 text-base font-bold text-ink">{formatRupiah(ch.netRevenue)}</p>
                      </div>

                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-ink-muted">Potongan (Komisi + Kemasan + Diskon)</p>
                        <p className={`mt-0.5 text-base font-bold ${totalDeductions > 0 ? 'text-status-danger-text' : 'text-ink-secondary'}`}>
                          {totalDeductions > 0 ? `-${formatRupiah(totalDeductions)}` : 'Rp 0'}
                        </p>
                        <p className="text-xs text-ink-muted leading-snug mt-0.5">{formatChannelDeductionNote(ch)}</p>
                      </div>

                      <div className="min-w-0 sm:text-right">
                        <p className="text-xs font-semibold text-ink-muted">Sisa Untung Bersih</p>
                        <div className="mt-0.5 flex sm:justify-end items-center gap-2 flex-wrap">
                          <span className={`text-base font-bold ${marginTone}`}>{formatRupiah(ch.netProfit)}</span>
                          <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-bold ${marginBadgeTone}`}>
                            {hasOrders ? formatPercent(ch.netMarginPct) : 'Belum ada'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-2 pt-4 border-t border-line flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs sm:text-sm">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 font-semibold text-ink-secondary">
              <LegendItem swatchClass="h-2.5 w-2.5 rounded-full bg-brand" label="Sisa Untung Bersih" />
              {hasLowMarginChannel && (
                <LegendItem swatchClass="h-2.5 w-2.5 rounded-full bg-coffee" label="Untung Bersih (<50%)" />
              )}
              <LegendItem swatchClass="h-2.5 w-2.5 rounded-full bg-coffee-hover" label="Modal Bahan" />
              <LegendItem swatchClass="h-2.5 w-2.5 rounded-full bg-status-danger-text" label="Potongan (Komisi, Kemasan, Diskon)" />
            </div>

            {marginGapPoints !== null && marginGapPoints > 0 && dineInChannel && onlineChannel && (
              <p className="text-ink-secondary tabular-nums">
                Untung bersih Online Delivery ({formatPercent(onlineChannel.netMarginPct)}) lebih rendah{' '}
                <strong className="font-bold text-status-danger-text">{formatDecimal(marginGapPoints, 1)} poin persen</strong>{' '}
                dibanding Dine-in ({formatPercent(dineInChannel.netMarginPct)}).
              </p>
            )}
          </div>
        </>
      )}
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/* Section 5: 2-Column Owner Digest (Menu Terlaris + Kebocoran Bahan)         */
/* -------------------------------------------------------------------------- */
function OwnerDigestBand({
  analytics,
  onNavigate,
}: {
  analytics: OwnerDashboardAnalytics;
  onNavigate: (tab: string) => void;
}) {
  const topMenus = analytics.topSellingMenus.items;
  const maxTopMenuQty = Math.max(1, ...topMenus.map((m) => m.qtySold));

  const shrinkage = analytics.shrinkage;
  const hasShrinkageLogs = Boolean(
    shrinkage && (shrinkage.logCoverageStart !== null || shrinkage.totalDeductCost > 0 || shrinkage.totalShrinkageCost > 0)
  );
  const shrinkageTraffic = shrinkage ? SHRINKAGE_META[shrinkage.alertLevel] : null;
  const topShrinkageIngredients = shrinkage?.topIngredients.slice(0, 3) ?? [];
  const maxShrinkageCost = Math.max(1, ...topShrinkageIngredients.map((i) => i.totalShrinkageCost));
  const wasteShare = shrinkage && shrinkage.totalShrinkageCost > 0 ? (shrinkage.totalWasteCost / shrinkage.totalShrinkageCost) * 100 : 0;
  const opnameShare = shrinkage && shrinkage.totalShrinkageCost > 0 ? (shrinkage.totalOpnameDeficitCost / shrinkage.totalShrinkageCost) * 100 : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <article aria-label="Lima Menu Terlaris" className={`${CARD_CLASS} flex flex-col justify-between`}>
        <div>
          <SectionCardHeader
            title="Menu Terlaris (Top 5)"
            subtitle={
              <span className="tabular-nums">
                Total{' '}
                <strong className="font-semibold text-ink">
                  {analytics.topSellingMenus.totalUnitsSold.toLocaleString('id-ID')} porsi
                </strong>{' '}
                terjual dari {analytics.topSellingMenus.totalMenusSold} variasi menu.
              </span>
            }
            tooltipLabel="Penjelasan daftar menu terlaris"
            tooltipContent="Lima menu dengan jumlah porsi terjual terbanyak dari seluruh pesanan selesai pada periode terpilih, beserta omzet kotor dan porsi untung kotor sebelum komisi."
            bordered
          />

          {topMenus.length === 0 ? (
            <EmptyCardState message={`Belum ada menu terjual pada periode ${analytics.periodLabel}.`} />
          ) : (
            <ol className="mt-4 divide-y divide-line">
              {topMenus.map((item, idx) => (
                <li key={item.menuId} className="py-3.5 first:pt-1 last:pb-1 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold tabular-nums ${
<<<<<<< Updated upstream
                          idx === 0 ? 'bg-coffee text-brand-highlight' : 'bg-surface-muted text-ink-secondary'
=======
                          idx === 0 ? 'bg-coffee text-highlight' : 'bg-surface-muted text-ink-secondary'
>>>>>>> Stashed changes
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm sm:text-base font-bold text-ink truncate">{item.menuName}</p>
                        <p className="text-xs text-ink-muted truncate">
                          {item.category} &middot; Untung kotor{' '}
                          <span className={item.grossMarginPct < 0 ? 'font-semibold text-status-danger-text' : ''}>
                            {formatPercent(item.grossMarginPct)}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <p className="text-sm sm:text-base font-bold text-ink">
                        {item.qtySold.toLocaleString('id-ID')} porsi
                      </p>
                      <p className="text-xs font-semibold text-ink-muted">
                        {formatCompactRupiah(item.grossRevenue)} ({formatPercent(item.revenueSharePct)})
                      </p>
                    </div>
                  </div>

                  <HorizontalMetricBar
                    valuePct={Math.max(8, (item.qtySold / maxTopMenuQty) * 100)}
                    barClassName={idx === 0 ? 'bg-coffee' : idx <= 2 ? 'bg-coffee' : 'bg-ink-muted'}
                    trackClassName="bg-surface-muted"
                  />
                </li>
              ))}
            </ol>
          )}
        </div>

        <CardFooterAction
          summary="Cek harga jual dan takaran resep tiap menu."
          buttonLabel="Lihat Semua Menu"
          onClick={() => onNavigate('recipes')}
        />
      </article>

      <article aria-label="Status Kebocoran Bahan dari Buang dan Selisih Stok" className={`${CARD_CLASS} flex flex-col justify-between`}>
        <div>
          <SectionCardHeader
            title="Kebocoran Bahan (Buang & Selisih Stok)"
            subtitle="Pantau nilai bahan terbuang dan selisih kurang saat cek stok fisik."
            tooltipLabel="Penjelasan cara hitung kebocoran bahan"
            tooltipContent="Rasio kebocoran membandingkan total nilai Bahan Terbuang (waste) ditambah Selisih Kurang Cek Stok (opname defisit) terhadap total nilai pemakaian bahan tercatat pada rentang tanggal yang sama. Lampu hijau: Aman (<= 2,5%), kuning: Perlu Cek Takaran (2,5% - 3,5%), merah: Prioritas Tinggi (> 3,5%)."
            bordered
          />

          {!shrinkage || !hasShrinkageLogs || !shrinkageTraffic ? (
            <div className="mt-6 rounded-xl border border-dashed border-line-strong bg-canvas/70 p-6 text-center space-y-2.5">
              <span className="inline-flex items-center gap-2 rounded-lg border border-line-strong bg-white px-3 py-1 text-xs font-bold text-ink-secondary">
                Belum Ada Catatan Stok
              </span>
              <p className="text-sm font-semibold text-ink">
                Catatan pemakaian, bahan terbuang, dan opname belum tersedia pada periode {analytics.periodLabel}.
              </p>
              <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
                Catat pemakaian, bahan terbuang, atau opname stok pada periode ini, atau pilih periode tahun/bulan lain untuk melihat evaluasi kebocoran bahan yang tersedia.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-5">
              <div className={`rounded-xl border px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${shrinkageTraffic.panelClass}`}>
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="flex flex-col gap-1 rounded-lg bg-coffee px-1.5 py-2 shrink-0" aria-hidden="true">
                    {([
                      ['red', 'bg-status-danger-text ring-2 ring-status-danger-border'],
                      ['amber', 'bg-coffee ring-2 ring-line-strong'],
                      ['green', 'bg-highlight ring-2 ring-accent-border'],
                    ] as const).map(([id, activeCls]) => (
                      <span key={id} className={`h-2.5 w-2.5 rounded-full ${shrinkageTraffic.activeLight === id ? activeCls : 'bg-coffee-hover'}`} />
                    ))}
                  </div>

                  <div className="min-w-0">
                    <span className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-bold ${shrinkageTraffic.badgeClass}`}>
                      {shrinkageTraffic.label} ({shrinkageTraffic.thresholdHint})
                    </span>
                    <p className="mt-1 text-xs sm:text-sm text-ink-secondary leading-snug">{shrinkageTraffic.summaryText}</p>
                  </div>
                </div>

                <div className="sm:text-right shrink-0 tabular-nums">
                  <p className={`text-2xl sm:text-3xl font-bold tracking-tight ${shrinkageTraffic.valueClass}`}>
                    {formatPercent(shrinkage.shrinkageRatePct, 2)}
                  </p>
                  <p className="text-xs font-semibold text-ink-secondary">{formatRupiah(shrinkage.totalShrinkageCost)}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 divide-x divide-line py-2 border-y border-line tabular-nums">
                {[
                  { label: 'Bahan Terbuang', cost: shrinkage.totalWasteCost, share: wasteShare, cls: 'text-coffee', pad: 'pr-4' },
                  { label: 'Selisih Cek Stok', cost: shrinkage.totalOpnameDeficitCost, share: opnameShare, cls: 'text-status-danger-text', pad: 'pl-4' },
                ].map((item) => (
                  <div key={item.label} className={`${item.pad} min-w-0`}>
                    <p className="text-xs font-semibold text-ink-muted">{item.label}</p>
                    <p className={`mt-1 text-base sm:text-lg font-bold ${item.cls}`}>{formatRupiah(item.cost)}</p>
                    <p className="text-xs text-ink-muted">{formatPercent(item.share, 1)} dari total kebocoran</p>
                  </div>
                ))}
              </div>

              {topShrinkageIngredients.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs sm:text-sm font-bold text-ink">3 Bahan Penyumbang Terbesar</h4>
                    <div className="flex items-center gap-3 text-xs font-semibold text-ink-muted">
                      <LegendItem swatchClass="h-2 w-2 rounded-full bg-coffee" label="Buang" />
                      <LegendItem swatchClass="h-2 w-2 rounded-full bg-status-danger-text" label="Selisih Stok" />
                    </div>
                  </div>

                  <div className="space-y-3">
                    {topShrinkageIngredients.map((ing) => {
                      const totalWidthPct =
                        ing.totalShrinkageCost > 0
                          ? Math.max(8, (ing.totalShrinkageCost / maxShrinkageCost) * 100)
                          : 0;
                      const wastePartPct =
                        ing.totalShrinkageCost > 0
                          ? (ing.wasteCost / ing.totalShrinkageCost) * 100
                          : 0;
                      const opnamePartPct =
                        ing.totalShrinkageCost > 0
                          ? Math.max(0, 100 - wastePartPct)
                          : 0;
                      return (
                        <div key={ing.ingredientId} className="space-y-1 tabular-nums">
                          <div className="flex items-baseline justify-between gap-2 text-sm">
                            <span className="font-semibold text-ink truncate">{ing.ingredientName}</span>
                            <span className="shrink-0 font-bold text-ink">
                              {formatRupiah(ing.totalShrinkageCost)}{' '}
                              <span className="text-xs font-semibold text-ink-muted">({formatPercent(ing.sharePct, 1)})</span>
                            </span>
                          </div>
                          <HorizontalMetricBar
                            valuePct={totalWidthPct}
                            trackClassName="bg-surface-muted"
                            segments={[
                              { id: 'waste', valuePct: wastePartPct, className: 'bg-coffee' },
                              { id: 'opname', valuePct: opnamePartPct, className: 'bg-status-danger-text' },
                            ]}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <p className="text-xs text-ink-muted leading-relaxed tabular-nums">
                Cakupan catatan stok:{' '}
                <strong className="font-semibold text-ink">
                  {shrinkage.logCoverageStart === shrinkage.logCoverageEnd
                    ? formatShortDateId(shrinkage.logCoverageStart)
                    : `${formatShortDateId(shrinkage.logCoverageStart)} s.d. ${formatShortDateId(shrinkage.logCoverageEnd)}`}
                </strong>{' '}
                (dari pemakaian tercatat {formatCompactRupiah(shrinkage.totalDeductCost)}).
                {analytics.dateRange.end && shrinkage.logCoverageEnd && shrinkage.logCoverageEnd < analytics.dateRange.end &&
                  ' Rasio dihitung pada rentang catatan stok yang tersedia.'}
                {shrinkage.totalOpnameSurplusValue > 0 &&
                  ` Selisih lebih opname ${formatRupiah(shrinkage.totalOpnameSurplusValue)} dicatat terpisah.`}
              </p>
            </div>
          )}
        </div>

        <CardFooterAction
          summary={<>Batas sehat: &le;2,5% Aman &middot; 2,5 - 3,5% Cek Takaran &middot; &gt;3,5% Prioritas</>}
          buttonLabel="Buka Stok & Opname"
          onClick={() => onNavigate('inventory')}
        />
      </article>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Section 6: Stok Bahan Dibanding Batas Aman                                 */
/* -------------------------------------------------------------------------- */
function StockHealthCard({ stockSummary, onNavigate }: { stockSummary: StockHealthSummary; onNavigate: (tab: string) => void }) {
  const [chartMode, setChartMode] = useState<StockChartMode>('rop');
  const [activeIngId, setActiveIngId] = useState<string | null>(null);

  const urgencyRank: Record<string, number> = {
    critical: 0,
    warning: 1,
    safe: 2,
  };

  const sortedRows =
    chartMode === 'days'
      ? [...stockSummary.rows].sort((a, b) => {
          const daysA = a.daysUntilDepleted ?? Number.POSITIVE_INFINITY;
          const daysB = b.daysUntilDepleted ?? Number.POSITIVE_INFINITY;
          if (daysA !== daysB) return daysA - daysB;
          const urgA = a.urgency ? urgencyRank[a.urgency] : 3;
          const urgB = b.urgency ? urgencyRank[b.urgency] : 3;
          if (urgA !== urgB) return urgA - urgB;
          return (a.ropRatio ?? Number.POSITIVE_INFINITY) - (b.ropRatio ?? Number.POSITIVE_INFINITY);
        })
      : stockSummary.rows;

  const topRows = sortedRows.slice(0, TOP_URGENT_STOCK_LIMIT);
  const isTruncated = stockSummary.totalCount > topRows.length;
  const inspectedRow = topRows.find((r) => r.ingredient.id === activeIngId) ?? topRows[0] ?? null;
  const inspectedTone = inspectedRow ? getStockStatusTone(inspectedRow, chartMode) : null;

  const inspectedLeadTime = Math.max(1, inspectedRow?.ingredient.supplierLeadTimeDays ?? 3);
  const isNeedsUrgentOrder =
    inspectedRow !== null &&
    (inspectedRow.severity === 'emergency' ||
      inspectedRow.urgency === 'critical' ||
      (inspectedRow.daysUntilDepleted !== null && inspectedRow.daysUntilDepleted <= inspectedLeadTime));
  const isNeedsSoonOrder =
    inspectedRow !== null &&
    !isNeedsUrgentOrder &&
    (inspectedRow.severity === 'low' ||
      inspectedRow.urgency === 'warning' ||
      (inspectedRow.daysUntilDepleted !== null && inspectedRow.daysUntilDepleted <= inspectedLeadTime + 3));

  const daysStatusCounts = useMemo(() => {
    let critical = 0;
    let warning = 0;
    let safe = 0;
    let unknown = 0;
    for (const row of stockSummary.rows) {
      const tag = getStockStatusTone(row, 'days').tag;
      if (tag === 'Kritis') critical += 1;
      else if (tag === 'Waspada') warning += 1;
      else if (tag === 'Aman') safe += 1;
      else unknown += 1;
    }
    return { critical, warning, safe, unknown };
  }, [stockSummary.rows]);

  const legendItems =
    chartMode === 'rop'
      ? [
          { dot: 'bg-status-danger-text', text: 'text-status-danger-text', name: 'Kritis', count: stockSummary.emergencyCount },
          { dot: 'bg-coffee', text: 'text-coffee', name: 'Menipis', count: stockSummary.warningOnlyLowCount },
          { dot: 'bg-brand', text: 'text-status-success-text', name: 'Aman', count: stockSummary.safeCount },
        ]
      : [
          { dot: 'bg-status-danger-text', text: 'text-status-danger-text', name: 'Kritis', count: daysStatusCounts.critical },
          { dot: 'bg-coffee', text: 'text-coffee', name: 'Waspada', count: daysStatusCounts.warning },
          { dot: 'bg-brand', text: 'text-status-success-text', name: 'Aman', count: daysStatusCounts.safe },
          ...(daysStatusCounts.unknown > 0
            ? [{ dot: 'bg-ink-muted', text: 'text-ink-secondary', name: 'Belum terukur', count: daysStatusCounts.unknown }]
            : []),
        ];

  const axisConfig =
    chartMode === 'rop'
      ? {
          start: '0%',
          end: '150%',
          colLabel: '% Batas Aman',
          ticks: [
            { left: '43.33%', val: '65%', tag: '(Kritis)', mobileTag: '(Kritis)', cls: 'text-status-danger-text' },
            { left: '66.67%', val: '100%', tag: '(Batas Aman)', mobileTag: '(ROP)', cls: 'text-ink' },
          ],
          zones: ['43.33%', '23.34%', '33.33%'] as const,
          markers: ['43.33%', '66.67%'] as const,
        }
      : {
          start: '0 hr',
          end: '10+ hr',
          colLabel: 'Sisa Hari',
          ticks: [
            { left: '30%', val: '3 hr', tag: '(Ref. Kritis)', mobileTag: '(3 hr)', cls: 'text-status-danger-text' },
            { left: '60%', val: '6 hr', tag: '(Ref. Waspada)', mobileTag: '(6 hr)', cls: 'text-coffee' },
          ],
          zones: ['30%', '30%', '40%'] as const,
          markers: ['30%', '60%'] as const,
        };

  return (
    <section aria-label="Kondisi Stok Bahan dan Perkiraan Sisa Hari Pakai" className={CARD_CLASS}>
      <SectionCardHeader
        as="h2"
        title={chartMode === 'rop' ? 'Stok Bahan Dibanding Batas Aman' : 'Perkiraan Sisa Hari Pakai Stok'}
        subtitle={
          chartMode === 'rop'
            ? isTruncated
              ? `Ringkasan ${TOP_URGENT_STOCK_LIMIT} bahan paling prioritas dibanding batas aman (100%). Bahan di bawah 65% masuk zona kritis.`
              : 'Posisi stok siap pakai tiap bahan dibanding batas aman (100%). Bahan di bawah 65% masuk zona kritis.'
            : isTruncated
              ? `Ringkasan ${TOP_URGENT_STOCK_LIMIT} bahan paling cepat habis berdasarkan rata-rata pemakaian harian dan urgensi lead time supplier.`
              : 'Perkiraan berapa hari lagi stok bertahan berdasarkan rata-rata pemakaian harian dan urgensi lead time supplier.'
        }
        tooltipLabel="Penjelasan cara hitung kondisi stok"
        tooltipContent="Mode Batas Aman (ROP) membandingkan stok siap pakai terhadap titik pesan ulang: <=65% Kritis, >65% s.d. 100% Menipis, dan >100% Aman. Mode Sisa Hari Pakai membagi stok siap pakai dengan rata-rata pemakaian harian; warna status mengikuti urgensi prediksi (sisa hari terhadap lead time supplier masing-masing bahan dan status di bawah ROP). Garis putus pada 3 hari dan 6 hari menjadi panduan visual cepat."
        actions={
          <SegmentedControl
            options={[
              { value: 'rop', label: 'Dibanding Batas Aman' },
              { value: 'days', label: 'Sisa Hari Pakai' },
            ]}
            value={chartMode}
            onChange={setChartMode}
            ariaLabel="Pilih mode tampilan grafik stok"
            containerClassName="grid grid-cols-2 sm:inline-flex shrink-0"
            buttonClassName="px-3 sm:px-4 py-2"
          />
        }
      />

      <div
        className="mt-5 pb-4 border-b border-line flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs sm:text-sm text-ink-secondary"
        aria-label="Ringkasan status stok bahan dan keterangan warna zona"
      >
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 tabular-nums">
          {legendItems.map((s) => (
            <LegendItem
              key={s.name}
              swatchClass={`h-2.5 w-2.5 rounded-full ${s.dot}`}
              label={
                <span>
                  <strong className={`font-semibold ${s.text}`}>{s.name}:</strong>{' '}
                  <strong className="font-bold text-ink">{s.count}</strong>
                </span>
              }
            />
          ))}
        </div>

        <p className="text-xs sm:text-sm text-ink-muted">
          {chartMode === 'rop'
            ? 'Merah: pesan segera, Kuning: mulai menipis, Hijau: stok cukup.'
            : 'Status mengikuti lead time supplier & batas ROP (garis putus: acuan 3 hr & 6 hr).'}
        </p>
      </div>

      {topRows.length === 0 ? (
        <EmptyCardState
          icon={<PackageCheck className="h-8 w-8 text-ink-muted mb-2.5" aria-hidden="true" />}
          message="Belum ada data bahan baku yang tercatat."
          actionLabel="Buka Halaman Inventaris"
          onAction={() => onNavigate('inventory')}
        />
      ) : (
        <div className="mt-4">
          <div className="px-2.5 sm:px-3 pb-2.5 text-[11px] sm:text-xs font-semibold text-ink-secondary tabular-nums lg:grid lg:grid-cols-[13rem_1fr_6rem] xl:grid-cols-[14rem_1fr_6.5rem] lg:items-end lg:gap-4">
            <div className="hidden lg:block">Nama Bahan</div>
            <div className="relative h-9 xl:h-6">
              <span className="absolute bottom-0 left-0">{axisConfig.start}</span>
              {axisConfig.ticks.map((t) => (
                <span
                  key={t.val}
                  className={`absolute bottom-0 -translate-x-1/2 flex flex-col items-center leading-tight xl:flex-row xl:gap-1 whitespace-nowrap font-bold ${t.cls}`}
                  style={{ left: t.left }}
                >
                  <span>{t.val}</span>
                  <span className="hidden sm:inline">{t.tag}</span>
                  <span className="sm:hidden">{t.mobileTag}</span>
                </span>
              ))}
              <span className="absolute bottom-0 right-0">{axisConfig.end}</span>
            </div>
            <div className="hidden lg:block text-right">{axisConfig.colLabel}</div>
          </div>

          <div className="divide-y divide-line">
            {topRows.map((row) => {
              const isSelected = inspectedRow?.ingredient.id === row.ingredient.id;
              const tone = getStockStatusTone(row, chartMode);
              const barWidthPct =
                chartMode === 'rop'
                  ? row.barWidthPercent
                  : row.daysUntilDepleted !== null && row.daysUntilDepleted > 0
                    ? Math.min(100, Math.max(3, (row.daysUntilDepleted / STOCK_DAYS_MAX) * 100))
                    : 0;
              const directValue =
                chartMode === 'rop'
                  ? row.ropPercent !== null
                    ? `${formatDecimal(row.ropPercent, 0)}%`
                    : 'Tanpa batas'
                  : row.daysUntilDepleted !== null
                    ? `${formatDecimal(row.daysUntilDepleted, 1)} hr`
                    : '-';

              return (
                <button
                  key={row.ingredient.id}
                  type="button"
                  aria-pressed={isSelected}
                  onMouseEnter={() => setActiveIngId(row.ingredient.id)}
                  onFocus={() => setActiveIngId(row.ingredient.id)}
                  onClick={() => setActiveIngId(row.ingredient.id)}
                  className={`grid w-full min-h-[52px] cursor-pointer grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[13rem_1fr_6rem] xl:grid-cols-[14rem_1fr_6.5rem] items-center gap-x-3 gap-y-2 lg:gap-4 rounded-xl px-2.5 sm:px-3 py-3 text-left ${TRANSITION} ${FOCUS_STONE} ${
                    isSelected ? 'bg-surface-muted ring-1 ring-inset ring-line-strong' : 'hover:bg-canvas active:bg-surface-muted'
                  }`}
                >
                  <div className="col-start-1 row-start-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: tone.bar }} aria-hidden="true" />
                      <span className="truncate text-sm sm:text-base font-semibold text-ink">{row.ingredient.name}</span>
                    </div>
                    <p className="pl-4.5 mt-0.5 text-xs sm:text-sm text-ink-muted tabular-nums truncate">
                      {formatDecimal(row.ingredient.availableStock ?? row.ingredient.stock, 1)} {row.ingredient.unit} &middot;{' '}
                      <span className={`font-semibold ${tone.text}`}>{tone.tag}</span>
                    </p>
                  </div>

                  <div className="col-span-2 row-start-2 lg:col-span-1 lg:col-start-2 lg:row-start-1 relative h-7 flex items-center">
                    <div className="absolute inset-x-0 h-5 rounded-lg overflow-hidden flex border border-line">
                      <div className="h-full bg-status-danger-bg" style={{ width: axisConfig.zones[0] }} />
                      <div className="h-full bg-status-warning-bg" style={{ width: axisConfig.zones[1] }} />
                      <div className="h-full bg-status-success-bg" style={{ width: axisConfig.zones[2] }} />
                    </div>
                    {barWidthPct > 0 && (
                      <div
                        className="relative z-10 h-3 rounded-r-full transition-all duration-300 motion-reduce:transition-none"
                        style={{ width: `${barWidthPct}%`, backgroundColor: tone.bar }}
                      />
                    )}
                    <span className="pointer-events-none absolute top-0 bottom-0 z-20 border-l-2 border-dashed border-status-danger-text" style={{ left: axisConfig.markers[0] }} aria-hidden="true" />
                    <span
                      className={
                        chartMode === 'rop'
                          ? 'pointer-events-none absolute top-0 bottom-0 z-20 w-[3px] rounded-full bg-coffee'
                          : 'pointer-events-none absolute top-0 bottom-0 z-20 border-l-2 border-dashed border-coffee'
                      }
                      style={{ left: axisConfig.markers[1] }}
                      aria-hidden="true"
                    />
                  </div>

                  <div className="col-start-2 row-start-1 lg:col-start-3 lg:row-start-1 text-right tabular-nums">
                    <span className={`text-sm sm:text-base font-bold ${tone.text}`}>{directValue}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {inspectedRow && inspectedTone && (
        <div aria-live="polite" className="mt-5 rounded-xl bg-canvas border border-line px-4 py-4 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-line/80">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-0.5 text-xs font-bold ${inspectedTone.badge}`}>
                <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: inspectedTone.bar }} aria-hidden="true" />
                {inspectedTone.tag}
              </span>
              <h3 className="text-base font-bold text-ink">{inspectedRow.ingredient.name}</h3>
              <span className="text-xs sm:text-sm font-medium text-ink-muted">
                ({INGREDIENT_CATEGORY_LABELS[inspectedRow.ingredient.category]})
              </span>
            </div>

            <p className="text-sm text-ink-secondary tabular-nums">
              Nilai stok: <strong className="text-base font-bold text-ink">{formatRupiah(inspectedRow.stockValue)}</strong>
            </p>
          </div>

          <p className="mt-3 text-sm sm:text-base leading-relaxed text-ink-secondary tabular-nums">
            {(inspectedRow.ingredient.availableStock ?? inspectedRow.ingredient.stock) > 0 ? (
              <>
                Stok tersedia saat ini{' '}
                <strong className="font-bold text-ink">
                  {formatDecimal(inspectedRow.ingredient.availableStock ?? inspectedRow.ingredient.stock, 1)} {inspectedRow.ingredient.unit}
                </strong>
                {(inspectedRow.ingredient.reservedStock ?? 0) > 0 && (
                  <> (fisik {formatDecimal(inspectedRow.ingredient.stock, 1)} {inspectedRow.ingredient.unit})</>
                )}
              </>
            ) : (
              <>
                Stok tersedia saat ini{' '}
                <strong className="font-bold text-status-danger-text">habis (0 {inspectedRow.ingredient.unit})</strong>
              </>
            )}
            {inspectedRow.ropPercent !== null ? (
              <>
                {' '}dari batas aman{' '}
                <strong className="font-bold text-ink">
                  {formatDecimal(inspectedRow.ingredient.minStock, 1)} {inspectedRow.ingredient.unit}
                </strong>{' '}
                (<strong className="font-bold text-ink">{formatDecimal(inspectedRow.ropPercent, 0)}%</strong>).
              </>
            ) : (
              ' (batas aman belum diatur).'
            )}{' '}
            {inspectedRow.avgDailyUsage !== null && inspectedRow.daysUntilDepleted !== null ? (
              <>
                Rata-rata pemakaian sekitar{' '}
                <strong className="font-bold text-ink">
                  {formatDecimal(inspectedRow.avgDailyUsage, 1)} {inspectedRow.ingredient.unit}/hari
                </strong>
                , sehingga stok diperkirakan cukup untuk{' '}
                <strong className="font-bold text-ink">
                  {formatDecimal(inspectedRow.daysUntilDepleted, 1)} hari
                </strong>{' '}
                ke depan (lead time supplier {inspectedLeadTime} hari).
                {inspectedRow.urgency === 'critical' &&
                  inspectedRow.daysUntilDepleted > inspectedLeadTime &&
                  inspectedRow.severity !== 'safe' &&
                  ' Status tetap Kritis karena stok berada di bawah batas aman (ROP).'}
              </>
            ) : (
              <>
                Pemakaian harian tercatat 0 atau belum tersedia (lead time supplier {inspectedLeadTime} hari), sehingga sisa hari pakai belum dapat diperkirakan.
                {inspectedRow.severity !== 'safe' &&
                  ' Namun stok sudah berada di bawah batas aman (ROP).'}
              </>
            )}
            {isNeedsUrgentOrder && ' Sebaiknya segera dipesan ulang agar stok bar tetap tersedia.'}
            {isNeedsSoonOrder && ' Sebaiknya mulai dijadwalkan untuk dipesan ulang.'}
          </p>
        </div>
      )}

      {stockSummary.totalCount > 0 && (
        <CardFooterAction
          summary={
            isTruncated
              ? `Menampilkan ${topRows.length} bahan paling prioritas dari ${stockSummary.totalCount} bahan.`
              : `Menampilkan seluruh ${stockSummary.totalCount} bahan yang tercatat.`
          }
          summaryClassName="text-sm text-ink-muted tabular-nums"
          buttonLabel={`Lihat Semua ${stockSummary.totalCount} Bahan`}
          onClick={() => onNavigate('inventory')}
        />
      )}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Section 7: Keuntungan Kotor per Menu                                       */
/* -------------------------------------------------------------------------- */
function MenuProfitabilityCard({ menuSummary, onNavigate }: { menuSummary: MenuProfitabilitySummary; onNavigate: (tab: string) => void }) {
  const [menuMode, setMenuMode] = useState<MenuChartMode>('margin');
  const [sortDir, setSortDir] = useState<MenuSortDir>('asc');
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);

  const sortedMenus = [...menuSummary.menus].sort((a, b) => {
    const valA = menuMode === 'price-hpp' ? a.price : a.grossMarginPct;
    const valB = menuMode === 'price-hpp' ? b.price : b.grossMarginPct;
    return sortDir === 'asc' ? valA - valB : valB - valA;
  });

  const sortedCategories = [...menuSummary.categories].sort((a, b) =>
    sortDir === 'asc' ? a.avgGrossMarginPct - b.avgGrossMarginPct : b.avgGrossMarginPct - a.avgGrossMarginPct
  );

  const visibleMenus = sortedMenus.slice(0, 5);
  const maxPrice = Math.max(50000, ...menuSummary.menus.map((m) => m.price));
  const inspectedMenu = visibleMenus.find((m) => m.id === activeMenuId) ?? visibleMenus[0] ?? null;

  const lowestMenu = menuSummary.lowestMarginMenu;
  const highestMenu = menuSummary.highestMarginMenu;
  const lowestMarginTone = !lowestMenu
    ? 'text-ink-secondary'
    : lowestMenu.grossMarginPct < 55
      ? 'text-status-danger-text'
      : lowestMenu.grossMarginPct < 65
        ? 'text-coffee'
        : 'text-accent';

  const categoryMenuCount =
    menuSummary.activeCount > 0 ? menuSummary.activeCount : menuSummary.menus.length;
  const footerSummaryText =
    menuMode === 'category'
      ? `Menampilkan ${sortedCategories.length} kategori dari ${categoryMenuCount} ${menuSummary.activeCount > 0 ? 'menu aktif' : 'menu'}.`
      : menuSummary.menus.length <= 5
        ? `Menampilkan semua ${menuSummary.menus.length} menu.`
        : menuMode === 'price-hpp'
          ? `Menampilkan ${visibleMenus.length} menu ${sortDir === 'asc' ? 'dengan harga jual terendah' : 'dengan harga jual tertinggi'} dari ${menuSummary.menus.length} menu.`
          : `Menampilkan ${visibleMenus.length} menu ${sortDir === 'asc' ? 'dengan untung paling tipis' : 'dengan untung tertinggi'} dari ${menuSummary.menus.length} menu.`;

  const renderPercentAxis = (mobile = false) => (
    <>
      <span className="absolute left-0">0%</span>
      {!mobile && <span className="hidden md:inline absolute -translate-x-1/2" style={{ left: '50%' }}>50%</span>}
      <span className="absolute -translate-x-1/2 text-coffee font-bold whitespace-nowrap" style={{ left: '65%' }}>
        Target 65%
      </span>
      <span className="absolute right-0">100%</span>
    </>
  );

  return (
    <section aria-label="Grafik Keuntungan Kotor per Menu" className={CARD_CLASS}>
      <div className="flex flex-col gap-4 pb-4 border-b border-line">
        <SectionCardHeader
          as="h2"
          title="Keuntungan Kotor per Menu"
          subtitle="Perbandingan harga jual dengan modal bahan pada resep aktif."
          tooltipLabel="Penjelasan cara hitung keuntungan kotor menu"
          tooltipContent="Keuntungan kotor dihitung dari harga jual dikurangi modal bahan sesuai takaran resep aktif. Angka ini belum memotong diskon, komisi Online Delivery 20%, dan biaya kemasan tambahan."
        />

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <SegmentedControl
            options={[
              { value: 'margin', label: 'Persen Untung (%)' },
              { value: 'price-hpp', label: 'Harga vs Modal Bahan' },
              { value: 'category', label: 'Per Kategori' },
            ]}
            value={menuMode}
            onChange={setMenuMode}
            ariaLabel="Mode tampilan keuntungan menu"
          />

          <button
            type="button"
            onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
            aria-label={sortDir === 'asc' ? 'Urutan dari terendah, klik untuk ubah ke tertinggi' : 'Urutan dari tertinggi, klik untuk ubah ke terendah'}
            className={`min-h-[44px] cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-line-strong bg-white px-3.5 py-2 text-sm font-semibold text-ink hover:bg-canvas active:bg-surface-muted ${FOCUS_STONE} ${TRANSITION}`}
          >
            {sortDir === 'asc' ? (
              <>
                <ArrowUpNarrowWide className="h-4 w-4" aria-hidden="true" />
                <span>Terendah</span>
              </>
            ) : (
              <>
                <ArrowDownWideNarrow className="h-4 w-4" aria-hidden="true" />
                <span>Tertinggi</span>
              </>
            )}
          </button>
        </div>
      </div>

      {menuSummary.menus.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-line py-4 border-b border-line tabular-nums">
          {[
            {
              pad: 'pb-3 sm:pb-0 sm:pr-5',
              label: 'Rata-rata Untung Kotor',
              val: formatPercent(menuSummary.avgGrossMarginPct),
              valCls: menuSummary.avgGrossMarginPct < 65 ? 'text-coffee' : 'text-accent',
              sub: `${menuSummary.activeCount} menu aktif`,
              subCls: 'text-xs sm:text-sm text-ink-muted',
            },
            {
              pad: 'py-3 sm:py-0 sm:px-5',
              label: 'Untung Tertinggi',
              val: highestMenu ? formatPercent(highestMenu.grossMarginPct) : 'Belum ada data',
              valCls: 'text-accent',
              sub: highestMenu ? highestMenu.name : 'Tambahkan resep aktif',
              subCls: 'text-sm font-semibold text-ink truncate',
              title: highestMenu?.name,
            },
            {
              pad: 'pt-3 sm:pt-0 sm:pl-5',
              label: lowestMenu && lowestMenu.grossMarginPct < 65 ? 'Paling Tipis (Perlu Evaluasi)' : 'Untung Paling Tipis',
              val: lowestMenu ? formatPercent(lowestMenu.grossMarginPct) : 'Belum ada data',
              valCls: lowestMarginTone,
              sub: lowestMenu ? lowestMenu.name : 'Tambahkan resep aktif',
              subCls: 'text-sm font-semibold text-ink truncate',
              title: lowestMenu?.name,
            },
          ].map((stat) => (
            <div key={stat.label} className={`${stat.pad} min-w-0`}>
              <p className="text-xs font-semibold text-ink-muted">{stat.label}</p>
              <p className={`mt-1 text-xl sm:text-2xl font-bold tracking-tight ${stat.valCls}`}>{stat.val}</p>
              <p className={`mt-0.5 ${stat.subCls}`} title={stat.title}>{stat.sub}</p>
            </div>
          ))}
        </div>
      )}

      {menuSummary.menus.length === 0 ? (
        <EmptyCardState
          message="Belum ada data menu dan resep yang tercatat."
          actionLabel="Tambah Resep Menu"
          onAction={() => onNavigate('recipes')}
          actionClassName={`mt-3 min-h-[44px] cursor-pointer rounded-xl border border-line-strong px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas active:bg-surface-muted ${FOCUS_STONE} ${TRANSITION}`}
        />
      ) : menuMode === 'category' ? (
        <div className="mt-5 space-y-3">
          <div className="hidden sm:grid sm:grid-cols-12 gap-3 text-xs font-semibold text-ink-muted tabular-nums">
            <div className="col-span-4 lg:col-span-3">Kategori Menu</div>
            <div className="col-span-6 lg:col-span-7 relative h-5">{renderPercentAxis()}</div>
            <div className="col-span-2 text-right">Rata-rata</div>
          </div>
          <div className="sm:hidden relative h-5 text-xs font-semibold text-ink-muted tabular-nums px-1">
            {renderPercentAxis(true)}
          </div>

          {sortedCategories.map((cat) => {
            const isTight = cat.avgGrossMarginPct < 65;
            const summaryNode = (
              <>
                <p className={`text-base font-bold ${isTight ? 'text-coffee' : 'text-accent'}`}>
                  {formatPercent(cat.avgGrossMarginPct)}
                </p>
                <p className="text-xs text-ink-muted">
                  {formatPercent(cat.minMarginPct, 0)} - {formatPercent(cat.maxMarginPct, 0)}
                </p>
              </>
            );

            return (
              <div
                key={cat.category}
                className="rounded-xl bg-canvas px-4 py-3.5 border border-line/80 flex flex-col gap-2.5 sm:grid sm:grid-cols-12 sm:items-center sm:gap-3"
              >
                <div className="flex items-baseline justify-between gap-2 sm:block sm:col-span-4 lg:col-span-3 min-w-0">
                  <div className="min-w-0">
                    <p className="text-sm sm:text-base font-bold text-ink truncate">{cat.category}</p>
                    <p className="text-xs sm:text-sm text-ink-muted tabular-nums">
                      {cat.menuCount} menu &middot; rata-rata jual {formatRupiah(cat.avgPrice)}
                    </p>
                  </div>
                  <div className="sm:hidden text-right tabular-nums shrink-0">{summaryNode}</div>
                </div>

                <div className="sm:col-span-6 lg:col-span-7 relative h-7 flex items-center">
                  <div className="absolute inset-x-0 h-3.5 rounded-full bg-surface-hover" />
                  <div
                    className={`relative z-10 h-3.5 rounded-full ${isTight ? 'bg-coffee' : 'bg-brand'}`}
                    style={{ width: `${Math.min(100, Math.max(4, cat.avgGrossMarginPct))}%` }}
                  />
                  <div
                    className="absolute z-20 h-1 bg-coffee rounded-full"
                    style={{
                      left: `${Math.max(0, Math.min(100, cat.minMarginPct))}%`,
                      width: `${Math.max(
                        1.5,
                        Math.min(
                          100 - Math.max(0, Math.min(100, cat.minMarginPct)),
                          Math.max(0, Math.min(100, cat.maxMarginPct)) -
                            Math.max(0, Math.min(100, cat.minMarginPct))
                        )
                      )}%`,
                    }}
                    title={`Rentang untung kotor ${formatPercent(cat.minMarginPct)} sampai ${formatPercent(cat.maxMarginPct)}`}
                  />
                  <span className="pointer-events-none absolute top-0 bottom-0 z-20 border-l-2 border-dashed border-coffee" style={{ left: '65%' }} aria-hidden="true" />
                </div>

                <div className="hidden sm:block sm:col-span-2 text-right tabular-nums">{summaryNode}</div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="mt-5">
          <div className="hidden sm:grid sm:grid-cols-12 items-end gap-3 pb-2.5 text-xs font-semibold text-ink-muted tabular-nums">
            <div className="col-span-4 lg:col-span-3">Nama Menu</div>
            <div className="col-span-6 lg:col-span-7 relative h-5">
              {menuMode === 'margin' ? (
                renderPercentAxis()
              ) : (
                <>
                  <span className="absolute left-0">Rp 0</span>
                  <span className="hidden md:inline absolute -translate-x-1/2" style={{ left: '50%' }}>{formatRupiah(maxPrice / 2)}</span>
                  <span className="absolute right-0">{formatRupiah(maxPrice)}</span>
                </>
              )}
            </div>
            <div className="col-span-2 text-right">{menuMode === 'margin' ? 'Untung Kotor' : 'Harga Jual'}</div>
          </div>

          <div className="sm:hidden relative h-5 mb-2 text-xs font-semibold text-ink-muted tabular-nums px-1">
            {menuMode === 'margin' ? (
              renderPercentAxis(true)
            ) : (
              <>
                <span className="absolute left-0">Rp 0</span>
                <span className="absolute right-0">{formatRupiah(maxPrice)}</span>
              </>
            )}
          </div>

          <div className="divide-y divide-line">
            {visibleMenus.map((menu) => {
              const isSelected = inspectedMenu?.id === menu.id;
              const isCriticalMargin = menu.grossMarginPct < 55;
              const isTight = menu.grossMarginPct < 65;
              const totalBarPct = menu.price > 0 ? Math.min(100, Math.max(6, (menu.price / maxPrice) * 100)) : 0;
              const hppPartPct = menu.price > 0 ? Math.min(100, (menu.hpp / menu.price) * 100) : 0;
              const valueNode =
                menuMode === 'margin' ? (
                  <span
                    className={`font-bold ${
                      isCriticalMargin
                        ? 'text-status-danger-text'
                        : isTight
                          ? 'text-coffee'
                          : 'text-accent'
                    }`}
                  >
                    {formatPercent(menu.grossMarginPct)}
                  </span>
                ) : (
                  <span className="font-bold text-ink">{formatRupiah(menu.price)}</span>
                );

              return (
                <button
                  key={menu.id}
                  type="button"
                  aria-pressed={isSelected}
                  onMouseEnter={() => setActiveMenuId(menu.id)}
                  onFocus={() => setActiveMenuId(menu.id)}
                  onClick={() => setActiveMenuId(menu.id)}
                  className={`w-full min-h-[48px] cursor-pointer rounded-xl px-3 py-2.5 text-left ${TRANSITION} ${FOCUS_STONE} flex flex-col gap-2 sm:grid sm:grid-cols-12 sm:items-center sm:gap-3 ${
                    isSelected ? 'bg-surface-muted ring-1 ring-line-strong' : 'hover:bg-canvas active:bg-surface-muted'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2 sm:block sm:col-span-4 lg:col-span-3 min-w-0">
                    <div className="min-w-0">
                      <span className="block truncate text-sm sm:text-base font-semibold text-ink">
                        {menu.name}
                        {!menu.available && (
                          <span className="ml-1.5 text-xs font-medium text-ink-muted">(Nonaktif)</span>
                        )}
                      </span>
                      <span className="block text-xs text-ink-muted truncate">{menu.category}</span>
                    </div>
                    <div className="sm:hidden shrink-0 text-right tabular-nums text-sm">{valueNode}</div>
                  </div>

                  <div className="w-full sm:col-span-6 lg:col-span-7">
                    {menuMode === 'margin' ? (
                      <HorizontalMetricBar
                        valuePct={menu.grossMarginPct > 0 ? Math.min(100, Math.max(4, menu.grossMarginPct)) : 0}
                        barClassName={
                          isCriticalMargin ? 'bg-status-danger-text' : isTight ? 'bg-coffee' : 'bg-brand'
                        }
                        heightClassName="h-3.5"
                        markerPct={65}
                        secondaryMarkerPct={50}
                        secondaryMarkerClassName="border-l border-line"
                      />
                    ) : (
                      <HorizontalMetricBar
                        valuePct={totalBarPct}
                        heightClassName="h-4"
                        secondaryMarkerPct={50}
                        secondaryMarkerClassName="border-l border-line"
                        segments={[
                          { id: 'hpp', valuePct: hppPartPct, className: 'bg-coffee' },
                          { id: 'profit', valuePct: Math.max(0, 100 - hppPartPct), className: 'bg-brand' },
                        ]}
                      />
                    )}
                  </div>

                  <div className="hidden sm:block sm:col-span-2 text-right tabular-nums text-sm sm:text-base">{valueNode}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {menuSummary.menus.length > 0 && (
        <>
          <div
            aria-live="polite"
            className="mt-5 rounded-xl bg-canvas border border-line px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm sm:text-base tabular-nums"
          >
            {inspectedMenu && menuMode !== 'category' ? (
              <p className="text-ink-secondary leading-relaxed">
                <strong className="text-ink">{inspectedMenu.name}:</strong> Dijual{' '}
                <strong className="text-ink">{formatRupiah(inspectedMenu.price)}</strong>, modal bahan{' '}
                <strong className="text-coffee">{formatRupiah(inspectedMenu.hpp)}</strong>, untung kotor{' '}
                <strong
                  className={
                    inspectedMenu.grossMarginPct < 55
                      ? 'text-status-danger-text'
                      : inspectedMenu.grossMarginPct < 65
                        ? 'text-coffee'
                        : 'text-accent'
                  }
                >
                  {formatRupiah(inspectedMenu.grossProfit)} ({formatPercent(inspectedMenu.grossMarginPct)})
                </strong>
                {inspectedMenu.grossMarginPct < 65 ? ' (di bawah target 65%).' : '.'}
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink-secondary">
                <LegendItem swatchClass="h-3 w-3 rounded-full bg-brand" label="Rata-rata untung kategori" />
                <LegendItem swatchClass="h-1 w-4 rounded-full bg-coffee" label="Rentang terendah ke tertinggi" />
              </div>
            )}

            {menuMode === 'price-hpp' && (
              <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-ink-secondary">
                <LegendItem swatchClass="h-2.5 w-2.5 rounded-full bg-coffee" label="Modal Bahan" />
                <LegendItem swatchClass="h-2.5 w-2.5 rounded-full bg-brand" label="Untung Kotor" />
              </div>
            )}

            {menuMode === 'margin' && inspectedMenu && (
              <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-ink-secondary">
                <LegendItem swatchClass="h-2.5 w-2.5 rounded-full bg-brand" label="Di atas target (>=65%)" />
                <LegendItem swatchClass="h-2.5 w-2.5 rounded-full bg-coffee" label="Perlu dipantau (<65%)" />
              </div>
            )}
          </div>

          <CardFooterAction
            summary={footerSummaryText}
            summaryClassName="text-sm text-ink-muted tabular-nums"
            buttonLabel={`Lihat Semua ${menuSummary.menus.length} Menu`}
            onClick={() => onNavigate('recipes')}
          />
        </>
      )}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Section 8: Restock Priority (Dark) + Payment Method Cross-Filter Donut     */
/* -------------------------------------------------------------------------- */
function RestockAndPaymentBand({
  forecastSummary,
  recentOrdersSummary,
  paymentFilter,
  onChangePaymentFilter,
  onNavigate,
}: {
  forecastSummary: ForecastSummary;
  recentOrdersSummary: RecentOrdersSummary;
  paymentFilter: 'all' | Order['paymentMethod'];
  onChangePaymentFilter: (filter: 'all' | Order['paymentMethod']) => void;
  onNavigate: (tab: string) => void;
}) {
  const [showAllRestock, setShowAllRestock] = useState(false);
  const [hoveredPayment, setHoveredPayment] = useState<string | null>(null);

  const totalForecastCount = Math.max(
    1,
    forecastSummary.criticalCount + forecastSummary.warningCount + forecastSummary.safeCount
  );
  const urgencyMeta = [
<<<<<<< Updated upstream
    { id: 'critical', label: 'Kritis', count: forecastSummary.criticalCount, hex: '#E4DCCB', dot: 'bg-highlight', text: 'text-brand-highlight' },
    { id: 'warning', label: 'Waspada', count: forecastSummary.warningCount, hex: '#C9B5A4', dot: 'bg-coffee', text: 'text-brand-highlight' },
=======
    { id: 'critical', label: 'Kritis', count: forecastSummary.criticalCount, hex: '#E4DCCB', dot: 'bg-canvas', text: 'text-canvas' },
    { id: 'warning', label: 'Waspada', count: forecastSummary.warningCount, hex: '#C9B5A4', dot: 'bg-status-warning-border', text: 'text-status-warning-border' },
>>>>>>> Stashed changes
    { id: 'safe', label: 'Aman', count: forecastSummary.safeCount, hex: '#A7C99B', dot: 'bg-highlight', text: 'text-highlight' },
  ];

  const urgencySlices: DonutSlice[] = urgencyMeta.map((u) => ({
    id: u.id,
    label: u.label,
    value: u.count,
    sharePct: (u.count / totalForecastCount) * 100,
    color: u.hex,
    formattedValue: `${u.count} bahan`,
  }));

  const restockCandidates = forecastSummary.rows.filter((item) => item.urgency !== 'safe');
  const visibleRestock = showAllRestock ? restockCandidates : restockCandidates.slice(0, 5);
  const maxRestockCost = Math.max(1, ...restockCandidates.map((r) => r.estimatedRestockCost));
  const hasForecastRows = forecastSummary.rows.length > 0;
  const hasUnquantifiedActionable =
    forecastSummary.actionableCount > 0 && forecastSummary.totalEstimatedRestockCost <= 0;
  const restockCenterPrimary =
    forecastSummary.criticalCount > 0
      ? `${forecastSummary.criticalCount}`
      : forecastSummary.warningCount > 0
        ? `${forecastSummary.warningCount}`
        : `${forecastSummary.safeCount}`;
  const restockCenterSecondary =
    forecastSummary.criticalCount > 0
      ? 'Kritis'
      : forecastSummary.warningCount > 0
        ? 'Waspada'
        : hasForecastRows
          ? 'Aman'
          : 'Bahan';

  const paymentSlices: DonutSlice[] = recentOrdersSummary.paymentMix.map((m) => ({
    id: m.method,
    label: m.label,
    value: m.count,
    sharePct: m.countSharePct,
    color: PAYMENT_METHOD_COLORS[m.method],
    formattedValue: `${m.count} transaksi (${formatCompactRupiah(m.amount)})`,
  }));

  const focusedPaymentId = hoveredPayment ?? (paymentFilter !== 'all' ? paymentFilter : null);
  const focusedPaymentSlice = paymentSlices.find((s) => s.id === focusedPaymentId) ?? null;

  const handleTogglePayment = (id: string) => {
    const method = id as Order['paymentMethod'];
    onChangePaymentFilter(paymentFilter === method ? 'all' : method);
  };

  return (
    <section aria-label="Bahan Prioritas untuk Dipesan dan Cara Bayar Pelanggan" className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="rounded-2xl bg-coffee p-5 sm:p-7 text-white flex flex-col justify-between">
        <div>
          <SectionCardHeader
            as="h2"
            dark
            title="Bahan Prioritas untuk Dipesan"
            subtitle="Prioritas belanja berdasarkan prediksi permintaan & Batas Aman Stok (ROP)"
            tooltipLabel="Penjelasan cara hitung perkiraan pesan bahan"
            tooltipContent="Menampilkan seluruh bahan berstatus Kritis atau Waspada dari layanan prediksi permintaan (horizon 14 hari) atau fallback safety-stock berbasis rata-rata pemakaian harian, lead time supplier, dan Batas Aman Stok (ROP). Biaya belanja dihitung dari kuantitas saran pesan dikali harga beli satuan bahan."
          />

          <div className="mt-5 flex flex-col sm:flex-row items-center gap-5 pb-5 border-b border-coffee-hover">
            <DonutChart
              slices={urgencySlices}
              size={112}
              strokeWidth={14}
              centerPrimary={restockCenterPrimary}
              centerSecondary={restockCenterSecondary}
              ariaLabel={`Status kebutuhan pesan bahan: ${forecastSummary.criticalCount} kritis, ${forecastSummary.warningCount} waspada, ${forecastSummary.safeCount} aman`}
              dark
              compactCenter
            />

            <div className="min-w-0 flex-1 text-center sm:text-left space-y-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-highlight">Perkiraan Biaya Belanja</p>
<<<<<<< Updated upstream
                <p className="text-2xl sm:text-3xl font-bold text-brand-highlight tabular-nums mt-0.5">
=======
                <p className="text-2xl sm:text-3xl font-bold text-white tabular-nums mt-0.5">
>>>>>>> Stashed changes
                  {hasUnquantifiedActionable
                    ? 'Perlu cek qty'
                    : formatRupiah(forecastSummary.totalEstimatedRestockCost)}
                </p>
                {hasUnquantifiedActionable && (
                  <p className="text-xs text-highlight mt-1 leading-snug">
                    {forecastSummary.actionableCount} bahan perlu dipesan, tinjau kuantitas di Jadwal Pesan Bahan.
                  </p>
                )}
              </div>
              <div className="flex flex-wrap justify-center sm:justify-start gap-x-4 gap-y-1 text-xs font-semibold tabular-nums">
                {urgencyMeta.map((u) => (
                  <LegendItem key={u.id} swatchClass={`h-2 w-2 rounded-full ${u.dot}`} className={u.text} label={`${u.count} ${u.label}`} />
                ))}
              </div>
            </div>
          </div>

          <div className="mt-5 space-y-4">
            {visibleRestock.length === 0 ? (
              <p className="py-8 text-center text-sm text-highlight">
                {!hasForecastRows
                  ? 'Belum ada data prediksi bahan baku.'
                  : 'Semua bahan berada dalam status aman terhadap batas stok dan perkiraan pemakaian.'}
              </p>
            ) : (
              visibleRestock.map((item) => {
                const isCritical = item.urgency === 'critical';
                const hasQty = item.recommendedRestockQty > 0;
                const depletionLabel =
                  item.daysUntilDepleted !== null
                    ? `~${formatDecimal(item.daysUntilDepleted, 1)} hr`
                    : item.ropRatio !== null && item.ropRatio <= 1
                      ? 'Di bawah ROP'
                      : 'Pemakaian 0/hr';

                return (
                  <div key={item.ingredientId} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-sm sm:text-base">
                      <div className="min-w-0 flex items-center gap-2">
<<<<<<< Updated upstream
                        <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${isCritical ? 'bg-highlight' : 'bg-coffee'}`} aria-hidden="true" />
                        <span className="font-semibold text-white truncate">{item.ingredientName}</span>
                      </div>
                      <span className="shrink-0 font-bold text-brand-highlight tabular-nums text-sm">
=======
                        <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${isCritical ? 'bg-canvas' : 'bg-status-warning-border'}`} aria-hidden="true" />
                        <span className="font-semibold text-white truncate">{item.ingredientName}</span>
                      </div>
                      <span className="shrink-0 font-bold text-canvas tabular-nums text-sm">
>>>>>>> Stashed changes
                        {hasQty
                          ? `+${formatDecimal(item.recommendedRestockQty, 0)} ${item.unit}`
                          : 'Perlu cek qty'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5 sm:gap-3">
<<<<<<< Updated upstream
                      <span className={`w-28 sm:w-32 text-xs font-medium tabular-nums shrink-0 ${isCritical ? 'text-brand-highlight' : 'text-brand-highlight'}`}>
=======
                      <span className={`w-28 sm:w-32 text-xs font-medium tabular-nums shrink-0 ${isCritical ? 'text-canvas' : 'text-status-warning-border'}`}>
>>>>>>> Stashed changes
                        {isCritical ? 'Kritis' : 'Waspada'} &middot; {depletionLabel}
                      </span>
                      <HorizontalMetricBar
                        valuePct={
                          hasQty && item.estimatedRestockCost > 0
                            ? Math.min(100, Math.max(8, (item.estimatedRestockCost / maxRestockCost) * 100))
                            : 0
                        }
<<<<<<< Updated upstream
                        barClassName={isCritical ? 'bg-highlight' : 'bg-coffee'}
=======
                        barClassName={isCritical ? 'bg-highlight' : 'bg-status-warning-border'}
>>>>>>> Stashed changes
                        trackClassName="bg-coffee-hover"
                        heightClassName="h-2"
                        className="flex-1"
                      />
                      <span className="w-20 sm:w-24 text-right text-xs font-semibold text-canvas tabular-nums shrink-0">
                        {hasQty ? formatCompactRupiah(item.estimatedRestockCost) : 'Belum terhitung'}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {restockCandidates.length > 5 && (
            <button
              type="button"
              onClick={() => setShowAllRestock((prev) => !prev)}
<<<<<<< Updated upstream
              className={`mt-4 min-h-[44px] w-full cursor-pointer rounded-xl border border-coffee-hover px-3 py-2 text-sm font-semibold text-brand-highlight hover:bg-coffee-hover active:bg-coffee-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight ${TRANSITION}`}
=======
              className={`mt-4 min-h-[44px] w-full cursor-pointer rounded-xl border border-coffee-hover px-3 py-2 text-sm font-semibold text-canvas hover:bg-coffee-hover active:bg-coffee-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight ${TRANSITION}`}
>>>>>>> Stashed changes
            >
              {showAllRestock ? 'Ringkas ke 5 Prioritas Teratas' : `Lihat Semua (${restockCandidates.length} Bahan)`}
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => onNavigate('forecast')}
          className={`mt-6 min-h-[46px] w-full cursor-pointer rounded-xl bg-white text-ink py-2.5 px-4 text-sm sm:text-base font-bold hover:bg-surface-muted active:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight ${TRANSITION} flex items-center justify-center`}
        >
          Buka Jadwal Pesan Bahan
        </button>
      </div>

      <div className={`${CARD_CLASS} flex flex-col justify-between`}>
        <div>
          <SectionCardHeader
            as="h2"
            title="Cara Bayar Pelanggan"
            subtitle={`Dari ${recentOrdersSummary.sampleCount} transaksi selesai terbaru. Klik metode bayar untuk menyaring daftar transaksi di bawah.`}
            tooltipLabel="Penjelasan cara bayar pelanggan"
            tooltipContent="Rincian cara bayar diambil dari transaksi berstatus Selesai dalam sampel terbaru (maksimal 50 transaksi terakhir). Klik potongan grafik atau tombol metode bayar untuk menyaring daftar transaksi di bawah."
          />

          {paymentFilter !== 'all' && (
            <div className="mt-3">
              <button
                type="button"
                onClick={() => onChangePaymentFilter('all')}
                className={`min-h-[44px] cursor-pointer inline-flex items-center gap-2 rounded-xl bg-coffee px-3.5 py-2 text-sm font-semibold text-white hover:bg-coffee-hover active:bg-coffee-hover ${FOCUS_STONE} ${TRANSITION}`}
              >
                <span>Saringan aktif: {PAYMENT_METHOD_LABELS[paymentFilter]}</span>
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {recentOrdersSummary.sampleCount === 0 ? (
            <EmptyCardState message="Belum ada transaksi selesai pada sampel terbaru." />
          ) : (
            <div className="mt-6 flex flex-col items-center gap-6">
              <DonutChart
                slices={paymentSlices}
                size={196}
                strokeWidth={26}
                centerPrimary={focusedPaymentSlice ? formatPercent(focusedPaymentSlice.sharePct, 0) : `${recentOrdersSummary.sampleCount}`}
                centerSecondary={focusedPaymentSlice ? focusedPaymentSlice.label : 'Transaksi'}
                ariaLabel={`Cara bayar pelanggan: ${recentOrdersSummary.paymentMix.map((m) => `${m.label} ${formatPercent(m.countSharePct, 0)}`).join(', ')}`}
                activeId={focusedPaymentId}
                onHoverChange={setHoveredPayment}
                onSelectSlice={handleTogglePayment}
              />

              <div className="w-full space-y-2.5">
                {recentOrdersSummary.paymentMix.map((item) => {
                  const isSelected = paymentFilter === item.method;
                  return (
                    <button
                      key={item.method}
                      type="button"
                      aria-pressed={isSelected}
                      onMouseEnter={() => setHoveredPayment(item.method)}
                      onMouseLeave={() => setHoveredPayment(null)}
                      onFocus={() => setHoveredPayment(item.method)}
                      onBlur={() => setHoveredPayment(null)}
                      onClick={() => handleTogglePayment(item.method)}
                      className={`min-h-[48px] flex w-full flex-wrap cursor-pointer items-center justify-between gap-x-3 gap-y-1 rounded-xl border px-4 py-2.5 text-left text-sm sm:text-base ${TRANSITION} ${FOCUS_STONE} ${
                        isSelected
                          ? 'border-coffee bg-coffee text-white'
                          : 'border-line bg-canvas text-ink hover:bg-surface-muted active:bg-surface-hover/70'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5 font-bold">
                        <span
                          className="h-3 w-3 rounded-full shrink-0"
                          style={{ backgroundColor: isSelected ? '#D4BCA9' : PAYMENT_METHOD_COLORS[item.method] }}
                          aria-hidden="true"
                        />
                        {item.label}
                      </span>
                      <span className="tabular-nums text-right text-sm">
                        <strong>{item.count} transaksi</strong>{' '}
                        <span className={isSelected ? 'text-highlight' : 'text-ink-muted'}>
                          ({formatPercent(item.countSharePct, 0)})
                        </span>
<<<<<<< Updated upstream
                        <span className={`ml-2 font-semibold ${isSelected ? 'text-brand-highlight' : 'text-ink-secondary'}`}>
=======
                        <span className={`ml-2 font-semibold ${isSelected ? 'text-canvas' : 'text-ink-secondary'}`}>
>>>>>>> Stashed changes
                          {formatRupiah(item.amount)}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="mt-5 pt-4 border-t border-line flex flex-wrap items-center justify-between gap-2 text-sm text-ink-secondary tabular-nums">
          <span>
            Total nilai transaksi:{' '}
            <strong className="text-ink">{formatRupiah(recentOrdersSummary.sampleTotalAmount)}</strong>
          </span>
          <span>
            Rata-rata untung kotor:{' '}
            <strong className={recentOrdersSummary.sampleGrossMarginPct < 0 ? 'text-status-danger-text' : 'text-accent'}>
              {formatPercent(recentOrdersSummary.sampleGrossMarginPct)}
            </strong>
          </span>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Unified DashboardDetailsPanel                                              */
/* -------------------------------------------------------------------------- */
export default function DashboardDetailsPanel({
  analytics,
  period,
  onChangePeriod,
  isLoading,
  error,
  onRetry,
  stockSummary,
  menuSummary,
  forecastSummary,
  recentOrdersSummary,
  paymentFilter,
  onChangePaymentFilter,
  onNavigate,
}: DashboardDetailsPanelProps) {
  const activeDateRangeText =
    analytics?.dateRange.start && analytics?.dateRange.end
      ? `${formatShortDateId(analytics.dateRange.start)} s.d. ${formatShortDateId(analytics.dateRange.end)}`
      : analytics?.periodLabel
        ? analytics.periodLabel
        : error
          ? 'Belum tersedia'
          : 'Memuat rentang data';

  return (
    <div className="space-y-8">
      <section
        aria-label="Laporan Kinerja Penjualan, Jam Ramai, Cara Pesan, Menu Terlaris, dan Kebocoran Bahan"
        className="space-y-6"
      >
        <div className="rounded-2xl border border-line bg-white p-4 sm:p-6 flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg sm:text-xl font-bold text-ink tracking-tight">
                Laporan Kinerja Outlet
              </h2>
              {isLoading && analytics && (
                <span
                  role="status"
                  aria-live="polite"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-canvas px-2.5 py-0.5 text-xs font-semibold text-ink-secondary"
                >
                  <RefreshCw className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  Memperbarui...
                </span>
              )}
            </div>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-muted tabular-nums">
              <CalendarRange className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
              <span>
                Rentang data: <strong className="font-semibold text-ink">{activeDateRangeText}</strong>
              </span>
            </p>
          </div>

          <SegmentedControl
            options={analytics?.availablePeriods ?? ANALYTICS_PERIOD_OPTIONS}
            value={period}
            onChange={onChangePeriod}
            ariaLabel="Pilih periode laporan kinerja"
            variant="dark"
            containerClassName="flex flex-wrap items-center gap-1.5 self-start 2xl:self-auto"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-status-danger-border bg-status-danger-bg p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3 min-w-0">
              <AlertCircle className="h-5 w-5 text-status-danger-text shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0">
                <h3 className="text-base font-bold text-status-danger-text">Laporan kinerja belum dapat dimuat</h3>
                <p className="text-sm text-status-danger-text mt-1 leading-relaxed">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onRetry}
              className={`min-h-[44px] shrink-0 cursor-pointer inline-flex items-center justify-center gap-2 rounded-xl bg-status-danger-text px-5 py-2.5 text-sm font-semibold text-white hover:bg-status-danger-text active:bg-coffee-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coffee ${TRANSITION} self-start sm:self-auto`}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Coba Lagi</span>
            </button>
          </div>
        )}

        {isLoading && !analytics && !error && <AnalyticsLoadingSkeleton />}

        {analytics && !error && (
          <div className={`space-y-6 transition-opacity duration-200 motion-reduce:transition-none ${isLoading ? 'opacity-65 pointer-events-none' : 'opacity-100'}`}>
            <FinanceTrendCard analytics={analytics} />
            <PeakHoursAndDayPatternsCard analytics={analytics} />
            <ChannelProfitCard analytics={analytics} />
            <OwnerDigestBand analytics={analytics} onNavigate={onNavigate} />
          </div>
        )}
      </section>

      <StockHealthCard stockSummary={stockSummary} onNavigate={onNavigate} />
      <MenuProfitabilityCard menuSummary={menuSummary} onNavigate={onNavigate} />
      <RestockAndPaymentBand
        forecastSummary={forecastSummary}
        recentOrdersSummary={recentOrdersSummary}
        paymentFilter={paymentFilter}
        onChangePaymentFilter={onChangePaymentFilter}
        onNavigate={onNavigate}
      />
    </div>
  );
}
