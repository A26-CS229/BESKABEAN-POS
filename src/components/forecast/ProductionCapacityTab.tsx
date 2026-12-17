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
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        {isLoading
          ? 'Menghitung kapasitas produksi dari stok dan resep aktif...'
          : 'Data resep atau stok bahan belum tersedia untuk menghitung kapasitas produksi.'}
      </div>
    );
  }

  const { summary, menus } = capacity;

  return (
    <div className="space-y-5">
      {/* 1. 4 KPI RINGKAS PRODUKSI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Kapasitas Realistis
            </span>
            <Coffee className="h-4 w-4 text-slate-700 shrink-0" />
          </div>
          <h3 className="text-2xl font-bold text-slate-900 mt-2">
            {summary.totalRealisticPortionsCurrent.toLocaleString('id-ID')} Porsi
          </h3>
          <p className="text-xs text-slate-600 mt-1 truncate">
            Stok bersama (menu lengkap ~{summary.strictFullMenuPortionsCurrent} porsi).
          </p>
        </div>

        <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-rose-800">
              Menu Paling Terbatas
            </span>
            <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
          </div>
          <h3 className="text-2xl font-bold text-rose-900 mt-2">
            {summary.mostConstrainedMaxPortions.toLocaleString('id-ID')} Porsi
          </h3>
          <p className="text-xs text-rose-800 mt-1 truncate">
            {summary.mostConstrainedMenuName} ({summary.mostConstrainedBottleneckName}).
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-amber-900">
              Modal Produksi Stok Ini
            </span>
            <Coins className="h-4 w-4 text-amber-700 shrink-0" />
          </div>
          <h3 className="text-2xl font-bold text-amber-950 mt-2">
            {formatRp(summary.totalHppCurrentRp)}
          </h3>
          <p className="text-xs text-amber-900 mt-1 truncate">
            Potensi omzet {formatRp(summary.totalPotentialRevenueCurrentRp)}.
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-emerald-900">
              Setelah Saran Restock
            </span>
            <TrendingUp className="h-4 w-4 text-emerald-700 shrink-0" />
          </div>
          <h3 className="text-2xl font-bold text-emerald-950 mt-2">
            {summary.totalRealisticPortionsPostRestock.toLocaleString('id-ID')} Porsi
          </h3>
          <p className="text-xs text-emerald-900 mt-1 truncate">
            +{summary.additionalPortionsAfterRestock.toLocaleString('id-ID')} porsi tambahan terbuka.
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
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-100 bg-slate-50/80 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Rincian Kapasitas per Menu ({menus.length} Menu Aktif)
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Klik baris menu untuk mengecek kesiapan bahan pembentuknya.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {expandedMenuIds.size > 0 && (
              <button
                type="button"
                onClick={() => setExpandedMenuIds(new Set())}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 min-h-[38px] text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ChevronUp className="h-3.5 w-3.5" />
                <span>Tutup Detail ({expandedMenuIds.size})</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenRecipes}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 min-h-[38px] text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <ScrollText className="h-3.5 w-3.5 text-slate-600" />
              <span>Edit Resep &amp; HPP</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-slate-500" />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-white border-b border-slate-100 text-slate-600 font-semibold uppercase tracking-wide text-xs">
                <th className="py-3 px-4">Menu</th>
                <th className="py-3 px-3">Est. Porsi (Realistis)</th>
                <th className="py-3 px-3">Maks Independen</th>
                <th className="py-3 px-3">Bahan Pembatas</th>
                <th className="py-3 px-4 text-right">Modal / Porsi &amp; Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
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
                          ? 'bg-amber-50/90'
                          : isExpanded
                          ? 'bg-slate-50/90'
                          : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900">{m.menuName}</span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-mono text-slate-600">
                            {m.salesMixPct.toFixed(1)}% laku
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 font-mono">
                        <span className="font-bold text-slate-900">
                          {m.realisticSharedPortions.toLocaleString('id-ID')} porsi
                        </span>
                        {m.postRestockSharedPortions > m.realisticSharedPortions && (
                          <span className="ml-1.5 text-xs text-emerald-700 font-semibold">
                            &rarr; {m.postRestockSharedPortions.toLocaleString('id-ID')}
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-3 font-mono">
                        <span
                          className={`font-bold ${
                            isTight
                              ? 'text-rose-700'
                              : m.maxIndependentPortions <= 75
                              ? 'text-orange-700'
                              : 'text-slate-700'
                          }`}
                        >
                          {m.maxIndependentPortions.toLocaleString('id-ID')} porsi
                        </span>
                      </td>

                      <td className="py-3.5 px-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold border ${
                            isTight
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {m.bottleneckIngredientName}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-2.5">
                          <span className="font-mono text-slate-700">
                            {formatRp(m.hppPerUnit)}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleMenuRow(m.menuId);
                            }}
                            aria-expanded={isExpanded}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 min-h-[34px] text-xs font-semibold transition ${
                              isExpanded
                                ? 'border-slate-900 bg-slate-900 text-white'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <span>{isExpanded ? 'Tutup' : 'Bahan'}</span>
                            {isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* PANEL EXPAND: KESIAPAN BAHAN PEMBENTUK MENU (FOKUS BOTTLENECK, BUKAN DUPLIKASI EDITOR HPP) */}
                    {isExpanded && (
                      <tr className="bg-slate-50/90">
                        <td colSpan={5} className="p-4 border-t border-slate-100">
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="font-bold text-slate-900 text-sm">
                                Kesiapan Bahan Pembentuk {m.menuName}
                              </span>
                              <span className="text-slate-600">
                                Setelah restock PO: maks independen naik{' '}
                                <strong className="font-mono text-emerald-700">
                                  {m.maxIndependentPortions.toLocaleString('id-ID')} &rarr;{' '}
                                  {m.postRestockMaxPortions.toLocaleString('id-ID')} porsi
                                </strong>
                              </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                              {m.recipeReadiness.map((comp) => (
                                <div
                                  key={comp.ingredientId}
                                  className={`rounded-xl border p-3.5 text-xs ${
                                    comp.isBottleneck
                                      ? 'border-rose-200 bg-rose-50/60'
                                      : 'border-slate-200 bg-white'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1.5">
                                    <span className="font-semibold text-slate-900 truncate text-sm">
                                      {comp.ingredientName}
                                    </span>
                                    {comp.isBottleneck && (
                                      <span className="shrink-0 rounded bg-rose-600 px-2 py-0.5 text-xs font-bold text-white uppercase">
                                        Pembatas
                                      </span>
                                    )}
                                  </div>
                                  <p className="mt-1.5 font-mono text-base font-bold text-slate-900">
                                    {comp.supportedPortions.toLocaleString('id-ID')} porsi
                                  </p>
                                  <p className="text-xs text-slate-600 mt-1 font-mono">
                                    Stok {comp.availableStock.toLocaleString('id-ID')} {comp.unit} ÷{' '}
                                    {comp.qtyRequired} {comp.unit}/porsi
                                  </p>
                                </div>
                              ))}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-1">
                              <span>
                                Modal bahan per porsi:{' '}
                                <strong className="font-mono text-slate-900">
                                  {formatRp(m.hppPerUnit)}
                                </strong>{' '}
                                (Harga jual {formatRp(m.unitPrice)}).
                              </span>
                              <button
                                type="button"
                                onClick={onOpenRecipes}
                                className="font-semibold text-slate-800 hover:text-slate-950 underline underline-offset-2"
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
