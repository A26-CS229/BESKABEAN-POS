'use client';

import React, { useId, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarRange,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { InfoTooltip } from './ChartPrimitives';
import {
  formatCompactRupiah,
  formatDecimal,
  formatPercent,
  formatRupiah,
} from './dashboardMetrics';
import {
  ANALYTICS_PERIOD_OPTIONS,
  type AnalyticsChannelBreakdown,
  type AnalyticsPeakHourPoint,
  type AnalyticsPeriod,
  type AnalyticsTimeSeriesPoint,
  type OwnerDashboardAnalytics,
  type ShrinkageAlertLevel,
} from './ownerAnalyticsTypes';

export interface OwnerAnalyticsSectionProps {
  analytics: OwnerDashboardAnalytics | null;
  period: AnalyticsPeriod;
  onChangePeriod: (period: AnalyticsPeriod) => void;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  onNavigate: (tab: string) => void;
}

const MONTH_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

function formatDateId(isoDate: string | null): string {
  if (!isoDate) return '-';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const year = parts[0];
  const monthIdx = Number.parseInt(parts[1], 10) - 1;
  const day = Number.parseInt(parts[2], 10);
  const monthLabel = MONTH_SHORT_ID[monthIdx];
  if (!monthLabel || !Number.isFinite(day)) return isoDate;
  return `${day} ${monthLabel} ${year}`;
}

function formatSignedPercent(value: number, fractionDigits = 1): string {
  const sign = value > 0 ? '+' : '';
  return `${sign}${formatPercent(value, fractionDigits)}`;
}

function formatAxisRupiah(value: number): string {
  if (value <= 0) return 'Rp 0';
  if (value >= 1_000_000_000) {
    const num = value / 1_000_000_000;
    return `Rp ${num.toLocaleString('id-ID', {
      minimumFractionDigits: num % 1 === 0 ? 0 : 1,
      maximumFractionDigits: 1,
    })} M`;
  }
  if (value >= 1_000_000) {
    const num = value / 1_000_000;
    return `Rp ${num.toLocaleString('id-ID', {
      minimumFractionDigits: num >= 10 || num % 1 === 0 ? 0 : 1,
      maximumFractionDigits: num >= 10 ? 0 : 1,
    })} jt`;
  }
  if (value >= 1_000) {
    return `Rp ${Math.round(value / 1_000).toLocaleString('id-ID')} rb`;
  }
  return `Rp ${Math.round(value).toLocaleString('id-ID')}`;
}

function computeNiceMax(rawMax: number): number {
  if (!Number.isFinite(rawMax) || rawMax <= 0) return 1_000_000;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const normalized = rawMax / magnitude;
  let niceFactor = 10;
  if (normalized <= 1) niceFactor = 1;
  else if (normalized <= 1.2) niceFactor = 1.2;
  else if (normalized <= 1.5) niceFactor = 1.5;
  else if (normalized <= 2) niceFactor = 2;
  else if (normalized <= 2.5) niceFactor = 2.5;
  else if (normalized <= 3) niceFactor = 3;
  else if (normalized <= 4) niceFactor = 4;
  else if (normalized <= 5) niceFactor = 5;
  else if (normalized <= 6) niceFactor = 6;
  else if (normalized <= 8) niceFactor = 8;
  return niceFactor * magnitude;
}

function buildComparisonPillTone(delta: number): string {
  if (delta > 0) return 'border-emerald-200 bg-emerald-50 text-emerald-800';
  if (delta < 0) return 'border-rose-200 bg-rose-50 text-rose-800';
  return 'border-stone-200 bg-stone-100 text-stone-700';
}

interface TrafficLightMeta {
  label: string;
  thresholdHint: string;
  summaryText: string;
  badgeClass: string;
  valueClass: string;
  panelClass: string;
  activeLight: 'green' | 'amber' | 'red';
}

function getShrinkageTrafficMeta(level: ShrinkageAlertLevel): TrafficLightMeta {
  if (level === 'normal') {
    return {
      label: 'Aman',
      thresholdHint: '<= 2,5%',
      summaryText: 'Takaran resep dan stok fisik masih dalam batas wajar.',
      badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
      valueClass: 'text-emerald-700',
      panelClass: 'border-emerald-200 bg-emerald-50/60',
      activeLight: 'green',
    };
  }
  if (level === 'medium') {
    return {
      label: 'Perlu Cek Takaran',
      thresholdHint: '2,5% - 3,5%',
      summaryText: 'Periksa kalibrasi takaran bar dan pencatatan bahan terbuang.',
      badgeClass: 'border-amber-200 bg-amber-50 text-amber-900',
      valueClass: 'text-amber-800',
      panelClass: 'border-amber-200 bg-amber-50/60',
      activeLight: 'amber',
    };
  }
  return {
    label: 'Prioritas Tinggi',
    thresholdHint: '> 3,5%',
    summaryText: 'Segera audit stok fisik dan sumber kebocoran pada bahan utama.',
    badgeClass: 'border-rose-200 bg-rose-50 text-rose-800',
    valueClass: 'text-rose-700',
    panelClass: 'border-rose-200 bg-rose-50/60',
    activeLight: 'red',
  };
}

function formatChannelDeductionNote(channel: AnalyticsChannelBreakdown): string {
  const parts: string[] = [];
  if (channel.platformCommission > 0) {
    parts.push(`Komisi 20%: ${formatCompactRupiah(channel.platformCommission)}`);
  }
  if (channel.packagingExtraCost > 0) {
    parts.push(`Kemasan: ${formatCompactRupiah(channel.packagingExtraCost)}`);
  }
  if (channel.discountTotal > 0) {
    parts.push(`Diskon: ${formatCompactRupiah(channel.discountTotal)}`);
  }
  if (parts.length === 0) return 'Tanpa potongan komisi atau kemasan';
  return parts.join(' · ');
}

function LoadingSkeleton() {
  return (
    <div
      className="space-y-6"
      aria-busy="true"
      aria-label="Memuat laporan kinerja outlet"
    >
      <div className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-7 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-2">
            <div className="h-6 w-56 rounded-lg bg-stone-200 animate-pulse motion-reduce:animate-none" />
            <div className="h-4 w-72 rounded-lg bg-stone-100 animate-pulse motion-reduce:animate-none" />
          </div>
          <div className="h-7 w-40 rounded-lg bg-stone-100 animate-pulse motion-reduce:animate-none" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-stone-100">
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-2">
              <div className="h-4 w-28 rounded bg-stone-100 animate-pulse motion-reduce:animate-none" />
              <div className="h-8 w-44 rounded-lg bg-stone-200 animate-pulse motion-reduce:animate-none" />
              <div className="h-3.5 w-36 rounded bg-stone-100 animate-pulse motion-reduce:animate-none" />
            </div>
          ))}
        </div>
        <div className="h-56 w-full rounded-xl bg-stone-100 animate-pulse motion-reduce:animate-none" />
        <div className="h-12 w-full rounded-xl bg-stone-100 animate-pulse motion-reduce:animate-none" />
      </div>

      <div className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-7">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-3">
            <div className="h-6 w-52 rounded-lg bg-stone-200 animate-pulse motion-reduce:animate-none" />
            <div className="h-48 w-full rounded-xl bg-stone-100 animate-pulse motion-reduce:animate-none" />
          </div>
          <div className="lg:col-span-5 space-y-4">
            <div className="h-24 w-full rounded-xl bg-stone-100 animate-pulse motion-reduce:animate-none" />
            <div className="h-24 w-full rounded-xl bg-stone-100 animate-pulse motion-reduce:animate-none" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="h-72 rounded-2xl border border-stone-200 bg-white p-6 animate-pulse motion-reduce:animate-none" />
        <div className="h-72 rounded-2xl border border-stone-200 bg-white p-6 animate-pulse motion-reduce:animate-none" />
      </div>
    </div>
  );
}

