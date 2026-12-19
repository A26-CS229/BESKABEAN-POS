'use client';

import React, { useMemo, useState } from 'react';
import type { IngredientCategory } from '@/types';
import type {
  HybridForecastItem,
  ProductionCapacityMenu,
  ProductionCapacitySummary,
  SupplierOrderGroup,
} from '@/types/forecast';
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  Clock,
  Coffee,
  PieChart,
  Sparkles,
} from 'lucide-react';

export const CATEGORY_SHORT_LABELS: Record<IngredientCategory, string> = {
  coffee: 'Kopi',
  dairy: 'Susu & Dairy',
  sweetener: 'Pemanis',
  flavor: 'Sirup & Perisa',
  packaging: 'Kemasan',
  other: 'Lainnya',
};

const SEGMENT_COLORS = [
  '#6B422F', // slate-900
  '#8D5B42', // amber-600
  '#5B9A74', // sky-600
  '#347653', // emerald-600
  '#4A2516', // rose-600
  '#8D5B42', // violet-600
];

const SHORT_MONTHS_ID = [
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
];

function formatShortDate(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const monthIdx = Math.max(0, Math.min(11, parseInt(parts[1], 10) - 1));
  const day = parseInt(parts[2], 10);
  return `${day} ${SHORT_MONTHS_ID[monthIdx]}`;
}

function formatQtyCompact(val: number): string {
  if (Math.abs(val) >= 10_000) {
    return `${(val / 1_000).toFixed(1).replace('.0', '')}k`;
  }
  return Math.round(val).toLocaleString('id-ID');
}

