'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '@/context/AppContext';
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Coffee,
  Info,
  RefreshCw,
  ShieldAlert,
  ShoppingCart,
} from 'lucide-react';
import type { Order } from '@/types';
import { DonutChart, InfoTooltip, type DonutSlice } from './ChartPrimitives';
import {
  computeFinancialSummary,
  computeForecastSummary,
  computeMenuProfitabilitySummary,
  computeRecentOrdersSummary,
  computeStockHealthSummary,
  formatCompactRupiah,
  formatPercent,
  formatRupiah,
} from './dashboardMetrics';
import type { AnalyticsPeriod, OwnerDashboardAnalytics } from './ownerAnalyticsTypes';
import OwnerAnalyticsSection from './OwnerAnalyticsSection';
import StockHealthSection from './StockHealthSection';
import AnalyticsPanels from './AnalyticsPanels';
import RecentTransactionsSection from './RecentTransactionsSection';

const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

function formatIsoDateId(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  if (!Number.isFinite(year) || !Number.isFinite(day) || monthIdx < 0 || monthIdx > 11) {
    return isoDate;
  }
  return `${day} ${INDONESIAN_MONTHS[monthIdx]} ${year}`;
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
      const errBody = (await response.json()) as { error?: string };
      if (errBody?.error) {
        errorMessage = errBody.error;
      }
    } catch {
      // Gunakan pesan bawaan jika respons error bukan JSON
    }
    throw new Error(errorMessage);
  }

  return (await response.json()) as OwnerDashboardAnalytics;
}

