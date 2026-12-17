'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '@/context/AppContext';
import type { IngredientCategory } from '@/types';
import type {
  HybridForecastItem,
  HybridForecastResponse,
  SupplierOrderGroup,
  SupplierRecord,
} from '@/types/forecast';
import {
  BudgetBreakdownChart,
  CATEGORY_SHORT_LABELS,
  PredictiveTimeSeriesChart,
  StockRunwayChart,
} from '@/components/forecast/ForecastCharts';
import ProductionCapacityTab from '@/components/forecast/ProductionCapacityTab';
import {
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Info,
  Check,
  ShieldCheck,
  RefreshCw,
  Truck,
  Boxes,
  Coffee,
  Plus,
  Trash2,
  Settings2,
  X,
  ChevronDown,
  ChevronUp,
  Calculator,
  CalendarClock,
  Filter,
  Activity,
  ArrowUpRight,
} from 'lucide-react';

const VALID_CATEGORIES: IngredientCategory[] = [
  'coffee',
  'dairy',
  'sweetener',
  'flavor',
  'packaging',
  'other',
];

const URGENCY_RANK: Record<HybridForecastItem['urgency'], number> = {
  emergency: 0,
  critical: 1,
  warning: 2,
  safe: 3,
};

function formatRp(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

function extractForecastErrorText(
  payload: { error?: string | { message?: string }; message?: string },
  fallback: string
): string {
  if (typeof payload.error === 'string' && payload.error.trim()) {
    return payload.error;
  }
  if (
    payload.error &&
    typeof payload.error === 'object' &&
    typeof payload.error.message === 'string' &&
    payload.error.message.trim()
  ) {
    return payload.error.message;
  }
  if (typeof payload.message === 'string' && payload.message.trim()) {
    return payload.message;
  }
  return fallback;
}

function buildSupplierGroups(items: HybridForecastItem[]): SupplierOrderGroup[] {
  const map = new Map<string, HybridForecastItem[]>();
  for (const item of items) {
    const existing = map.get(item.supplierId) ?? [];
    existing.push(item);
    map.set(item.supplierId, existing);
  }
  return [...map.entries()]
    .map(([supplierId, groupItems]) => {
      const sorted = [...groupItems].sort((a, b) => {
        const diff = URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency];
        if (diff !== 0) return diff;
        return a.daysUntilDepleted - b.daysUntilDepleted;
      });
      const orderItems = sorted.filter((i) => i.recommendedRestockQty > 0);
      const totalPo = orderItems.reduce((s, i) => s + i.estimatedPoCostRp, 0);
      const supplierName = sorted[0]?.supplierName ?? supplierId;
      const deliverySchedule = sorted[0]?.deliverySchedule ?? 'Senin & Kamis 07:15 WIB';
      const lines = [
        `*PURCHASE ORDER - ${supplierName.toUpperCase()}*`,
        'Outlet: BeskaBean Coffee Roastery Cabang UPN Veteran Jakarta',
        `Jadwal Kirim: ${deliverySchedule}`,
        '',
        ...orderItems.map(
          (i) =>
            `• [${i.urgency.toUpperCase()}] *${i.ingredientName}* (${i.category}): ${i.recommendedRestockQty.toLocaleString('id-ID')} ${i.unit} (Est. ${formatRp(i.estimatedPoCostRp)})`
        ),
        '',
        `*Total Estimasi PO:* ${formatRp(totalPo)}`,
      ];
      return {
        supplierId,
        supplierName,
        deliverySchedule,
        ingredientCount: sorted.length,
        orderItemCount: orderItems.length,
        urgentCount: sorted.filter((i) => i.urgency === 'emergency' || i.urgency === 'critical')
          .length,
        totalEstimatedPoCostRp: totalPo,
        whatsappDraft: lines.join('\n'),
        items: sorted,
      };
    })
    .sort((a, b) => {
      if (b.urgentCount !== a.urgentCount) return b.urgentCount - a.urgentCount;
      return b.totalEstimatedPoCostRp - a.totalEstimatedPoCostRp;
    });
}

type ForecastMainTab = 'stock' | 'production' | 'po';