function formatRpCompact(amount: number): string {
  if (amount >= 1_000_000) {
    return `Rp ${(amount / 1_000_000).toFixed(2).replace('.', ',')} jt`;
  }
  if (amount >= 1_000) {
    return `Rp ${Math.round(amount / 1_000).toLocaleString('id-ID')} rb`;
  }
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

function formatRpFull(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

const URGENCY_RANK: Record<HybridForecastItem['urgency'], number> = {
  emergency: 0,
  critical: 1,
  warning: 2,
  safe: 3,
};

function urgencyBarColor(urgency: HybridForecastItem['urgency']): string {
  switch (urgency) {
    case 'emergency':
    case 'critical':
      return 'bg-status-danger-text';
    case 'warning':
      return 'bg-status-warning-text';
    default:
      return 'bg-brand';
  }
}

function urgencyTextColor(urgency: HybridForecastItem['urgency']): string {
  switch (urgency) {
    case 'emergency':
    case 'critical':
      return 'text-status-danger-text';
    case 'warning':
      return 'text-status-warning-text';
    default:
      return 'text-accent';
  }
}

function regimeLabel(isWeekend: boolean, isPayday: boolean): string {
  if (isWeekend && isPayday) return 'Akhir Pekan + Gajian';
  if (isWeekend) return 'Akhir Pekan';
  if (isPayday) return 'Tanggal Gajian';
  return 'Hari Biasa';
}

// ============================================================================
// 1. HERO PREDICTIVE TIME-SERIES CHART (TAB 1 LEFT — 7 COLUMNS)
//    Mode A: Continuous 21d Actual -> 14d Calendar-Aware P50 + P90 Band
//    Mode B: Calendar-Aware 14d Stock Trajectory (No Order vs With Order P50/P90)
// ============================================================================

interface PredictiveTimeSeriesChartProps {
  items: HybridForecastItem[];
  selectedIngredientId: string;
  onSelectIngredient: (ingredientId: string) => void;
}

export function PredictiveTimeSeriesChart({
  items,
  selectedIngredientId,
  onSelectIngredient,
}: PredictiveTimeSeriesChartProps) {
  const [chartMode, setChartMode] = useState<'demand' | 'stock'>('demand');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const selectedItem =
    items.find((i) => i.ingredientId === selectedIngredientId) ?? items[0] ?? null;

  // Build unified demand timeline (21d actual + 14d forecast)
  const demandTimeline = useMemo(() => {
    if (!selectedItem) return [];
    const hist = selectedItem.demandHistory21d.map((p) => ({
      date: p.date,
      kind: 'actual' as const,
      actualQty: p.actualQty,
      predP50: null as number | null,
      predP90: null as number | null,
      isWeekend: p.isWeekend,
      isPayday: p.isPayday,
    }));
    const fcast = selectedItem.demandForecast14d.map((p) => ({
      date: p.date,
      kind: 'forecast' as const,
      actualQty: null as number | null,
      predP50: p.predP50,
      predP90: p.predP90,
      isWeekend: p.isWeekend,
      isPayday: p.isPayday,
    }));
    return [...hist, ...fcast];
  }, [selectedItem]);

  const stockSeries = useMemo(() => {
    return selectedItem?.stockSimulation14d ?? [];
  }, [selectedItem]);

  if (!selectedItem) {
    return null;
  }

  // SVG Layout constants
  const width = 620;
  const height = 224;
  const padL = 48;
  const padR = 22;
  const padT = 16;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const isDemandMode = chartMode === 'demand';
  const totalPoints = isDemandMode ? demandTimeline.length : stockSeries.length;
  const safeHoverIdx =
    hoverIdx !== null && hoverIdx >= 0 && hoverIdx < totalPoints ? hoverIdx : null;

  const xAt = (idx: number) =>
    totalPoints <= 1 ? padL : padL + (idx / (totalPoints - 1)) * plotW;

  // --- Demand Mode Geometry ---
  const demandMaxY = isDemandMode
    ? Math.max(
        10,
        ...demandTimeline.map((pt) =>
          Math.max(pt.actualQty ?? 0, pt.predP50 ?? 0, pt.predP90 ?? 0)
        )
      ) * 1.12
    : 100;

  const yDemand = (v: number) => padT + plotH - (Math.min(v, demandMaxY) / demandMaxY) * plotH;
  const splitIndex = selectedItem.demandHistory21d.length - 1; // last actual day ("Hari Ini")

  const actualPolyline = isDemandMode
    ? demandTimeline
        .map((pt, idx) =>
          pt.actualQty !== null ? `${xAt(idx).toFixed(1)},${yDemand(pt.actualQty).toFixed(1)}` : null
        )
        .filter((s): s is string => s !== null)
        .join(' ')
    : '';

  // Connect forecast smoothly from last actual point so the series looks continuous
  const forecastBridgeIndices = isDemandMode
    ? demandTimeline
        .map((pt, idx) => ({ pt, idx }))
        .filter(({ pt }) => pt.kind === 'forecast')
    : [];

  const forecastP50Polyline =
    isDemandMode && forecastBridgeIndices.length > 0
      ? [
          ...(splitIndex >= 0 && demandTimeline[splitIndex]?.actualQty !== null
            ? [
                `${xAt(splitIndex).toFixed(1)},${yDemand(
                  demandTimeline[splitIndex].actualQty as number
                ).toFixed(1)}`,
              ]
            : []),
          ...forecastBridgeIndices.map(
            ({ pt, idx }) =>
              `${xAt(idx).toFixed(1)},${yDemand(pt.predP50 ?? 0).toFixed(1)}`
          ),
        ].join(' ')
      : '';

  const p90BandPolygon =
    isDemandMode && forecastBridgeIndices.length > 1
      ? [
          ...forecastBridgeIndices.map(
            ({ pt, idx }) =>
              `${xAt(idx).toFixed(1)},${yDemand(pt.predP90 ?? 0).toFixed(1)}`
          ),
          ...[...forecastBridgeIndices]
            .reverse()
            .map(
              ({ pt, idx }) =>
                `${xAt(idx).toFixed(1)},${yDemand(pt.predP50 ?? 0).toFixed(1)}`
            ),
        ].join(' ')
      : '';

  // --- Stock Mode Geometry ---
  const showCapLine = selectedItem.shelfLifeDays <= 30 && selectedItem.shelfLifeCapQty > 0;
  const stockMaxY = !isDemandMode
    ? Math.max(
        10,
        selectedItem.dynamicRop * 1.15,
        showCapLine ? selectedItem.shelfLifeCapQty * 1.08 : 0,
        ...stockSeries.map((pt) =>
          Math.max(pt.stockNoOrderP50, pt.stockWithOrderP50, pt.stockWithOrderP90)
        )
      ) * 1.08
    : 100;

  const yStock = (v: number) => padT + plotH - (Math.min(v, stockMaxY) / stockMaxY) * plotH;

  const stockNoOrderPoly = !isDemandMode
    ? stockSeries
        .map((pt, idx) => `${xAt(idx).toFixed(1)},${yStock(pt.stockNoOrderP50).toFixed(1)}`)
        .join(' ')
    : '';
  const stockWithOrderPoly = !isDemandMode
    ? stockSeries
        .map((pt, idx) => `${xAt(idx).toFixed(1)},${yStock(pt.stockWithOrderP50).toFixed(1)}`)
        .join(' ')
    : '';
  const stockP90SafetyBand =
    !isDemandMode && stockSeries.length > 1
      ? [
          ...stockSeries.map(
            (pt, idx) => `${xAt(idx).toFixed(1)},${yStock(pt.stockWithOrderP50).toFixed(1)}`
          ),
          ...[...stockSeries]
            .reverse()
            .map(
              (pt, revIdx) =>
                `${xAt(stockSeries.length - 1 - revIdx).toFixed(1)},${yStock(
                  pt.stockWithOrderP90
                ).toFixed(1)}`
            ),
        ].join(' ')
      : '';

  const arrivalIdx = !isDemandMode
    ? stockSeries.findIndex((pt) => pt.dayOffset === selectedItem.supplierLeadTimeDays)
    : -1;
  const stockoutIdx = !isDemandMode
    ? stockSeries.findIndex((pt) => pt.dayOffset > 0 && pt.stockNoOrderP50 <= 0)
    : -1;

  // Dynamic Y ticks
  const activeMaxY = isDemandMode ? demandMaxY : stockMaxY;
  const yTicks = [0, 0.5, 1].map((ratio) => ({
    val: activeMaxY * ratio,
    y: padT + plotH * (1 - ratio),
  }));

  // Clean X-axis tick indices (~6 labels)
  const xTickIndices: number[] = [];
  if (totalPoints <= 1) {
    xTickIndices.push(0);
  } else {
    const step = Math.max(1, Math.round((totalPoints - 1) / 5));
    for (let i = 0; i < totalPoints; i += step) xTickIndices.push(i);
    if (xTickIndices[xTickIndices.length - 1] !== totalPoints - 1) {
      xTickIndices.push(totalPoints - 1);
    }
  }

  // Hover readout text
  const hoveredDemand =
    isDemandMode && safeHoverIdx !== null ? demandTimeline[safeHoverIdx] : null;
  const hoveredStock =
    !isDemandMode && safeHoverIdx !== null ? stockSeries[safeHoverIdx] : null;

  return (
    <div
      id="predictive-hero-chart"
      className="rounded-lg border border-line bg-white p-4  flex flex-col justify-between h-full"
    >
      <div>
        {/* Header + Selector Bahan + Toggle Mode */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-line">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Activity className="h-4 w-4 text-coffee shrink-0" />
              <h3 className="text-sm font-bold text-ink truncate">
                {isDemandMode
                  ? 'Tren Aktual & Prediksi Permintaan (14 Hari)'
                  : 'Simulasi Saldo Stok 14 Hari (Kalender-Aware)'}
              </h3>
            </div>
            <p className="text-[11px] text-ink-muted mt-0.5">
              {isDemandMode
                ? 'Menangkap gelombang lonjakan Akhir Pekan & Tanggal Gajian beserta batas risiko P90.'
                : 'Penurunan stok mengikuti prediksi harian (lebih curam saat akhir pekan & gajian).'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            <select
              aria-label="Pilih bahan baku untuk grafik prediksi"
              value={selectedItem.ingredientId}
              onChange={(e) => {
                onSelectIngredient(e.target.value);
                setHoverIdx(null);
              }}
              className="min-h-[44px] lg:min-h-[34px] max-w-full min-w-0 rounded-lg border border-line bg-surface-muted/60 px-2.5 py-1.5 text-xs font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {items.map((it) => (
                <option key={it.ingredientId} value={it.ingredientId}>
                  {it.ingredientName} ({it.unit})
                </option>
              ))}
            </select>

            <div role="group" aria-label="Mode grafik prediksi" className="inline-flex flex-wrap rounded-lg bg-surface-muted p-0.5 text-[11px] max-w-full">
              <button
                type="button"
                aria-pressed={isDemandMode}
                onClick={() => {
                  setChartMode('demand');
                  setHoverIdx(null);
                }}
                className={`min-h-[44px] lg:min-h-[30px] rounded-md px-3 lg:px-2.5 py-2 lg:py-1 font-semibold transition ${
                  isDemandMode
                    ? 'bg-brand text-white'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Permintaan
              </button>
              <button
                type="button"
                aria-pressed={!isDemandMode}
                onClick={() => {
                  setChartMode('stock');
                  setHoverIdx(null);
                }}
                className={`min-h-[44px] lg:min-h-[30px] rounded-md px-3 lg:px-2.5 py-2 lg:py-1 font-semibold transition ${
                  !isDemandMode
                    ? 'bg-brand text-white'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Saldo Stok
              </button>
            </div>
          </div>
        </div>

        {/* Dynamic Live Hover Readout Strip (zero layout shift) */}
        <div className="mt-2.5 rounded-xl bg-surface-muted/60 border border-line/70 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          {hoveredDemand ? (
            <>
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-ink">
                  {formatShortDate(hoveredDemand.date)}
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                    hoveredDemand.isWeekend || hoveredDemand.isPayday
                      ? 'bg-status-warning-bg text-coffee'
                      : 'bg-surface-muted/70 text-ink-secondary'
                  }`}
                >
                  {regimeLabel(hoveredDemand.isWeekend, hoveredDemand.isPayday)}
                </span>
              </div>
              <div className="font-mono text-ink-secondary">
                {hoveredDemand.kind === 'actual' ? (
                  <>
                    Aktual:{' '}
                    <strong className="text-ink">
                      {Math.round(hoveredDemand.actualQty ?? 0).toLocaleString('id-ID')}{' '}
                      {selectedItem.unit}
                    </strong>
                  </>
                ) : (
                  <>
                    Prediksi:{' '}
                    <strong className="text-coffee">
                      {Math.round(hoveredDemand.predP50 ?? 0).toLocaleString('id-ID')}{' '}
                      {selectedItem.unit}
                    </strong>{' '}
                    <span className="text-ink-muted">
                      (Batas ramai P90:{' '}
                      {Math.round(hoveredDemand.predP90 ?? 0).toLocaleString('id-ID')})
                    </span>
                  </>
                )}
              </div>
            </>
          ) : hoveredStock ? (
            <>
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-ink">
                  {hoveredStock.dayOffset === 0
                    ? `Hari Ini (${formatShortDate(hoveredStock.date)})`
                    : `H+${hoveredStock.dayOffset} (${formatShortDate(hoveredStock.date)})`}
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                    hoveredStock.isWeekend || hoveredStock.isPayday
                      ? 'bg-status-warning-bg text-coffee'
                      : 'bg-surface-muted/70 text-ink-secondary'
                  }`}
                >
                  {regimeLabel(hoveredStock.isWeekend, hoveredStock.isPayday)}
                </span>
              </div>
              <div className="font-mono text-ink-secondary flex flex-wrap gap-3">
                <span>
                  Dengan PO:{' '}
                  <strong className="text-accent">
                    {Math.round(hoveredStock.stockWithOrderP50).toLocaleString('id-ID')}{' '}
                    {selectedItem.unit}
                  </strong>
                </span>
                <span>
                  Tanpa PO:{' '}
                  <strong
                    className={
                      hoveredStock.stockNoOrderP50 <= 0 ? 'text-status-danger-text' : 'text-ink-secondary'
                    }
                  >
                    {Math.round(hoveredStock.stockNoOrderP50).toLocaleString('id-ID')}{' '}
                    {selectedItem.unit}
                  </strong>
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 text-ink-secondary">
                <span className="font-bold text-ink">{selectedItem.ingredientName}</span>
                <span>&bull;</span>
                <span>
                  Stok siap:{' '}
                  <strong className="font-mono text-ink">
                    {selectedItem.availableStock.toLocaleString('id-ID')} {selectedItem.unit}
                  </strong>
                </span>
                <span>&bull;</span>
                <span>
                  Periode kirim ({selectedItem.supplierLeadTimeDays}h):{' '}
                  <strong className="text-coffee">
                    {selectedItem.leadTimeWeekendDays} akhir pekan, {selectedItem.leadTimePaydayDays}{' '}
                    gajian
                  </strong>
                </span>
              </div>
              <span className="text-[10px] text-ink-muted">
                Arahkan kursor ke grafik untuk angka harian
              </span>
            </>
          )}
        </div>

        {/* Main Interactive SVG Chart */}
        <div className="mt-2 w-full overflow-hidden" onMouseLeave={() => setHoverIdx(null)}>
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto block select-none"
            role="img"
            aria-label={`Grafik prediktif untuk ${selectedItem.ingredientName}`}
          >
            {/* Weekend / Payday background shading strips */}
            {(isDemandMode ? demandTimeline : stockSeries).map((pt, idx) => {
              if (!pt.isWeekend && !pt.isPayday) return null;
              const colW = totalPoints > 1 ? plotW / (totalPoints - 1) : 14;
              const cx = xAt(idx);
              const xLeft = Math.max(padL, cx - colW * 0.45);
              const rectW = Math.min(width - padR - xLeft, colW * 0.9);
              return (
                <rect
                  key={`bg-${idx}`}
                  x={xLeft}
                  y={padT}
                  width={Math.max(2, rectW)}
                  height={plotH}
                  fill={pt.isWeekend && pt.isPayday ? '#B68E7A' : '#F5F1E8'}
                  fillOpacity={pt.isWeekend && pt.isPayday ? 0.16 : 0.42}
                />
              );
            })}

            {/* Horizontal Y gridlines */}
            {yTicks.map((tk, i) => (
              <g key={`yt-${i}`}>
                <line
                  x1={padL}
                  y1={tk.y}
                  x2={width - padR}
                  y2={tk.y}
                  stroke="#E4DCCB"
                  strokeWidth="1"
                  strokeDasharray={i === 0 ? undefined : '3 3'}
                />
                <text
                  x={padL - 6}
                  y={tk.y + 3}
                  textAnchor="end"
                  className="fill-ink-muted text-[9.5px] font-mono"
                >
                  {formatQtyCompact(tk.val)}
                </text>
              </g>
            ))}

            {/* MODE A: DEMAND ACTUAL -> FORECAST */}
            {isDemandMode && (
              <>
                {/* Vertical divider: Hari Ini */}
                {splitIndex >= 0 && splitIndex < totalPoints && (
                  <g>
                    <line
                      x1={xAt(splitIndex)}
                      y1={padT}
                      x2={xAt(splitIndex)}
                      y2={padT + plotH}
                      stroke="#6B4D3E"
                      strokeWidth="1.2"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={xAt(splitIndex)}
                      y={padT - 4}
                      textAnchor="middle"
                      className="fill-ink-secondary text-[9px] font-semibold"
                    >
                      Hari Ini
                    </text>
                  </g>
                )}

                {/* P50 -> P90 Upper Risk Band */}
                {p90BandPolygon && (
                  <polygon points={p90BandPolygon} fill="#B68E7A" fillOpacity="0.22" />
                )}

                {/* Historical 21d Actual Line */}
                {actualPolyline && (
                  <polyline
                    fill="none"
                    stroke="#6B422F"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={actualPolyline}
                  />
                )}

                {/* 14d Forecast P50 Line */}
                {forecastP50Polyline && (
                  <polyline
                    fill="none"
                    stroke="#8D5B42"
                    strokeWidth="2.3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={forecastP50Polyline}
                  />
                )}

                {/* 14d Forecast P90 Upper Dashed Rim */}
                {forecastBridgeIndices.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="#B68E7A"
                    strokeWidth="1.2"
                    strokeDasharray="3 3"
                    points={forecastBridgeIndices
                      .map(
                        ({ pt, idx }) =>
                          `${xAt(idx).toFixed(1)},${yDemand(pt.predP90 ?? 0).toFixed(1)}`
                      )
                      .join(' ')}
                  />
                )}
              </>
            )}

            {/* MODE B: STOCK SIMULATION 14D */}
            {!isDemandMode && stockSeries.length > 0 && (
              <>
                {/* Batas Anti-Basi (Shelf-Life Cap) untuk Dairy <= 30 hari */}
                {showCapLine && (
                  <g>
                    <line
                      x1={padL}
                      y1={yStock(selectedItem.shelfLifeCapQty)}
                      x2={width - padR}
                      y2={yStock(selectedItem.shelfLifeCapQty)}
                      stroke="#8D5B42"
                      strokeWidth="1.2"
                      strokeDasharray="2 3"
                    />
                    <text
                      x={width - padR}
                      y={Math.max(padT + 9, yStock(selectedItem.shelfLifeCapQty) - 3)}
                      textAnchor="end"
                      className="fill-coffee text-[9px] font-semibold"
                    >
                      Batas Anti-Basi ({formatQtyCompact(selectedItem.shelfLifeCapQty)})
                    </text>
                  </g>
                )}

                {/* Batas Aman (Dynamic ROP) */}
                <g>
                  <line
                    x1={padL}
                    y1={yStock(selectedItem.dynamicRop)}
                    x2={width - padR}
                    y2={yStock(selectedItem.dynamicRop)}
                    stroke="#8D5B42"
                    strokeWidth="1.3"
                    strokeDasharray="4 3"
                  />
                  <text
                    x={width - padR}
                    y={Math.max(padT + 9, yStock(selectedItem.dynamicRop) - 3)}
                    textAnchor="end"
                    className="fill-coffee text-[9px] font-semibold"
                  >
                    Batas Aman ({formatQtyCompact(selectedItem.dynamicRop)})
                  </text>
                </g>

                {/* P50 -> P90 resilience band when ordering */}
                {selectedItem.recommendedRestockQty > 0 && stockP90SafetyBand && (
                  <polygon points={stockP90SafetyBand} fill="#347653" fillOpacity="0.16" />
                )}

                {/* Tanpa Order Curve */}
                <polyline
                  fill="none"
                  stroke="#C8102E"
                  strokeWidth="2"
                  strokeDasharray="4 3"
                  points={stockNoOrderPoly}
                />

                {/* Dengan Saran Order Curve */}
                {selectedItem.recommendedRestockQty > 0 && (
                  <polyline
                    fill="none"
                    stroke="#347653"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={stockWithOrderPoly}
                  />
                )}

                {/* Delivery arrival marker */}
                {selectedItem.recommendedRestockQty > 0 && arrivalIdx >= 0 && (
                  <g>
                    <circle
                      cx={xAt(arrivalIdx)}
                      cy={yStock(stockSeries[arrivalIdx].stockWithOrderP50)}
                      r="4"
                      fill="#347653"
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />
                    <text
                      x={xAt(arrivalIdx)}
                      y={Math.max(
                        padT + 10,
                        yStock(stockSeries[arrivalIdx].stockWithOrderP50) - 7
                      )}
                      textAnchor="middle"
                      className="fill-accent text-[9px] font-bold"
                    >
                      PO Tiba (H+{selectedItem.supplierLeadTimeDays})
                    </text>
                  </g>
                )}

                {/* Stockout marker if no order */}
                {stockoutIdx > 0 && (
                  <g>
                    <circle
                      cx={xAt(stockoutIdx)}
                      cy={yStock(0)}
                      r="3.8"
                      fill="#C8102E"
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />
                    <text
                      x={Math.min(width - padR - 26, Math.max(padL + 26, xAt(stockoutIdx)))}
                      y={yStock(0) - 7}
                      textAnchor="middle"
                      className="fill-status-danger-text text-[9px] font-bold"
                    >
                      Habis {formatShortDate(stockSeries[stockoutIdx].date)}
                    </text>
                  </g>
                )}
              </>
            )}

            {/* Interactive Hover Vertical Guide & Dot */}
            {safeHoverIdx !== null && (
              <g pointerEvents="none">
                <line
                  x1={xAt(safeHoverIdx)}
                  y1={padT}
                  x2={xAt(safeHoverIdx)}
                  y2={padT + plotH}
                  stroke="#6B422F"
                  strokeWidth="1"
                  strokeOpacity="0.35"
                />
                {hoveredDemand && (
                  <circle
                    cx={xAt(safeHoverIdx)}
                    cy={yDemand(
                      hoveredDemand.kind === 'actual'
                        ? (hoveredDemand.actualQty ?? 0)
                        : (hoveredDemand.predP50 ?? 0)
                    )}
                    r="4"
                    fill={hoveredDemand.kind === 'actual' ? '#6B422F' : '#8D5B42'}
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  />
                )}
                {hoveredStock && (
                  <>
                    <circle
                      cx={xAt(safeHoverIdx)}
                      cy={yStock(hoveredStock.stockNoOrderP50)}
                      r="3.5"
                      fill="#C8102E"
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />
                    {selectedItem.recommendedRestockQty > 0 && (
                      <circle
                        cx={xAt(safeHoverIdx)}
                        cy={yStock(hoveredStock.stockWithOrderP50)}
                        r="4"
                        fill="#347653"
                        stroke="#ffffff"
                        strokeWidth="1.5"
                      />
                    )}
                  </>
                )}
              </g>
            )}

            {/* X-axis date ticks */}
            {xTickIndices.map((idx) => {
              const dtStr = isDemandMode ? demandTimeline[idx]?.date : stockSeries[idx]?.date;
              if (!dtStr) return null;
              return (
                <text
                  key={`xt-${idx}`}
                  x={xAt(idx)}
                  y={height - 6}
                  textAnchor="middle"
                  className="fill-ink-muted text-[9.5px] font-mono"
                >
                  {formatShortDate(dtStr)}
                </text>
              );
            })}

            {/* Invisible interactive hover zones */}
            {Array.from({ length: totalPoints }, (_, idx) => {
              const stepW = totalPoints > 1 ? plotW / (totalPoints - 1) : plotW;
              const xLeft = Math.max(padL, xAt(idx) - stepW / 2);
              const xRight = Math.min(width - padR, xAt(idx) + stepW / 2);
              return (
                <rect
                  key={`hit-${idx}`}
                  x={xLeft}
                  y={padT}
                  width={Math.max(4, xRight - xLeft)}
                  height={plotH}
                  fill="transparent"
                  className="cursor-crosshair"
                  onMouseEnter={() => setHoverIdx(idx)}
                  onClick={() => setHoverIdx(idx)}
                />
              );
            })}
          </svg>
        </div>
      </div>

      {/* Clean Legend */}
      <div className="mt-2 pt-2.5 border-t border-line flex flex-wrap items-center justify-between gap-2 text-[10px] text-ink-muted">
        {isDemandMode ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-medium text-ink-secondary">
              <span className="h-0.5 w-3.5 bg-brand rounded" />
              Aktual (21h)
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-coffee">
              <span className="h-0.5 w-3.5 bg-coffee rounded" />
              Prediksi Harian (P50)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-3.5 rounded-xs bg-coffee-soft border border-line-strong" />
              Pita Ramai (P90)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-coffee-soft" />
              Akhir Pekan / Gajian
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-medium text-status-success-text">
              <span className="h-0.5 w-3.5 bg-brand rounded" />
              Dengan Saran PO
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-status-danger-text">
              <span className="h-0.5 w-3.5 border-t-2 border-dashed border-status-danger-text" />
              Tanpa PO
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-3.5 rounded-xs bg-accent-soft" />
              Rentang Skenario Ramai (P90)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3.5 border-t border-dashed border-coffee" />
              Batas Aman
            </span>
          </div>
        )}
        <span className="font-mono text-ink-muted">Satuan: {selectedItem.unit}</span>
      </div>
    </div>
  );
}

