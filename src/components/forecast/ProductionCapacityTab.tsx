'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { ProductionCapacityPayload } from '@/types/forecast';
import { ProductionCapacityChart, RestockImpactCard } from '@/components/forecast/ForecastCharts';
import {
  AlertTriangle,
  Coffee,
  ChevronDown,
  ChevronUp,
  Coins,
  TrendingUp,
  ScrollText,
  ArrowUpRight,
} from 'lucide-react';

function formatRp(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

interface ProductionCapacityTabProps {
  capacity: ProductionCapacityPayload | null;
  isLoading?: boolean;
  onOpenRecipes: () => void;
  onGoToPo: () => void;
}

export default function ProductionCapacityTab({
  capacity,
  isLoading = false,
  onOpenRecipes,
  onGoToPo,
}: ProductionCapacityTabProps) {
  const [expandedMenuIds, setExpandedMenuIds] = useState<Set<string>>(() => new Set());
  const [highlightedMenuId, setHighlightedMenuId] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const toggleMenuRow = useCallback((menuId: string) => {
    setExpandedMenuIds((prev) => {
      const next = new Set(prev);
      if (next.has(menuId)) {
        next.delete(menuId);
      } else {
        next.add(menuId);
      }
      return next;
    });
  }, []);

  const handleFocusMenu = useCallback((menuId: string) => {
    setExpandedMenuIds((prev) => {
      const next = new Set(prev);
      next.add(menuId);
      return next;
    });
    setHighlightedMenuId(menuId);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setHighlightedMenuId(null), 2600);

    requestAnimationFrame(() => {
      const el = document.getElementById(`production-row-${menuId}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }, []);

  if (!capacity || capacity.menus.length === 0) {
    return (
      <div className="rounded-lg border border-line bg-white p-8 text-center text-xs text-ink-muted">
        {isLoading
          ? 'Menghitung kapasitas produksi dari stok dan resep aktif...'
          : 'Data resep atau stok bahan belum tersedia untuk menghitung kapasitas produksi.'}
      </div>
    );
  }

  const { summary, menus } = capacity;

  return (
    <div className="space-y-4">
      {/* 1. 4 KPI RINGKAS PRODUKSI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-lg border border-line bg-white p-4 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Kapasitas Realistis
            </span>
            <Coffee className="h-4 w-4 text-ink-secondary shrink-0" aria-hidden="true" />
          </div>
          <h3 className="text-xl sm:text-2xl font-bold text-ink mt-1.5 tabular-nums break-words">
            {summary.totalRealisticPortionsCurrent.toLocaleString('id-ID')} Porsi
          </h3>
          <p className="text-[11px] text-ink-muted mt-0.5 truncate">
            Stok bersama sesuai pola laku (menu lengkap ~{summary.strictFullMenuPortionsCurrent}{' '}
            porsi).
          </p>
        </div>

        <div className="rounded-lg border border-status-danger-border bg-status-danger-bg/70 p-4 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-status-danger-text">
              Menu Paling Terbatas
            </span>
            <AlertTriangle className="h-4 w-4 text-status-danger-text shrink-0" aria-hidden="true" />
          </div>
          <h3 className="text-xl sm:text-2xl font-bold text-status-danger-text mt-1.5 tabular-nums break-words">
            {summary.mostConstrainedMaxPortions.toLocaleString('id-ID')} Porsi
          </h3>
          <p className="text-[11px] text-status-danger-text mt-0.5 truncate">
            {summary.mostConstrainedMenuName} ({summary.mostConstrainedBottleneckName}).
          </p>
        </div>

        <div className="rounded-lg border border-status-warning-border bg-status-warning-bg/70 p-4 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-coffee">
              Modal Produksi Stok Ini
            </span>
            <Coins className="h-4 w-4 text-coffee shrink-0" aria-hidden="true" />
          </div>
          <h3 className="text-xl sm:text-2xl font-bold text-ink mt-1.5 tabular-nums break-words">
            {formatRp(summary.totalHppCurrentRp)}
          </h3>
          <p className="text-[11px] text-coffee mt-0.5 truncate">
            Potensi omzet {formatRp(summary.totalPotentialRevenueCurrentRp)}.
          </p>
        </div>

        <div className="rounded-lg border border-status-success-border bg-status-success-bg/70 p-4 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-status-success-text">
              Setelah Saran Restock
            </span>
            <TrendingUp className="h-4 w-4 text-accent shrink-0" aria-hidden="true" />
          </div>
          <h3 className="text-xl sm:text-2xl font-bold text-status-success-text mt-1.5 tabular-nums break-words">
            {summary.totalRealisticPortionsPostRestock.toLocaleString('id-ID')} Porsi
          </h3>
          <p className="text-[11px] text-status-success-text mt-0.5 truncate">
            +{summary.additionalPortionsAfterRestock.toLocaleString('id-ID')} porsi tambahan
            terbuka.
          </p>
        </div>
      </div>

      {/* 2. 2 VISUALISASI BERDAMPINGAN */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7">
          <ProductionCapacityChart
            menus={menus}
            activeMenuId={highlightedMenuId}
            onSelectMenu={handleFocusMenu}
          />
        </div>
        <div className="xl:col-span-5">
          <RestockImpactCard summary={summary} onGoToPo={onGoToPo} />
        </div>
      </div>

      {/* 3. TABEL DATAR 10 MENU RINGKAS -> EXPAND KESIAPAN BAHAN */}
      <div className="rounded-lg border border-line bg-white  overflow-hidden">
        <div className="px-4 py-3 border-b border-line bg-surface-muted/70 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-ink">
              Rincian Kapasitas per Menu ({menus.length} Menu Aktif)
            </h3>
            <p className="text-[11px] text-ink-muted">
              Klik baris menu untuk mengecek kesiapan masing-masing bahan pembentuknya.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {expandedMenuIds.size > 0 && (
              <button
                type="button"
                onClick={() => setExpandedMenuIds(new Set())}
                className="min-h-[44px] lg:min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-line bg-white px-3 lg:px-2.5 py-2 lg:py-1 text-[11px] font-medium text-ink-secondary hover:bg-surface-muted/60"
              >
                <ChevronUp className="h-3 w-3" aria-hidden="true" />
                <span>Tutup Detail ({expandedMenuIds.size})</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenRecipes}
              className="min-h-[44px] lg:min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-line bg-white px-3 lg:px-2.5 py-2 lg:py-1 text-[11px] font-semibold text-ink-secondary hover:bg-surface-muted/60 transition"
            >
              <ScrollText className="h-3 w-3 text-ink-muted" aria-hidden="true" />
              <span>Edit Resep &amp; HPP</span>
              <ArrowUpRight className="h-3 w-3 text-ink-muted" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-white border-b border-line text-ink-muted font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-4">Menu</th>
                <th className="py-2.5 px-3">Est. Porsi (Realistis)</th>
                <th className="py-2.5 px-3">Maks Independen</th>
                <th className="py-2.5 px-3">Bahan Pembatas</th>
                <th className="py-2.5 px-4 text-right">Modal / Porsi &amp; Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {menus.map((m) => {
                const isExpanded = expandedMenuIds.has(m.menuId);
                const isHighlighted = highlightedMenuId === m.menuId;
                const isTight = m.maxIndependentPortions <= 30;

                return (
                  <React.Fragment key={m.menuId}>
                    <tr
                      id={`production-row-${m.menuId}`}
                      onClick={() => toggleMenuRow(m.menuId)}
                      className={`cursor-pointer transition ${
                        isHighlighted
                          ? 'bg-status-warning-bg'
                          : isExpanded
                          ? 'bg-surface-muted/80'
                          : 'hover:bg-surface-muted/60'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-ink">{m.menuName}</span>
                          <span className="rounded bg-surface-muted px-1.5 py-0.5 text-[10px] font-mono text-ink-muted">
                            {m.salesMixPct.toFixed(1)}% laku
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-3 font-mono">
                        <span className="font-bold text-ink">
                          {m.realisticSharedPortions.toLocaleString('id-ID')} porsi
                        </span>
                        {m.postRestockSharedPortions > m.realisticSharedPortions && (
                          <span className="ml-1.5 text-[10px] text-accent font-medium">
                            &rarr; {m.postRestockSharedPortions.toLocaleString('id-ID')}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3 font-mono">
                        <span
                          className={`font-bold ${
                            isTight
                              ? 'text-status-danger-text'
                              : m.maxIndependentPortions <= 75
                              ? 'text-coffee'
                              : 'text-ink-secondary'
                          }`}
                        >
                          {m.maxIndependentPortions.toLocaleString('id-ID')} porsi
                        </span>
                      </td>

                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
                            isTight
                              ? 'bg-status-danger-bg text-status-danger-text border-status-danger-border'
                              : 'bg-surface-muted text-ink-secondary border-line'
                          }`}
                        >
                          {m.bottleneckIngredientName}
                        </span>
                      </td>

                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-2.5">
                          <span className="font-mono text-ink-secondary">
                            {formatRp(m.hppPerUnit)}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleMenuRow(m.menuId);
                            }}
                            aria-expanded={isExpanded}
                            className={`min-h-[44px] min-w-[44px] lg:min-h-[30px] lg:min-w-0 inline-flex items-center justify-center gap-1 rounded-lg border px-3 lg:px-2 py-2 lg:py-1 text-[10px] font-semibold transition ${
                              isExpanded
                                ? 'border-coffee bg-brand text-white'
                                : 'border-line bg-white text-ink-secondary hover:bg-surface-muted'
                            }`}
                          >
                            <span>{isExpanded ? 'Tutup' : 'Bahan'}</span>
                            {isExpanded ? (
                              <ChevronUp className="h-3 w-3" />
                            ) : (
                              <ChevronDown className="h-3 w-3" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* PANEL EXPAND: KESIAPAN BAHAN PEMBENTUK MENU (FOKUS BOTTLENECK, BUKAN DUPLIKASI EDITOR HPP) */}
                    {isExpanded && (
                      <tr className="bg-surface-muted/80">
                        <td colSpan={5} className="p-4 border-t border-line">
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <span className="font-bold text-ink">
                                Kesiapan Bahan Pembentuk {m.menuName}
                              </span>
                              <span className="text-ink-muted">
                                Setelah restock PO: maks independen naik{' '}
                                <strong className="font-mono text-accent">
                                  {m.maxIndependentPortions.toLocaleString('id-ID')} &rarr;{' '}
                                  {m.postRestockMaxPortions.toLocaleString('id-ID')} porsi
                                </strong>
                              </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                              {m.recipeReadiness.map((comp) => (
                                <div
                                  key={comp.ingredientId}
                                  className={`rounded-xl border p-3 text-[11px] ${
                                    comp.isBottleneck
                                      ? 'border-status-danger-border bg-status-danger-bg/60'
                                      : 'border-line bg-white'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-semibold text-ink truncate">
                                      {comp.ingredientName}
                                    </span>
                                    {comp.isBottleneck && (
                                      <span className="shrink-0 rounded bg-status-danger-text px-1.5 py-0.5 text-[9px] font-bold text-white uppercase">
                                        Pembatas
                                      </span>
                                    )}
                                  </div>
                                  <p className="mt-1.5 font-mono text-sm font-bold text-ink">
                                    {comp.supportedPortions.toLocaleString('id-ID')} porsi
                                  </p>
                                  <p className="text-[10px] text-ink-muted mt-0.5 font-mono">
                                    Stok {comp.availableStock.toLocaleString('id-ID')} {comp.unit} ÷{' '}
                                    {comp.qtyRequired} {comp.unit}/porsi
                                  </p>
                                </div>
                              ))}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted pt-1">
                              <span>
                                Modal bahan per porsi:{' '}
                                <strong className="font-mono text-ink">
                                  {formatRp(m.hppPerUnit)}
                                </strong>{' '}
                                (Harga jual {formatRp(m.unitPrice)}).
                              </span>
                              <button
                                type="button"
                                onClick={onOpenRecipes}
                                className="min-h-[44px] lg:min-h-[28px] inline-flex items-center px-2 -mx-2 rounded-lg text-left font-semibold text-ink-secondary hover:text-ink underline underline-offset-2"
                              >
                                Lihat kalkulator margin lengkap di Resep Menu &amp; HPP &rarr;
                              </button>
                            </div>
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
      </div>
    </div>
  );
}