export default function OwnerAnalyticsSection({
  analytics,
  period,
  onChangePeriod,
  isLoading,
  error,
  onRetry,
  onNavigate,
}: OwnerAnalyticsSectionProps) {
  const chartUid = useId().replace(/:/g, '');
  const [selectedSeriesKey, setSelectedSeriesKey] = useState<string | null>(null);
  const [hoveredSeriesKey, setHoveredSeriesKey] = useState<string | null>(null);
  const [selectedHour, setSelectedHour] = useState<number | null>(null);
  const [hoveredHour, setHoveredHour] = useState<number | null>(null);

  const timeSeries = useMemo(
    () => analytics?.timeSeries ?? [],
    [analytics]
  );
  const peakHours = useMemo(
    () => analytics?.peakHours ?? [],
    [analytics]
  );

  // Default inspected time-series point: latest bucket with sales, else last bucket
  const defaultSeriesPoint: AnalyticsTimeSeriesPoint | null = useMemo(() => {
    if (timeSeries.length === 0) return null;
    for (let i = timeSeries.length - 1; i >= 0; i--) {
      if (timeSeries[i].ordersCount > 0 || timeSeries[i].netRevenue > 0) {
        return timeSeries[i];
      }
    }
    return timeSeries[timeSeries.length - 1];
  }, [timeSeries]);

  const activeSeriesKey = hoveredSeriesKey ?? selectedSeriesKey;
  const activeSeriesPoint: AnalyticsTimeSeriesPoint | null =
    timeSeries.find((pt) => pt.key === activeSeriesKey) ?? defaultSeriesPoint;

  // Default inspected peak hour: busiest hour in operational window
  const defaultPeakHour: AnalyticsPeakHourPoint | null = useMemo(() => {
    if (peakHours.length === 0) return null;
    let best = peakHours[0];
    for (const pt of peakHours) {
      if (pt.ordersCount > best.ordersCount) {
        best = pt;
      }
    }
    return best;
  }, [peakHours]);

  const activeHourKey = hoveredHour ?? selectedHour;
  const activePeakHour: AnalyticsPeakHourPoint | null =
    peakHours.find((pt) => pt.hour === activeHourKey) ?? defaultPeakHour;

  // Finance SVG chart geometry
  const financeChart = useMemo(() => {
    const width = 820;
    const height = 276;
    const padLeft = 76;
    const padRight = 32;
    const padTop = 20;
    const padBottom = 40;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const maxRaw = Math.max(
      0,
      ...timeSeries.map((pt) => Math.max(pt.netRevenue, pt.netProfit))
    );
    const yMax = computeNiceMax(maxRaw * 1.08);
    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
      value: yMax * ratio,
      y: padTop + plotH - ratio * plotH,
    }));

    const count = timeSeries.length;
    const points = timeSeries.map((pt, idx) => {
      const x =
        count <= 1
          ? padLeft + plotW / 2
          : padLeft + (idx / (count - 1)) * plotW;
      const revY = padTop + plotH - (Math.max(0, pt.netRevenue) / yMax) * plotH;
      const profitY =
        padTop + plotH - (Math.max(0, pt.netProfit) / yMax) * plotH;
      return { pt, idx, x, revY, profitY };
    });

    const revLinePath = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.revY.toFixed(1)}`)
      .join(' ');
    const profitLinePath = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.profitY.toFixed(1)}`)
      .join(' ');

    const baselineY = padTop + plotH;
    const revAreaPath =
      points.length > 1
        ? `${revLinePath} L ${points[points.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${points[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`
        : '';
    const profitAreaPath =
      points.length > 1
        ? `${profitLinePath} L ${points[points.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${points[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`
        : '';

    const labelStep = count > 20 ? 5 : count > 13 ? 2 : 1;

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      plotW,
      plotH,
      baselineY,
      yTicks,
      points,
      revLinePath,
      profitLinePath,
      revAreaPath,
      profitAreaPath,
      labelStep,
    };
  }, [timeSeries]);

  // Peak hours SVG bar chart geometry
  const peakChart = useMemo(() => {
    const width = 600;
    const height = 228;
    const padLeft = 14;
    const padRight = 14;
    const padTop = 28;
    const padBottom = 34;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;
    const maxOrders = Math.max(1, ...peakHours.map((h) => h.ordersCount));
    const peakThreshold = maxOrders * 0.8;

    const count = Math.max(1, peakHours.length);
    const slotW = plotW / count;
    const barW = Math.min(28, Math.max(14, slotW * 0.62));

    const bars = peakHours.map((item, idx) => {
      const centerX = padLeft + slotW * idx + slotW / 2;
      const barH =
        item.ordersCount > 0
          ? Math.max(6, (item.ordersCount / maxOrders) * plotH)
          : 2;
      const x = centerX - barW / 2;
      const y = padTop + plotH - barH;
      const isPeak = item.ordersCount > 0 && item.ordersCount >= peakThreshold;
      return { item, idx, centerX, x, y, barW, barH, slotW, isPeak };
    });

    return {
      width,
      height,
      padTop,
      plotH,
      baselineY: padTop + plotH,
      bars,
    };
  }, [peakHours]);

  const activeDateRangeText = analytics?.dateRange.start && analytics?.dateRange.end
    ? `${formatDateId(analytics.dateRange.start)} s.d. ${formatDateId(analytics.dateRange.end)}`
    : analytics?.periodLabel ?? 'Memuat rentang data';

  const weekendDays = useMemo(() => {
    const days = analytics?.dayPatterns.byDayOfWeek ?? [];
    return days.filter((d) => d.isWeekend).map((d) => d.label);
  }, [analytics]);

  const weekendRangeLabel =
    weekendDays.length >= 2
      ? `${weekendDays[0]} - ${weekendDays[weekendDays.length - 1]}`
      : 'Akhir Pekan';

  const maxDowOrders = useMemo(() => {
    const days = analytics?.dayPatterns.byDayOfWeek ?? [];
    return Math.max(1, ...days.map((d) => d.avgDailyOrders));
  }, [analytics]);

  const dineInChannel = analytics?.channels.find((c) => c.channel === 'Dine-in');
  const onlineChannel = analytics?.channels.find((c) => c.channel === 'Online Delivery');
  const marginGapPoints =
    dineInChannel &&
    onlineChannel &&
    dineInChannel.ordersCount > 0 &&
    onlineChannel.ordersCount > 0
      ? dineInChannel.netMarginPct - onlineChannel.netMarginPct
      : null;

  const topMenus = analytics?.topSellingMenus.items ?? [];
  const maxTopMenuQty = Math.max(1, ...topMenus.map((m) => m.qtySold));

  const shrinkage = analytics?.shrinkage ?? null;
  const hasShrinkageLogs = Boolean(
    shrinkage &&
      (shrinkage.logCoverageStart !== null ||
        shrinkage.totalDeductCost > 0 ||
        shrinkage.totalShrinkageCost > 0)
  );
  const shrinkageTraffic = shrinkage
    ? getShrinkageTrafficMeta(shrinkage.alertLevel)
    : null;
  const topShrinkageIngredients = shrinkage?.topIngredients.slice(0, 3) ?? [];
  const maxShrinkageIngredientCost = Math.max(
    1,
    ...topShrinkageIngredients.map((i) => i.totalShrinkageCost)
  );
  const wasteShareOfShrinkage =
    shrinkage && shrinkage.totalShrinkageCost > 0
      ? (shrinkage.totalWasteCost / shrinkage.totalShrinkageCost) * 100
      : 0;
  const opnameShareOfShrinkage =
    shrinkage && shrinkage.totalShrinkageCost > 0
      ? (shrinkage.totalOpnameDeficitCost / shrinkage.totalShrinkageCost) * 100
      : 0;

  return (
    <section
      aria-label="Laporan Kinerja Penjualan, Jam Ramai, Cara Pesan, Menu Terlaris, dan Kebocoran Bahan"
      className="space-y-6"
    >
      {/* 1. Period Filter Bar */}
      <div className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-lg sm:text-xl font-bold text-stone-900 tracking-tight">
              Laporan Kinerja Outlet
            </h2>
            {isLoading && analytics && (
              <span
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-0.5 text-xs font-semibold text-stone-700"
              >
                <RefreshCw
                  className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
                Memperbarui...
              </span>
            )}
          </div>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-stone-600 tabular-nums">
            <CalendarRange className="h-4 w-4 text-stone-500 shrink-0" aria-hidden="true" />
            <span>
              Rentang data:{' '}
              <strong className="font-semibold text-stone-800">{activeDateRangeText}</strong>
            </span>
          </p>
        </div>

        <div
          className="flex flex-wrap items-center gap-1.5 rounded-xl bg-stone-100 p-1 border border-stone-200"
          role="group"
          aria-label="Pilih periode laporan kinerja"
        >
          {ANALYTICS_PERIOD_OPTIONS.map((opt) => {
            const isActive = period === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={isActive}
                onClick={() => onChangePeriod(opt.value)}
                className={`min-h-[44px] cursor-pointer rounded-lg px-3.5 py-2 text-sm font-semibold transition motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 ${
                  isActive
                    ? 'bg-stone-900 text-white shadow-xs'
                    : 'text-stone-700 hover:bg-white hover:text-stone-900 active:bg-stone-200/70'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Error State (R-27) */}
      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3 min-w-0">
            <AlertCircle className="h-5 w-5 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <h3 className="text-base font-bold text-rose-950">
                Laporan kinerja belum dapat dimuat
              </h3>
              <p className="text-sm text-rose-800 mt-1 leading-relaxed">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRetry}
            className="min-h-[44px] shrink-0 cursor-pointer inline-flex items-center justify-center gap-2 rounded-xl bg-rose-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-rose-800 active:bg-rose-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-900 transition motion-reduce:transition-none self-start sm:self-auto"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Coba Lagi</span>
          </button>
        </div>
      )}

      {/* Initial Loading State (R-27) */}
      {isLoading && !analytics && !error && <LoadingSkeleton />}

      {/* Main Analytics Content */}
      {analytics && !error && (
        <div
          className={`space-y-6 transition-opacity duration-200 motion-reduce:transition-none ${
            isLoading ? 'opacity-65 pointer-events-none' : 'opacity-100'
          }`}
        >
          {/* 2. Tren Penjualan & Untung Bersih */}
          <article
            aria-label="Grafik Tren Penjualan dan Untung Bersih"
            className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-7"
          >
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
              <div className="flex items-start gap-1.5 min-w-0">
                <div className="min-w-0">
                  <h3 className="text-lg sm:text-xl font-bold text-stone-900 tracking-tight">
                    Tren Penjualan &amp; Untung Bersih
                  </h3>
                  <p className="text-sm sm:text-base text-stone-600 mt-1 leading-relaxed">
                    Perkembangan uang masuk dan sisa untung setelah modal bahan, komisi aplikasi, dan kemasan.
                  </p>
                </div>
                <InfoTooltip
                  label="Penjelasan cara hitung untung bersih"
                  content="Untung Bersih dihitung dari Total Penjualan (pesanan selesai setelah diskon) dikurangi modal bahan sesuai takaran resep, komisi Online Delivery 20% dari penjualan kotor, dan biaya kemasan tambahan (Rp 1.000 untuk Takeaway, Rp 1.500 untuk Online Delivery). Angka ini belum memotong biaya tetap seperti sewa, listrik, gaji, serta kebocoran bahan."
                />
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm font-semibold text-stone-700 shrink-0">
                <span className="inline-flex items-center gap-2">
                  <span className="h-1 w-5 rounded-full bg-stone-900 shrink-0" aria-hidden="true" />
                  Total Penjualan
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="h-1 w-5 rounded-full bg-emerald-700 shrink-0" aria-hidden="true" />
                  Untung Bersih
                </span>
              </div>
            </div>

            {/* Period KPI Summary Row (hairline divided, no nested boxes) */}
            <div className="mt-5 grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-stone-200 py-4 border-y border-stone-200 tabular-nums">
              <div className="pb-4 md:pb-0 md:pr-6 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-stone-700">Total Penjualan</p>
                  {analytics.previousComparison &&
                    analytics.previousComparison.netRevenueDeltaPct !== null && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-bold ${buildComparisonPillTone(
                          analytics.previousComparison.netRevenueDeltaPct
                        )}`}
                      >
                        {analytics.previousComparison.netRevenueDeltaPct >= 0 ? (
                          <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {formatSignedPercent(analytics.previousComparison.netRevenueDeltaPct)} vs{' '}
                        {analytics.previousComparison.label}
                      </span>
                    )}
                </div>
                <p className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-stone-900">
                  {formatRupiah(analytics.summary.netRevenue)}
                </p>
                <p className="mt-1 text-xs sm:text-sm text-stone-600">
                  {analytics.summary.completedOrders.toLocaleString('id-ID')} pesanan selesai &middot; rata-rata{' '}
                  {formatRupiah(analytics.summary.avgOrderValue)}
                </p>
              </div>

              <div className="py-4 md:py-0 md:px-6 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-stone-700">Untung Bersih</p>
                  {analytics.previousComparison &&
                    analytics.previousComparison.netProfitDeltaPct !== null && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-bold ${buildComparisonPillTone(
                          analytics.previousComparison.netProfitDeltaPct
                        )}`}
                      >
                        {analytics.previousComparison.netProfitDeltaPct >= 0 ? (
                          <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {formatSignedPercent(analytics.previousComparison.netProfitDeltaPct)} vs{' '}
                        {analytics.previousComparison.label}
                      </span>
                    )}
                </div>
                <p className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-emerald-700">
                  {formatRupiah(analytics.summary.netProfit)}
                </p>
                <p className="mt-1 text-xs sm:text-sm text-stone-600">
                  <strong className="font-semibold text-emerald-800">
                    {formatPercent(analytics.summary.netMarginPct)}
                  </strong>{' '}
                  untung bersih setelah komisi &amp; kemasan
                </p>
              </div>

              <div className="pt-4 md:pt-0 md:pl-6 min-w-0">
                <p className="text-sm font-semibold text-stone-700">Potongan Komisi &amp; Kemasan</p>
                <p className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-amber-800">
                  {formatCompactRupiah(
                    analytics.summary.platformCommission + analytics.summary.packagingExtraCost
                  )}
                </p>
                <p className="mt-1 text-xs sm:text-sm text-stone-600">
                  Komisi {formatCompactRupiah(analytics.summary.platformCommission)} &middot; Kemasan{' '}
                  {formatCompactRupiah(analytics.summary.packagingExtraCost)}
                </p>
              </div>
            </div>

            {/* Dual-Series SVG Chart */}
            {timeSeries.length === 0 ? (
              <div className="mt-6 rounded-xl border border-dashed border-stone-300 px-4 py-12 text-center">
                <p className="text-base font-semibold text-stone-800">
                  Belum ada catatan penjualan pada periode {analytics.periodLabel}.
                </p>
              </div>
            ) : (
              <>
                <div className="mt-5 w-full overflow-hidden">
                  <svg
                    viewBox={`0 0 ${financeChart.width} ${financeChart.height}`}
                    role="group"
                    aria-label={`Grafik garis Total Penjualan dan Untung Bersih periode ${analytics.periodLabel}`}
                    className="w-full h-auto block select-none"
                    onMouseLeave={() => setHoveredSeriesKey(null)}
                  >
                    <defs>
                      <linearGradient id={`rev-fill-${chartUid}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#1c1917" stopOpacity="0.11" />
                        <stop offset="100%" stopColor="#1c1917" stopOpacity="0.01" />
                      </linearGradient>
                      <linearGradient id={`profit-fill-${chartUid}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#047857" stopOpacity="0.16" />
                        <stop offset="100%" stopColor="#047857" stopOpacity="0.01" />
                      </linearGradient>
                    </defs>

                    {/* Horizontal gridlines + Y-axis labels */}
                    {financeChart.yTicks.map((tick, idx) => (
                      <g key={idx}>
                        <line
                          x1={financeChart.padLeft}
                          y1={tick.y}
                          x2={financeChart.width - financeChart.padRight}
                          y2={tick.y}
                          stroke={idx === 0 ? '#d6d3d1' : '#e7e5e4'}
                          strokeWidth={idx === 0 ? 1.25 : 1}
                          strokeDasharray={idx === 0 ? undefined : '4 4'}
                        />
                        <text
                          x={financeChart.padLeft - 10}
                          y={tick.y + 4}
                          textAnchor="end"
                          fill="#57534e"
                          fontSize="12"
                          fontWeight="600"
                          style={{ fontVariantNumeric: 'tabular-nums' }}
                        >
                          {formatAxisRupiah(tick.value)}
                        </text>
                      </g>
                    ))}

                    {/* Area fills */}
                    {financeChart.revAreaPath && (
                      <path d={financeChart.revAreaPath} fill={`url(#rev-fill-${chartUid})`} />
                    )}
                    {financeChart.profitAreaPath && (
                      <path
                        d={financeChart.profitAreaPath}
                        fill={`url(#profit-fill-${chartUid})`}
                      />
                    )}

                    {/* Series lines */}
                    {financeChart.points.length > 1 && (
                      <>
                        <path
                          d={financeChart.revLinePath}
                          fill="none"
                          stroke="#1c1917"
                          strokeWidth="2.75"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <path
                          d={financeChart.profitLinePath}
                          fill="none"
                          stroke="#047857"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </>
                    )}

                    {/* Active point guide line */}
                    {financeChart.points.map((p) => {
                      const isActive = activeSeriesPoint?.key === p.pt.key;
                      const showLabel =
                        p.idx % financeChart.labelStep === 0 ||
                        p.idx === financeChart.points.length - 1;
                      const hitWidth =
                        financeChart.points.length <= 1
                          ? financeChart.plotW
                          : financeChart.plotW / Math.max(1, financeChart.points.length - 1);

                      return (
                        <g key={p.pt.key}>
                          {isActive && (
                            <line
                              x1={p.x}
                              y1={financeChart.padTop}
                              x2={p.x}
                              y2={financeChart.baselineY}
                              stroke="#78716c"
                              strokeWidth="1.25"
                              strokeDasharray="3 3"
                            />
                          )}

                          {/* Data point markers */}
                          {(isActive || financeChart.points.length <= 14) && (
                            <>
                              <circle
                                cx={p.x}
                                cy={p.revY}
                                r={isActive ? 5.5 : 3.5}
                                fill={isActive ? '#1c1917' : '#ffffff'}
                                stroke="#1c1917"
                                strokeWidth={isActive ? 2.5 : 2}
                              />
                              <circle
                                cx={p.x}
                                cy={p.profitY}
                                r={isActive ? 5.5 : 3.5}
                                fill={isActive ? '#047857' : '#ffffff'}
                                stroke="#047857"
                                strokeWidth={isActive ? 2.5 : 2}
                              />
                            </>
                          )}

                          {/* X-axis tick label */}
                          {showLabel && (
                            <text
                              x={p.x}
                              y={financeChart.height - 12}
                              textAnchor="middle"
                              fill={isActive ? '#1c1917' : '#57534e'}
                              fontSize="12"
                              fontWeight={isActive ? '700' : '500'}
                            >
                              {p.pt.label}
                            </text>
                          )}

                          {/* Keyboard + pointer hit column */}
                          <rect
                            x={Math.max(financeChart.padLeft, p.x - hitWidth / 2)}
                            y={financeChart.padTop}
                            width={Math.max(18, hitWidth)}
                            height={financeChart.plotH + 22}
                            rx="6"
                            fill="transparent"
                            tabIndex={0}
                            role="button"
                            aria-pressed={selectedSeriesKey === p.pt.key}
                            aria-label={`${p.pt.fullLabel}: Penjualan ${formatRupiah(p.pt.netRevenue)}, Untung Bersih ${formatRupiah(p.pt.netProfit)}, ${p.pt.ordersCount} pesanan`}
                            className="cursor-pointer focus:outline-none focus-visible:stroke-stone-900 focus-visible:stroke-2"
                            onMouseEnter={() => setHoveredSeriesKey(p.pt.key)}
                            onFocus={() => setHoveredSeriesKey(p.pt.key)}
                            onBlur={() => setHoveredSeriesKey(null)}
                            onClick={() => setSelectedSeriesKey(p.pt.key)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelectedSeriesKey(p.pt.key);
                              }
                            }}
                          />
                        </g>
                      );
                    })}
                  </svg>
                </div>

                {/* Spacious 1-Line Inspector */}
                {activeSeriesPoint && (
                  <div
                    aria-live="polite"
                    className="mt-4 rounded-xl bg-stone-50 border border-stone-200 px-4 py-3.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm tabular-nums"
                  >
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                      <span className="font-bold text-stone-900">
                        {activeSeriesPoint.fullLabel}
                      </span>
                      <span className="text-stone-700">
                        Penjualan:{' '}
                        <strong className="font-bold text-stone-900">
                          {formatRupiah(activeSeriesPoint.netRevenue)}
                        </strong>
                      </span>
                      <span className="text-stone-700">
                        Untung Kotor:{' '}
                        <strong className="font-bold text-stone-800">
                          {formatRupiah(activeSeriesPoint.grossProfit)}
                        </strong>
                      </span>
                      <span className="text-stone-700">
                        Untung Bersih:{' '}
                        <strong className="font-bold text-emerald-700">
                          {formatRupiah(activeSeriesPoint.netProfit)}
                        </strong>
                      </span>
                      <span className="text-stone-700">
                        Jumlah Pesanan:{' '}
                        <strong className="font-bold text-stone-900">
                          {activeSeriesPoint.ordersCount.toLocaleString('id-ID')}
                        </strong>
                      </span>
                    </div>
                    <span className="text-xs text-stone-600">
                      {analytics.granularity === 'day'
                        ? 'Arahkan atau klik titik grafik untuk lihat tanggal lain'
                        : 'Arahkan atau klik titik grafik untuk lihat bulan lain'}
                    </span>
                  </div>
                )}
              </>
            )}
          </article>

          {/* 3. Jam Ramai & Pola Hari */}
          <article
            aria-label="Jam Ramai dan Pola Hari Penjualan"
            className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-7"
          >
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.45fr)_minmax(290px,1fr)] gap-7 items-start">
              {/* Left: Peak Hours SVG Bar Chart */}
              <div className="min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-lg sm:text-xl font-bold text-stone-900 tracking-tight">
                      Jam Ramai &amp; Pola Hari
                    </h3>
                    <p className="text-sm sm:text-base text-stone-700 mt-1 leading-relaxed">
                      Jam paling ramai sekitar{' '}
                      <strong className="font-bold text-amber-800">
                        {analytics.dayPatterns.peakHourRangeLabel}
                      </strong>
                    </p>
                  </div>
                  <InfoTooltip
                    label="Penjelasan grafik jam ramai dan pola hari"
                    content="Grafik batang menampilkan jumlah pesanan per jam operasional (08.00 sampai 21.00 WIB). Warna amber menandai jam tersibuk (>= 80% dari puncak). Pola akhir pekan membandingkan hari ramai (Jumat - Minggu) terhadap hari kerja (Senin - Kamis), sedangkan periode gajian membandingkan tanggal 25 sampai 5 terhadap hari biasa."
                  />
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-4 text-xs font-semibold text-stone-700">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-amber-700 shrink-0" aria-hidden="true" />
                    Jam Puncak
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 rounded-sm border border-stone-500 bg-stone-400 shrink-0"
                      aria-hidden="true"
                    />
                    Jam Normal
                  </span>
                </div>

                <div className="mt-3 w-full overflow-hidden">
                  <svg
                    viewBox={`0 0 ${peakChart.width} ${peakChart.height}`}
                    role="group"
                    aria-label="Grafik batang jumlah pesanan per jam 08 sampai 21 WIB"
                    className="w-full h-auto block select-none"
                    onMouseLeave={() => setHoveredHour(null)}
                  >
                    <line
                      x1={10}
                      y1={peakChart.baselineY}
                      x2={peakChart.width - 10}
                      y2={peakChart.baselineY}
                      stroke="#d6d3d1"
                      strokeWidth="1.25"
                    />

                    {peakChart.bars.map((b) => {
                      const isActive = activePeakHour?.hour === b.item.hour;
                      const fillColor = b.isPeak
                        ? isActive
                          ? '#92400e'
                          : '#b45309'
                        : isActive
                          ? '#57534e'
                          : '#a8a29e';
                      const strokeColor = b.isPeak
                        ? '#92400e'
                        : isActive
                          ? '#1c1917'
                          : '#78716c';
                      const shortHourLabel = String(b.item.hour).padStart(2, '0');

                      return (
                        <g key={b.item.hour}>
                          {/* Direct value label above peak or active bar */}
                          {(isActive || b.isPeak) && b.item.ordersCount > 0 && (
                            <text
                              x={b.centerX}
                              y={Math.max(14, b.y - 7)}
                              textAnchor="middle"
                              fill={isActive ? '#1c1917' : '#92400e'}
                              fontSize="11"
                              fontWeight="700"
                              style={{ fontVariantNumeric: 'tabular-nums' }}
                            >
                              {b.item.ordersCount.toLocaleString('id-ID')}
                            </text>
                          )}

                          <rect
                            x={b.x}
                            y={b.y}
                            width={b.barW}
                            height={b.barH}
                            rx="5"
                            fill={fillColor}
                            stroke={strokeColor}
                            strokeWidth={isActive ? 1.75 : 0.75}
                            className="transition-colors duration-150 motion-reduce:transition-none"
                          />

                          <text
                            x={b.centerX}
                            y={peakChart.height - 10}
                            textAnchor="middle"
                            fill={isActive ? '#1c1917' : '#57534e'}
                            fontSize="12"
                            fontWeight={isActive || b.isPeak ? '700' : '500'}
                            style={{ fontVariantNumeric: 'tabular-nums' }}
                          >
                            {shortHourLabel}
                          </text>

                          {/* Full-slot accessible hit target */}
                          <rect
                            x={b.centerX - b.slotW / 2}
                            y={8}
                            width={b.slotW}
                            height={peakChart.height - 12}
                            rx="6"
                            fill="transparent"
                            tabIndex={0}
                            role="button"
                            aria-pressed={selectedHour === b.item.hour}
                            aria-label={`Pukul ${shortHourLabel}:00 WIB, ${b.item.ordersCount.toLocaleString('id-ID')} pesanan, rata-rata ${formatDecimal(b.item.avgOrdersPerActiveDay, 1)} pesanan per hari, omzet ${formatRupiah(b.item.netRevenue)}`}
                            className="cursor-pointer focus:outline-none focus-visible:stroke-stone-900 focus-visible:stroke-2"
                            onMouseEnter={() => setHoveredHour(b.item.hour)}
                            onFocus={() => setHoveredHour(b.item.hour)}
                            onBlur={() => setHoveredHour(null)}
                            onClick={() => setSelectedHour(b.item.hour)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelectedHour(b.item.hour);
                              }
                            }}
                          />
                        </g>
                      );
                    })}
                  </svg>
                </div>

                {/* Selected Hour Compact Inspector */}
                {activePeakHour && (
                  <div
                    aria-live="polite"
                    className="mt-3 rounded-xl bg-stone-50 border border-stone-200 px-4 py-3 text-sm text-stone-700 flex flex-wrap items-center justify-between gap-2 tabular-nums"
                  >
                    <span>
                      Pukul{' '}
                      <strong className="font-bold text-stone-900">
                        {String(activePeakHour.hour).padStart(2, '0')}:00 -{' '}
                        {String(activePeakHour.hour + 1).padStart(2, '0')}:00 WIB
                      </strong>
                      :{' '}
                      <strong className="font-bold text-stone-900">
                        {activePeakHour.ordersCount.toLocaleString('id-ID')} pesanan
                      </strong>{' '}
                      (rata-rata {formatDecimal(activePeakHour.avgOrdersPerActiveDay, 1)}/hari)
                    </span>
                    <span className="font-semibold text-stone-900">
                      Omzet {formatCompactRupiah(activePeakHour.netRevenue)}
                    </span>
                  </div>
                )}
              </div>

              {/* Right: 2 Clean Hairline-Separated Insight Callouts (NO nested boxes) */}
              <div className="min-w-0 lg:border-l lg:border-stone-200 lg:pl-7 divide-y divide-stone-200">
                {/* Callout 1: Weekend vs Weekday + Sen..Min Mini Bars */}
                <div className="pb-6">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h4 className="text-sm font-bold text-stone-900">
                      Akhir Pekan vs Hari Kerja
                    </h4>
                    <span className="text-xs font-semibold text-stone-600">
                      Ramai: {weekendRangeLabel}
                    </span>
                  </div>

                  <p className="mt-2 text-2xl font-bold tracking-tight text-amber-800 tabular-nums">
                    {analytics.dayPatterns.weekendLiftPct >= 0
                      ? `${formatSignedPercent(analytics.dayPatterns.weekendLiftPct)} lebih ramai di akhir pekan`
                      : `${formatSignedPercent(analytics.dayPatterns.weekendLiftPct)} dibanding hari kerja`}
                  </p>
                  <p className="mt-1 text-sm text-stone-600 tabular-nums">
                    Rata-rata{' '}
                    <strong className="font-semibold text-stone-900">
                      {formatDecimal(analytics.dayPatterns.weekendAvgOrders, 1)} pesanan/hari
                    </strong>{' '}
                    vs {formatDecimal(analytics.dayPatterns.weekdayAvgOrders, 1)} di hari kerja.
                  </p>

                  {/* Compact Sen..Min Mini Bars */}
                  <div
                    className="mt-4 grid grid-cols-7 gap-2 items-end pt-2"
                    aria-label="Rata-rata pesanan harian dari Senin sampai Minggu"
                  >
                    {analytics.dayPatterns.byDayOfWeek.map((day) => {
                      const heightPct =
                        day.avgDailyOrders > 0
                          ? Math.max(12, Math.round((day.avgDailyOrders / maxDowOrders) * 100))
                          : 4;
                      return (
                        <div
                          key={day.dow}
                          className="flex flex-col items-center gap-1.5 tabular-nums"
                          title={`${day.label}: rata-rata ${formatDecimal(day.avgDailyOrders, 1)} pesanan/hari (${formatCompactRupiah(day.avgDailyRevenue)}/hari)`}
                        >
                          <span className="text-xs font-semibold text-stone-700">
                            {formatDecimal(day.avgDailyOrders, 0)}
                          </span>
                          <div className="w-full h-14 flex items-end justify-center">
                            <div
                              className={`w-full max-w-[28px] rounded-t-md ${
                                day.isWeekend
                                  ? 'bg-amber-700'
                                  : 'bg-stone-400 border border-stone-500/60'
                              }`}
                              style={{ height: `${heightPct}%` }}
                            />
                          </div>
                          <span
                            className={`text-xs font-semibold ${
                              day.isWeekend ? 'text-amber-800' : 'text-stone-600'
                            }`}
                          >
                            {day.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Callout 2: Payday (Tgl 25 - 5) */}
                <div className="pt-6">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h4 className="text-sm font-bold text-stone-900">
                      Periode Tanggal Gajian (Tgl 25 - 5)
                    </h4>
                  </div>

                  <p
                    className={`mt-2 text-2xl font-bold tracking-tight tabular-nums ${
                      analytics.dayPatterns.paydayLiftPct >= 0
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                    }`}
                  >
                    {formatSignedPercent(analytics.dayPatterns.paydayLiftPct)} dibanding hari biasa
                  </p>
                  <p className="mt-1 text-sm text-stone-600 tabular-nums">
                    Rata-rata{' '}
                    <strong className="font-semibold text-stone-900">
                      {formatDecimal(analytics.dayPatterns.paydayAvgOrders, 1)} pesanan/hari
                    </strong>{' '}
                    saat gajian vs {formatDecimal(analytics.dayPatterns.normalDayAvgOrders, 1)} di
                    hari biasa.
                  </p>

                  {/* Micro 2-bar Payday vs Normal comparison */}
                  {(() => {
                    const maxPaydayBar = Math.max(
                      1,
                      analytics.dayPatterns.paydayAvgOrders,
                      analytics.dayPatterns.normalDayAvgOrders
                    );
                    const paydayPct = Math.max(
                      8,
                      (analytics.dayPatterns.paydayAvgOrders / maxPaydayBar) * 100
                    );
                    const normalPct = Math.max(
                      8,
                      (analytics.dayPatterns.normalDayAvgOrders / maxPaydayBar) * 100
                    );
                    return (
                      <div className="mt-4 space-y-2.5 text-xs sm:text-sm tabular-nums">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-stone-800">Tgl Gajian (25 - 5)</span>
                            <span className="font-bold text-emerald-700">
                              {formatDecimal(analytics.dayPatterns.paydayAvgOrders, 1)} / hari
                            </span>
                          </div>
                          <div className="h-2.5 w-full rounded-full bg-stone-100 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-emerald-700"
                              style={{ width: `${paydayPct}%` }}
                            />
                          </div>
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-stone-700">Hari Biasa (6 - 24)</span>
                            <span className="font-semibold text-stone-700">
                              {formatDecimal(analytics.dayPatterns.normalDayAvgOrders, 1)} / hari
                            </span>
                          </div>
                          <div className="h-2.5 w-full rounded-full bg-stone-100 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-stone-500"
                              style={{ width: `${normalPct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            </div>
          </article>

          {/* 4. Penjualan & Untung per Cara Pesan */}
          <article
            aria-label="Penjualan dan Untung Bersih per Cara Pesan"
            className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-7"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-stone-200">
              <div className="min-w-0">
                <h3 className="text-lg sm:text-xl font-bold text-stone-900 tracking-tight">
                  Penjualan &amp; Untung per Cara Pesan
                </h3>
                <p className="text-sm sm:text-base text-stone-600 mt-1 leading-relaxed">
                  Perbandingan omzet, total potongan, dan sisa untung bersih untuk Dine-in, Takeaway, dan Online Delivery.
                </p>
              </div>
              <InfoTooltip
                label="Penjelasan potongan dan untung per cara pesan"
                content="Potongan mencakup komisi aplikasi Online Delivery (20% dari penjualan kotor), biaya kemasan tambahan (Rp 1.000/pesanan Takeaway dan Rp 1.500/pesanan Online Delivery), serta diskon transaksi. Sisa Untung Bersih (%) dihitung terhadap omzet bersih masing-masing cara pesan."
              />
            </div>

            <div className="divide-y divide-stone-200">
              {analytics.channels.map((ch) => {
                const totalDeductions =
                  ch.platformCommission + ch.packagingExtraCost + ch.discountTotal;
                const grossBase = Math.max(1, ch.grossRevenue);
                const netProfitBarPct = Math.max(
                  0,
                  Math.min(100, (Math.max(0, ch.netProfit) / grossBase) * 100)
                );
                const hppBarPct = Math.max(
                  0,
                  Math.min(100 - netProfitBarPct, (Math.max(0, ch.hppTeoritis) / grossBase) * 100)
                );
                const deductionBarPct = Math.max(
                  0,
                  Math.min(100 - netProfitBarPct - hppBarPct, (totalDeductions / grossBase) * 100)
                );

                const isOnline = ch.channel === 'Online Delivery';
                const marginTone =
                  ch.netMarginPct >= 60
                    ? 'text-emerald-700'
                    : ch.netMarginPct >= 50
                      ? 'text-amber-800'
                      : 'text-rose-700';
                const marginBadgeTone =
                  ch.netMarginPct >= 60
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : ch.netMarginPct >= 50
                      ? 'border-amber-200 bg-amber-50 text-amber-900'
                      : 'border-rose-200 bg-rose-50 text-rose-800';

                return (
                  <div
                    key={ch.channel}
                    className="py-5 grid grid-cols-1 lg:grid-cols-12 gap-4 lg:items-center tabular-nums"
                  >
                    {/* Channel Title & Volume */}
                    <div className="lg:col-span-3 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-base font-bold text-stone-900">{ch.label}</h4>
                        {isOnline && ch.platformCommission > 0 && (
                          <span className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-bold text-rose-800">
                            Komisi 20%
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm text-stone-600">
                        {ch.ordersCount.toLocaleString('id-ID')} pesanan &middot;{' '}
                        {formatPercent(ch.revenueSharePct)} omzet
                      </p>
                    </div>

                    {/* Visual Composition Bar + Numeric Columns */}
                    <div className="lg:col-span-9 space-y-3 min-w-0">
                      <div
                        className="h-4 w-full rounded-full bg-stone-100 overflow-hidden flex border border-stone-200"
                        role="img"
                        aria-label={`${ch.label}: Sisa untung bersih ${formatPercent(ch.netMarginPct)}, potongan ${formatRupiah(totalDeductions)}`}
                      >
                        {netProfitBarPct > 0 && (
                          <div
                            className={`h-full ${
                              ch.netMarginPct < 50 ? 'bg-amber-700' : 'bg-emerald-700'
                            }`}
                            style={{ width: `${netProfitBarPct}%` }}
                          />
                        )}
                        {hppBarPct > 0 && (
                          <div
                            className="h-full bg-stone-700"
                            style={{ width: `${hppBarPct}%` }}
                          />
                        )}
                        {deductionBarPct > 0 && (
                          <div
                            className="h-full bg-rose-700"
                            style={{ width: `${deductionBarPct}%` }}
                          />
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-stone-600">Omzet</p>
                          <p className="mt-0.5 text-base font-bold text-stone-900">
                            {formatRupiah(ch.netRevenue)}
                          </p>
                        </div>

                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-stone-600">
                            Potongan (Komisi + Kemasan + Diskon)
                          </p>
                          <p
                            className={`mt-0.5 text-base font-bold ${
                              totalDeductions > 0 ? 'text-rose-700' : 'text-stone-700'
                            }`}
                          >
                            {totalDeductions > 0 ? `-${formatRupiah(totalDeductions)}` : 'Rp 0'}
                          </p>
                          <p className="text-xs text-stone-600 leading-snug mt-0.5">
                            {formatChannelDeductionNote(ch)}
                          </p>
                        </div>

                        <div className="min-w-0 sm:text-right">
                          <p className="text-xs font-semibold text-stone-600">
                            Sisa Untung Bersih
                          </p>
                          <div className="mt-0.5 flex sm:justify-end items-center gap-2 flex-wrap">
                            <span className={`text-base font-bold ${marginTone}`}>
                              {formatRupiah(ch.netProfit)}
                            </span>
                            <span
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-bold ${marginBadgeTone}`}
                            >
                              {formatPercent(ch.netMarginPct)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Channel Legend + Plain Takeaway */}
            <div className="mt-2 pt-4 border-t border-stone-200 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs sm:text-sm">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 font-semibold text-stone-700">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-700 shrink-0" aria-hidden="true" />
                  Sisa Untung Bersih
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-stone-700 shrink-0" aria-hidden="true" />
                  Modal Bahan
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-700 shrink-0" aria-hidden="true" />
                  Potongan (Komisi, Kemasan, Diskon)
                </span>
              </div>

              {marginGapPoints !== null && marginGapPoints > 0 && dineInChannel && onlineChannel && (
                <p className="text-stone-700 tabular-nums">
                  Untung bersih Online Delivery ({formatPercent(onlineChannel.netMarginPct)}) lebih
                  rendah{' '}
                  <strong className="font-bold text-rose-700">
                    {formatDecimal(marginGapPoints, 1)} poin persen
                  </strong>{' '}
                  dibanding Dine-in ({formatPercent(dineInChannel.netMarginPct)}).
                </p>
              )}
            </div>
          </article>

          {/* 5. 2-Column Owner Digest: Menu Terlaris (Top 5) + Kebocoran Bahan (Shrinkage) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Left: Top 5 Menu Terlaris */}
            <article
              aria-label="Lima Menu Terlaris"
              className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-7 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2 pb-4 border-b border-stone-200">
                  <div className="min-w-0">
                    <h3 className="text-lg sm:text-xl font-bold text-stone-900 tracking-tight">
                      Menu Terlaris (Top 5)
                    </h3>
                    <p className="text-sm text-stone-600 mt-1 tabular-nums">
                      Total{' '}
                      <strong className="font-semibold text-stone-900">
                        {analytics.topSellingMenus.totalUnitsSold.toLocaleString('id-ID')} porsi
                      </strong>{' '}
                      terjual dari {analytics.topSellingMenus.totalMenusSold} menu aktif.
                    </p>
                  </div>
                  <InfoTooltip
                    label="Penjelasan daftar menu terlaris"
                    content="Lima menu dengan jumlah porsi terjual terbanyak dari seluruh pesanan selesai pada periode terpilih, beserta omzet kotor dan porsi untung kotor sebelum komisi."
                  />
                </div>

                {topMenus.length === 0 ? (
                  <div className="mt-6 rounded-xl border border-dashed border-stone-300 px-4 py-12 text-center">
                    <p className="text-sm font-semibold text-stone-700">
                      Belum ada menu terjual pada periode {analytics.periodLabel}.
                    </p>
                  </div>
                ) : (
                  <ol className="mt-4 divide-y divide-stone-100">
                    {topMenus.map((item, idx) => {
                      const barPct = Math.max(8, (item.qtySold / maxTopMenuQty) * 100);
                      const barColor =
                        idx === 0
                          ? 'bg-stone-900'
                          : idx <= 2
                            ? 'bg-amber-700'
                            : 'bg-stone-500';

                      return (
                        <li key={item.menuId} className="py-3.5 first:pt-1 last:pb-1 space-y-2">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold tabular-nums ${
                                  idx === 0
                                    ? 'bg-stone-900 text-amber-200'
                                    : 'bg-stone-100 text-stone-700'
                                }`}
                              >
                                {idx + 1}
                              </span>
                              <div className="min-w-0">
                                <p className="text-sm sm:text-base font-bold text-stone-900 truncate">
                                  {item.menuName}
                                </p>
                                <p className="text-xs text-stone-600 truncate">
                                  {item.category} &middot; Untung kotor{' '}
                                  {formatPercent(item.grossMarginPct)}
                                </p>
                              </div>
                            </div>

                            <div className="text-right shrink-0 tabular-nums">
                              <p className="text-sm sm:text-base font-bold text-stone-900">
                                {item.qtySold.toLocaleString('id-ID')} porsi
                              </p>
                              <p className="text-xs font-semibold text-stone-600">
                                {formatCompactRupiah(item.grossRevenue)} (
                                {formatPercent(item.revenueSharePct)})
                              </p>
                            </div>
                          </div>

                          <div className="h-2.5 w-full rounded-full bg-stone-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${barColor}`}
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>

              <div className="mt-5 pt-4 border-t border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs sm:text-sm text-stone-600">
                  Cek harga jual dan takaran resep tiap menu.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('recipes')}
                  className="min-h-[44px] w-full sm:w-auto cursor-pointer inline-flex items-center justify-center rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-stone-800 active:bg-stone-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 transition motion-reduce:transition-none shrink-0"
                >
                  Lihat Semua Menu
                </button>
              </div>
            </article>

            {/* Right: Lampu Lalu Lintas Kebocoran Bahan (Shrinkage) */}
            <article
              aria-label="Status Kebocoran Bahan dari Buang dan Selisih Stok"
              className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-7 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2 pb-4 border-b border-stone-200">
                  <div className="min-w-0">
                    <h3 className="text-lg sm:text-xl font-bold text-stone-900 tracking-tight">
                      Kebocoran Bahan (Buang &amp; Selisih Stok)
                    </h3>
                    <p className="text-sm text-stone-600 mt-1">
                      Pantau nilai bahan terbuang dan selisih kurang saat cek stok fisik.
                    </p>
                  </div>
                  <InfoTooltip
                    label="Penjelasan cara hitung kebocoran bahan"
                    content="Rasio kebocoran membandingkan total nilai Bahan Terbuang (waste) ditambah Selisih Kurang Cek Stok (opname defisit) terhadap total nilai pemakaian bahan tercatat pada rentang tanggal yang sama. Lampu hijau: Aman (<= 2,5%), kuning: Perlu Cek Takaran (2,5% - 3,5%), merah: Prioritas Tinggi (> 3,5%)."
                  />
                </div>

                {!shrinkage || !hasShrinkageLogs || !shrinkageTraffic ? (
                  <div className="mt-6 rounded-xl border border-dashed border-stone-300 bg-stone-50/70 p-6 text-center space-y-2.5">
                    <span className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-3 py-1 text-xs font-bold text-stone-700">
                      Belum Ada Catatan Stok
                    </span>
                    <p className="text-sm font-semibold text-stone-800">
                      Catatan pemakaian, bahan terbuang, dan opname belum tersedia pada periode{' '}
                      {analytics.periodLabel}.
                    </p>
                    <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                      Pilih periode <strong>Semua Data</strong>, <strong>Tahun 2025</strong>, atau{' '}
                      <strong>Jul - Des 2025</strong> untuk melihat evaluasi kebocoran bahan.
                    </p>
                  </div>
                ) : (
                  <div className="mt-4 space-y-5">
                    {/* Traffic-Light Status Strip */}
                    <div
                      className={`rounded-xl border px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${shrinkageTraffic.panelClass}`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        {/* 3-Dot Traffic Light Indicator */}
                        <div
                          className="flex flex-col gap-1 rounded-lg bg-stone-900 px-1.5 py-2 shrink-0"
                          aria-hidden="true"
                        >
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${
                              shrinkageTraffic.activeLight === 'red'
                                ? 'bg-rose-500 ring-2 ring-rose-300'
                                : 'bg-stone-700'
                            }`}
                          />
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${
                              shrinkageTraffic.activeLight === 'amber'
                                ? 'bg-amber-400 ring-2 ring-amber-200'
                                : 'bg-stone-700'
                            }`}
                          />
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${
                              shrinkageTraffic.activeLight === 'green'
                                ? 'bg-emerald-400 ring-2 ring-emerald-200'
                                : 'bg-stone-700'
                            }`}
                          />
                        </div>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-bold ${shrinkageTraffic.badgeClass}`}
                            >
                              {shrinkageTraffic.label} ({shrinkageTraffic.thresholdHint})
                            </span>
                          </div>
                          <p className="mt-1 text-xs sm:text-sm text-stone-700 leading-snug">
                            {shrinkageTraffic.summaryText}
                          </p>
                        </div>
                      </div>

                      <div className="sm:text-right shrink-0 tabular-nums">
                        <p
                          className={`text-2xl sm:text-3xl font-bold tracking-tight ${shrinkageTraffic.valueClass}`}
                        >
                          {formatPercent(shrinkage.shrinkageRatePct, 2)}
                        </p>
                        <p className="text-xs font-semibold text-stone-700">
                          {formatRupiah(shrinkage.totalShrinkageCost)}
                        </p>
                      </div>
                    </div>

                    {/* Exact % & Rupiah Breakdown: Waste vs Opname Deficit */}
                    <div className="grid grid-cols-2 divide-x divide-stone-200 py-2 border-y border-stone-200 tabular-nums">
                      <div className="pr-4 min-w-0">
                        <p className="text-xs font-semibold text-stone-600">Bahan Terbuang</p>
                        <p className="mt-1 text-base sm:text-lg font-bold text-amber-800">
                          {formatRupiah(shrinkage.totalWasteCost)}
                        </p>
                        <p className="text-xs text-stone-600">
                          {formatPercent(wasteShareOfShrinkage, 1)} dari total kebocoran
                        </p>
                      </div>

                      <div className="pl-4 min-w-0">
                        <p className="text-xs font-semibold text-stone-600">Selisih Cek Stok</p>
                        <p className="mt-1 text-base sm:text-lg font-bold text-rose-700">
                          {formatRupiah(shrinkage.totalOpnameDeficitCost)}
                        </p>
                        <p className="text-xs text-stone-600">
                          {formatPercent(opnameShareOfShrinkage, 1)} dari total kebocoran
                        </p>
                      </div>
                    </div>

                    {/* Top 3 Contributing Ingredients */}
                    {topShrinkageIngredients.length > 0 && (
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-xs sm:text-sm font-bold text-stone-900">
                            3 Bahan Penyumbang Terbesar
                          </h4>
                          <div className="flex items-center gap-3 text-xs font-semibold text-stone-600">
                            <span className="inline-flex items-center gap-1">
                              <span
                                className="h-2 w-2 rounded-full bg-amber-700 shrink-0"
                                aria-hidden="true"
                              />
                              Buang
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <span
                                className="h-2 w-2 rounded-full bg-rose-700 shrink-0"
                                aria-hidden="true"
                              />
                              Selisih Stok
                            </span>
                          </div>
                        </div>

                        <div className="space-y-3">
                          {topShrinkageIngredients.map((ing) => {
                            const totalWidthPct = Math.max(
                              8,
                              (ing.totalShrinkageCost / maxShrinkageIngredientCost) * 100
                            );
                            const wastePartPct =
                              ing.totalShrinkageCost > 0
                                ? (ing.wasteCost / ing.totalShrinkageCost) * 100
                                : 0;
                            return (
                              <div key={ing.ingredientId} className="space-y-1 tabular-nums">
                                <div className="flex items-baseline justify-between gap-2 text-sm">
                                  <span className="font-semibold text-stone-900 truncate">
                                    {ing.ingredientName}
                                  </span>
                                  <span className="shrink-0 font-bold text-stone-900">
                                    {formatRupiah(ing.totalShrinkageCost)}{' '}
                                    <span className="text-xs font-semibold text-stone-600">
                                      ({formatPercent(ing.sharePct, 1)})
                                    </span>
                                  </span>
                                </div>
                                <div className="h-2.5 w-full rounded-full bg-stone-100 overflow-hidden">
                                  <div
                                    className="h-full flex rounded-full overflow-hidden"
                                    style={{ width: `${totalWidthPct}%` }}
                                  >
                                    {wastePartPct > 0 && (
                                      <div
                                        className="h-full bg-amber-700"
                                        style={{ width: `${wastePartPct}%` }}
                                      />
                                    )}
                                    {100 - wastePartPct > 0 && (
                                      <div
                                        className="h-full bg-rose-700"
                                        style={{ width: `${Math.max(0, 100 - wastePartPct)}%` }}
                                      />
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Honest Log-Coverage Date Note */}
                    <p className="text-xs text-stone-600 leading-relaxed tabular-nums">
                      Cakupan catatan stok:{' '}
                      <strong className="font-semibold text-stone-800">
                        {formatDateId(shrinkage.logCoverageStart)} s.d.{' '}
                        {formatDateId(shrinkage.logCoverageEnd)}
                      </strong>{' '}
                      (dari pemakaian tercatat {formatCompactRupiah(shrinkage.totalDeductCost)}).
                      {analytics.dateRange.end &&
                        shrinkage.logCoverageEnd &&
                        shrinkage.logCoverageEnd < analytics.dateRange.end &&
                        ' Rasio dihitung pada rentang catatan stok yang tersedia.'}
                      {shrinkage.totalOpnameSurplusValue > 0 &&
                        ` Selisih lebih opname ${formatRupiah(shrinkage.totalOpnameSurplusValue)} dicatat terpisah.`}
                    </p>
                  </div>
                )}
              </div>

              <div className="mt-5 pt-4 border-t border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs sm:text-sm text-stone-600">
                  Batas sehat: &le;2,5% Aman &middot; 2,5 - 3,5% Cek Takaran &middot; &gt;3,5%
                  Prioritas
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('inventory')}
                  className="min-h-[44px] w-full sm:w-auto cursor-pointer inline-flex items-center justify-center rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-stone-800 active:bg-stone-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 transition motion-reduce:transition-none shrink-0"
                >
                  Buka Stok &amp; Opname
                </button>
              </div>
            </article>
          </div>
        </div>
      )}
    </section>
  );
}
