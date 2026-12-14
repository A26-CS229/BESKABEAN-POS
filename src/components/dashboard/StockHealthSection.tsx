'use client';

import React, { useState } from 'react';
import { PackageCheck } from 'lucide-react';
import { InfoTooltip } from './ChartPrimitives';
import {
  formatDecimal,
  formatRupiah,
  INGREDIENT_CATEGORY_LABELS,
  type StockHealthRow,
  type StockHealthSummary,
} from './dashboardMetrics';

export interface StockHealthSectionProps {
  stockSummary: StockHealthSummary;
  onNavigate: (tab: string) => void;
}

type StockChartMode = 'rop' | 'days';

interface StatusTone {
  bar: string;
  text: string;
  badge: string;
  tag: string;
}

const TOP_URGENT_LIMIT = 5;
const DAYS_MAX = 10;

function getStatusTone(row: StockHealthRow, mode: StockChartMode): StatusTone {
  if (mode === 'rop') {
    if (row.severity === 'emergency') {
      return {
        bar: '#be123c',
        text: 'text-rose-700',
        badge: 'border-rose-200 bg-rose-50 text-rose-800',
        tag: 'Kritis',
      };
    }
    if (row.severity === 'low') {
      return {
        bar: '#b45309',
        text: 'text-amber-800',
        badge: 'border-amber-200 bg-amber-50 text-amber-900',
        tag: 'Menipis',
      };
    }
    return {
      bar: '#047857',
      text: 'text-emerald-800',
      badge: 'border-emerald-200 bg-emerald-50 text-emerald-800',
      tag: 'Aman',
    };
  }

  if (row.daysUntilDepleted === null) {
    return {
      bar: '#57534e',
      text: 'text-stone-700',
      badge: 'border-stone-300 bg-stone-100 text-stone-700',
      tag: 'Belum terukur',
    };
  }

  if (row.daysUntilDepleted <= 2.5) {
    return {
      bar: '#be123c',
      text: 'text-rose-700',
      badge: 'border-rose-200 bg-rose-50 text-rose-800',
      tag: 'Kritis',
    };
  }

  if (row.daysUntilDepleted <= 5) {
    return {
      bar: '#b45309',
      text: 'text-amber-800',
      badge: 'border-amber-200 bg-amber-50 text-amber-900',
      tag: 'Waspada',
    };
  }

  return {
    bar: '#047857',
    text: 'text-emerald-800',
    badge: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    tag: 'Aman',
  };
}

