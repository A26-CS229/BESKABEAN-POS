'use client';

import React, { useState } from 'react';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, X } from 'lucide-react';
import type { Order } from '@/types';
import { DonutChart, InfoTooltip, type DonutSlice } from './ChartPrimitives';
import {
  formatCompactRupiah,
  formatDecimal,
  formatPercent,
  formatRupiah,
  PAYMENT_METHOD_LABELS,
  type ForecastSummary,
  type MenuProfitabilitySummary,
  type RecentOrdersSummary,
} from './dashboardMetrics';

interface AnalyticsPanelsProps {
  menuSummary: MenuProfitabilitySummary;
  forecastSummary: ForecastSummary;
  recentOrdersSummary: RecentOrdersSummary;
  paymentFilter: 'all' | Order['paymentMethod'];
  onChangePaymentFilter: (method: 'all' | Order['paymentMethod']) => void;
  onNavigate: (tab: string) => void;
}

type MenuChartMode = 'margin' | 'price-hpp' | 'category';
type MenuSortDir = 'asc' | 'desc';

export default function AnalyticsPanels({
  menuSummary,
  forecastSummary,
  recentOrdersSummary,
  paymentFilter,
  onChangePaymentFilter,
  onNavigate,
}: AnalyticsPanelsProps) {
  const [menuMode, setMenuMode] = useState<MenuChartMode>('margin');
  const [sortDir, setSortDir] = useState<MenuSortDir>('asc');
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [showAllRestock, setShowAllRestock] = useState(false);
  const [hoveredPayment, setHoveredPayment] = useState<string | null>(null);

  const sortedMenus = [...menuSummary.menus].sort((a, b) => {
    const valA = menuMode === 'price-hpp' ? a.price : a.grossMarginPct;
    const valB = menuMode === 'price-hpp' ? b.price : b.grossMarginPct;
    return sortDir === 'asc' ? valA - valB : valB - valA;
  });

  const sortedCategories = [...menuSummary.categories].sort((a, b) =>
    sortDir === 'asc'
      ? a.avgGrossMarginPct - b.avgGrossMarginPct
      : b.avgGrossMarginPct - a.avgGrossMarginPct
  );

  const visibleMenus = sortedMenus.slice(0, 5);
  const maxPrice = Math.max(50000, ...menuSummary.menus.map((m) => m.price));
  const inspectedMenu =
    visibleMenus.find((m) => m.id === activeMenuId) ?? visibleMenus[0] ?? null;
  const avgMarginTight = menuSummary.avgGrossMarginPct < 65;
  const lowestMenu = menuSummary.lowestMarginMenu;
  const highestMenu = menuSummary.highestMarginMenu;
  const lowestMarginTone = !lowestMenu
    ? 'text-stone-700'
    : lowestMenu.grossMarginPct < 55
      ? 'text-rose-700'
      : lowestMenu.grossMarginPct < 65
        ? 'text-amber-800'
        : 'text-emerald-700';

  const footerSummaryText =
    menuMode === 'category'
      ? `Menampilkan ${sortedCategories.length} kategori dari ${menuSummary.menus.length} menu aktif.`
      : menuSummary.menus.length <= 5
        ? `Menampilkan semua ${menuSummary.menus.length} menu aktif.`
        : menuMode === 'price-hpp'
          ? `Menampilkan ${visibleMenus.length} menu ${
              sortDir === 'asc' ? 'dengan harga jual terendah' : 'dengan harga jual tertinggi'
            } dari ${menuSummary.menus.length} menu.`
          : `Menampilkan ${visibleMenus.length} menu ${
              sortDir === 'asc' ? 'dengan untung paling tipis' : 'dengan untung tertinggi'
            } dari ${menuSummary.menus.length} menu.`;

  const totalForecastCount = Math.max(
    1,
    forecastSummary.criticalCount + forecastSummary.warningCount + forecastSummary.safeCount
  );
  const urgencySlices: DonutSlice[] = [
    {
      id: 'critical',
      label: 'Kritis',
      value: forecastSummary.criticalCount,
      sharePct: (forecastSummary.criticalCount / totalForecastCount) * 100,
      color: '#fb7185',
      formattedValue: `${forecastSummary.criticalCount} bahan`,
    },
    {
      id: 'warning',
      label: 'Waspada',
      value: forecastSummary.warningCount,
      sharePct: (forecastSummary.warningCount / totalForecastCount) * 100,
      color: '#fbbf24',
      formattedValue: `${forecastSummary.warningCount} bahan`,
    },
    {
      id: 'safe',
      label: 'Aman',
      value: forecastSummary.safeCount,
      sharePct: (forecastSummary.safeCount / totalForecastCount) * 100,
      color: '#34d399',
      formattedValue: `${forecastSummary.safeCount} bahan`,
    },
  ];

  const restockCandidates = forecastSummary.rows.filter(
    (item) => item.recommendedRestockQty > 0
  );
  const visibleRestock = showAllRestock
    ? restockCandidates
    : restockCandidates.slice(0, 5);
  const maxRestockCost = Math.max(
    1,
    ...restockCandidates.map((r) => r.estimatedRestockCost)
  );

  const methodColors: Record<Order['paymentMethod'], string> = {
    qris: '#1c1917',
    cash: '#047857',
    transfer: '#b45309',
  };

  const paymentSlices: DonutSlice[] = recentOrdersSummary.paymentMix.map((m) => ({
    id: m.method,
    label: m.label,
    value: m.count,
    sharePct: m.countSharePct,
    color: methodColors[m.method],
    formattedValue: `${m.count} transaksi (${formatCompactRupiah(m.amount)})`,
  }));

  const focusedPaymentId =
    hoveredPayment ?? (paymentFilter !== 'all' ? paymentFilter : null);
  const focusedPaymentSlice =
    paymentSlices.find((s) => s.id === focusedPaymentId) ?? null;

  const handleTogglePayment = (id: string) => {
    const method = id as Order['paymentMethod'];
    onChangePaymentFilter(paymentFilter === method ? 'all' : method);
  };

  return (
    <div className="space-y-8">
      {/* Full-width Menu Profitability Section */}
      <section
        aria-label="Grafik Keuntungan Kotor per Menu"
        className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-7"
      >
        <div className="flex flex-col gap-4 pb-4 border-b border-stone-200">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-bold text-stone-900 tracking-tight">
                Keuntungan Kotor per Menu
              </h2>
              <p className="text-sm sm:text-base text-stone-600 mt-1 leading-relaxed">
                Perbandingan harga jual dengan modal bahan pada resep aktif.
              </p>
            </div>
            <InfoTooltip
              label="Penjelasan cara hitung keuntungan kotor menu"
              content="Keuntungan kotor dihitung dari harga jual dikurangi modal bahan sesuai takaran resep aktif. Angka ini belum memotong diskon, komisi Online Delivery 20%, dan biaya kemasan tambahan."
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div
              className="inline-flex flex-wrap gap-1 rounded-xl bg-stone-100 p-1 border border-stone-200"
              role="group"
              aria-label="Mode tampilan keuntungan menu"
            >
              {(
                [
                  { id: 'margin', label: 'Persen Untung (%)' },
                  { id: 'price-hpp', label: 'Harga vs Modal Bahan' },
                  { id: 'category', label: 'Per Kategori' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={menuMode === tab.id}
                  onClick={() => setMenuMode(tab.id)}
                  className={`min-h-[44px] cursor-pointer rounded-lg px-3.5 py-2 text-sm font-semibold transition motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 ${
                    menuMode === tab.id
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900 active:bg-stone-200/70'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
              aria-label={
                sortDir === 'asc'
                  ? 'Urutan dari terendah, klik untuk ubah ke tertinggi'
                  : 'Urutan dari tertinggi, klik untuk ubah ke terendah'
              }
              className="min-h-[44px] cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-50 active:bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 transition motion-reduce:transition-none"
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

        {/* 3-Column Summary Highlight Row (hairline dividers, no nested boxes) */}
        {menuSummary.menus.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-stone-200 py-4 border-b border-stone-200 tabular-nums">
            <div className="pb-3 sm:pb-0 sm:pr-5 min-w-0">
              <p className="text-xs font-semibold text-stone-600">Rata-rata Untung Kotor</p>
              <p
                className={`mt-1 text-xl sm:text-2xl font-bold tracking-tight ${
                  avgMarginTight ? 'text-amber-800' : 'text-emerald-700'
                }`}
              >
                {formatPercent(menuSummary.avgGrossMarginPct)}
              </p>
              <p className="mt-0.5 text-xs sm:text-sm text-stone-600">
                {menuSummary.activeCount} menu aktif
              </p>
            </div>

            <div className="py-3 sm:py-0 sm:px-5 min-w-0">
              <p className="text-xs font-semibold text-stone-600">Untung Tertinggi</p>
              <p className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-emerald-700">
                {highestMenu ? formatPercent(highestMenu.grossMarginPct) : 'Belum ada data'}
              </p>
              <p
                className="mt-0.5 text-sm font-semibold text-stone-900 truncate"
                title={highestMenu?.name}
              >
                {highestMenu ? highestMenu.name : 'Tambahkan resep aktif'}
              </p>
            </div>

            <div className="pt-3 sm:pt-0 sm:pl-5 min-w-0">
              <p className="text-xs font-semibold text-stone-600">
                {lowestMenu && lowestMenu.grossMarginPct < 65
                  ? 'Paling Tipis (Perlu Evaluasi)'
                  : 'Untung Paling Tipis'}
              </p>
              <p className={`mt-1 text-xl sm:text-2xl font-bold tracking-tight ${lowestMarginTone}`}>
                {lowestMenu ? formatPercent(lowestMenu.grossMarginPct) : 'Belum ada data'}
              </p>
              <p
                className="mt-0.5 text-sm font-semibold text-stone-900 truncate"
                title={lowestMenu?.name}
              >
                {lowestMenu ? lowestMenu.name : 'Tambahkan resep aktif'}
              </p>
            </div>
          </div>
        )}

        {/* Chart Area */}
        {menuSummary.menus.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-stone-300 py-12 text-center">
            <p className="text-base font-semibold text-stone-800">
              Belum ada data menu dan resep yang tercatat.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('recipes')}
              className="mt-3 min-h-[44px] cursor-pointer rounded-xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-900 hover:bg-stone-50 active:bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 transition motion-reduce:transition-none"
            >
              Tambah Resep Menu
            </button>
          </div>
        ) : menuMode === 'category' ? (
          <div className="mt-5 space-y-3">
            {/* Desktop axis header */}
            <div className="hidden sm:grid sm:grid-cols-12 gap-3 text-xs font-semibold text-stone-600 tabular-nums">
              <div className="col-span-4 lg:col-span-3">Kategori Menu</div>
              <div className="col-span-6 lg:col-span-7 relative h-5">
                <span className="absolute left-0">0%</span>
                <span className="hidden md:inline absolute -translate-x-1/2" style={{ left: '50%' }}>
                  50%
                </span>
                <span
                  className="absolute -translate-x-1/2 text-amber-800 font-bold whitespace-nowrap"
                  style={{ left: '65%' }}
                >
                  Target 65%
                </span>
                <span className="absolute right-0">100%</span>
              </div>
              <div className="col-span-2 text-right">Rata-rata</div>
            </div>

            {/* Mobile full-width axis scale */}
            <div className="sm:hidden relative h-5 text-xs font-semibold text-stone-600 tabular-nums px-1">
              <span className="absolute left-0">0%</span>
              <span
                className="absolute -translate-x-1/2 text-amber-800 font-bold whitespace-nowrap"
                style={{ left: '65%' }}
              >
                Target 65%
              </span>
              <span className="absolute right-0">100%</span>
            </div>

            {sortedCategories.map((cat) => {
              const isTight = cat.avgGrossMarginPct < 65;
              return (
                <div
                  key={cat.category}
                  className="rounded-xl bg-stone-50 px-4 py-3.5 border border-stone-200/80 flex flex-col gap-2.5 sm:grid sm:grid-cols-12 sm:items-center sm:gap-3"
                >
                  <div className="flex items-baseline justify-between gap-2 sm:block sm:col-span-4 lg:col-span-3 min-w-0">
                    <div className="min-w-0">
                      <p className="text-sm sm:text-base font-bold text-stone-900 truncate">
                        {cat.category}
                      </p>
                      <p className="text-xs sm:text-sm text-stone-600 tabular-nums">
                        {cat.menuCount} menu &middot; rata-rata jual {formatRupiah(cat.avgPrice)}
                      </p>
                    </div>
                    <div className="sm:hidden text-right tabular-nums shrink-0">
                      <p
                        className={`text-base font-bold ${
                          isTight ? 'text-amber-800' : 'text-emerald-700'
                        }`}
                      >
                        {formatPercent(cat.avgGrossMarginPct)}
                      </p>
                      <p className="text-xs text-stone-600">
                        {formatPercent(cat.minMarginPct, 0)} - {formatPercent(cat.maxMarginPct, 0)}
                      </p>
                    </div>
                  </div>

                  <div className="sm:col-span-6 lg:col-span-7 relative h-7 flex items-center">
                    <div className="absolute inset-x-0 h-3.5 rounded-full bg-stone-200" />
                    <div
                      className={`relative z-10 h-3.5 rounded-full ${
                        isTight ? 'bg-amber-700' : 'bg-emerald-700'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(4, cat.avgGrossMarginPct))}%` }}
                    />
                    <div
                      className="absolute z-20 h-1 bg-stone-900 rounded-full"
                      style={{
                        left: `${Math.max(0, cat.minMarginPct)}%`,
                        width: `${Math.max(1.5, cat.maxMarginPct - cat.minMarginPct)}%`,
                      }}
                      title={`Rentang untung kotor ${formatPercent(cat.minMarginPct)} sampai ${formatPercent(cat.maxMarginPct)}`}
                    />
                    <span
                      className="pointer-events-none absolute top-0 bottom-0 z-20 border-l-2 border-dashed border-amber-800"
                      style={{ left: '65%' }}
                      aria-hidden="true"
                    />
                  </div>

                  <div className="hidden sm:block sm:col-span-2 text-right tabular-nums">
                    <p
                      className={`text-base font-bold ${
                        isTight ? 'text-amber-800' : 'text-emerald-700'
                      }`}
                    >
                      {formatPercent(cat.avgGrossMarginPct)}
                    </p>
                    <p className="text-xs text-stone-600">
                      {formatPercent(cat.minMarginPct, 0)} - {formatPercent(cat.maxMarginPct, 0)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="mt-5">
            {/* Desktop axis header */}
            <div className="hidden sm:grid sm:grid-cols-12 items-end gap-3 pb-2.5 text-xs font-semibold text-stone-600 tabular-nums">
              <div className="col-span-4 lg:col-span-3">Nama Menu</div>
              <div className="col-span-6 lg:col-span-7 relative h-5">
                {menuMode === 'margin' ? (
                  <>
                    <span className="absolute left-0">0%</span>
                    <span
                      className="hidden md:inline absolute -translate-x-1/2"
                      style={{ left: '50%' }}
                    >
                      50%
                    </span>
                    <span
                      className="absolute -translate-x-1/2 text-amber-800 font-bold whitespace-nowrap"
                      style={{ left: '65%' }}
                    >
                      Target 65%
                    </span>
                    <span className="absolute right-0">100%</span>
                  </>
                ) : (
                  <>
                    <span className="absolute left-0">Rp 0</span>
                    <span
                      className="hidden md:inline absolute -translate-x-1/2"
                      style={{ left: '50%' }}
                    >
                      {formatRupiah(maxPrice / 2)}
                    </span>
                    <span className="absolute right-0">{formatRupiah(maxPrice)}</span>
                  </>
                )}
              </div>
              <div className="col-span-2 text-right">
                {menuMode === 'margin' ? 'Untung Kotor' : 'Harga Jual'}
              </div>
            </div>

            {/* Mobile full-width axis scale */}
            <div className="sm:hidden relative h-5 mb-2 text-xs font-semibold text-stone-600 tabular-nums px-1">
              {menuMode === 'margin' ? (
                <>
                  <span className="absolute left-0">0%</span>
                  <span
                    className="absolute -translate-x-1/2 text-amber-800 font-bold whitespace-nowrap"
                    style={{ left: '65%' }}
                  >
                    Target 65%
                  </span>
                  <span className="absolute right-0">100%</span>
                </>
              ) : (
                <>
                  <span className="absolute left-0">Rp 0</span>
                  <span className="absolute right-0">{formatRupiah(maxPrice)}</span>
                </>
              )}
            </div>

            <div className="divide-y divide-stone-100">
              {visibleMenus.map((menu) => {
                const isSelected = inspectedMenu?.id === menu.id;
                const isTight = menu.grossMarginPct < 65;
                const totalBarPct = Math.min(100, Math.max(6, (menu.price / maxPrice) * 100));
                const hppPartPct =
                  menu.price > 0 ? Math.min(100, (menu.hpp / menu.price) * 100) : 0;

                return (
                  <button
                    key={menu.id}
                    type="button"
                    aria-pressed={isSelected}
                    onMouseEnter={() => setActiveMenuId(menu.id)}
                    onFocus={() => setActiveMenuId(menu.id)}
                    onClick={() => setActiveMenuId(menu.id)}
                    className={`w-full min-h-[48px] cursor-pointer rounded-xl px-3 py-2.5 text-left transition motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 flex flex-col gap-2 sm:grid sm:grid-cols-12 sm:items-center sm:gap-3 ${
                      isSelected
                        ? 'bg-stone-100 ring-1 ring-stone-300'
                        : 'hover:bg-stone-50 active:bg-stone-100'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2 sm:block sm:col-span-4 lg:col-span-3 min-w-0">
                      <div className="min-w-0">
                        <span className="block truncate text-sm sm:text-base font-semibold text-stone-900">
                          {menu.name}
                        </span>
                        <span className="block text-xs text-stone-600 truncate">
                          {menu.category}
                        </span>
                      </div>

                      <div className="sm:hidden shrink-0 text-right tabular-nums">
                        {menuMode === 'margin' ? (
                          <span
                            className={`text-sm font-bold ${
                              isTight ? 'text-amber-800' : 'text-emerald-700'
                            }`}
                          >
                            {formatPercent(menu.grossMarginPct)}
                          </span>
                        ) : (
                          <span className="text-sm font-bold text-stone-900">
                            {formatRupiah(menu.price)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="w-full sm:col-span-6 lg:col-span-7 relative h-7 flex items-center">
                      <div className="absolute inset-x-0 h-3.5 rounded-full bg-stone-100 border border-stone-200/70" />
                      <span
                        className="pointer-events-none absolute top-0 bottom-0 border-l border-stone-200"
                        style={{ left: '50%' }}
                        aria-hidden="true"
                      />

                      {menuMode === 'margin' ? (
                        <>
                          <div
                            className={`relative z-10 h-3.5 rounded-r-full transition-all duration-300 motion-reduce:transition-none ${
                              isTight ? 'bg-amber-700' : 'bg-emerald-700'
                            }`}
                            style={{
                              width: `${Math.min(100, Math.max(4, menu.grossMarginPct))}%`,
                            }}
                          />
                          <span
                            className="pointer-events-none absolute top-0 bottom-0 z-20 border-l-2 border-dashed border-amber-800"
                            style={{ left: '65%' }}
                            aria-hidden="true"
                          />
                        </>
                      ) : (
                        <div
                          className="relative z-10 h-4 rounded-r-lg overflow-hidden flex transition-all duration-300 motion-reduce:transition-none"
                          style={{ width: `${totalBarPct}%` }}
                        >
                          <div
                            className="h-full bg-amber-700"
                            style={{ width: `${hppPartPct}%` }}
                          />
                          <div
                            className="h-full bg-emerald-700"
                            style={{ width: `${Math.max(0, 100 - hppPartPct)}%` }}
                          />
                        </div>
                      )}
                    </div>

                    <div className="hidden sm:block sm:col-span-2 text-right tabular-nums">
                      {menuMode === 'margin' ? (
                        <span
                          className={`text-sm sm:text-base font-bold ${
                            isTight ? 'text-amber-800' : 'text-emerald-700'
                          }`}
                        >
                          {formatPercent(menu.grossMarginPct)}
                        </span>
                      ) : (
                        <span className="text-sm sm:text-base font-bold text-stone-900">
                          {formatRupiah(menu.price)}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Selected Menu Plain-Indonesian Summary Strip + Compact Catalog Footer */}
        {menuSummary.menus.length > 0 && (
          <>
            <div className="mt-5 rounded-xl bg-stone-50 border border-stone-200 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm sm:text-base tabular-nums">
              {inspectedMenu && menuMode !== 'category' ? (
                <p className="text-stone-700 leading-relaxed">
                  <strong className="text-stone-900">{inspectedMenu.name}:</strong> Dijual{' '}
                  <strong className="text-stone-900">{formatRupiah(inspectedMenu.price)}</strong>,
                  modal bahan{' '}
                  <strong className="text-amber-800">{formatRupiah(inspectedMenu.hpp)}</strong>,
                  untung kotor{' '}
                  <strong
                    className={
                      inspectedMenu.grossMarginPct < 65 ? 'text-amber-800' : 'text-emerald-700'
                    }
                  >
                    {formatRupiah(inspectedMenu.grossProfit)} (
                    {formatPercent(inspectedMenu.grossMarginPct)})
                  </strong>
                  {inspectedMenu.grossMarginPct < 65 ? ' (di bawah target 65%).' : '.'}
                </p>
              ) : (
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-stone-700">
                  <span className="inline-flex items-center gap-2">
                    <span className="h-3 w-3 rounded-full bg-emerald-700 shrink-0" aria-hidden="true" />
                    Rata-rata untung kategori
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <span className="h-1 w-4 rounded-full bg-stone-900 shrink-0" aria-hidden="true" />
                    Rentang terendah ke tertinggi
                  </span>
                </div>
              )}

              {menuMode === 'price-hpp' && (
                <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-stone-700">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-700 shrink-0" aria-hidden="true" />
                    Modal Bahan
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-700 shrink-0" aria-hidden="true" />
                    Untung Kotor
                  </span>
                </div>
              )}

              {menuMode === 'margin' && inspectedMenu && (
                <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-stone-700">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-700 shrink-0" aria-hidden="true" />
                    Di atas target (&ge;65%)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-700 shrink-0" aria-hidden="true" />
                    Perlu dipantau (&lt;65%)
                  </span>
                </div>
              )}
            </div>

            <div className="mt-4 pt-4 border-t border-stone-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <p className="text-sm text-stone-600 tabular-nums">{footerSummaryText}</p>
              <button
                type="button"
                onClick={() => onNavigate('recipes')}
                className="min-h-[44px] w-full sm:w-auto cursor-pointer inline-flex items-center justify-center rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-stone-800 active:bg-stone-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 transition motion-reduce:transition-none shrink-0"
              >
                Lihat Semua {menuSummary.menus.length} Menu
              </button>
            </div>
          </>
        )}
      </section>

      {/* 2-Column Operational Band: Restock Priority + Payment Method Mix */}
      <section
        aria-label="Bahan Prioritas untuk Dipesan dan Cara Bayar Pelanggan"
        className="grid grid-cols-1 lg:grid-cols-2 gap-6"
      >
        {/* Left: Dark Roastery Restock Priority Card */}
        <div className="rounded-2xl bg-stone-900 p-5 sm:p-7 text-stone-50 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
                  Bahan Prioritas untuk Dipesan
                </h2>
                <p className="text-sm text-stone-300 mt-1">
                  Perkiraan kebutuhan 14 hari ke pusat Palembang
                </p>
              </div>
              <InfoTooltip
                label="Penjelasan cara hitung perkiraan pesan bahan"
                dark
                content="Perkiraan otomatis dari rata-rata pemakaian harian selama 14 hari ditambah batas aman stok, lalu dikurangi sisa stok saat ini (bukan perhitungan AI atau ML). Untuk susu dan bahan segar, sesuaikan jumlah pesan dengan masa simpan sekitar 14 hari."
              />
            </div>

            {/* Urgency Ring + Budget Summary */}
            <div className="mt-5 flex flex-col sm:flex-row items-center gap-5 pb-5 border-b border-stone-800">
              <DonutChart
                slices={urgencySlices}
                size={112}
                strokeWidth={14}
                centerPrimary={`${forecastSummary.criticalCount}`}
                centerSecondary="Kritis"
                ariaLabel={`Status kebutuhan pesan bahan: ${forecastSummary.criticalCount} kritis, ${forecastSummary.warningCount} waspada, ${forecastSummary.safeCount} aman`}
                dark
                compactCenter
              />

              <div className="min-w-0 flex-1 text-center sm:text-left space-y-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-stone-300">
                    Perkiraan Biaya Belanja
                  </p>
                  <p className="text-2xl sm:text-3xl font-bold text-amber-200 tabular-nums mt-0.5">
                    {formatRupiah(forecastSummary.totalEstimatedRestockCost)}
                  </p>
                </div>
                <div className="flex flex-wrap justify-center sm:justify-start gap-x-4 gap-y-1 text-xs font-semibold tabular-nums">
                  <span className="inline-flex items-center gap-1.5 text-rose-200">
                    <span className="h-2 w-2 rounded-full bg-rose-400" aria-hidden="true" />
                    {forecastSummary.criticalCount} Kritis
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-amber-200">
                    <span className="h-2 w-2 rounded-full bg-amber-400" aria-hidden="true" />
                    {forecastSummary.warningCount} Waspada
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-emerald-200">
                    <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
                    {forecastSummary.safeCount} Aman
                  </span>
                </div>
              </div>
            </div>

            {/* Priority Ranked Bars */}
            <div className="mt-5 space-y-4">
              {visibleRestock.length === 0 ? (
                <p className="py-8 text-center text-sm text-stone-300">
                  Semua bahan masih mencukupi target stok 14 hari.
                </p>
              ) : (
                visibleRestock.map((item) => {
                  const costWidthPct = Math.min(
                    100,
                    Math.max(8, (item.estimatedRestockCost / maxRestockCost) * 100)
                  );
                  const isCritical = item.urgency === 'critical';

                  return (
                    <div key={item.ingredientId} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2 text-sm sm:text-base">
                        <div className="min-w-0 flex items-center gap-2">
                          <span
                            className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                              isCritical ? 'bg-rose-400' : 'bg-amber-400'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="font-semibold text-white truncate">
                            {item.ingredientName}
                          </span>
                        </div>
                        <span className="shrink-0 font-bold text-amber-200 tabular-nums text-sm">
                          +{formatDecimal(item.recommendedRestockQty, 0)} {item.unit}
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        <span
                          className={`w-28 text-xs font-medium tabular-nums shrink-0 ${
                            isCritical ? 'text-rose-200' : 'text-amber-200'
                          }`}
                        >
                          {isCritical ? 'Kritis' : 'Waspada'} &middot; ~
                          {formatDecimal(item.daysUntilDepleted, 1)} hr
                        </span>
                        <div className="h-2 flex-1 rounded-full bg-stone-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              isCritical ? 'bg-rose-400' : 'bg-amber-400'
                            }`}
                            style={{ width: `${costWidthPct}%` }}
                          />
                        </div>
                        <span className="w-24 text-right text-xs font-semibold text-stone-200 tabular-nums shrink-0">
                          {formatCompactRupiah(item.estimatedRestockCost)}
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
                className="mt-4 min-h-[44px] w-full cursor-pointer rounded-xl border border-stone-700 px-3 py-2 text-sm font-semibold text-amber-200 hover:bg-stone-800 active:bg-stone-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200 transition motion-reduce:transition-none"
              >
                {showAllRestock
                  ? 'Ringkas ke 5 Prioritas Teratas'
                  : `Lihat Semua (${restockCandidates.length} Bahan)`}
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('forecast')}
            className="mt-6 min-h-[46px] w-full cursor-pointer rounded-xl bg-white text-stone-900 py-2.5 px-4 text-sm sm:text-base font-bold hover:bg-stone-100 active:bg-stone-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200 transition motion-reduce:transition-none flex items-center justify-center"
          >
            Buka Jadwal Pesan Bahan
          </button>
        </div>

        {/* Right: Cross-Filtering Payment Method Donut */}
        <div className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-7 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-stone-900 tracking-tight">
                  Cara Bayar Pelanggan
                </h2>
                <p className="text-sm sm:text-base text-stone-600 mt-1 leading-relaxed">
                  Dari {recentOrdersSummary.sampleCount} transaksi terbaru. Klik metode bayar untuk
                  menyaring daftar transaksi di bawah.
                </p>
              </div>
              <InfoTooltip
                label="Penjelasan cara bayar pelanggan"
                content="Rincian cara bayar diambil dari maksimal 50 transaksi terbaru yang tersimpan di sistem (mencakup semua status pesanan). Klik potongan grafik atau tombol metode bayar untuk menyaring daftar transaksi di bawah."
              />
            </div>

            {paymentFilter !== 'all' && (
              <div className="mt-3">
                <button
                  type="button"
                  onClick={() => onChangePaymentFilter('all')}
                  className="min-h-[44px] cursor-pointer inline-flex items-center gap-2 rounded-xl bg-stone-900 px-3.5 py-2 text-sm font-semibold text-white hover:bg-stone-800 active:bg-stone-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 transition motion-reduce:transition-none"
                >
                  <span>Saringan aktif: {PAYMENT_METHOD_LABELS[paymentFilter]}</span>
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}

            <div className="mt-6 flex flex-col items-center gap-6">
              <DonutChart
                slices={paymentSlices}
                size={196}
                strokeWidth={26}
                centerPrimary={
                  focusedPaymentSlice
                    ? formatPercent(focusedPaymentSlice.sharePct, 0)
                    : `${recentOrdersSummary.sampleCount}`
                }
                centerSecondary={focusedPaymentSlice ? focusedPaymentSlice.label : 'Transaksi'}
                ariaLabel={`Cara bayar pelanggan: ${recentOrdersSummary.paymentMix
                  .map((m) => `${m.label} ${formatPercent(m.countSharePct, 0)}`)
                  .join(', ')}`}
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
                      className={`min-h-[48px] flex w-full flex-wrap cursor-pointer items-center justify-between gap-x-3 gap-y-1 rounded-xl border px-4 py-2.5 text-left text-sm sm:text-base transition motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 ${
                        isSelected
                          ? 'border-stone-900 bg-stone-900 text-white'
                          : 'border-stone-200 bg-stone-50 text-stone-900 hover:bg-stone-100 active:bg-stone-200/70'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5 font-bold">
                        <span
                          className="h-3 w-3 rounded-full shrink-0"
                          style={{
                            backgroundColor: isSelected ? '#fde68a' : methodColors[item.method],
                          }}
                          aria-hidden="true"
                        />
                        {item.label}
                      </span>
                      <span className="tabular-nums text-right text-sm">
                        <strong>{item.count} transaksi</strong>{' '}
                        <span className={isSelected ? 'text-stone-300' : 'text-stone-600'}>
                          ({formatPercent(item.countSharePct, 0)})
                        </span>
                        <span
                          className={`ml-2 font-semibold ${
                            isSelected ? 'text-amber-200' : 'text-stone-700'
                          }`}
                        >
                          {formatRupiah(item.amount)}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-stone-200 flex flex-wrap items-center justify-between gap-2 text-sm text-stone-700 tabular-nums">
            <span>
              Total nilai transaksi:{' '}
              <strong className="text-stone-900">
                {formatRupiah(recentOrdersSummary.sampleTotalAmount)}
              </strong>
            </span>
            <span>
              Rata-rata untung kotor:{' '}
              <strong className="text-emerald-700">
                {formatPercent(recentOrdersSummary.sampleGrossMarginPct)}
              </strong>
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