export default function DashboardView() {
  const {
    ingredients,
    menuItems,
    orders,
    dashboardStats,
    lowStockAlerts,
    calculateMenuHPP,
    getAIForecasts,
    setActiveTab,
    refreshPosData,
  } = useApp();

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [hoveredFinSlice, setHoveredFinSlice] = useState<string | null>(null);
  const [selectedFinSlice, setSelectedFinSlice] = useState<string | null>(null);
  const [paymentFilter, setPaymentFilter] = useState<'all' | Order['paymentMethod']>('all');
  const [showDetailedAnalytics, setShowDetailedAnalytics] = useState(false);
  const [showAuditNotes, setShowAuditNotes] = useState(false);

  const [analyticsPeriod, setAnalyticsPeriod] = useState<AnalyticsPeriod>('all');
  const [analytics, setAnalytics] = useState<OwnerDashboardAnalytics | null>(null);
  const [isAnalyticsLoading, setIsAnalyticsLoading] = useState(true);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const analyticsAbortRef = useRef<AbortController | null>(null);

  const fetchAnalytics = useCallback(async (targetPeriod: AnalyticsPeriod) => {
    analyticsAbortRef.current?.abort();
    const controller = new AbortController();
    analyticsAbortRef.current = controller;

    setIsAnalyticsLoading(true);
    setAnalyticsError(null);

    try {
      const data = await requestOwnerAnalytics(targetPeriod, controller.signal);
      if (analyticsAbortRef.current === controller) {
        setAnalytics(data);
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
        setIsAnalyticsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    analyticsAbortRef.current?.abort();
    const controller = new AbortController();
    analyticsAbortRef.current = controller;

    let cancelled = false;

    requestOwnerAnalytics(analyticsPeriod, controller.signal)
      .then((data) => {
        if (!cancelled && analyticsAbortRef.current === controller) {
          setAnalytics(data);
          setAnalyticsError(null);
        }
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (!cancelled && analyticsAbortRef.current === controller) {
          setAnalyticsError(
            err instanceof Error
              ? err.message
              : 'Gagal memuat laporan analitik pemilik. Silakan coba lagi.'
          );
        }
      })
      .finally(() => {
        if (!cancelled && analyticsAbortRef.current === controller) {
          setIsAnalyticsLoading(false);
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [analyticsPeriod]);

  const handleChangePeriod = useCallback(
    (nextPeriod: AnalyticsPeriod) => {
      if (nextPeriod === analyticsPeriod) return;
      setAnalyticsPeriod(nextPeriod);
      setIsAnalyticsLoading(true);
      setAnalyticsError(null);
    },
    [analyticsPeriod]
  );

  const handleRetryAnalytics = useCallback(() => {
    void fetchAnalytics(analyticsPeriod);
  }, [analyticsPeriod, fetchAnalytics]);

  const forecasts = getAIForecasts();

  const financial = computeFinancialSummary(dashboardStats, orders);
  const stockSummary = computeStockHealthSummary(ingredients, forecasts);
  const forecastSummary = computeForecastSummary(forecasts, ingredients);
  const menuSummary = computeMenuProfitabilitySummary(menuItems, calculateMenuHPP);
  const recentOrdersSummary = computeRecentOrdersSummary(orders);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([refreshPosData(), fetchAnalytics(analyticsPeriod)]);
    } finally {
      setIsRefreshing(false);
    }
  };

  const finSlices: DonutSlice[] = [
    {
      id: 'gross-profit',
      label: 'Laba Kotor',
      value: Math.max(0, financial.grossProfit),
      sharePct: financial.grossMarginPct,
      color: '#047857',
      formattedValue: formatRupiah(financial.grossProfit),
    },
    {
      id: 'hpp',
      label: 'Modal Bahan (HPP Resep)',
      value: Math.max(0, financial.totalHPP),
      sharePct: financial.hppRatioPct,
      color: '#b45309',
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
  const remainingLowCount = Math.max(0, lowStockAlerts.length - alertPreview.length);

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
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-stone-900 text-amber-200">
            <Coffee className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-stone-900">
              Ringkasan Outlet BeskaBean
            </h1>
            <p className="text-sm sm:text-base text-stone-600 mt-0.5">
              Outlet UPN Jakarta &middot; Barista Anas
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={isRefreshing}
            aria-label="Muat ulang data terbaru"
            title="Muat ulang data terbaru"
            className="inline-flex min-h-[44px] min-w-[44px] h-11 w-11 cursor-pointer items-center justify-center rounded-xl border border-stone-300 bg-white text-stone-700 hover:bg-stone-50 active:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-stone-900 transition motion-reduce:transition-none"
          >
            <RefreshCw
              className={`h-4 w-4 ${isRefreshing ? 'animate-spin motion-reduce:animate-none' : ''}`}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('inventory')}
            className="min-h-[44px] cursor-pointer inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-900 hover:bg-stone-50 active:bg-stone-100 focus-visible:outline-2 focus-visible:outline-stone-900 transition motion-reduce:transition-none"
          >
            <ClipboardCheck className="h-4 w-4 text-stone-700" aria-hidden="true" />
            <span>Cek Stok Fisik</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('pos')}
            className="min-h-[44px] cursor-pointer inline-flex items-center gap-2 rounded-xl bg-stone-900 px-5 py-2 text-sm font-semibold text-white hover:bg-stone-800 active:bg-stone-950 focus-visible:outline-2 focus-visible:outline-stone-900 transition motion-reduce:transition-none"
          >
            <ShoppingCart className="h-4 w-4" aria-hidden="true" />
            <span>Buka Kasir POS</span>
          </button>
        </div>
      </header>

      {/* High-Contrast Stock Alert Banner */}
      {lowStockAlerts.length > 0 && (
        <section
          role="alert"
          aria-label="Peringatan stok bahan menipis"
          className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-rose-950"
        >
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <div className="rounded-xl bg-rose-100 p-2.5 text-rose-800 shrink-0">
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-base font-bold text-rose-950 tabular-nums">
                  {lowStockAlerts.length} dari {ingredients.length} Bahan di Bawah Batas Aman
                </h2>
                {stockSummary.emergencyCount > 0 && (
                  <span className="rounded-lg bg-rose-700 px-2.5 py-0.5 text-xs font-bold text-white tabular-nums">
                    {stockSummary.emergencyCount} Kritis (&le;65%)
                  </span>
                )}
              </div>
              <p className="text-sm text-rose-800 mt-1">
                Perlu segera dicek: <strong>{alertPreview.join(', ')}</strong>
                {remainingLowCount > 0 ? ` dan ${remainingLowCount} bahan lainnya.` : '.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('inventory')}
            className="min-h-[44px] shrink-0 cursor-pointer inline-flex items-center justify-center rounded-xl bg-rose-700 px-5 py-2 text-sm font-semibold text-white hover:bg-rose-800 active:bg-rose-900 focus-visible:outline-2 focus-visible:outline-rose-900 transition motion-reduce:transition-none self-start md:self-auto"
          >
            Cek Stok Sekarang
          </button>
        </section>
      )}

      {/* Hero Focal Point: Unified Financial & Margin Overview */}
      <section
        aria-label="Ringkasan Total Penjualan, Laba Kotor, dan Modal Bahan"
        className="rounded-2xl border border-stone-200 bg-white p-6 sm:p-8"
      >
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.5fr)_minmax(310px,1fr)] gap-7 xl:gap-8 items-center">
          {/* Left: Primary Readable Figures */}
          <div className="min-w-0 space-y-6">
            <div>
              <div className="flex items-center gap-1">
                <h2 className="text-base font-semibold text-stone-700">
                  Total Penjualan
                </h2>
                <InfoTooltip
                  label="Penjelasan total penjualan, laba kotor, dan modal bahan"
                  align="left"
                  content="Total Penjualan adalah seluruh uang masuk dari pesanan selesai setelah dipotong diskon. Laba Kotor adalah sisa penjualan setelah dikurangi Modal Bahan (HPP Resep), yaitu biaya bahan sesuai takaran resep di sistem. Angka Laba Kotor ini belum memotong komisi Online Delivery 20%, biaya kemasan tambahan, dan selisih susut bahan (waste atau opname)."
                />
              </div>
              <p className="mt-1 text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-tight text-stone-900 tabular-nums leading-tight">
                {formatRupiah(financial.totalRevenue)}
              </p>
              <p className="mt-1.5 text-sm sm:text-base text-stone-600 tabular-nums">
                {!hasFinancialData
                  ? 'Belum ada pesanan selesai yang tercatat.'
                  : financial.isUsingFallbackOrders
                    ? `Dari ${financial.completedOrdersCount.toLocaleString('id-ID')} transaksi sampel terbaru setelah diskon`
                    : `Dari ${financial.completedOrdersCount.toLocaleString('id-ID')} pesanan selesai setelah diskon`}
              </p>
            </div>

            {/* 3 Key Figures separated by hairlines */}
            <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1.25fr)_minmax(0,1.1fr)] sm:grid-rows-[auto_auto_auto_auto] gap-y-5 sm:gap-y-0 sm:gap-x-4 pt-5 border-t border-stone-200">
              <div className="sm:row-span-4 sm:grid sm:grid-rows-subgrid">
                <p className="text-sm font-semibold text-stone-700 self-end leading-snug">
                  Laba Kotor
                </p>
                <p className="mt-1 text-xl xl:text-2xl font-bold text-emerald-700 tabular-nums leading-tight whitespace-nowrap">
                  {formatCompactRupiah(financial.grossProfit)}
                </p>
                <p className="text-sm font-semibold text-emerald-800 tabular-nums mt-1 whitespace-nowrap">
                  Porsi {formatPercent(financial.grossMarginPct)}
                </p>
                <p className="text-xs text-stone-600 leading-snug mt-1">
                  Sisa penjualan setelah biaya bahan resep
                </p>
              </div>

              <div className="sm:row-span-4 sm:grid sm:grid-rows-subgrid sm:border-l sm:border-stone-200 sm:pl-4">
                <p className="text-sm font-semibold text-stone-700 self-end leading-snug">
                  Modal Bahan (HPP Resep)
                </p>
                <p className="mt-1 text-xl xl:text-2xl font-bold text-amber-700 tabular-nums leading-tight whitespace-nowrap">
                  {formatCompactRupiah(financial.totalHPP)}
                </p>
                <p className="text-sm font-semibold text-amber-800 tabular-nums mt-1 whitespace-nowrap">
                  Porsi {formatPercent(financial.hppRatioPct)}
                </p>
                <p className="text-xs text-stone-600 leading-snug mt-1">
                  Biaya bahan sesuai takaran resep
                </p>
              </div>

              <div className="sm:row-span-4 sm:grid sm:grid-rows-subgrid sm:border-l sm:border-stone-200 sm:pl-4">
                <p className="text-sm font-semibold text-stone-700 self-end leading-snug">
                  Pesanan Selesai
                </p>
                <p className="mt-1 text-xl xl:text-2xl font-bold text-stone-900 tabular-nums leading-tight whitespace-nowrap">
                  {financial.completedOrdersCount.toLocaleString('id-ID')}
                </p>
                <p className="text-sm font-semibold text-stone-700 tabular-nums mt-1">
                  Rata-rata{' '}
                  <span className="whitespace-nowrap">
                    {formatRupiah(financial.averageOrderValue)}
                  </span>
                </p>
                <p className="text-xs text-stone-600 leading-snug mt-1">
                  Rata-rata belanja per transaksi
                </p>
              </div>
            </div>

            {/* Completion Rate Bar */}
            <div className="space-y-2 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm tabular-nums">
                <span className="font-semibold text-stone-700">Pesanan Berhasil Diselesaikan</span>
                <span className="font-bold text-stone-900">
                  {formatPercent(financial.completionRatePct)}{' '}
                  <span className="font-normal text-stone-600">
                    ({financial.completedOrdersCount.toLocaleString('id-ID')} dari{' '}
                    {financial.totalOrdersCount.toLocaleString('id-ID')} pesanan,{' '}
                    {financial.nonCompletedOrdersCount.toLocaleString('id-ID')} batal atau masih antre)
                  </span>
                </span>
              </div>
              <div
                className="h-3.5 w-full rounded-full bg-stone-100 overflow-hidden flex border border-stone-200"
                role="img"
                aria-label={`${formatPercent(financial.completionRatePct)} pesanan berhasil diselesaikan`}
              >
                <div
                  className="h-full bg-stone-900"
                  style={{ width: `${Math.min(100, financial.completionRatePct)}%` }}
                />
                <div
                  className="h-full bg-rose-600"
                  style={{ width: `${Math.max(0, 100 - financial.completionRatePct)}%` }}
                />
              </div>
              <p className="text-xs text-stone-600 leading-relaxed pt-1">
                Catatan: Laba Kotor belum memotong komisi Online Delivery 20%, biaya kemasan tambahan, dan selisih susut bahan (waste atau opname).
              </p>
            </div>
          </div>

          {/* Right: Large Interactive Margin Donut */}
          <div className="flex flex-col items-center gap-5 lg:border-l lg:border-stone-200 lg:pl-7">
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
                    className={`min-h-[48px] flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-left text-sm transition motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-stone-900 ${
                      isActive
                        ? 'border-stone-500 bg-stone-100'
                        : 'border-stone-200 bg-stone-50 hover:bg-stone-100'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5 font-semibold text-stone-900 leading-snug">
                      <span
                        className="h-3 w-3 rounded-full shrink-0"
                        style={{ backgroundColor: slice.color }}
                        aria-hidden="true"
                      />
                      <span>{slice.label}</span>
                    </span>
                    <span className="tabular-nums text-right shrink-0 leading-tight">
                      <strong className="block text-stone-900">{formatRupiah(slice.value)}</strong>
                      <span className="block text-xs font-semibold text-stone-600 mt-0.5">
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

      {/* Two Operational Pulse Cards */}
      <section
        aria-label="Ringkasan Kondisi Stok dan Perkiraan Belanja Bahan"
        className="grid grid-cols-1 md:grid-cols-2 gap-6"
      >
        {/* Pulse A: Stock Health */}
        <article className="rounded-2xl border border-stone-200 bg-white p-6 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-stone-900">Kondisi Stok Bahan</h2>
              <p className="text-sm text-stone-600 mt-0.5">
                Perbandingan stok gudang dengan Batas Aman Stok
              </p>
            </div>
            <InfoTooltip
              label="Penjelasan kondisi stok dan batas aman"
              content="Batas Aman Stok (di sistem disebut ROP atau Reorder Point) adalah jumlah minimal bahan sebelum perlu dipesan ulang. Status Kritis berarti stok tinggal 65% atau kurang dari batas aman, Menipis di antara 65% sampai 100%, dan Aman di atas 100%. Perhitungan memakai stok fisik gudang saat ini."
            />
          </div>

          <div className="flex flex-wrap items-baseline justify-between gap-3 tabular-nums">
            <p className="text-3xl font-bold text-stone-900">
              {stockSummary.safeCount} / {stockSummary.totalCount}{' '}
              <span className="text-base font-semibold text-stone-600">Bahan Aman</span>
            </p>
            <span
              className={`text-sm font-bold ${
                stockSummary.lowCount > 0 ? 'text-rose-700' : 'text-emerald-700'
              }`}
            >
              {stockSummary.lowCount > 0
                ? `${stockSummary.lowCount} perlu dipesan`
                : 'Semua stok aman'}
            </span>
          </div>

          <div
            className="h-3.5 w-full rounded-full bg-stone-100 overflow-hidden flex gap-0.5"
            role="img"
            aria-label={`${stockSummary.emergencyCount} bahan kritis, ${stockSummary.warningOnlyLowCount} bahan menipis, ${stockSummary.safeCount} bahan aman`}
          >
            {emergencyPct > 0 && (
              <div className="h-full bg-rose-700 rounded-l-full" style={{ width: `${emergencyPct}%` }} />
            )}
            {warningLowPct > 0 && (
              <div className="h-full bg-amber-700" style={{ width: `${warningLowPct}%` }} />
            )}
            {safePct > 0 && (
              <div className="h-full bg-emerald-700 rounded-r-full" style={{ width: `${safePct}%` }} />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-sm text-stone-700 tabular-nums">
            <span>
              <strong className="text-rose-700">{stockSummary.emergencyCount}</strong> kritis &middot;{' '}
              <strong className="text-amber-700">{stockSummary.warningOnlyLowCount}</strong> menipis &middot;{' '}
              <strong className="text-emerald-700">{stockSummary.safeCount}</strong> aman
            </span>
            <span className="font-bold text-stone-900">
              Nilai stok: {formatRupiah(stockSummary.totalInventoryValue)}
            </span>
          </div>
        </article>

        {/* Pulse B: Automatic Restock Estimate */}
        <article className="rounded-2xl border border-stone-200 bg-white p-6 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-stone-900">Perkiraan Otomatis Belanja Stok</h2>
              <p className="text-sm text-stone-600 mt-0.5">
                Dihitung dari rata-rata pemakaian bahan harian
              </p>
            </div>
            <InfoTooltip
              label="Penjelasan perkiraan otomatis belanja stok"
              content="Perkiraan otomatis ini dihitung dari rata-rata pemakaian bahan per hari, bukan kecerdasan buatan (AI/ML). Bahan ditandai Kritis jika diperkirakan habis dalam 2,5 hari atau kurang, atau stok fisiknya sudah menyentuh Batas Aman Stok (ROP)."
            />
          </div>

          <div className="flex flex-wrap items-baseline justify-between gap-3 tabular-nums">
            <p className="text-3xl font-bold text-stone-900">
              {forecastSummary.criticalCount}{' '}
              <span
                className={`text-base font-semibold ${
                  forecastSummary.criticalCount > 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                Bahan Kritis
              </span>
            </p>
            <span className="text-sm font-bold text-stone-800">
              Perkiraan {formatCompactRupiah(forecastSummary.totalEstimatedRestockCost)}
            </span>
          </div>

          <div
            className="h-3.5 w-full rounded-full bg-stone-100 overflow-hidden flex gap-0.5"
            role="img"
            aria-label={`${forecastSummary.criticalCount} bahan kritis, ${forecastSummary.warningCount} bahan waspada, ${forecastSummary.safeCount} bahan aman`}
          >
            {critUrgPct > 0 && (
              <div className="h-full bg-rose-700 rounded-l-full" style={{ width: `${critUrgPct}%` }} />
            )}
            {warnUrgPct > 0 && (
              <div className="h-full bg-amber-700" style={{ width: `${warnUrgPct}%` }} />
            )}
            {safeUrgPct > 0 && (
              <div className="h-full bg-emerald-700 rounded-r-full" style={{ width: `${safeUrgPct}%` }} />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm tabular-nums">
            <span className="text-stone-700">
              {forecastSummary.warningCount} waspada &middot; {forecastSummary.safeCount} aman
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('forecast')}
              className="min-h-[44px] inline-flex items-center px-2 -mr-2 cursor-pointer font-bold text-stone-900 underline underline-offset-4 hover:text-amber-700 focus-visible:outline-2 focus-visible:outline-stone-900 rounded-lg transition motion-reduce:transition-none"
            >
              Lihat Rencana Belanja
            </button>
          </div>
        </article>
      </section>

      {/* Single Collapsible Section: Comprehensive Owner Analytics, Stock Health & Margin/Restock/Payment Panels */}
      <section
        aria-label="Analitik Lengkap dan Ringkasan Operasional"
        className="rounded-2xl border border-stone-200 bg-white"
      >
        <button
          type="button"
          onClick={() => setShowDetailedAnalytics((prev) => !prev)}
          aria-expanded={showDetailedAnalytics}
          aria-controls="dashboard-detailed-analytics-panel"
          className={`min-h-[56px] w-full cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 sm:px-6 py-4 text-left hover:bg-stone-50 active:bg-stone-100/80 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-stone-900 transition motion-reduce:transition-none ${
            showDetailedAnalytics ? 'rounded-t-2xl' : 'rounded-2xl'
          }`}
        >
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-stone-800 border border-stone-200">
              <BarChart3 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-stone-900 tracking-tight">
                  Analitik Lengkap &amp; Ringkasan Operasional
                </h2>
                {analytics?.periodLabel && (
                  <span className="rounded-lg border border-stone-200 bg-stone-100 px-2.5 py-0.5 text-xs font-semibold text-stone-700">
                    {analytics.periodLabel}
                  </span>
                )}
              </div>
              <p className="text-sm text-stone-600 mt-0.5 leading-snug">
                Tren keuangan, jam ramai, cara pesan, menu terlaris, kebocoran bahan, stok, margin menu, belanja stok, dan cara bayar.
              </p>
            </div>
          </div>

          <span className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-800 self-start sm:self-center">
            <span>{showDetailedAnalytics ? 'Sembunyikan' : 'Tampilkan Semua'}</span>
            {showDetailedAnalytics ? (
              <ChevronUp className="h-4 w-4 text-stone-700" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 text-stone-700" aria-hidden="true" />
            )}
          </span>
        </button>

        {showDetailedAnalytics && (
          <div
            id="dashboard-detailed-analytics-panel"
            className="border-t border-stone-200 bg-stone-50/70 p-3 sm:p-5 rounded-b-2xl space-y-8"
          >
            {/* Comprehensive Owner Analytics */}
            <OwnerAnalyticsSection
              analytics={analytics}
              period={analyticsPeriod}
              onChangePeriod={handleChangePeriod}
              isLoading={isAnalyticsLoading}
              error={analyticsError}
              onRetry={handleRetryAnalytics}
              onNavigate={setActiveTab}
            />

            {/* Compact Top-5 Stock Health Summary */}
            <StockHealthSection
              stockSummary={stockSummary}
              onNavigate={setActiveTab}
            />

            {/* Compact Top-5 Menu Margin Summary + Restock Priority & Payment Donut */}
            <AnalyticsPanels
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

      {/* Recent Transactions Table */}
      <RecentTransactionsSection
        orders={orders}
        summary={recentOrdersSummary}
        paymentFilter={paymentFilter}
        onChangePaymentFilter={setPaymentFilter}
        onNavigate={setActiveTab}
      />

      {/* Collapsible Data & Formula Reference Footer */}
      <footer className="flex flex-col items-end pt-2">
        <button
          type="button"
          onClick={() => setShowAuditNotes((prev) => !prev)}
          aria-expanded={showAuditNotes}
          className="min-h-[44px] cursor-pointer inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50 active:bg-stone-100 focus-visible:outline-2 focus-visible:outline-stone-900 transition motion-reduce:transition-none"
        >
          <Info className="h-4 w-4 text-stone-600" aria-hidden="true" />
          <span>Cara Hitung &amp; Catatan Data</span>
          {showAuditNotes ? (
            <ChevronUp className="h-4 w-4 text-stone-600" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 text-stone-600" aria-hidden="true" />
          )}
        </button>

        {showAuditNotes && (
          <div className="mt-3 w-full rounded-2xl border border-stone-200 bg-white p-6 grid grid-cols-1 md:grid-cols-3 gap-6 text-sm leading-relaxed text-stone-700">
            <div>
              <p className="font-bold text-stone-900 mb-1.5">1. Penjualan, Modal Bahan, dan Laba</p>
              <p>
                Total Penjualan di bagian atas menjumlahkan seluruh pesanan berstatus selesai setelah potongan diskon. Modal Bahan (HPP Resep) dihitung dari takaran resep di sistem, sehingga belum mencakup bahan terbuang (waste) atau selisih cek stok (opname). Laba Kotor pada ringkasan utama belum memotong komisi Online Delivery 20% dan biaya kemasan tambahan, sedangkan Untung Bersih pada Analisis Pemilik sudah memperhitungkan kedua potongan tersebut.
              </p>
            </div>
            <div>
              <p className="font-bold text-stone-900 mb-1.5">2. Kondisi Stok &amp; Perkiraan Belanja</p>
              <p>
                Status stok membandingkan stok fisik gudang terhadap Batas Aman Stok (ROP), karena data stok cadangan (reserved stock) belum tersedia dari server. Perkiraan belanja dihitung otomatis memakai rata-rata pemakaian harian (perhitungan rutin berbasis data pakai, bukan model AI/ML).
              </p>
            </div>
            <div>
              <p className="font-bold text-stone-900 mb-1.5">3. Sumber Data Analitik &amp; Transaksi Terbaru</p>
              <p>
                Tren Keuangan, Jam Ramai, Pola Hari, Cara Pesan, Menu Terlaris, dan Kebocoran Bahan dibaca langsung dari server (/api/analytics/dashboard) berdasarkan pesanan selesai. Khusus analisis kebocoran bahan,{' '}
                {analytics?.shrinkage.logCoverageEnd
                  ? `catatan log gudang (inventory_logs) tercatat hingga ${formatIsoDateId(analytics.shrinkage.logCoverageEnd)}.`
                  : analytics
                    ? 'catatan log gudang (inventory_logs) tidak tersedia pada periode yang dipilih (riwayat log gudang di server terakhir tercatat pada 8 Oktober 2025).'
                    : 'catatan log gudang (inventory_logs) mencakup riwayat pemakaian, bahan terbuang, dan selisih opname yang tersedia di server.'}{' '}
                Sementara itu, Daftar Transaksi Terbaru dan ringkasan Cara Bayar Pelanggan tetap menampilkan sampel 50 transaksi terakhir dari /api/pos/bootstrap.
              </p>
            </div>
          </div>
        )}
      </footer>
    </div>
  );
}