export default function ForecastView() {
  const { ingredients, getAIForecasts, setActiveTab } = useApp();

  const [hybridForecast, setHybridForecast] = useState<HybridForecastResponse | null>(null);
  const [isForecastLoading, setIsForecastLoading] = useState<boolean>(true);
  const [forecastError, setForecastError] = useState<string | null>(null);

  const stockFingerprint = useMemo(
    () => ingredients.map((i) => `${i.id}:${i.stock}:${i.minStock}:${i.costPerUnit}`).join('|'),
    [ingredients]
  );

  const forecastAbortRef = useRef<AbortController | null>(null);

  const refreshForecast = useCallback(async () => {
    forecastAbortRef.current?.abort();
    const controller = new AbortController();
    forecastAbortRef.current = controller;

    setIsForecastLoading(true);
    setForecastError(null);
    try {
      const res = await fetch('/api/ai/forecast', {
        cache: 'no-store',
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          extractForecastErrorText(data, 'Gagal memuat rekomendasi restock.')
        );
      }
      if (forecastAbortRef.current === controller) {
        setHybridForecast(data as HybridForecastResponse);
        setForecastError(null);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      if (forecastAbortRef.current === controller) {
        setForecastError(
          err instanceof Error ? err.message : 'Gagal menghubungi server prediksi restock.'
        );
      }
    } finally {
      if (forecastAbortRef.current === controller) {
        setIsForecastLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void refreshForecast();
    }, 0);
    return () => {
      clearTimeout(timer);
      forecastAbortRef.current?.abort();
      forecastAbortRef.current = null;
    };
  }, [stockFingerprint, refreshForecast]);

  // 3 Tab Utama Sejajar (Tanpa Sub-Tab)
  const [mainTab, setMainTab] = useState<ForecastMainTab>('stock');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [onlyNeedsOrder, setOnlyNeedsOrder] = useState<boolean>(false);
  const [selectedChartIngId, setSelectedChartIngId] = useState<string>('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [highlightedIngId, setHighlightedIngId] = useState<string | null>(null);
  const [isGuideOpen, setIsGuideOpen] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isSupplierModalOpen, setIsSupplierModalOpen] = useState(false);
  const [supplierFeedback, setSupplierFeedback] = useState<string | null>(null);
  const [supplierError, setSupplierError] = useState<string | null>(null);
  const [isSavingSupplier, setIsSavingSupplier] = useState(false);

  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isSupplierModalOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsSupplierModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSupplierModalOpen]);

  const [supplierForm, setSupplierForm] = useState<{
    supplier_id: string;
    supplier_name: string;
    category_focus: IngredientCategory;
    lead_time_days: number;
    delivery_schedule: string;
    contact_pic: string;
    contact_phone: string;
    notes: string;
  }>({
    supplier_id: '',
    supplier_name: '',
    category_focus: 'other',
    lead_time_days: 3,
    delivery_schedule: 'Senin & Kamis 07:15 WIB',
    contact_pic: '-',
    contact_phone: '+62-',
    notes: '',
  });

  const forecasts: HybridForecastItem[] = useMemo(() => {
    if (hybridForecast && hybridForecast.items.length > 0) {
      return hybridForecast.items;
    }
    return getAIForecasts().map((base) => {
      const ing = ingredients.find((i) => i.id === base.ingredientId);
      const unitCost = ing?.costPerUnit ?? 0;
      const category = ing?.category ?? 'other';
      const minStock = ing?.minStock ?? 0;
      return {
        ingredientId: base.ingredientId,
        ingredientName: base.ingredientName,
        category,
        currentStock: base.currentStock,
        reservedStock: 0,
        availableStock: base.currentStock,
        unit: base.unit,
        avgDailyUsage: base.avgDailyUsage,
        predNext1dP50: base.avgDailyUsage,
        predLeadTimeP50: Number((base.avgDailyUsage * 3).toFixed(1)),
        predLeadTimeP90: Number((base.avgDailyUsage * 3.6).toFixed(1)),
        staticRop: minStock,
        dynamicRop: minStock,
        dynamicSafetyStock: 0,
        shelfLifeCapQty: base.avgDailyUsage * (category === 'dairy' ? 9 : 21),
        shelfLifeDays: category === 'dairy' ? 14 : 60,
        supplierLeadTimeDays: 3,
        reviewPeriodDays: category === 'dairy' ? 4 : 7,
        reviewPeriodDemand: Number((base.avgDailyUsage * (category === 'dairy' ? 4 : 7)).toFixed(1)),
        rawOrderQty: base.recommendedRestockQty,
        daysUntilDepleted: base.daysUntilDepleted ?? 999,
        recommendedRestockQty: base.recommendedRestockQty,
        moq: 100,
        orderStep: 50,
        unitCost,
        estimatedPoCostRp: Math.round(base.recommendedRestockQty * unitCost),
        estimatedOverstockSavingsRp: Math.round(base.recommendedRestockQty * 0.35 * unitCost),
        supplierId: 'SUP_FALLBACK',
        supplierName: 'Roastery Pusat / Umum',
        deliverySchedule: 'Senin & Kamis 07:15 WIB',
        poScheduleAction:
          base.urgency === 'critical'
            ? 'Masuk PO Rutin Terdekat'
            : base.urgency === 'warning'
            ? 'Jadwalkan PO Rutin Berikutnya'
            : 'Stok Aman',
        shelfLifeCapped: false,
        overstockRiskNote: null,
        rolling7dShrinkageRatePct: 0,
        leadTimeWeekendDays: 0,
        leadTimePaydayDays: 0,
        projectedStockoutDate: null,
        skuTestWapePct: null,
        urgency: base.urgency,
        confidenceScore: base.confidenceScore ?? 0,
        demandHistory21d: [],
        demandForecast14d: [],
        stockSimulation14d: [],
      };
    });
  }, [hybridForecast, getAIForecasts, ingredients]);

  const [selectedIngForRule, setSelectedIngForRule] = useState<string>('');
  const activeRuleIngId = selectedIngForRule || forecasts[0]?.ingredientId || '';
  const activeRuleItem = forecasts.find((f) => f.ingredientId === activeRuleIngId);

  const [ruleDraft, setRuleDraft] = useState<{
    category: IngredientCategory;
    supplier_id: string;
    moq: number;
    order_step: number;
    review_period_days: number;
  } | null>(null);

  const suppliers: SupplierRecord[] = hybridForecast?.suppliers ?? [];
  const summary = hybridForecast?.summary;
  const productionCapacity = hybridForecast?.productionCapacity ?? null;

  const emergencyCount =
    summary?.emergencyCount ?? forecasts.filter((f) => f.urgency === 'emergency').length;
  const criticalCount =
    summary?.criticalCount ?? forecasts.filter((f) => f.urgency === 'critical').length;
  const warningCount =
    summary?.warningCount ?? forecasts.filter((f) => f.urgency === 'warning').length;
  const safeCount =
    summary?.safeCount ?? forecasts.filter((f) => f.urgency === 'safe').length;
  const totalPoRp =
    summary?.totalEstimatedPoCostRp ??
    forecasts.reduce((sum, f) => sum + f.estimatedPoCostRp, 0);
  const overstockSavingsRp =
    summary?.estimatedOverstockSavingsRp ??
    forecasts.reduce((sum, f) => sum + f.estimatedOverstockSavingsRp, 0);
  const accuracyDisplayPct =
    summary?.hybridLeadTimeWapePct != null
      ? Math.round(100 - summary.hybridLeadTimeWapePct)
      : null;

  // 1 Tabel Datar diurutkan berdasarkan criticality (Darurat -> Segera Pesan -> Sisa hari terkecil -> Biaya PO terbesar)
  const sortedFilteredForecasts = useMemo(() => {
    return forecasts
      .filter((f) => {
        if (selectedCategory !== 'all' && f.category !== selectedCategory) return false;
        if (onlyNeedsOrder && f.recommendedRestockQty <= 0) return false;
        return true;
      })
      .sort((a, b) => {
        const rankDiff = URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency];
        if (rankDiff !== 0) return rankDiff;
        if (a.daysUntilDepleted !== b.daysUntilDepleted) {
          return a.daysUntilDepleted - b.daysUntilDepleted;
        }
        return b.estimatedPoCostRp - a.estimatedPoCostRp;
      });
  }, [forecasts, selectedCategory, onlyNeedsOrder]);

  const allSupplierGroups = useMemo(() => {
    if (hybridForecast?.bySupplier && hybridForecast.bySupplier.length > 0) {
      return [...hybridForecast.bySupplier].sort((a, b) => {
        if (b.urgentCount !== a.urgentCount) return b.urgentCount - a.urgentCount;
        return b.totalEstimatedPoCostRp - a.totalEstimatedPoCostRp;
      });
    }
    return buildSupplierGroups(forecasts);
  }, [hybridForecast, forecasts]);

  const suppliersNeedingOrderCount = allSupplierGroups.filter((s) => s.orderItemCount > 0).length;

  const activeChartIngId =
    selectedChartIngId && forecasts.some((f) => f.ingredientId === selectedChartIngId)
      ? selectedChartIngId
      : sortedFilteredForecasts[0]?.ingredientId ?? forecasts[0]?.ingredientId ?? '';

  const toggleExpandRow = useCallback((ingredientId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(ingredientId)) {
        next.delete(ingredientId);
      } else {
        next.add(ingredientId);
      }
      return next;
    });
  }, []);

  // Dipicu saat user klik ikon loncat ke detail tabel dari panel Prioritas Ketahanan Stok
  const handleJumpToTableRow = useCallback(
    (ingredientId: string) => {
      const target = forecasts.find((f) => f.ingredientId === ingredientId);
      if (!target) return;

      setSelectedChartIngId(ingredientId);
      if (selectedCategory !== 'all' && selectedCategory !== target.category) {
        setSelectedCategory('all');
      }
      if (onlyNeedsOrder && target.recommendedRestockQty <= 0) {
        setOnlyNeedsOrder(false);
      }
      setExpandedIds((prev) => {
        const next = new Set(prev);
        next.add(ingredientId);
        return next;
      });
      setHighlightedIngId(ingredientId);

      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = setTimeout(() => {
        setHighlightedIngId(null);
      }, 2600);

      requestAnimationFrame(() => {
        const el = document.getElementById(`forecast-row-${ingredientId}`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    },
    [forecasts, selectedCategory, onlyNeedsOrder]
  );

  // Dipicu dari panel detail baris untuk menampilkan bahan tersebut di Hero Predictive Chart
  const handleShowInHeroChart = useCallback((ingredientId: string) => {
    setSelectedChartIngId(ingredientId);
    requestAnimationFrame(() => {
      const el = document.getElementById('predictive-hero-chart');
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }, []);

  const handleCopyText = async (text: string, key: string) => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2500);
    } catch {
      alert('Gagal menyalin teks ke clipboard. Silakan salin secara manual.');
    }
  };

  const handleCopyAllOrders = () => {
    const sections = allSupplierGroups
      .filter((s) => s.orderItemCount > 0)
      .map((s) => s.whatsappDraft)
      .join('\n\n────────────────────────\n\n');

    const header = `*REKAP RENCANA BELANJA BAHAN - BESKABEAN UPN JAKARTA*\nTanggal: ${new Date().toLocaleDateString('id-ID')}\nTotal Estimasi PO: ${formatRp(totalPoRp)}\n\n`;
    handleCopyText(header + (sections || 'Seluruh stok bahan baku aman.'), 'all');
  };

  const handleOpenSupplierModal = () => {
    setSupplierFeedback(null);
    setSupplierError(null);
    if (activeRuleItem) {
      const rule = hybridForecast?.ingredientProcurement?.[activeRuleItem.ingredientId];
      const rawSupplierId = rule?.supplier_id ?? activeRuleItem.supplierId;
      const validSupplierId = suppliers.some((s) => s.supplier_id === rawSupplierId)
        ? rawSupplierId
        : (suppliers[0]?.supplier_id ?? '');
      setRuleDraft({
        category: rule?.category ?? activeRuleItem.category,
        supplier_id: validSupplierId,
        moq: rule?.moq ?? activeRuleItem.moq,
        order_step: rule?.order_step ?? activeRuleItem.orderStep,
        review_period_days: rule?.review_period_days ?? 4,
      });
    }
    setIsSupplierModalOpen(true);
  };

  const handleSelectIngredientForRule = (ingId: string) => {
    setSelectedIngForRule(ingId);
    const target = forecasts.find((f) => f.ingredientId === ingId);
    const rule = hybridForecast?.ingredientProcurement?.[ingId];
    if (target) {
      const rawSupplierId = rule?.supplier_id ?? target.supplierId;
      const validSupplierId = suppliers.some((s) => s.supplier_id === rawSupplierId)
        ? rawSupplierId
        : (suppliers[0]?.supplier_id ?? '');
      setRuleDraft({
        category: rule?.category ?? target.category,
        supplier_id: validSupplierId,
        moq: rule?.moq ?? target.moq,
        order_step: rule?.order_step ?? target.orderStep,
        review_period_days: rule?.review_period_days ?? 4,
      });
    }
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setSupplierError(null);
    setSupplierFeedback(null);
    setIsSavingSupplier(true);
    try {
      const res = await fetch('/api/ai/suppliers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...supplierForm,
          category_focus: [supplierForm.category_focus],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(extractForecastErrorText(data, 'Gagal menyimpan pemasok.'));
      }
      setSupplierFeedback(`Pemasok ${data.supplier.supplier_id} berhasil disimpan.`);
      setSupplierForm({
        supplier_id: '',
        supplier_name: '',
        category_focus: 'other',
        lead_time_days: 3,
        delivery_schedule: 'Senin & Kamis 07:15 WIB',
        contact_pic: '-',
        contact_phone: '+62-',
        notes: '',
      });
      await refreshForecast();
    } catch (err) {
      setSupplierError(err instanceof Error ? err.message : 'Gagal menyimpan pemasok.');
    } finally {
      setIsSavingSupplier(false);
    }
  };

  const handleDeleteSupplier = async (supplierId: string) => {
    if (isSavingSupplier) return;
    setSupplierError(null);
    setSupplierFeedback(null);
    setIsSavingSupplier(true);
    try {
      const res = await fetch(
        `/api/ai/suppliers?supplier_id=${encodeURIComponent(supplierId)}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(extractForecastErrorText(data, 'Gagal menghapus pemasok.'));
      }
      setSupplierFeedback(`Pemasok ${supplierId} dihapus.`);
      await refreshForecast();
    } catch (err) {
      setSupplierError(err instanceof Error ? err.message : 'Gagal menghapus pemasok.');
    } finally {
      setIsSavingSupplier(false);
    }
  };

  const handleSaveProcurementRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRuleIngId || !ruleDraft || isSavingSupplier) return;
    if (!ruleDraft.supplier_id) {
      setSupplierError('Pilih pemasok terlebih dahulu.');
      return;
    }
    setSupplierError(null);
    setSupplierFeedback(null);
    setIsSavingSupplier(true);
    try {
      const res = await fetch('/api/ai/suppliers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ingredient_id: activeRuleIngId,
          ...ruleDraft,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          extractForecastErrorText(data, 'Gagal memperbarui aturan MOQ & pemasok.')
        );
      }
      setSupplierFeedback(`Pengaturan pemasok & MOQ untuk ${activeRuleIngId} diperbarui.`);
      await refreshForecast();
    } catch (err) {
      setSupplierError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setIsSavingSupplier(false);
    }
  };

  const renderUrgencyBadge = (urgency: HybridForecastItem['urgency']) => {
    if (urgency === 'emergency') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-800 border border-rose-300">
          <AlertTriangle className="h-3.5 w-3.5" />
          Darurat
        </span>
      );
    }
    if (urgency === 'critical') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2.5 py-0.5 text-xs font-semibold text-orange-800 border border-orange-200">
          <AlertTriangle className="h-3.5 w-3.5" />
          Segera Pesan
        </span>
      );
    }
    if (urgency === 'warning') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 border border-amber-200">
          Jadwal Rutin
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-200">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Aman
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* 1. HEADER GLOBAL RINGKAS */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
            Rencana Restock, Kapasitas Produksi &amp; Draft PO
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Pantau ketahanan bahan, cek kapasitas porsi menu, dan salin draft PO per pemasok.
          </p>
          {(accuracyDisplayPct != null || hybridForecast?.forecastReferenceDate) && (
            <div className="flex flex-wrap items-center gap-2.5 mt-2">
              {accuracyDisplayPct != null && (
                <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 inline-flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Akurasi Prediksi ~{accuracyDisplayPct}%
                </span>
              )}
              {hybridForecast?.forecastReferenceDate && (
                <span className="text-xs text-slate-600">
                  Basis data: {hybridForecast.forecastReferenceDate}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleOpenSupplierModal}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 min-h-[42px] text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            <Settings2 className="h-4 w-4 text-slate-600" />
            <span>Pemasok &amp; MOQ ({suppliers.length})</span>
          </button>

          <button
            type="button"
            onClick={() => void refreshForecast()}
            disabled={isForecastLoading}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 min-h-[42px] text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition"
          >
            <RefreshCw className={`h-4 w-4 ${isForecastLoading ? 'animate-spin' : ''}`} />
            <span>Perbarui</span>
          </button>

          <button
            type="button"
            onClick={handleCopyAllOrders}
            className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 min-h-[42px] text-sm font-semibold text-white hover:bg-slate-800 transition shadow-2xs"
          >
            {copiedKey === 'all' ? (
              <>
                <Check className="h-4 w-4 text-emerald-400" />
                <span>Rekap PO Tersalin!</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                <span>Salin Rekap PO</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Warning jika endpoint fallback */}
      {forecastError && (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 flex items-center justify-between gap-3"
        >
          <span>{forecastError}. Menampilkan estimasi cadangan sementara.</span>
          <button
            type="button"
            onClick={() => void refreshForecast()}
            className="shrink-0 rounded-lg bg-amber-700 px-3 py-1.5 min-h-[36px] text-xs font-semibold text-white hover:bg-amber-800"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* 2. 3 TAB UTAMA SEJAJAR (TANPA SUB-TAB - 1 TAB = 1 KONTEKS) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => setMainTab('stock')}
            className={`flex items-center justify-between gap-2 rounded-xl px-4 py-3 text-left transition ${
              mainTab === 'stock'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Boxes className="h-4 w-4 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-bold truncate">Stok &amp; Restock</p>
                <p
                  className={`text-xs truncate ${
                    mainTab === 'stock' ? 'text-slate-200' : 'text-slate-600'
                  }`}
                >
                  Ketahanan bahan &amp; saran order
                </p>
              </div>
            </div>
            {emergencyCount + criticalCount > 0 && (
              <span
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  mainTab === 'stock'
                    ? 'bg-rose-500 text-white'
                    : 'bg-rose-50 text-rose-700 border border-rose-200'
                }`}
              >
                {emergencyCount + criticalCount} kritis
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMainTab('production')}
            className={`flex items-center justify-between gap-2 rounded-xl px-4 py-3 text-left transition ${
              mainTab === 'production'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Coffee className="h-4 w-4 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-bold truncate">Kapasitas Produksi</p>
                <p
                  className={`text-xs truncate ${
                    mainTab === 'production' ? 'text-slate-200' : 'text-slate-600'
                  }`}
                >
                  Porsi produk &amp; bahan pembatas
                </p>
              </div>
            </div>
            {productionCapacity && (
              <span
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold font-mono ${
                  mainTab === 'production'
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {productionCapacity.summary.totalRealisticPortionsCurrent} porsi
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMainTab('po')}
            className={`flex items-center justify-between gap-2 rounded-xl px-4 py-3 text-left transition ${
              mainTab === 'po'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Truck className="h-4 w-4 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-bold truncate">Draft PO Pemasok</p>
                <p
                  className={`text-xs truncate ${
                    mainTab === 'po' ? 'text-slate-200' : 'text-slate-600'
                  }`}
                >
                  Alokasi belanja &amp; kirim WA PO
                </p>
              </div>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                mainTab === 'po'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              {suppliersNeedingOrderCount} pemasok
            </span>
          </button>
        </div>
      </div>

      {/* =================================================================== */}
      {/* TAB 1: STOK & RESTOCK (4 KPI + GRAFIK RUNWAY + 1 TABEL DATAR RINGKAS) */}
      {/* =================================================================== */}
      {mainTab === 'stock' && (
        <div className="space-y-5">
          {/* 4 KPI Ringkas Stok */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4 text-rose-950 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-rose-800">
                  Pesan Darurat
                </span>
                <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
              </div>
              <h3 className="text-2xl font-bold text-rose-900 mt-2">{emergencyCount} Bahan</h3>
              <p className="text-xs text-rose-800 mt-1 truncate">
                Di bawah batas darurat; pesan segera.
              </p>
            </div>

            <div className="rounded-2xl border border-orange-200 bg-orange-50/70 p-4 text-orange-950 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-orange-900">
                  Segera Masuk PO
                </span>
                <TrendingUp className="h-4 w-4 text-orange-600 shrink-0" />
              </div>
              <h3 className="text-2xl font-bold text-orange-900 mt-2">{criticalCount} Bahan</h3>
              <p className="text-xs text-orange-900 mt-1 truncate">
                Wajib masuk jadwal Senin / Kamis 07:15.
              </p>
            </div>

            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-amber-950 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-amber-900">
                  Rutin / Aman
                </span>
                <CheckCircle2 className="h-4 w-4 text-amber-600 shrink-0" />
              </div>
              <h3 className="text-2xl font-bold text-amber-900 mt-2">
                {warningCount} Rutin &bull; {safeCount} Aman
              </h3>
              <p className="text-xs text-amber-900 mt-1 truncate">
                Terkendali &amp; aman dari kedaluwarsa.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-900 p-4 text-white shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-200">
                  Estimasi Belanja PO
                </span>
                <Truck className="h-4 w-4 text-amber-300 shrink-0" />
              </div>
              <h3 className="text-2xl font-bold text-white mt-2">{formatRp(totalPoRp)}</h3>
              <p className="text-xs text-emerald-300 mt-1 truncate">
                Hemat kelebihan stok ~{formatRp(overstockSavingsRp)}
              </p>
            </div>
          </div>

          {/* Grid Visualisasi Utama 7:5 - Hero Predictive Time-Series (Kiri) + Compact Triage (Kanan) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-7">
              <PredictiveTimeSeriesChart
                items={forecasts}
                selectedIngredientId={activeChartIngId}
                onSelectIngredient={setSelectedChartIngId}
              />
            </div>
            <div className="xl:col-span-5">
              <StockRunwayChart
                items={forecasts}
                activeIngredientId={activeChartIngId}
                onSelectIngredient={setSelectedChartIngId}
                onJumpToDetail={handleJumpToTableRow}
              />
            </div>
          </div>

          {/* 1 Tabel Datar 10 Bahan (Diurutkan Criticality + Badge Kategori + Filter Pill) */}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 bg-slate-50/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  Daftar Bahan Baku ({sortedFilteredForecasts.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setOnlyNeedsOrder((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 min-h-[36px] text-xs font-semibold transition ${
                    onlyNeedsOrder
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Filter className="h-3.5 w-3.5" />
                  <span>Hanya perlu dipesan</span>
                </button>
                {expandedIds.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setExpandedIds(new Set())}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 min-h-[36px] text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  >
                    <ChevronUp className="h-3.5 w-3.5" />
                    <span>Tutup Detail ({expandedIds.size})</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className={`shrink-0 rounded-lg px-3 py-1.5 min-h-[36px] text-xs font-semibold transition ${
                    selectedCategory === 'all'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Semua ({forecasts.length})
                </button>
                {VALID_CATEGORIES.filter((c) => forecasts.some((f) => f.category === c)).map(
                  (cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`shrink-0 rounded-lg px-3 py-1.5 min-h-[36px] text-xs font-semibold transition ${
                        selectedCategory === cat
                          ? 'bg-slate-900 text-white'
                          : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {CATEGORY_SHORT_LABELS[cat] ?? cat}
                    </button>
                  )
                )}
              </div>
            </div>

            {sortedFilteredForecasts.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-600">
                Tidak ada bahan baku yang sesuai dengan filter saat ini.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="bg-white border-b border-slate-100 text-slate-600 font-semibold uppercase tracking-wide text-xs">
                      <th className="py-3 px-4">Bahan Baku &amp; Kategori</th>
                      <th className="py-3 px-3">Stok Siap</th>
                      <th className="py-3 px-3">Estimasi Habis</th>
                      <th className="py-3 px-3">Saran Order &amp; Biaya</th>
                      <th className="py-3 px-4 text-right">Status &amp; Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sortedFilteredForecasts.map((f) => {
                      const isExpanded = expandedIds.has(f.ingredientId);
                      const isHighlighted = highlightedIngId === f.ingredientId;
                      const ropTarget = Math.max(1, f.dynamicRop * 1.4);
                      const stockBarPct = Math.min(
                        100,
                        Math.max(4, (f.availableStock / ropTarget) * 100)
                      );
                      const willRunOutBeforeDelivery =
                        f.daysUntilDepleted <= f.supplierLeadTimeDays;

                      return (
                        <React.Fragment key={f.ingredientId}>
                          <tr
                            id={`forecast-row-${f.ingredientId}`}
                            onClick={() => toggleExpandRow(f.ingredientId)}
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
                                <span className="font-semibold text-slate-900">
                                  {f.ingredientName}
                                </span>
                                <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                                  {CATEGORY_SHORT_LABELS[f.category] ?? f.category}
                                </span>
                                {(f.shelfLifeCapped || f.overstockRiskNote) && (
                                  <span
                                    className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900"
                                    title={f.overstockRiskNote ?? 'Dibatasi umur simpan'}
                                  >
                                    Anti-Basi
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3.5 px-3">
                              <div className="min-w-[115px] max-w-[165px]">
                                <span className="font-mono font-bold text-slate-900">
                                  {f.availableStock.toLocaleString('id-ID')} {f.unit}
                                </span>
                                <div className="mt-1.5 h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${
                                      f.urgency === 'emergency'
                                        ? 'bg-rose-500'
                                        : f.urgency === 'critical'
                                        ? 'bg-orange-500'
                                        : f.urgency === 'warning'
                                        ? 'bg-amber-400'
                                        : 'bg-emerald-500'
                                    }`}
                                    style={{ width: `${stockBarPct}%` }}
                                  />
                                </div>
                              </div>
                            </td>

                            <td className="py-3.5 px-3">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`font-mono font-bold ${
                                    f.urgency === 'emergency'
                                      ? 'text-rose-700'
                                      : f.urgency === 'critical'
                                      ? 'text-orange-700'
                                      : f.urgency === 'warning'
                                      ? 'text-amber-700'
                                      : 'text-emerald-700'
                                  }`}
                                >
                                  {f.avgDailyUsage <= 0
                                    ? 'Pemakaian 0'
                                    : f.daysUntilDepleted >= 999
                                      ? '> 365 Hari'
                                      : `~${f.daysUntilDepleted} Hari`}
                                </span>
                                {willRunOutBeforeDelivery && (
                                  <span className="rounded bg-rose-50 border border-rose-200 px-2 py-0.5 text-xs font-semibold text-rose-700">
                                    &le; kirim
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3.5 px-3 font-mono">
                              {f.recommendedRestockQty > 0 ? (
                                <div className="flex flex-wrap items-baseline gap-x-2">
                                  <span className="font-bold text-slate-900">
                                    +{f.recommendedRestockQty.toLocaleString('id-ID')} {f.unit}
                                  </span>
                                  <span className="text-xs text-slate-600">
                                    {formatRp(f.estimatedPoCostRp)}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-slate-500 font-normal">Cukup</span>
                              )}
                            </td>

                            <td className="py-3.5 px-4">
                              <div className="flex items-center justify-end gap-2">
                                {renderUrgencyBadge(f.urgency)}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleExpandRow(f.ingredientId);
                                  }}
                                  aria-expanded={isExpanded}
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 min-h-[34px] text-xs font-semibold transition ${
                                    isExpanded
                                      ? 'border-slate-900 bg-slate-900 text-white'
                                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                                  }`}
                                >
                                  <span>{isExpanded ? 'Tutup' : 'Detail'}</span>
                                  {isExpanded ? (
                                    <ChevronUp className="h-3.5 w-3.5" />
                                  ) : (
                                    <ChevronDown className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </div>
                            </td>
                          </tr>

                          {/* PANEL DETAIL (1 KLIK EXPAND - ALASAN ORDER & SINYAL KALENDER, BEBAS DUPLIKASI PEMASOK) */}
                          {isExpanded && (
                            <tr className="bg-slate-50/90">
                              <td colSpan={5} className="p-4 border-t border-slate-100 space-y-3">
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                  {/* KARTU 1: DEKOMPOSISI ALASAN JUMLAH ORDER */}
                                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 uppercase tracking-wide">
                                        <Calculator className="h-4 w-4 text-slate-600" />
                                        <span>Alasan Jumlah Order</span>
                                      </div>
                                      <span className="text-xs font-mono text-slate-600">
                                        Satuan: {f.unit}
                                      </span>
                                    </div>
                                    <div className="space-y-2 text-xs">
                                      <div className="flex justify-between gap-2">
                                        <span className="text-slate-600">
                                          Kebutuhan {f.supplierLeadTimeDays}h kirim (P50)
                                        </span>
                                        <span className="font-mono text-slate-900 font-medium">
                                          +{Math.round(f.predLeadTimeP50).toLocaleString('id-ID')}{' '}
                                          {f.unit}
                                        </span>
                                      </div>
                                      <div className="flex justify-between gap-2">
                                        <span className="text-slate-600">
                                          Kebutuhan siklus review ({f.reviewPeriodDays}h)
                                        </span>
                                        <span className="font-mono text-slate-900 font-medium">
                                          +{Math.round(f.reviewPeriodDemand).toLocaleString('id-ID')}{' '}
                                          {f.unit}
                                        </span>
                                      </div>
                                      <div className="flex justify-between gap-2">
                                        <span className="text-slate-600">
                                          Cadangan lonjakan ramai (P90)
                                        </span>
                                        <span className="font-mono text-amber-800 font-medium">
                                          +{Math.round(f.dynamicSafetyStock).toLocaleString('id-ID')}{' '}
                                          {f.unit}
                                        </span>
                                      </div>
                                      <div className="flex justify-between gap-2">
                                        <span className="text-slate-600">
                                          Dikurangi Stok Siap (Fisik{' '}
                                          {f.currentStock.toLocaleString('id-ID')} &minus; Terkunci{' '}
                                          {f.reservedStock.toLocaleString('id-ID')})
                                        </span>
                                        <span className="font-mono text-emerald-700 font-medium">
                                          &minus;
                                          {Math.round(f.availableStock).toLocaleString('id-ID')}{' '}
                                          {f.unit}
                                        </span>
                                      </div>
                                      <div className="flex justify-between gap-2 pt-2 border-t border-slate-100">
                                        <span className="text-slate-700 font-medium">
                                          Kebutuhan bersih &rarr; Pembulatan MOQ (
                                          {f.moq.toLocaleString('id-ID')})
                                          {f.shelfLifeCapped ? ' & Cap Anti-Basi' : ''}
                                        </span>
                                        <span className="font-mono font-bold text-slate-900">
                                          {f.recommendedRestockQty > 0
                                            ? `+${f.recommendedRestockQty.toLocaleString('id-ID')} ${f.unit}`
                                            : '0 (Cukup)'}
                                        </span>
                                      </div>
                                    </div>
                                  </div>

                                  {/* KARTU 2: SINYAL KALENDER & RISIKO PERIODE KIRIM */}
                                  <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between space-y-3">
                                    <div className="space-y-2.5">
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 uppercase tracking-wide">
                                          <CalendarClock className="h-4 w-4 text-slate-600" />
                                          <span>Sinyal Kalender &amp; Risiko</span>
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => handleShowInHeroChart(f.ingredientId)}
                                          className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-200 transition"
                                        >
                                          <Activity className="h-3.5 w-3.5 text-amber-600" />
                                          <span>Lihat di Grafik</span>
                                        </button>
                                      </div>

                                      <div className="grid grid-cols-2 gap-2.5 text-xs">
                                        <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2.5">
                                          <p className="text-xs text-slate-600">
                                            Periode Kirim ({f.supplierLeadTimeDays}h)
                                          </p>
                                          <p className="font-semibold text-slate-900 mt-0.5">
                                            {f.leadTimeWeekendDays > 0 || f.leadTimePaydayDays > 0
                                              ? `${f.leadTimeWeekendDays} akhir pekan • ${f.leadTimePaydayDays} gajian`
                                              : 'Hari biasa normal'}
                                          </p>
                                        </div>
                                        <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2.5">
                                          <p className="text-xs text-slate-600">
                                            Prediksi Habis (Tanpa PO)
                                          </p>
                                          <p
                                            className={`font-mono font-bold mt-0.5 ${
                                              f.projectedStockoutDate
                                                ? 'text-rose-700'
                                                : 'text-emerald-700'
                                            }`}
                                          >
                                            {f.projectedStockoutDate ?? '> 14 hari lagi'}
                                          </p>
                                        </div>
                                      </div>

                                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
                                        <span>
                                          Batas Pesan Ulang:{' '}
                                          <strong className="font-mono text-amber-800">
                                            {Math.round(f.dynamicRop).toLocaleString('id-ID')}{' '}
                                            {f.unit}
                                          </strong>
                                        </span>
                                        <span>
                                          Susut 7h:{' '}
                                          <strong className="font-mono text-slate-900">
                                            {f.rolling7dShrinkageRatePct.toFixed(1)}%
                                          </strong>
                                          {' • '}Umur {f.shelfLifeDays}h
                                        </span>
                                      </div>
                                    </div>

                                    <div className="space-y-2">
                                      <div className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-medium text-slate-900">
                                        Tindakan: {f.poScheduleAction}
                                      </div>
                                      {f.overstockRiskNote && (
                                        <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900 flex items-start gap-2">
                                          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
                                          <span>{f.overstockRiskNote}</span>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                {/* Footer 1 baris tipis pengganti kartu Pemasok duplikatif */}
                                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white border border-slate-200/80 px-3.5 py-2 text-xs text-slate-600">
                                  <span>
                                    Pemasok:{' '}
                                    <strong className="text-slate-900">{f.supplierName}</strong>{' '}
                                    &bull; Kirim {f.supplierLeadTimeDays} hari ({f.deliverySchedule}
                                    ) &bull; Kelipatan {f.orderStep.toLocaleString('id-ID')}{' '}
                                    {f.unit}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setMainTab('po')}
                                    className="inline-flex items-center gap-1 font-semibold text-slate-900 hover:underline underline-offset-2"
                                  >
                                    <span>Buka Draft PO</span>
                                    <ArrowUpRight className="h-3.5 w-3.5" />
                                  </button>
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
            )}
          </div>

          {/* Panduan Pengadaan Stok (Collapsible, tertutup default) */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 overflow-hidden text-sm text-slate-700">
            <button
              type="button"
              onClick={() => setIsGuideOpen((v) => !v)}
              aria-expanded={isGuideOpen}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-slate-100/60 transition"
            >
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                <Info className="h-4 w-4 text-slate-600" />
                <span>Panduan Pengadaan Stok Outlet</span>
              </div>
              {isGuideOpen ? (
                <ChevronUp className="h-4 w-4 text-slate-600" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-600" />
              )}
            </button>

            {isGuideOpen && (
              <div className="px-4 pb-4 pt-2 border-t border-slate-200/70 leading-relaxed space-y-1.5 text-xs sm:text-sm">
                <p>
                  &bull; <strong>Stok Siap Pakai</strong> otomatis mengurangi stok yang sedang
                  terkunci untuk antrean pesanan kasir.
                </p>
                <p>
                  &bull; <strong>Jadwal Rutin &amp; Darurat:</strong> PO rutin dikirim{' '}
                  <strong>Senin &amp; Kamis pukul 07:15 WIB</strong>; bahan berstatus{' '}
                  <strong>Darurat</strong> (terutama yang sisa harinya &le; waktu kirim pemasok)
                  disarankan langsung dipesan agar tidak kehabisan saat akhir pekan atau tanggal
                  gajian.
                </p>
                <p>
                  &bull; <strong>Jaga Kesegaran Susu (FEFO):</strong> Jumlah saran order untuk{' '}
                  <em>Susu UHT</em> dan <em>Susu Creamy</em> (umur simpan 14 hari) otomatis
                  dibatasi agar habis terjual sebelum kedaluwarsa.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: KAPASITAS PRODUKSI (KOMPONEN MANDIRI - BEBAS DUPLIKASI HPP)  */}
      {/* =================================================================== */}
      {mainTab === 'production' && (
        <ProductionCapacityTab
          capacity={productionCapacity}
          isLoading={isForecastLoading}
          onOpenRecipes={() => setActiveTab('recipes')}
          onGoToPo={() => setMainTab('po')}
        />
      )}

      {/* =================================================================== */}
      {/* TAB 3: DRAFT PO PEMASOK (ALOKASI BELANJA + KARTU WA PO 5 PEMASOK)   */}
      {/* =================================================================== */}
      {mainTab === 'po' && (
        <div className="space-y-5">
          {/* 3 KPI Belanja Ringkas */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-slate-200 bg-slate-900 p-4 text-white shadow-xs">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-200">
                Total Estimasi Belanja PO
              </span>
              <h3 className="text-2xl font-bold text-white mt-2">{formatRp(totalPoRp)}</h3>
              <p className="text-xs text-emerald-300 mt-1">
                Hemat kelebihan stok ~{formatRp(overstockSavingsRp)}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Pemasok Perlu Dikirimi PO
              </span>
              <h3 className="text-2xl font-bold text-slate-900 mt-2">
                {suppliersNeedingOrderCount} dari {allSupplierGroups.length} Pemasok
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                Diurutkan dari pemasok dengan item kritis terbanyak.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col justify-between gap-2.5">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Aksi Cepat Pengadaan
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleCopyAllOrders}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2.5 min-h-[42px] text-sm font-semibold text-white hover:bg-slate-800 transition"
                >
                  {copiedKey === 'all' ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-400" />
                      <span>Tersalin!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      <span>Salin Semua PO</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleOpenSupplierModal}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 min-h-[42px] text-sm font-semibold text-slate-700 hover:bg-slate-100 transition"
                >
                  <Settings2 className="h-4 w-4" />
                  <span>Atur MOQ</span>
                </button>
              </div>
            </div>
          </div>

          {/* Grid Utama Tab 3: Donut Alokasi Belanja (Kiri) + Kartu PO Pemasok (Kanan) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            <div className="xl:col-span-5">
              <BudgetBreakdownChart
                forecasts={forecasts}
                suppliers={allSupplierGroups}
                totalPoRp={totalPoRp}
              />
            </div>

            <div className="xl:col-span-7 space-y-4">
              {allSupplierGroups.map((sup) => (
                <div
                  key={sup.supplierId}
                  className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden"
                >
                  <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-slate-900 px-2 py-0.5 text-xs font-mono font-bold text-amber-300">
                          {sup.supplierId}
                        </span>
                        <h3 className="font-bold text-base text-slate-900">{sup.supplierName}</h3>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">{sup.deliverySchedule}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs uppercase text-slate-600 font-semibold">
                        Estimasi PO
                      </p>
                      <p className="text-base font-mono font-bold text-slate-900">
                        {formatRp(sup.totalEstimatedPoCostRp)}
                      </p>
                    </div>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {sup.items.map((item) => (
                      <div
                        key={item.ingredientId}
                        className="px-4 py-3.5 flex items-center justify-between gap-3 text-sm"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-900 truncate">
                              {item.ingredientName}
                            </span>
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                              {CATEGORY_SHORT_LABELS[item.category] ?? item.category}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 mt-1">
                            Stok siap: {item.availableStock.toLocaleString('id-ID')} {item.unit}{' '}
                            &bull;{' '}
                            {item.avgDailyUsage <= 0
                              ? 'Pemakaian 0'
                              : item.daysUntilDepleted >= 999
                                ? 'Sisa > 365 hari'
                                : `Sisa ~${item.daysUntilDepleted} hari`}{' '}
                            &bull; MOQ: {item.moq.toLocaleString('id-ID')}
                          </p>
                        </div>
                        <div className="text-right shrink-0 space-y-1.5">
                          <div>{renderUrgencyBadge(item.urgency)}</div>
                          <p className="font-mono font-bold text-slate-900 text-sm">
                            {item.recommendedRestockQty > 0
                              ? `+${item.recommendedRestockQty.toLocaleString('id-ID')} ${item.unit}`
                              : 'Cukup'}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-slate-600">
                      {sup.orderItemCount} dari {sup.ingredientCount} bahan perlu dipesan
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyText(sup.whatsappDraft, sup.supplierId)}
                      className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white hover:bg-slate-800 transition"
                    >
                      {copiedKey === sup.supplierId ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          <span>Draft WA Tersalin!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Salin PO {sup.supplierId}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: KELOLA PEMASOK & MOQ */}
      {isSupplierModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-2xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="supplier-modal-title"
        >
          <div className="w-full max-w-3xl rounded-2xl bg-white p-6 shadow-xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
              <div>
                <h3 id="supplier-modal-title" className="font-bold text-lg text-slate-900">
                  Kelola Pemasok &amp; Minimum Order (MOQ)
                </h3>
                <p className="text-sm text-slate-600 mt-0.5">
                  Atur daftar pemasok, jadwal pengiriman, dan batas minimal order tiap bahan baku.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsSupplierModalOpen(false)}
                aria-label="Tutup modal pemasok"
                className="rounded-lg p-2 min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {supplierFeedback && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-sm text-emerald-800">
                {supplierFeedback}
              </div>
            )}
            {supplierError && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-sm text-rose-800"
              >
                {supplierError}
              </div>
            )}

            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Daftar Pemasok Aktif ({suppliers.length})
              </h4>
              <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 max-h-52 overflow-y-auto">
                {suppliers.map((sup) => (
                  <div
                    key={sup.supplier_id}
                    className="p-3 flex items-center justify-between gap-2 text-sm"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-slate-900 mr-2">
                        {sup.supplier_id}
                      </span>
                      <span className="font-semibold text-slate-900">{sup.supplier_name}</span>
                      <p className="text-xs text-slate-600 truncate mt-0.5">
                        Waktu kirim: {sup.lead_time_days} hari &bull; {sup.delivery_schedule}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isSavingSupplier}
                      onClick={() => void handleDeleteSupplier(sup.supplier_id)}
                      aria-label={`Hapus pemasok ${sup.supplier_name}`}
                      className="rounded-lg p-2 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-600 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
                      title="Hapus pemasok (jika tidak sedang dipakai bahan)"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-3 border-t border-slate-100">
              <form onSubmit={handleSaveSupplier} className="space-y-3 text-sm">
                <h4 className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <Plus className="h-4 w-4" />
                  Tambah / Perbarui Pemasok
                </h4>
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    placeholder="Kode (mis. SUP06)"
                    value={supplierForm.supplier_id}
                    onChange={(e) =>
                      setSupplierForm({ ...supplierForm, supplier_id: e.target.value })
                    }
                    className="rounded-lg border border-slate-300 px-3 py-2 min-h-[42px] text-sm font-mono"
                  />
                  <input
                    type="number"
                    min={1}
                    max={30}
                    required
                    placeholder="Waktu kirim (hari)"
                    value={supplierForm.lead_time_days}
                    onChange={(e) =>
                      setSupplierForm({
                        ...supplierForm,
                        lead_time_days: parseInt(e.target.value, 10) || 3,
                      })
                    }
                    className="rounded-lg border border-slate-300 px-3 py-2 min-h-[42px] text-sm font-mono"
                  />
                </div>
                <input
                  type="text"
                  required
                  placeholder="Nama Toko / Pemasok"
                  value={supplierForm.supplier_name}
                  onChange={(e) =>
                    setSupplierForm({ ...supplierForm, supplier_name: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 min-h-[42px] text-sm"
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <select
                    aria-label="Kategori fokus pemasok"
                    value={supplierForm.category_focus}
                    onChange={(e) =>
                      setSupplierForm({
                        ...supplierForm,
                        category_focus: e.target.value as IngredientCategory,
                      })
                    }
                    className="rounded-lg border border-slate-300 px-3 py-2 min-h-[42px] text-sm"
                  >
                    {VALID_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_SHORT_LABELS[c] ?? c}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="Kontak / WA"
                    value={supplierForm.contact_phone}
                    onChange={(e) =>
                      setSupplierForm({ ...supplierForm, contact_phone: e.target.value })
                    }
                    className="rounded-lg border border-slate-300 px-3 py-2 min-h-[42px] text-sm"
                  />
                </div>
                <input
                  type="text"
                  placeholder="Jadwal Kirim"
                  value={supplierForm.delivery_schedule}
                  onChange={(e) =>
                    setSupplierForm({ ...supplierForm, delivery_schedule: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 min-h-[42px] text-sm"
                />
                <button
                  type="submit"
                  disabled={isSavingSupplier}
                  className="w-full rounded-xl bg-slate-900 py-2.5 min-h-[44px] text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  Simpan Pemasok
                </button>
              </form>

              {ruleDraft && (
                <form onSubmit={handleSaveProcurementRule} className="space-y-3 text-sm">
                  <h4 className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <Settings2 className="h-4 w-4" />
                    Atur Pemasok &amp; MOQ per Bahan
                  </h4>
                  <select
                    aria-label="Pilih bahan baku untuk aturan pengadaan"
                    value={activeRuleIngId}
                    onChange={(e) => handleSelectIngredientForRule(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 min-h-[42px] text-sm font-medium"
                  >
                    {forecasts.map((f) => (
                      <option key={f.ingredientId} value={f.ingredientId}>
                        {f.ingredientId} - {f.ingredientName} ({f.unit})
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2.5">
                    <select
                      aria-label="Kategori bahan baku"
                      value={ruleDraft.category}
                      onChange={(e) =>
                        setRuleDraft({
                          ...ruleDraft,
                          category: e.target.value as IngredientCategory,
                        })
                      }
                      className="rounded-lg border border-slate-300 px-3 py-2 min-h-[42px] text-sm"
                    >
                      {VALID_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {CATEGORY_SHORT_LABELS[c] ?? c}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Pemasok utama bahan baku"
                      value={ruleDraft.supplier_id}
                      onChange={(e) =>
                        setRuleDraft({ ...ruleDraft, supplier_id: e.target.value })
                      }
                      className="rounded-lg border border-slate-300 px-3 py-2 min-h-[42px] text-sm"
                    >
                      {suppliers.length === 0 && (
                        <option value="" disabled>
                          Belum ada pemasok
                        </option>
                      )}
                      {suppliers.map((s) => (
                        <option key={s.supplier_id} value={s.supplier_id}>
                          {s.supplier_id} - {s.supplier_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">MOQ</label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={ruleDraft.moq}
                        onChange={(e) =>
                          setRuleDraft({ ...ruleDraft, moq: parseFloat(e.target.value) || 1 })
                        }
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-2 min-h-[42px] text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Kelipatan
                      </label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={ruleDraft.order_step}
                        onChange={(e) =>
                          setRuleDraft({
                            ...ruleDraft,
                            order_step: parseFloat(e.target.value) || 1,
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-2 min-h-[42px] text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Siklus (Hari)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        required
                        value={ruleDraft.review_period_days}
                        onChange={(e) =>
                          setRuleDraft({
                            ...ruleDraft,
                            review_period_days: parseInt(e.target.value, 10) || 4,
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-2 min-h-[42px] text-sm font-mono"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={isSavingSupplier}
                    className="w-full rounded-xl border border-slate-900 bg-white py-2.5 min-h-[44px] text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-60"
                  >
                    Update Pengaturan Bahan
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