// ============================================================================
// 2. COMPACT STOCK RUNWAY TRIAGE (TAB 1 RIGHT — 5 COLUMNS)
// ============================================================================

interface StockRunwayChartProps {
  items: HybridForecastItem[];
  activeIngredientId: string | null;
  onSelectIngredient: (ingredientId: string) => void;
  onJumpToDetail?: (ingredientId: string) => void;
}

export function StockRunwayChart({
  items,
  activeIngredientId,
  onSelectIngredient,
  onJumpToDetail,
}: StockRunwayChartProps) {
  const sortedItems = useMemo(() => {
    return [...items].sort((a, b) => {
      const rankDiff = URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency];
      if (rankDiff !== 0) return rankDiff;
      if (a.daysUntilDepleted !== b.daysUntilDepleted) {
        return a.daysUntilDepleted - b.daysUntilDepleted;
      }
      return b.estimatedPoCostRp - a.estimatedPoCostRp;
    });
  }, [items]);

  const maxAxisDays = useMemo(() => {
    const peak = sortedItems.reduce(
      (maxVal, item) =>
        Math.max(maxVal, item.daysUntilDepleted, item.supplierLeadTimeDays + 1.5),
      7
    );
    return Math.min(21, Math.max(7, Math.ceil(peak)));
  }, [sortedItems]);

  const belowLeadTimeCount = sortedItems.filter(
    (item) => item.daysUntilDepleted <= item.supplierLeadTimeDays
  ).length;

  return (
    <div className="rounded-lg border border-line bg-white p-4  flex flex-col justify-between h-full">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-line">
          <div>
            <div className="flex items-center gap-1.5">
              <BarChart3 className="h-4 w-4 text-ink-secondary" />
              <h3 className="text-sm font-bold text-ink">Prioritas Ketahanan Stok</h3>
            </div>
            <p className="text-[11px] text-ink-muted mt-0.5">
              Klik bahan untuk menampilkan kurva prediksinya di kiri.
            </p>
          </div>
          {belowLeadTimeCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-status-danger-bg border border-status-danger-border px-2 py-0.5 text-[10px] font-semibold text-status-danger-text">
              <Clock className="h-3 w-3" />
              {belowLeadTimeCount} &le; kirim
            </span>
          )}
        </div>

        <div className="mt-2 space-y-1">
          {sortedItems.map((item) => {
            const clampedDays = Math.min(item.daysUntilDepleted, maxAxisDays);
            const barWidthPct = Math.max(4, (clampedDays / maxAxisDays) * 100);
            const leadTimeMarkerPct = Math.min(
              95,
              Math.max(6, (item.supplierLeadTimeDays / maxAxisDays) * 100)
            );
            const isSelected = activeIngredientId === item.ingredientId;

            return (
              <div
                key={item.ingredientId}
                className={`group rounded-xl px-2 py-1.5 transition border flex items-center gap-2 ${
                  isSelected
                    ? 'bg-brand text-white border-coffee'
                    : 'border-transparent hover:bg-surface-muted/60 hover:border-line'
                }`}
              >
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onSelectIngredient(item.ingredientId)}
                  className="min-h-[44px] lg:min-h-[32px] py-1.5 flex-1 min-w-0 grid grid-cols-12 items-center gap-2 text-left"
                >
                  <div className="col-span-5 min-w-0">
                    <p
                      className={`truncate text-[11px] font-semibold ${
                        isSelected ? 'text-white' : 'text-ink'
                      }`}
                    >
                      {item.ingredientName}
                    </p>
                  </div>

                  <div className="col-span-4">
                    <div className="relative h-4 flex items-center">
                      <div
                        className={`w-full h-2 rounded-full overflow-hidden ${
                          isSelected ? 'bg-white/20' : 'bg-surface-muted'
                        }`}
                      >
                        <div
                          className={`h-full rounded-full ${urgencyBarColor(item.urgency)}`}
                          style={{ width: `${barWidthPct}%` }}
                        />
                      </div>
                      <div
                        className={`absolute top-0.5 bottom-0.5 w-0.5 rounded-full pointer-events-none ${
                          isSelected ? 'bg-highlight' : 'bg-brand'
                        }`}
                        style={{ left: `${leadTimeMarkerPct}%` }}
                        title={`Waktu kirim pemasok: ${item.supplierLeadTimeDays} hari`}
                      />
                    </div>
                  </div>

                  <div className="col-span-3 text-right">
                    <span
                      className={`font-mono text-[11px] font-bold whitespace-nowrap ${
                        isSelected ? 'text-white' : urgencyTextColor(item.urgency)
                      }`}
                    >
                      {item.daysUntilDepleted.toFixed(1).replace('.0', '')}h
                    </span>
                  </div>
                </button>

                {onJumpToDetail && (
                  <button
                    type="button"
                    onClick={() => onJumpToDetail(item.ingredientId)}
                    aria-label={`Buka rincian perhitungan order ${item.ingredientName} di tabel`}
                    title="Buka rincian perhitungan order di tabel"
                    className={`min-h-[44px] min-w-[44px] lg:min-h-[28px] lg:min-w-[28px] inline-flex items-center justify-center shrink-0 rounded-lg transition ${
                      isSelected
                        ? 'text-brand-text/75 hover:text-white'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-2 pt-2 border-t border-line flex items-center justify-between text-[10px] text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-0.5 bg-brand rounded-full" />
          Garis = batas waktu kirim
        </span>
        <span>&nearr; ke detail order</span>
      </div>
    </div>
  );
}

// ============================================================================
// 3. BUDGET BREAKDOWN DONUT (TAB 3)
// ============================================================================

interface BudgetBreakdownChartProps {
  forecasts: HybridForecastItem[];
  suppliers: SupplierOrderGroup[];
  totalPoRp: number;
}

interface BreakdownSlice {
  id: string;
  label: string;
  sublabel: string;
  amountRp: number;
  pct: number;
  color: string;
}

export function BudgetBreakdownChart({
  forecasts,
  suppliers,
  totalPoRp,
}: BudgetBreakdownChartProps) {
  const [mode, setMode] = useState<'category' | 'supplier'>('category');
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const slices: BreakdownSlice[] = useMemo(() => {
    if (mode === 'category') {
      const totals = new Map<IngredientCategory, { amount: number; count: number }>();
      for (const item of forecasts) {
        if (item.estimatedPoCostRp <= 0) continue;
        const curr = totals.get(item.category) ?? { amount: 0, count: 0 };
        curr.amount += item.estimatedPoCostRp;
        curr.count += 1;
        totals.set(item.category, curr);
      }
      const sum = [...totals.values()].reduce((s, v) => s + v.amount, 0);
      return [...totals.entries()]
        .sort((a, b) => b[1].amount - a[1].amount)
        .map(([cat, info], idx) => ({
          id: cat,
          label: CATEGORY_SHORT_LABELS[cat] ?? cat,
          sublabel: `${info.count} bahan dipesan`,
          amountRp: info.amount,
          pct: sum > 0 ? (info.amount / sum) * 100 : 0,
          color: SEGMENT_COLORS[idx % SEGMENT_COLORS.length],
        }));
    }

    const activeSuppliers = suppliers.filter((s) => s.totalEstimatedPoCostRp > 0);
    const sum = activeSuppliers.reduce((s, v) => s + v.totalEstimatedPoCostRp, 0);
    return [...activeSuppliers]
      .sort((a, b) => b.totalEstimatedPoCostRp - a.totalEstimatedPoCostRp)
      .map((sup, idx) => ({
        id: sup.supplierId,
        label: sup.supplierName,
        sublabel: `${sup.supplierId} • ${sup.orderItemCount} item`,
        amountRp: sup.totalEstimatedPoCostRp,
        pct: sum > 0 ? (sup.totalEstimatedPoCostRp / sum) * 100 : 0,
        color: SEGMENT_COLORS[idx % SEGMENT_COLORS.length],
      }));
  }, [mode, forecasts, suppliers]);

  const activeSlice = slices.find((s) => s.id === hoveredId) ?? null;
  const totalSliceAmount = slices.reduce((s, item) => s + item.amountRp, 0) || totalPoRp;

  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const donutSegments = useMemo(() => {
    const segments: Array<BreakdownSlice & { dashArray: string; dashOffset: number }> = [];
    let runningOffset = 0;
    for (const slice of slices) {
      const length = (slice.pct / 100) * circumference;
      segments.push({
        ...slice,
        dashArray: `${Math.max(0, length - 2)} ${circumference}`,
        dashOffset: -runningOffset,
      });
      runningOffset += length;
    }
    return segments;
  }, [slices, circumference]);

  return (
    <div className="rounded-lg border border-line bg-white p-4  flex flex-col justify-between h-full">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line">
          <div>
            <div className="flex items-center gap-1.5">
              <PieChart className="h-4 w-4 text-ink-secondary" />
              <h3 className="text-sm font-bold text-ink">Alokasi Estimasi Belanja PO</h3>
            </div>
            <p className="text-[11px] text-ink-muted mt-0.5">
              Pos pengeluaran terbesar berdasarkan saran order aktif.
            </p>
          </div>

          <div role="group" aria-label="Mode rincian alokasi belanja" className="inline-flex flex-wrap rounded-lg bg-surface-muted p-0.5 text-[11px]">
            <button
              type="button"
              aria-pressed={mode === 'category'}
              onClick={() => {
                setMode('category');
                setHoveredId(null);
              }}
              className={`min-h-[44px] lg:min-h-[30px] rounded-md px-3 lg:px-2.5 py-2 lg:py-1 font-semibold transition ${
                mode === 'category'
                  ? 'bg-brand text-white'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Kategori
            </button>
            <button
              type="button"
              aria-pressed={mode === 'supplier'}
              onClick={() => {
                setMode('supplier');
                setHoveredId(null);
              }}
              className={`min-h-[44px] lg:min-h-[30px] rounded-md px-3 lg:px-2.5 py-2 lg:py-1 font-semibold transition ${
                mode === 'supplier'
                  ? 'bg-brand text-white'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Pemasok
            </button>
          </div>
        </div>

        {slices.length === 0 ? (
          <div className="py-12 text-center text-xs text-ink-muted">
            Seluruh stok aman — tidak ada estimasi belanja PO saat ini.
          </div>
        ) : (
          <div className="mt-4 flex flex-col items-center gap-4">
            <div className="relative h-36 w-36 shrink-0">
              <svg viewBox="0 0 140 140" role="img" aria-label="Grafik donat alokasi estimasi belanja PO" className="h-full w-full -rotate-90">
                <circle
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke="#F5F1E8"
                  strokeWidth="16"
                />
                {donutSegments.map((seg) => {
                  const isDimmed = hoveredId !== null && hoveredId !== seg.id;
                  return (
                    <circle
                      key={seg.id}
                      cx="70"
                      cy="70"
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={hoveredId === seg.id ? '19' : '16'}
                      strokeDasharray={seg.dashArray}
                      strokeDashoffset={seg.dashOffset}
                      className="transition-all duration-200 cursor-pointer"
                      style={{ opacity: isDimmed ? 0.35 : 1 }}
                      onMouseEnter={() => setHoveredId(seg.id)}
                      onMouseLeave={() => setHoveredId(null)}
                    />
                  );
                })}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3 pointer-events-none">
                <span className="text-[10px] font-medium text-ink-muted truncate max-w-[96px]">
                  {activeSlice ? activeSlice.label : 'Total PO'}
                </span>
                <span className="text-sm font-mono font-bold text-ink mt-0.5">
                  {formatRpCompact(activeSlice ? activeSlice.amountRp : totalSliceAmount)}
                </span>
                {activeSlice && (
                  <span className="text-[10px] font-semibold text-coffee">
                    {activeSlice.pct.toFixed(1)}%
                  </span>
                )}
              </div>
            </div>

            <div className="w-full space-y-2">
              {slices.map((slice) => {
                const isActive = hoveredId === slice.id;
                return (
                  <div
                    key={slice.id}
                    onMouseEnter={() => setHoveredId(slice.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    className={`rounded-xl px-2.5 py-1.5 transition cursor-default ${
                      isActive ? 'bg-surface-muted/60' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: slice.color }}
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-ink truncate">{slice.label}</p>
                          <p className="text-[10px] text-ink-muted">{slice.sublabel}</p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono font-bold text-ink">
                          {formatRpFull(slice.amountRp)}
                        </p>
                        <p className="text-[10px] font-mono text-ink-muted">
                          {slice.pct.toFixed(1)}%
                        </p>
                      </div>
                    </div>
                    <div className="mt-1 h-1.5 w-full rounded-full bg-surface-muted overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(3, slice.pct)}%`,
                          backgroundColor: slice.color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {slices.length > 0 && (
        <div className="mt-3 pt-2.5 border-t border-line text-[10px] text-ink-muted flex flex-wrap items-center justify-between gap-2">
          <span>
            Pos terbesar: <strong className="text-ink">{slices[0].label}</strong> (
            {slices[0].pct.toFixed(0)}%)
          </span>
          <span>Arahkan kursor untuk sorot</span>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 4. GROUPED BAR CHART PER MENU (TAB 2 LEFT — REALISTIS VS MAKS | SEKARANG VS PO)
// ============================================================================

interface ProductionCapacityChartProps {
  menus: ProductionCapacityMenu[];
  activeMenuId: string | null;
  onSelectMenu: (menuId: string) => void;
}

function realisticBarColor(maxPortions: number): string {
  if (maxPortions <= 30) return 'bg-status-danger-text';
  if (maxPortions <= 75) return 'bg-coffee';
  return 'bg-brand';
}

export function ProductionCapacityChart({
  menus,
  activeMenuId,
  onSelectMenu,
}: ProductionCapacityChartProps) {
  const [compareMode, setCompareMode] = useState<'real_vs_max' | 'now_vs_po'>('real_vs_max');

  const isRealVsMax = compareMode === 'real_vs_max';

  const maxAxisPortions = useMemo(() => {
    const peak = menus.reduce((maxVal, m) => {
      const secondVal = isRealVsMax ? m.maxIndependentPortions : m.postRestockSharedPortions;
      return Math.max(maxVal, m.realisticSharedPortions, secondVal);
    }, 60);
    return Math.max(60, Math.ceil(peak / 50) * 50);
  }, [menus, isRealVsMax]);

  return (
    <div className="rounded-lg border border-line bg-white p-4  flex flex-col justify-between h-full">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-line">
          <div>
            <div className="flex items-center gap-1.5">
              <Coffee className="h-4 w-4 text-ink-secondary" />
              <h3 className="text-sm font-bold text-ink">
                {isRealVsMax
                  ? 'Kapasitas Porsi per Menu (Realistis vs Maks)'
                  : 'Kapasitas Realistis per Menu (Sekarang vs Setelah PO)'}
              </h3>
            </div>
            <p className="text-[11px] text-ink-muted mt-0.5">
              Grouped bar berdampingan diurutkan paling terbatas di atas &bull; klik baris untuk
              cek bahan pembatas.
            </p>
          </div>

          <div role="group" aria-label="Mode perbandingan kapasitas produksi" className="inline-flex flex-wrap rounded-lg bg-surface-muted p-0.5 text-[11px] max-w-full">
            <button
              type="button"
              aria-pressed={isRealVsMax}
              onClick={() => setCompareMode('real_vs_max')}
              className={`min-h-[44px] lg:min-h-[30px] rounded-md px-2.5 py-2 lg:py-1 font-semibold transition ${
                isRealVsMax
                  ? 'bg-brand text-white'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Realistis vs Maks
            </button>
            <button
              type="button"
              aria-pressed={!isRealVsMax}
              onClick={() => setCompareMode('now_vs_po')}
              className={`min-h-[44px] lg:min-h-[30px] rounded-md px-2.5 py-2 lg:py-1 font-semibold transition ${
                !isRealVsMax
                  ? 'bg-brand text-white'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Sekarang vs PO
            </button>
          </div>
        </div>

        <div className="mt-3 space-y-2">
          {menus.map((m) => {
            const bar1Val = m.realisticSharedPortions;
            const bar2Val = isRealVsMax
              ? m.maxIndependentPortions
              : m.postRestockSharedPortions;

            const bar1Pct = Math.max(bar1Val > 0 ? 2 : 0, Math.min(100, (bar1Val / maxAxisPortions) * 100));
            const bar2Pct = Math.max(bar2Val > 0 ? 2 : 0, Math.min(100, (bar2Val / maxAxisPortions) * 100));
            const isSelected = activeMenuId === m.menuId;

            return (
              <button
                key={m.menuId}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelectMenu(m.menuId)}
                className={`min-h-[44px] group w-full text-left rounded-xl px-2.5 py-2 transition border ${
                  isSelected
                    ? 'bg-status-warning-bg border-status-warning-border'
                    : 'border-transparent hover:bg-surface-muted/60 hover:border-line'
                }`}
              >
                <div className="grid grid-cols-12 items-center gap-2.5">
                  <div className="col-span-4 min-w-0">
                    <p className="truncate text-xs font-semibold text-ink group-hover:text-ink">
                      {m.menuName}
                    </p>
                    <p className="truncate text-[10px] text-ink-muted">
                      Pembatas: {m.bottleneckIngredientName}
                    </p>
                  </div>

                  {/* True Grouped Bars: 2 separate parallel bars sharing 1 scale */}
                  <div className="col-span-7 space-y-1">
                    {/* Bar 1: Est. Realistis (Stok Bersama) */}
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-2 rounded-full bg-surface-muted overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${realisticBarColor(
                            m.maxIndependentPortions
                          )}`}
                          style={{ width: `${bar1Pct}%` }}
                          title={`Est. Realistis: ${bar1Val} porsi`}
                        />
                      </div>
                      <span className="w-10 text-right font-mono text-[10px] font-bold text-ink shrink-0">
                        {bar1Val}
                      </span>
                    </div>

                    {/* Bar 2: Maks Independen OR Setelah PO */}
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-2 rounded-full bg-surface-muted overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isRealVsMax ? 'bg-coffee' : 'bg-brand'
                          }`}
                          style={{ width: `${bar2Pct}%` }}
                          title={
                            isRealVsMax
                              ? `Maks Independen: ${bar2Val} porsi`
                              : `Setelah PO Tiba: ${bar2Val} porsi`
                          }
                        />
                      </div>
                      <span
                        className={`w-10 text-right font-mono text-[10px] font-semibold shrink-0 ${
                          isRealVsMax ? 'text-coffee' : 'text-accent'
                        }`}
                      >
                        {bar2Val}
                      </span>
                    </div>
                  </div>

                  <div className="col-span-1 flex justify-end">
                    <ArrowUpRight className="h-3.5 w-3.5 text-ink-muted group-hover:text-ink transition" />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-3 pt-2.5 border-t border-line flex flex-wrap items-center justify-between gap-2 text-[10px] text-ink-muted">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-medium text-ink-secondary">
            <span className="h-2 w-3 rounded-full bg-brand" />
            Atas: Est. Realistis (merah = kritis)
          </span>
          <span
            className={`inline-flex items-center gap-1.5 font-medium ${
              isRealVsMax ? 'text-coffee' : 'text-accent'
            }`}
          >
            <span
              className={`h-2 w-3 rounded-full ${
                isRealVsMax ? 'bg-coffee' : 'bg-brand'
              }`}
            />
            {isRealVsMax ? 'Bawah: Maks Independen' : 'Bawah: Setelah Saran PO'}
          </span>
        </div>
        <span className="font-mono">Skala maks: {maxAxisPortions} porsi</span>
      </div>
    </div>
  );
}

// ============================================================================
// 5. RESTOCK IMPACT CARD (TAB 2 RIGHT)
// ============================================================================

interface RestockImpactCardProps {
  summary: ProductionCapacitySummary;
  onGoToPo: () => void;
}

export function RestockImpactCard({ summary, onGoToPo }: RestockImpactCardProps) {
  const maxPortions = Math.max(
    1,
    summary.totalRealisticPortionsPostRestock,
    summary.totalRealisticPortionsCurrent
  );
  const curPortionPct = Math.max(
    6,
    (summary.totalRealisticPortionsCurrent / maxPortions) * 100
  );
  const maxRev = Math.max(
    1,
    summary.totalPotentialRevenuePostRestockRp,
    summary.totalPotentialRevenueCurrentRp
  );
  const curRevPct = Math.max(
    6,
    (summary.totalPotentialRevenueCurrentRp / maxRev) * 100
  );

  return (
    <div className="rounded-lg border border-line bg-white p-4  flex flex-col justify-between h-full">
      <div className="space-y-4">
        <div className="pb-3 border-b border-line">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-coffee" />
            <h3 className="text-sm font-bold text-ink">
              Dampak Saran Restock PO ke Produksi
            </h3>
          </div>
          <p className="text-[11px] text-ink-muted mt-0.5">
            Perbandingan kapasitas produksi dari stok saat ini vs setelah pesanan PO tiba.
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
            <span className="font-semibold text-ink-secondary">Total Kapasitas Produksi</span>
            <span className="rounded-full bg-status-success-bg border border-status-success-border px-2 py-0.5 text-[10px] font-bold text-accent">
              +{summary.additionalPortionsAfterRestock.toLocaleString('id-ID')} porsi
            </span>
          </div>

          <div className="space-y-1.5 text-[11px]">
            <div>
              <div className="flex flex-wrap justify-between gap-1 text-ink-muted mb-0.5">
                <span>Stok Saat Ini</span>
                <span className="font-mono font-bold text-ink">
                  {summary.totalRealisticPortionsCurrent.toLocaleString('id-ID')} porsi
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-surface-muted overflow-hidden">
                <div
                  className="h-full rounded-full bg-ink-muted"
                  style={{ width: `${curPortionPct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex flex-wrap justify-between gap-1 text-ink-secondary mb-0.5">
                <span>Setelah Saran PO Tiba</span>
                <span className="font-mono font-bold text-accent">
                  {summary.totalRealisticPortionsPostRestock.toLocaleString('id-ID')} porsi
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-surface-muted overflow-hidden">
                <div className="h-full rounded-full bg-brand" style={{ width: '100%' }} />
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-2 pt-3 border-t border-line">
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
            <span className="font-semibold text-ink-secondary">Potensi Omzet Produksi</span>
            <span className="rounded-full bg-status-warning-bg border border-status-warning-border px-2 py-0.5 text-[10px] font-bold text-coffee">
              +{formatRpCompact(summary.additionalRevenueAfterRestockRp)}
            </span>
          </div>

          <div className="space-y-1.5 text-[11px]">
            <div>
              <div className="flex flex-wrap justify-between gap-1 text-ink-muted mb-0.5">
                <span>Stok Saat Ini (Modal {formatRpCompact(summary.totalHppCurrentRp)})</span>
                <span className="font-mono font-bold text-ink">
                  {formatRpFull(summary.totalPotentialRevenueCurrentRp)}
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-surface-muted overflow-hidden">
                <div
                  className="h-full rounded-full bg-ink-muted"
                  style={{ width: `${curRevPct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex flex-wrap justify-between gap-1 text-ink-secondary mb-0.5">
                <span>Setelah PO (Modal {formatRpCompact(summary.totalHppPostRestockRp)})</span>
                <span className="font-mono font-bold text-ink">
                  {formatRpFull(summary.totalPotentialRevenuePostRestockRp)}
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-surface-muted overflow-hidden">
                <div className="h-full rounded-full bg-brand" style={{ width: '100%' }} />
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-surface-muted/60 border border-line/80 p-3 text-[11px] space-y-1">
          <p className="font-semibold text-ink">Pergeseran Batas Menu Lengkap:</p>
          <p className="text-ink-secondary">
            Saat ini menu pertama habis di ~
            <strong className="text-status-danger-text">
              {summary.strictFullMenuPortionsCurrent.toLocaleString('id-ID')} porsi
            </strong>{' '}
            (<em>{summary.firstBottleneckIngredientName}</em>). Setelah PO tiba, semua menu lengkap
            bertahan hingga ~
            <strong className="text-accent">
              {summary.strictFullMenuPortionsPostRestock.toLocaleString('id-ID')} porsi
            </strong>{' '}
            (pembatas berikutnya: <em>{summary.postRestockFirstBottleneckName}</em>).
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onGoToPo}
        className="mt-4 min-h-[44px] w-full rounded-xl bg-brand py-2 text-xs font-semibold text-white hover:bg-brand-hover transition flex items-center justify-center gap-1.5"
      >
        <span>Lihat Draft PO Pemasok</span>
        <ArrowUpRight className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