export default function StockHealthSection({
  stockSummary,
  onNavigate,
}: StockHealthSectionProps) {
  const [chartMode, setChartMode] = useState<StockChartMode>('rop');
  const [activeIngId, setActiveIngId] = useState<string | null>(null);

  const sortedChartRows = [...stockSummary.rows].sort((a, b) => {
    if (chartMode === 'days') {
      return (
        (a.daysUntilDepleted ?? Number.POSITIVE_INFINITY) -
        (b.daysUntilDepleted ?? Number.POSITIVE_INFINITY)
      );
    }
    return 0;
  });

  const topChartRows = sortedChartRows.slice(0, TOP_URGENT_LIMIT);
  const isTruncated = stockSummary.totalCount > topChartRows.length;

  const inspectedRow: StockHealthRow | null =
    topChartRows.find((r) => r.ingredient.id === activeIngId) ??
    topChartRows[0] ??
    null;

  const inspectedTone = inspectedRow ? getStatusTone(inspectedRow, chartMode) : null;

  const isNeedsUrgentOrder =
    inspectedRow !== null &&
    (inspectedRow.severity === 'emergency' ||
      (inspectedRow.daysUntilDepleted !== null && inspectedRow.daysUntilDepleted <= 2.5));

  const isNeedsSoonOrder =
    inspectedRow !== null &&
    !isNeedsUrgentOrder &&
    (inspectedRow.severity === 'low' ||
      (inspectedRow.daysUntilDepleted !== null && inspectedRow.daysUntilDepleted <= 5));

  return (
    <section
      aria-label="Kondisi Stok Bahan dan Perkiraan Sisa Hari Pakai"
      className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-7"
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="flex items-start gap-1.5 min-w-0">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-stone-900 tracking-tight">
              {chartMode === 'rop'
                ? 'Stok Bahan Dibanding Batas Aman'
                : 'Perkiraan Sisa Hari Pakai Stok'}
            </h2>
            <p className="text-sm sm:text-base text-stone-600 mt-1 leading-relaxed">
              {chartMode === 'rop'
                ? isTruncated
                  ? `Ringkasan ${TOP_URGENT_LIMIT} bahan paling prioritas dibanding batas aman (100%). Bahan di bawah 65% masuk zona kritis.`
                  : 'Posisi stok fisik tiap bahan dibanding batas aman (100%). Bahan di bawah 65% masuk zona kritis.'
                : isTruncated
                  ? `Ringkasan ${TOP_URGENT_LIMIT} bahan paling cepat habis berdasarkan rata-rata pemakaian harian di outlet.`
                  : 'Perkiraan berapa hari lagi stok bertahan berdasarkan rata-rata pemakaian harian di outlet.'}
            </p>
          </div>
          <InfoTooltip
            label="Penjelasan cara hitung kondisi stok"
            content="Status dihitung dari stok fisik dibanding batas aman (titik pesan ulang / ROP), karena data stok terpesan belum tersedia di ringkasan ini. Zona merah berarti stok 65% atau kurang (kritis), kuning di atas 65% sampai 100% (mulai menipis), dan hijau di atas 100% (aman). Pada mode Sisa Hari Pakai, perkiraan otomatis membagi stok fisik dengan rata-rata pemakaian harian: 2,5 hari atau kurang masuk kritis, hingga 5 hari waspada, dan di atas 5 hari aman."
          />
        </div>

        {/* Chart Mode Switch */}
        <div
          className="grid grid-cols-2 sm:inline-flex shrink-0 rounded-xl bg-stone-100 p-1 border border-stone-200"
          role="group"
          aria-label="Pilih mode tampilan grafik stok"
        >
          <button
            type="button"
            aria-pressed={chartMode === 'rop'}
            onClick={() => setChartMode('rop')}
            className={`min-h-[44px] cursor-pointer flex items-center justify-center rounded-lg px-3 sm:px-4 py-2 text-sm font-semibold leading-snug text-center transition motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 ${
              chartMode === 'rop'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-700 hover:text-stone-900'
            }`}
          >
            Dibanding Batas Aman
          </button>
          <button
            type="button"
            aria-pressed={chartMode === 'days'}
            onClick={() => setChartMode('days')}
            className={`min-h-[44px] cursor-pointer flex items-center justify-center rounded-lg px-3 sm:px-4 py-2 text-sm font-semibold leading-snug text-center transition motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 ${
              chartMode === 'days'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-700 hover:text-stone-900'
            }`}
          >
            Sisa Hari Pakai
          </button>
        </div>
      </div>

      {/* 1-Line Status Summary Counts & Zone Legend */}
      <div
        className="mt-5 pb-4 border-b border-stone-200 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs sm:text-sm text-stone-700"
        aria-label="Ringkasan status stok bahan dan keterangan warna zona"
      >
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 tabular-nums">
          <span className="inline-flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-700 shrink-0" aria-hidden="true" />
            <span>
              <strong className="font-semibold text-rose-700">Kritis:</strong>{' '}
              <strong className="font-bold text-stone-900">{stockSummary.emergencyCount}</strong>
            </span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-700 shrink-0" aria-hidden="true" />
            <span>
              <strong className="font-semibold text-amber-800">Menipis:</strong>{' '}
              <strong className="font-bold text-stone-900">{stockSummary.warningOnlyLowCount}</strong>
            </span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-700 shrink-0" aria-hidden="true" />
            <span>
              <strong className="font-semibold text-emerald-800">Aman:</strong>{' '}
              <strong className="font-bold text-stone-900">{stockSummary.safeCount}</strong>
            </span>
          </span>
        </div>

        <p className="text-xs sm:text-sm text-stone-600">
          {chartMode === 'rop'
            ? 'Merah: pesan segera, Kuning: mulai menipis, Hijau: stok cukup.'
            : 'Merah: sisa maks. 2,5 hari, Kuning: hingga 5 hari, Hijau: lebih dari 5 hari.'}
        </p>
      </div>

      {/* Top 5 Bullet / Runway Chart */}
      {topChartRows.length === 0 ? (
        <div className="mt-6 flex flex-col items-center justify-center rounded-xl border border-dashed border-stone-300 px-4 py-12 text-center">
          <PackageCheck className="h-8 w-8 text-stone-600 mb-2.5" aria-hidden="true" />
          <p className="text-base font-semibold text-stone-800">
            Belum ada data bahan baku yang tercatat.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="mt-4 min-h-[44px] cursor-pointer rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-stone-800 active:bg-stone-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 transition motion-reduce:transition-none"
          >
            Buka Halaman Inventaris
          </button>
        </div>
      ) : (
        <div className="mt-4">
          {/* Axis Header aligned to the exact bullet track width */}
          <div className="px-2.5 sm:px-3 pb-2.5 text-xs font-semibold text-stone-700 tabular-nums lg:grid lg:grid-cols-[13rem_1fr_6rem] xl:grid-cols-[14rem_1fr_6.5rem] lg:items-end lg:gap-4">
            <div className="hidden lg:block">Nama Bahan</div>
            <div className="relative h-9 xl:h-6">
              {chartMode === 'rop' ? (
                <>
                  <span className="absolute bottom-0 left-0">0%</span>
                  <span
                    className="absolute bottom-0 -translate-x-1/2 flex flex-col items-center leading-tight xl:flex-row xl:gap-1 whitespace-nowrap text-rose-700 font-bold"
                    style={{ left: '43.33%' }}
                  >
                    <span>65%</span>{' '}
                    <span>(Kritis)</span>
                  </span>
                  <span
                    className="absolute bottom-0 -translate-x-1/2 flex flex-col items-center leading-tight xl:flex-row xl:gap-1 whitespace-nowrap text-stone-900 font-bold"
                    style={{ left: '66.67%' }}
                  >
                    <span>100%</span>{' '}
                    <span>(Batas Aman)</span>
                  </span>
                  <span className="absolute bottom-0 right-0">150%</span>
                </>
              ) : (
                <>
                  <span className="absolute bottom-0 left-0">0 hr</span>
                  <span
                    className="absolute bottom-0 -translate-x-1/2 flex flex-col items-center leading-tight xl:flex-row xl:gap-1 whitespace-nowrap text-rose-700 font-bold"
                    style={{ left: '25%' }}
                  >
                    <span>2,5 hr</span>{' '}
                    <span>(Kritis)</span>
                  </span>
                  <span
                    className="absolute bottom-0 -translate-x-1/2 flex flex-col items-center leading-tight xl:flex-row xl:gap-1 whitespace-nowrap text-amber-800 font-bold"
                    style={{ left: '50%' }}
                  >
                    <span>5 hr</span>{' '}
                    <span>(Waspada)</span>
                  </span>
                  <span className="absolute bottom-0 right-0">10+ hr</span>
                </>
              )}
            </div>
            <div className="hidden lg:block text-right">
              {chartMode === 'rop' ? '% Batas Aman' : 'Sisa Hari'}
            </div>
          </div>

          {/* Spacious Chart Rows (Top 5 Priority) */}
          <div className="divide-y divide-stone-100">
            {topChartRows.map((row) => {
              const isSelected = inspectedRow?.ingredient.id === row.ingredient.id;
              const statusTone = getStatusTone(row, chartMode);

              const barWidthPct =
                chartMode === 'rop'
                  ? row.barWidthPercent
                  : row.daysUntilDepleted !== null
                    ? Math.min(100, Math.max(3, (row.daysUntilDepleted / DAYS_MAX) * 100))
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
                  className={`grid w-full min-h-[52px] cursor-pointer grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[13rem_1fr_6rem] xl:grid-cols-[14rem_1fr_6.5rem] items-center gap-x-3 gap-y-2 lg:gap-4 rounded-xl px-2.5 sm:px-3 py-3 text-left transition motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 ${
                    isSelected
                      ? 'bg-stone-100 ring-1 ring-inset ring-stone-300'
                      : 'hover:bg-stone-50 active:bg-stone-100'
                  }`}
                >
                  {/* Ingredient Name + Status Text (Never color alone) */}
                  <div className="col-start-1 row-start-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: statusTone.bar }}
                        aria-hidden="true"
                      />
                      <span className="truncate text-sm sm:text-base font-semibold text-stone-900">
                        {row.ingredient.name}
                      </span>
                    </div>
                    <p className="pl-4.5 mt-0.5 text-xs sm:text-sm text-stone-600 tabular-nums truncate">
                      {formatDecimal(row.ingredient.stock, 1)} {row.ingredient.unit} &middot;{' '}
                      <span className={`font-semibold ${statusTone.text}`}>{statusTone.tag}</span>
                    </p>
                  </div>

                  {/* Tall Bullet Track */}
                  <div className="col-span-2 row-start-2 lg:col-span-1 lg:col-start-2 lg:row-start-1 relative h-7 flex items-center">
                    <div className="absolute inset-x-0 h-5 rounded-lg overflow-hidden flex border border-stone-200">
                      {chartMode === 'rop' ? (
                        <>
                          <div className="h-full bg-rose-50" style={{ width: '43.33%' }} />
                          <div className="h-full bg-amber-50" style={{ width: '23.34%' }} />
                          <div className="h-full bg-emerald-50" style={{ width: '33.33%' }} />
                        </>
                      ) : (
                        <>
                          <div className="h-full bg-rose-50" style={{ width: '25%' }} />
                          <div className="h-full bg-amber-50" style={{ width: '25%' }} />
                          <div className="h-full bg-emerald-50" style={{ width: '50%' }} />
                        </>
                      )}
                    </div>

                    {barWidthPct > 0 && (
                      <div
                        className="relative z-10 h-3 rounded-r-full transition-all duration-300 motion-reduce:transition-none"
                        style={{
                          width: `${barWidthPct}%`,
                          backgroundColor: statusTone.bar,
                        }}
                      />
                    )}

                    {chartMode === 'rop' ? (
                      <>
                        <span
                          className="pointer-events-none absolute top-0 bottom-0 z-20 border-l-2 border-dashed border-rose-500"
                          style={{ left: '43.33%' }}
                          aria-hidden="true"
                        />
                        <span
                          className="pointer-events-none absolute top-0 bottom-0 z-20 w-[3px] rounded-full bg-stone-900"
                          style={{ left: '66.67%' }}
                          aria-hidden="true"
                        />
                      </>
                    ) : (
                      <>
                        <span
                          className="pointer-events-none absolute top-0 bottom-0 z-20 border-l-2 border-dashed border-rose-500"
                          style={{ left: '25%' }}
                          aria-hidden="true"
                        />
                        <span
                          className="pointer-events-none absolute top-0 bottom-0 z-20 border-l-2 border-dashed border-amber-700"
                          style={{ left: '50%' }}
                          aria-hidden="true"
                        />
                      </>
                    )}
                  </div>

                  {/* Direct Bold Value */}
                  <div className="col-start-2 row-start-1 lg:col-start-3 lg:row-start-1 text-right tabular-nums">
                    <span className={`text-sm sm:text-base font-bold ${statusTone.text}`}>
                      {directValue}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Selected Ingredient Friendly Prose Inspector */}
      {inspectedRow && inspectedTone && (
        <div
          aria-live="polite"
          className="mt-5 rounded-xl bg-stone-50 border border-stone-200 px-4 py-4 sm:px-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-stone-200/80">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-0.5 text-xs font-bold ${inspectedTone.badge}`}
              >
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: inspectedTone.bar }}
                  aria-hidden="true"
                />
                {inspectedTone.tag}
              </span>
              <h3 className="text-base font-bold text-stone-900">
                {inspectedRow.ingredient.name}
              </h3>
              <span className="text-xs sm:text-sm font-medium text-stone-600">
                ({INGREDIENT_CATEGORY_LABELS[inspectedRow.ingredient.category]})
              </span>
            </div>

            <p className="text-sm text-stone-700 tabular-nums">
              Nilai stok:{' '}
              <strong className="text-base font-bold text-stone-900">
                {formatRupiah(inspectedRow.stockValue)}
              </strong>
            </p>
          </div>

          <p className="mt-3 text-sm sm:text-base leading-relaxed text-stone-700 tabular-nums">
            {inspectedRow.ingredient.stock > 0 ? (
              <>
                Stok fisik saat ini tersisa{' '}
                <strong className="font-bold text-stone-900">
                  {formatDecimal(inspectedRow.ingredient.stock, 1)} {inspectedRow.ingredient.unit}
                </strong>
              </>
            ) : (
              <>
                Stok fisik saat ini{' '}
                <strong className="font-bold text-rose-700">
                  habis (0 {inspectedRow.ingredient.unit})
                </strong>
              </>
            )}
            {inspectedRow.ropPercent !== null ? (
              <>
                {' '}
                dari batas aman{' '}
                <strong className="font-bold text-stone-900">
                  {formatDecimal(inspectedRow.ingredient.minStock, 1)} {inspectedRow.ingredient.unit}
                </strong>{' '}
                (
                <strong className="font-bold text-stone-900">
                  {formatDecimal(inspectedRow.ropPercent, 0)}%
                </strong>
                ).
              </>
            ) : (
              ' (batas aman belum diatur).'
            )}{' '}
            {inspectedRow.avgDailyUsage !== null && inspectedRow.daysUntilDepleted !== null ? (
              <>
                Rata-rata pemakaian sekitar{' '}
                <strong className="font-bold text-stone-900">
                  {formatDecimal(inspectedRow.avgDailyUsage, 1)} {inspectedRow.ingredient.unit}/hari
                </strong>
                , sehingga stok diperkirakan cukup untuk{' '}
                <strong className="font-bold text-stone-900">
                  {formatDecimal(inspectedRow.daysUntilDepleted, 1)} hari
                </strong>{' '}
                ke depan.
              </>
            ) : (
              'Data rata-rata pemakaian harian belum tersedia, sehingga sisa hari pakai belum dapat diperkirakan.'
            )}
            {isNeedsUrgentOrder && ' Sebaiknya segera dipesan ulang agar stok bar tetap tersedia.'}
            {isNeedsSoonOrder && ' Sebaiknya mulai dijadwalkan untuk dipesan ulang.'}
          </p>
        </div>
      )}

      {/* Compact Footer Action Bar */}
      {stockSummary.totalCount > 0 && (
        <div className="mt-5 pt-4 border-t border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-stone-600 tabular-nums">
            {isTruncated
              ? `Menampilkan ${topChartRows.length} bahan paling prioritas dari ${stockSummary.totalCount} bahan.`
              : `Menampilkan seluruh ${stockSummary.totalCount} bahan yang tercatat.`}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="min-h-[44px] w-full sm:w-auto cursor-pointer inline-flex items-center justify-center rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-stone-800 active:bg-stone-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 transition motion-reduce:transition-none shrink-0"
          >
            Lihat Semua {stockSummary.totalCount} Bahan
          </button>
        </div>
      )}
    </section>
  );
}
