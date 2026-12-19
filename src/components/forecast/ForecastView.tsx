'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { canViewMlMonitoring } from '@/lib/auth/roles';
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
import MlMonitoringModal from '@/components/forecast/MlMonitoringModal';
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
        `*PURCHASE ORDER — ${supplierName.toUpperCase()}*`,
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
  const { currentUser, ingredients, getAIForecasts, setActiveTab, pushToast } = useApp();
  const showMlMonitoring = Boolean(currentUser && canViewMlMonitoring(currentUser.role));
  const [isMonitoringModalOpen, setIsMonitoringModalOpen] = useState<boolean>(false);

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
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSavingSupplier) {
        setIsSupplierModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [isSupplierModalOpen, isSavingSupplier]);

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
      pushToast({
        status: 'error',
        title: 'Gagal Menyalin',
        message: 'Gagal menyalin teks ke clipboard. Silakan salin secara manual.',
      });
    }
  };

  const handleCopyAllOrders = () => {
    const sections = allSupplierGroups
      .filter((s) => s.orderItemCount > 0)
      .map((s) => s.whatsappDraft)
      .join('\n\n────────────────────────\n\n');

    const header = `*REKAP RENCANA BELANJA BAHAN — BESKABEAN UPN JAKARTA*\nTanggal: ${new Date().toLocaleDateString('id-ID')}\nTotal Estimasi PO: ${formatRp(totalPoRp)}\n\n`;
    void handleCopyText(header + (sections || 'Seluruh stok bahan baku aman.'), 'all');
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
    if (isSavingSupplier) return;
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
        <span className="inline-flex items-center gap-1 rounded-lg bg-status-danger-bg px-2.5 py-0.5 text-xs font-bold text-status-danger-text border border-status-danger-border">
          <AlertTriangle className="h-3.5 w-3.5" />
          Darurat
        </span>
      );
    }
    if (urgency === 'critical') {
      return (
        <span className="inline-flex items-center gap-1 rounded-lg bg-status-danger-bg px-2.5 py-0.5 text-xs font-semibold text-status-danger-text border border-status-danger-border">
          <AlertTriangle className="h-3.5 w-3.5" />
          Segera Pesan
        </span>
      );
    }
    if (urgency === 'warning') {
      return (
        <span className="inline-flex items-center gap-1 rounded-lg bg-status-warning-bg px-2.5 py-0.5 text-xs font-semibold text-status-warning-text border border-status-warning-border">
          Jadwal Rutin
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-lg bg-status-success-bg px-2.5 py-0.5 text-xs font-semibold text-status-success-text border border-status-success-border">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Aman
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* 1. HEADER GLOBAL RINGKAS */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            {accuracyDisplayPct != null && (
              <span className="rounded-lg bg-accent-soft border border-accent-border px-2.5 py-0.5 text-xs font-semibold text-accent inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5" />
                Akurasi Model ~{accuracyDisplayPct}%
              </span>
            )}
            {hybridForecast?.forecastReferenceDate && (
              <span className="text-xs text-ink-muted">
                Basis data: {hybridForecast.forecastReferenceDate}
              </span>
            )}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-coffee tracking-tight mt-1.5">
            Prediksi &amp; Restock
          </h1>
          <p className="text-xs sm:text-sm text-ink-muted mt-1">
            Ketahanan stok harian, kapasitas porsi menu, dan draft PO pemasok.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {showMlMonitoring && (
            <button
              type="button"
              onClick={() => setIsMonitoringModalOpen(true)}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-line bg-coffee-soft px-3.5 py-2 text-xs sm:text-sm font-semibold text-coffee hover:bg-surface-hover active:bg-line transition"
            >
              <Activity className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Monitoring ML</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleOpenSupplierModal}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs sm:text-sm font-semibold text-ink-secondary hover:bg-canvas hover:text-coffee transition"
          >
            <Settings2 className="h-4 w-4 text-coffee shrink-0" aria-hidden="true" />
            <span>Pemasok &amp; MOQ ({suppliers.length})</span>
          </button>

          <button
            type="button"
            onClick={() => void refreshForecast()}
            disabled={isForecastLoading}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs sm:text-sm font-medium text-ink-secondary hover:bg-canvas hover:text-coffee disabled:opacity-60 disabled:cursor-not-allowed transition"
          >
            <RefreshCw className={`h-4 w-4 shrink-0 ${isForecastLoading ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" />
            <span>Perbarui</span>
          </button>

          <button
            type="button"
            onClick={handleCopyAllOrders}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs sm:text-sm font-semibold text-brand-text hover:bg-brand-hover transition shadow-xs"
          >
            {copiedKey === 'all' ? (
              <>
                <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Tersalin</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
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
          className="rounded-xl border border-status-warning-border bg-status-warning-bg px-4 py-3 text-xs sm:text-sm text-status-warning-text flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <span>{forecastError}. Menampilkan estimasi cadangan sementara.</span>
          <button
            type="button"
            onClick={() => void refreshForecast()}
            className="min-h-[44px] lg:min-h-[34px] shrink-0 self-start sm:self-auto rounded-lg bg-status-warning-text px-3.5 py-2 lg:py-1.5 text-xs font-semibold text-white hover:opacity-90"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* 2. 3 TAB UTAMA SEJAJAR */}
      <div className="card-soft p-1.5">
        <div role="tablist" aria-label="Kategori prediksi dan restock" className="grid grid-cols-1 md:grid-cols-3 gap-1.5">
          <button
            type="button"
            role="tab"
            aria-selected={mainTab === 'stock'}
            onClick={() => setMainTab('stock')}
            className={`min-h-[44px] flex items-center justify-between gap-2 rounded-xl px-4 py-3 text-left transition ${
              mainTab === 'stock'
                ? 'bg-coffee text-white shadow-xs'
                : 'text-ink-secondary hover:bg-canvas hover:text-coffee'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Boxes className="h-4 w-4 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold truncate">Stok &amp; Restock</p>
                <p
                  className={`text-xs truncate ${
                    mainTab === 'stock' ? 'text-white/80' : 'text-ink-muted'
                  }`}
                >
                  Ketahanan bahan &amp; saran order
                </p>
              </div>
            </div>
            {emergencyCount + criticalCount > 0 && (
              <span
                className={`shrink-0 rounded-lg px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${
                  mainTab === 'stock'
                    ? 'bg-surface/20 text-white'
                    : 'bg-status-danger-bg text-status-danger-text border border-status-danger-border'
                }`}
              >
                {emergencyCount + criticalCount} kritis
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mainTab === 'production'}
            onClick={() => setMainTab('production')}
            className={`min-h-[44px] flex items-center justify-between gap-2 rounded-xl px-4 py-3 text-left transition ${
              mainTab === 'production'
                ? 'bg-coffee text-white shadow-xs'
                : 'text-ink-secondary hover:bg-canvas hover:text-coffee'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Coffee className="h-4 w-4 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold truncate">Kapasitas Produksi</p>
                <p
                  className={`text-xs truncate ${
                    mainTab === 'production' ? 'text-white/80' : 'text-ink-muted'
                  }`}
                >
                  Porsi siap buat &amp; bahan pembatas
                </p>
              </div>
            </div>
            {productionCapacity && (
              <span
                className={`shrink-0 rounded-lg px-2 py-0.5 text-xs font-bold font-mono tabular-nums ${
                  mainTab === 'production'
                    ? 'bg-highlight text-ink'
                    : 'bg-canvas text-ink-secondary border border-line'
                }`}
              >
                {productionCapacity.summary.totalRealisticPortionsCurrent} porsi
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mainTab === 'po'}
            onClick={() => setMainTab('po')}
            className={`min-h-[44px] flex items-center justify-between gap-2 rounded-xl px-4 py-3 text-left transition ${
              mainTab === 'po'
                ? 'bg-coffee text-white shadow-xs'
                : 'text-ink-secondary hover:bg-canvas hover:text-coffee'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Truck className="h-4 w-4 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold truncate">Draft PO Pemasok</p>
                <p
                  className={`text-xs truncate ${
                    mainTab === 'po' ? 'text-white/80' : 'text-ink-muted'
                  }`}
                >
                  Alokasi belanja &amp; salin WA PO
                </p>
              </div>
            </div>
            <span
              className={`shrink-0 rounded-lg px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${
                mainTab === 'po'
                  ? 'bg-surface/20 text-white'
                  : 'bg-canvas text-ink-secondary border border-line'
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
        <div className="space-y-4">
          {/* 4 KPI Ringkas Stok */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="rounded-lg border border-status-danger-border bg-status-danger-bg/70 p-4 text-status-danger-text min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-status-danger-text">
                  Pesan Darurat
                </span>
                <AlertTriangle className="h-4 w-4 text-status-danger-text shrink-0" aria-hidden="true" />
              </div>
              <h3 className="text-xl sm:text-2xl font-bold text-status-danger-text mt-1.5 tabular-nums break-words">{emergencyCount} Bahan</h3>
              <p className="text-[11px] text-status-danger-text mt-0.5 truncate">
                Di bawah batas darurat; pesan segera.
              </p>
            </div>

            <div className="rounded-lg border border-status-warning-border bg-status-warning-bg/70 p-4 text-status-warning-text min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-status-warning-text">
                  Segera Masuk PO
                </span>
                <TrendingUp className="h-4 w-4 text-status-warning-text shrink-0" aria-hidden="true" />
              </div>
              <h3 className="text-xl sm:text-2xl font-bold text-status-warning-text mt-1.5 tabular-nums break-words">{criticalCount} Bahan</h3>
              <p className="text-[11px] text-status-warning-text mt-0.5 truncate">
                Wajib masuk jadwal Senin / Kamis 07:15.
              </p>
            </div>

            <div className="rounded-lg border border-status-success-border bg-status-success-bg/70 p-4 text-status-success-text min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-status-success-text">
                  Rutin / Aman
                </span>
                <CheckCircle2 className="h-4 w-4 text-status-success-text shrink-0" aria-hidden="true" />
              </div>
              <h3 className="text-xl sm:text-2xl font-bold text-status-success-text mt-1.5 tabular-nums break-words">
                {warningCount} Rutin &bull; {safeCount} Aman
              </h3>
              <p className="text-[11px] text-status-success-text mt-0.5 truncate">
                Terkendali &amp; aman dari kedaluwarsa.
              </p>
            </div>

            <div className="rounded-lg border border-line bg-brand p-4 text-white min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-brand-text/75">
                  Estimasi Belanja PO
                </span>
                <Truck className="h-4 w-4 text-accent-soft shrink-0" aria-hidden="true" />
              </div>
              <h3 className="text-xl sm:text-2xl font-bold text-white mt-1.5 tabular-nums break-words">{formatRp(totalPoRp)}</h3>
              <p className="text-[11px] text-highlight mt-0.5 truncate">
                Hemat kelebihan stok ~{formatRp(overstockSavingsRp)}
              </p>
            </div>
          </div>

          {/* Grid Visualisasi Utama 7:5 — Hero Predictive Time-Series (Kiri) + Compact Triage (Kanan) */}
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
          <div className="rounded-lg border border-line bg-white  overflow-hidden">
            <div className="p-3.5 border-b border-line bg-surface-muted/70 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xs font-bold text-ink">
                  Daftar Bahan Baku ({sortedFilteredForecasts.length})
                </h3>
                <button
                  type="button"
                  aria-pressed={onlyNeedsOrder}
                  onClick={() => setOnlyNeedsOrder((v) => !v)}
                  className={`min-h-[44px] lg:min-h-[32px] inline-flex items-center gap-1 rounded-lg border px-3 lg:px-2.5 py-2 lg:py-1 text-[11px] font-medium transition ${
                    onlyNeedsOrder
                      ? 'border-coffee bg-brand text-white'
                      : 'border-line bg-white text-ink-secondary hover:bg-surface-muted'
                  }`}
                >
                  <Filter className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>Hanya perlu dipesan</span>
                </button>
                {expandedIds.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setExpandedIds(new Set())}
                    className="min-h-[44px] lg:min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-line bg-white px-3 lg:px-2.5 py-2 lg:py-1 text-[11px] font-medium text-ink-muted hover:bg-surface-muted hover:text-ink"
                  >
                    <ChevronUp className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>Tutup Detail ({expandedIds.size})</span>
                  </button>
                )}
              </div>

              <div role="group" aria-label="Saring kategori bahan baku" className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0">
                <button
                  type="button"
                  aria-pressed={selectedCategory === 'all'}
                  onClick={() => setSelectedCategory('all')}
                  className={`min-h-[44px] lg:min-h-[32px] shrink-0 rounded-lg px-3 lg:px-2.5 py-2 lg:py-1 text-[11px] font-medium transition ${
                    selectedCategory === 'all'
                      ? 'bg-brand text-white'
                      : 'bg-white border border-line text-ink-secondary hover:bg-surface-muted'
                  }`}
                >
                  Semua ({forecasts.length})
                </button>
                {VALID_CATEGORIES.filter((c) => forecasts.some((f) => f.category === c)).map(
                  (cat) => (
                    <button
                      key={cat}
                      type="button"
                      aria-pressed={selectedCategory === cat}
                      onClick={() => setSelectedCategory(cat)}
                      className={`min-h-[44px] lg:min-h-[32px] shrink-0 rounded-lg px-3 lg:px-2.5 py-2 lg:py-1 text-[11px] font-medium transition ${
                        selectedCategory === cat
                          ? 'bg-brand text-white'
                          : 'bg-white border border-line text-ink-secondary hover:bg-surface-muted'
                      }`}
                    >
                      {CATEGORY_SHORT_LABELS[cat] ?? cat}
                    </button>
                  )
                )}
              </div>
            </div>

            {sortedFilteredForecasts.length === 0 ? (
              <div className="p-8 text-center text-xs text-ink-muted">
                Tidak ada bahan baku yang sesuai dengan filter saat ini.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-white border-b border-line text-ink-muted font-semibold uppercase tracking-wider text-[10px]">
                      <th className="py-2.5 px-4">Bahan Baku &amp; Kategori</th>
                      <th className="py-2.5 px-3">Stok Siap</th>
                      <th className="py-2.5 px-3">Estimasi Habis</th>
                      <th className="py-2.5 px-3">Saran Order &amp; Biaya</th>
                      <th className="py-2.5 px-4 text-right">Status &amp; Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {sortedFilteredForecasts.map((f) => {
                      const isExpanded = expandedIds.has(f.ingredientId);
                      const isHighlighted = highlightedIngId === f.ingredientId;
                      const ropTarget = Math.max(1, f.dynamicRop * 1.4);
                      const stockBarPct = Math.min(
                        100,
                        Math.max(4, (f.availableStock / ropTarget) * 100)
                      );
                      const willRunOutBeforeDelivery =
                        f.avgDailyUsage > 0 && f.daysUntilDepleted <= f.supplierLeadTimeDays;

                      return (
                        <React.Fragment key={f.ingredientId}>
                          <tr
                            id={`forecast-row-${f.ingredientId}`}
                            onClick={() => toggleExpandRow(f.ingredientId)}
                            className={`cursor-pointer transition ${
                              isHighlighted
                                ? 'bg-status-warning-bg'
                                : isExpanded
                                ? 'bg-surface-muted/80'
                                : 'hover:bg-surface-muted/60'
                            }`}
                          >
                            <td className="py-3 px-4">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-ink">
                                  {f.ingredientName}
                                </span>
                                <span className="rounded bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-ink-secondary">
                                  {CATEGORY_SHORT_LABELS[f.category] ?? f.category}
                                </span>
                                {(f.shelfLifeCapped || f.overstockRiskNote) && (
                                  <span
                                    className="rounded bg-status-warning-bg px-1.5 py-0.5 text-[9px] font-semibold text-coffee"
                                    title={f.overstockRiskNote ?? 'Dibatasi umur simpan'}
                                  >
                                    Anti-Basi
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-3">
                              <div className="min-w-[110px] max-w-[160px]">
                                <span className="font-mono font-bold text-ink">
                                  {f.availableStock.toLocaleString('id-ID')} {f.unit}
                                </span>
                                <div className="mt-1 h-1.5 w-full rounded-full bg-surface-muted overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${
                                      f.urgency === 'emergency' || f.urgency === 'critical'
                                        ? 'bg-status-danger-text'
                                        : f.urgency === 'warning'
                                        ? 'bg-status-warning-text'
                                        : 'bg-brand'
                                    }`}
                                    style={{ width: `${stockBarPct}%` }}
                                  />
                                </div>
                              </div>
                            </td>

                            <td className="py-3 px-3">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`font-mono font-bold ${
                                    f.urgency === 'emergency' || f.urgency === 'critical'
                                      ? 'text-status-danger-text'
                                      : f.urgency === 'warning'
                                      ? 'text-status-warning-text'
                                      : 'text-accent'
                                  }`}
                                >
                                  {f.avgDailyUsage <= 0
                                    ? 'Pemakaian 0'
                                    : f.daysUntilDepleted >= 999
                                      ? '> 365 Hari'
                                      : `~${f.daysUntilDepleted} Hari`}
                                </span>
                                {willRunOutBeforeDelivery && (
                                  <span className="rounded bg-status-danger-bg border border-status-danger-border px-1.5 py-0.5 text-[9px] font-semibold text-status-danger-text">
                                    &le; kirim
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-3 font-mono">
                              {f.recommendedRestockQty > 0 ? (
                                <div className="flex flex-wrap items-baseline gap-x-2">
                                  <span className="font-bold text-ink">
                                    +{f.recommendedRestockQty.toLocaleString('id-ID')} {f.unit}
                                  </span>
                                  <span className="text-[11px] text-ink-muted">
                                    {formatRp(f.estimatedPoCostRp)}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-ink-muted font-normal">Cukup</span>
                              )}
                            </td>

                            <td className="py-3 px-4">
                              <div className="flex items-center justify-end gap-2">
                                {renderUrgencyBadge(f.urgency)}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleExpandRow(f.ingredientId);
                                  }}
                                  aria-expanded={isExpanded}
                                  className={`min-h-[44px] min-w-[44px] lg:min-h-[30px] lg:min-w-0 inline-flex items-center justify-center gap-1 rounded-lg border px-3 lg:px-2 py-2 lg:py-1 text-[10px] font-semibold transition ${
                                    isExpanded
                                      ? 'border-coffee bg-brand text-white'
                                      : 'border-line bg-white text-ink-secondary hover:bg-surface-muted'
                                  }`}
                                >
                                  <span>{isExpanded ? 'Tutup' : 'Detail'}</span>
                                  {isExpanded ? (
                                    <ChevronUp className="h-3 w-3" />
                                  ) : (
                                    <ChevronDown className="h-3 w-3" />
                                  )}
                                </button>
                              </div>
                            </td>
                          </tr>

                          {/* PANEL DETAIL (1 KLIK EXPAND — ALASAN ORDER & SINYAL KALENDER, BEBAS DUPLIKASI PEMASOK) */}
                          {isExpanded && (
                            <tr className="bg-surface-muted/80">
                              <td colSpan={5} className="p-4 border-t border-line space-y-3">
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                                  {/* KARTU 1: DEKOMPOSISI ALASAN JUMLAH ORDER */}
                                  <div className="rounded-xl border border-line bg-white p-3.5 space-y-2">
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-ink uppercase tracking-wide">
                                        <Calculator className="h-3.5 w-3.5 text-ink-muted" />
                                        <span>Alasan Jumlah Order</span>
                                      </div>
                                      <span className="text-[10px] font-mono text-ink-muted">
                                        Satuan: {f.unit}
                                      </span>
                                    </div>
                                    <div className="space-y-1.5 text-[11px]">
                                      <div className="flex justify-between">
                                        <span className="text-ink-muted">
                                          Kebutuhan {f.supplierLeadTimeDays}h kirim (P50)
                                        </span>
                                        <span className="font-mono text-ink">
                                          +{Math.round(f.predLeadTimeP50).toLocaleString('id-ID')}{' '}
                                          {f.unit}
                                        </span>
                                      </div>
                                      <div className="flex justify-between">
                                        <span className="text-ink-muted">
                                          Kebutuhan siklus review ({f.reviewPeriodDays}h)
                                        </span>
                                        <span className="font-mono text-ink">
                                          +{Math.round(f.reviewPeriodDemand).toLocaleString('id-ID')}{' '}
                                          {f.unit}
                                        </span>
                                      </div>
                                      <div className="flex justify-between">
                                        <span className="text-ink-muted">
                                          Cadangan lonjakan ramai (P90)
                                        </span>
                                        <span className="font-mono text-coffee">
                                          +{Math.round(f.dynamicSafetyStock).toLocaleString('id-ID')}{' '}
                                          {f.unit}
                                        </span>
                                      </div>
                                      <div className="flex justify-between">
                                        <span className="text-ink-muted">
                                          Dikurangi Stok Siap (Fisik{' '}
                                          {f.currentStock.toLocaleString('id-ID')} &minus; Terkunci{' '}
                                          {f.reservedStock.toLocaleString('id-ID')})
                                        </span>
                                        <span className="font-mono text-accent">
                                          &minus;
                                          {Math.round(f.availableStock).toLocaleString('id-ID')}{' '}
                                          {f.unit}
                                        </span>
                                      </div>
                                      <div className="flex justify-between pt-1.5 border-t border-line">
                                        <span className="text-ink-muted">
                                          Kebutuhan bersih &rarr; Pembulatan MOQ (
                                          {f.moq.toLocaleString('id-ID')})
                                          {f.shelfLifeCapped ? ' & Cap Anti-Basi' : ''}
                                        </span>
                                        <span className="font-mono font-bold text-ink">
                                          {f.recommendedRestockQty > 0
                                            ? `+${f.recommendedRestockQty.toLocaleString('id-ID')} ${f.unit}`
                                            : '0 (Cukup)'}
                                        </span>
                                      </div>
                                    </div>
                                  </div>

                                  {/* KARTU 2: SINYAL KALENDER & RISIKO PERIODE KIRIM */}
                                  <div className="rounded-xl border border-line bg-white p-3.5 flex flex-col justify-between space-y-2.5">
                                    <div className="space-y-2">
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-ink uppercase tracking-wide">
                                          <CalendarClock className="h-3.5 w-3.5 text-ink-muted" />
                                          <span>Sinyal Kalender &amp; Risiko</span>
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => handleShowInHeroChart(f.ingredientId)}
                                          className="min-h-[44px] lg:min-h-[28px] inline-flex items-center gap-1 rounded-md bg-surface-muted px-3 lg:px-2.5 py-2 lg:py-1 text-[10px] font-semibold text-ink-secondary hover:bg-surface-hover transition"
                                        >
                                          <Activity className="h-3 w-3 text-coffee shrink-0" aria-hidden="true" />
                                          <span>Lihat di Grafik</span>
                                        </button>
                                      </div>

                                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                                        <div className="rounded-lg bg-surface-muted/60 border border-line/70 px-2.5 py-2">
                                          <p className="text-[10px] text-ink-muted">
                                            Periode Kirim ({f.supplierLeadTimeDays}h)
                                          </p>
                                          <p className="font-semibold text-ink mt-0.5">
                                            {f.leadTimeWeekendDays > 0 || f.leadTimePaydayDays > 0
                                              ? `${f.leadTimeWeekendDays} akhir pekan • ${f.leadTimePaydayDays} gajian`
                                              : 'Hari biasa normal'}
                                          </p>
                                        </div>
                                        <div className="rounded-lg bg-surface-muted/60 border border-line/70 px-2.5 py-2">
                                          <p className="text-[10px] text-ink-muted">
                                            Prediksi Habis (Tanpa PO)
                                          </p>
                                          <p
                                            className={`font-mono font-bold mt-0.5 ${
                                              f.projectedStockoutDate
                                                ? 'text-status-danger-text'
                                                : 'text-accent'
                                            }`}
                                          >
                                            {f.projectedStockoutDate ?? '> 14 hari lagi'}
                                          </p>
                                        </div>
                                      </div>

                                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-secondary">
                                        <span>
                                          Batas Pesan Ulang:{' '}
                                          <strong className="font-mono text-coffee">
                                            {Math.round(f.dynamicRop).toLocaleString('id-ID')}{' '}
                                            {f.unit}
                                          </strong>
                                        </span>
                                        <span>
                                          Susut 7h:{' '}
                                          <strong className="font-mono text-ink">
                                            {f.rolling7dShrinkageRatePct.toFixed(1)}%
                                          </strong>
                                          {' • '}Umur {f.shelfLifeDays}h
                                        </span>
                                      </div>
                                    </div>

                                    <div className="space-y-1.5">
                                      <div className="rounded-lg bg-surface-muted px-2.5 py-1.5 text-[11px] font-medium text-ink">
                                        Tindakan: {f.poScheduleAction}
                                      </div>
                                      {f.overstockRiskNote && (
                                        <div className="rounded-lg bg-status-warning-bg border border-status-warning-border px-2.5 py-1.5 text-[11px] text-coffee">
                                          ⚠️ {f.overstockRiskNote}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                {/* Footer 1 baris tipis pengganti kartu Pemasok duplikatif */}
                                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white border border-line/80 px-3 py-1.5 text-[11px] text-ink-muted">
                                  <span>
                                    Pemasok:{' '}
                                    <strong className="text-ink">{f.supplierName}</strong>{' '}
                                    &bull; Kirim {f.supplierLeadTimeDays} hari ({f.deliverySchedule}
                                    ) &bull; Kelipatan {f.orderStep.toLocaleString('id-ID')}{' '}
                                    {f.unit}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setMainTab('po')}
                                    className="min-h-[44px] lg:min-h-[28px] inline-flex items-center gap-1 rounded-lg px-2 -mx-2 font-semibold text-ink hover:text-coffee transition"
                                  >
                                    <span>Buka Draft PO</span>
                                    <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden="true" />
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
          <div className="rounded-lg border border-line bg-surface-muted/60 overflow-hidden text-xs text-ink-secondary">
            <button
              type="button"
              onClick={() => setIsGuideOpen((v) => !v)}
              aria-expanded={isGuideOpen}
              className="min-h-[44px] w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-surface-muted/60 transition"
            >
              <div className="flex items-center gap-2 font-semibold text-ink">
                <Info className="h-4 w-4 text-ink-muted" />
                <span>Panduan Pengadaan Stok Outlet</span>
              </div>
              {isGuideOpen ? (
                <ChevronUp className="h-4 w-4 text-ink-muted" />
              ) : (
                <ChevronDown className="h-4 w-4 text-ink-muted" />
              )}
            </button>

            {isGuideOpen && (
              <div className="px-4 pb-4 pt-1 border-t border-line/70 leading-relaxed space-y-1">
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
      {/* TAB 2: KAPASITAS PRODUKSI (KOMPONEN MANDIRI — BEBAS DUPLIKASI HPP)  */}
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
        <div className="space-y-4">
          {/* 3 KPI Belanja Ringkas */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="rounded-lg border border-line bg-brand p-4 text-white ">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-brand-text/75">
                Total Estimasi Belanja PO
              </span>
              <h3 className="text-2xl font-bold text-white mt-1.5">{formatRp(totalPoRp)}</h3>
              <p className="text-[11px] text-highlight mt-0.5">
                Hemat kelebihan stok ~{formatRp(overstockSavingsRp)}
              </p>
            </div>

            <div className="rounded-lg border border-line bg-white p-4 ">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Pemasok Perlu Dikirimi PO
              </span>
              <h3 className="text-2xl font-bold text-ink mt-1.5">
                {suppliersNeedingOrderCount} dari {allSupplierGroups.length} Pemasok
              </h3>
              <p className="text-[11px] text-ink-muted mt-0.5">
                Diurutkan dari pemasok dengan item kritis terbanyak.
              </p>
            </div>

            <div className="rounded-lg border border-line bg-white p-4  flex flex-col justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Aksi Cepat Pengadaan
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleCopyAllOrders}
                  className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand px-3 py-2 text-xs font-semibold text-white hover:bg-brand-hover transition"
                >
                  {copiedKey === 'all' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-highlight shrink-0" aria-hidden="true" />
                      <span>Tersalin!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Salin Semua PO</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleOpenSupplierModal}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-line bg-surface-muted/60 px-3 py-2 text-xs font-semibold text-ink-secondary hover:bg-surface-muted transition"
                >
                  <Settings2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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

            <div className="xl:col-span-7 space-y-3.5">
              {allSupplierGroups.map((sup) => (
                <div
                  key={sup.supplierId}
                  className="rounded-lg border border-line bg-white  overflow-hidden"
                >
                  <div className="p-4 border-b border-line bg-surface-muted/60 flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-brand px-1.5 py-0.5 text-[10px] font-mono font-bold text-white shrink-0">
                          {sup.supplierId}
                        </span>
                        <h3 className="font-bold text-sm text-ink break-words">{sup.supplierName}</h3>
                      </div>
                      <p className="text-[11px] text-ink-muted mt-1">{sup.deliverySchedule}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[10px] uppercase text-ink-muted font-semibold">
                        Estimasi PO
                      </p>
                      <p className="text-sm font-mono font-bold text-ink">
                        {formatRp(sup.totalEstimatedPoCostRp)}
                      </p>
                    </div>
                  </div>

                  <div className="divide-y divide-line">
                    {sup.items.map((item) => (
                      <div
                        key={item.ingredientId}
                        className="px-4 py-3 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-ink truncate">
                              {item.ingredientName}
                            </span>
                            <span className="rounded bg-surface-muted px-1.5 py-0.5 text-[9px] font-medium text-ink-secondary">
                              {CATEGORY_SHORT_LABELS[item.category] ?? item.category}
                            </span>
                          </div>
                          <p className="text-[11px] text-ink-muted mt-0.5">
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
                        <div className="text-right shrink-0 space-y-1">
                          <div>{renderUrgencyBadge(item.urgency)}</div>
                          <p className="font-mono font-bold text-ink text-xs">
                            {item.recommendedRestockQty > 0
                              ? `+${item.recommendedRestockQty.toLocaleString('id-ID')} ${item.unit}`
                              : 'Cukup'}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="px-4 py-3 border-t border-line bg-surface-muted/60 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-ink-muted">
                      {sup.orderItemCount} dari {sup.ingredientCount} bahan perlu dipesan
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyText(sup.whatsappDraft, sup.supplierId)}
                      className="min-h-[44px] lg:min-h-[34px] flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 lg:py-1.5 text-[11px] font-semibold text-white hover:bg-brand-hover transition"
                    >
                      {copiedKey === sup.supplierId ? (
                        <>
                          <Check className="h-3 w-3 text-highlight" />
                          <span>Draft WA Tersalin!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-2xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="supplier-modal-title"
        >
          <div className="w-full max-w-3xl rounded-lg bg-white p-4 sm:p-6 shadow-xl space-y-4 max-h-[calc(100dvh-2rem)] overflow-y-auto">
            <div className="flex items-start justify-between gap-2 border-b border-line pb-3">
              <div className="min-w-0">
                <h3 id="supplier-modal-title" className="font-bold text-base text-ink">
                  Kelola Pemasok &amp; Minimum Order (MOQ)
                </h3>
                <p className="text-xs text-ink-muted">
                  Atur daftar pemasok, jadwal pengiriman, dan batas minimal order tiap bahan baku.
                </p>
              </div>
              <button
                type="button"
                disabled={isSavingSupplier}
                onClick={() => setIsSupplierModalOpen(false)}
                aria-label="Tutup modal pemasok"
                className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 inline-flex items-center justify-center shrink-0 rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink-secondary disabled:opacity-50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {supplierFeedback && (
              <div className="rounded-xl bg-status-success-bg border border-status-success-border px-3 py-2 text-xs text-status-success-text">
                {supplierFeedback}
              </div>
            )}
            {supplierError && (
              <div
                role="alert"
                className="rounded-xl bg-status-danger-bg border border-status-danger-border px-3 py-2 text-xs text-status-danger-text"
              >
                {supplierError}
              </div>
            )}

            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Daftar Pemasok Aktif ({suppliers.length})
              </h4>
              <div className="rounded-xl border border-line divide-y divide-line max-h-48 overflow-y-auto">
                {suppliers.map((sup) => (
                  <div
                    key={sup.supplier_id}
                    className="p-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-ink mr-2">
                        {sup.supplier_id}
                      </span>
                      <span className="font-semibold text-ink">{sup.supplier_name}</span>
                      <p className="text-[11px] text-ink-muted truncate">
                        Waktu kirim: {sup.lead_time_days} hari &bull; {sup.delivery_schedule}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isSavingSupplier}
                      onClick={() => void handleDeleteSupplier(sup.supplier_id)}
                      aria-label={`Hapus pemasok ${sup.supplier_name}`}
                      className="min-h-[44px] min-w-[44px] lg:min-h-[32px] lg:min-w-[32px] inline-flex items-center justify-center shrink-0 rounded-lg text-ink-muted hover:bg-status-danger-bg hover:text-status-danger-text disabled:opacity-50 disabled:cursor-not-allowed transition"
                      title="Hapus pemasok (jika tidak sedang dipakai bahan)"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-line">
              <form onSubmit={handleSaveSupplier} className="space-y-2.5 text-xs">
                <h4 className="font-semibold text-ink flex items-center gap-1.5">
                  <Plus className="h-3.5 w-3.5" />
                  Tambah / Perbarui Pemasok
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    aria-label="Kode pemasok"
                    placeholder="Kode (mis. SUP06)"
                    value={supplierForm.supplier_id}
                    onChange={(e) =>
                      setSupplierForm({ ...supplierForm, supplier_id: e.target.value })
                    }
                    className="min-h-[44px] lg:min-h-[36px] w-full rounded-lg border border-line-strong bg-white px-2.5 py-2 text-xs font-mono text-ink"
                  />
                  <input
                    type="number"
                    min={1}
                    max={30}
                    required
                    aria-label="Waktu kirim dalam hari"
                    placeholder="Waktu kirim (hari)"
                    value={supplierForm.lead_time_days}
                    onChange={(e) =>
                      setSupplierForm({
                        ...supplierForm,
                        lead_time_days: parseInt(e.target.value, 10) || 3,
                      })
                    }
                    className="min-h-[44px] lg:min-h-[36px] w-full rounded-lg border border-line-strong bg-white px-2.5 py-2 text-xs font-mono text-ink"
                  />
                </div>
                <input
                  type="text"
                  required
                  aria-label="Nama toko atau pemasok"
                  placeholder="Nama Toko / Pemasok"
                  value={supplierForm.supplier_name}
                  onChange={(e) =>
                    setSupplierForm({ ...supplierForm, supplier_name: e.target.value })
                  }
                  className="min-h-[44px] lg:min-h-[36px] w-full rounded-lg border border-line-strong bg-white px-2.5 py-2 text-xs text-ink"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    aria-label="Kategori fokus pemasok"
                    value={supplierForm.category_focus}
                    onChange={(e) =>
                      setSupplierForm({
                        ...supplierForm,
                        category_focus: e.target.value as IngredientCategory,
                      })
                    }
                    className="min-h-[44px] lg:min-h-[36px] w-full rounded-lg border border-line-strong bg-white px-2.5 py-2 text-xs text-ink"
                  >
                    {VALID_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_SHORT_LABELS[c] ?? c}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    aria-label="Kontak atau WhatsApp pemasok"
                    placeholder="Kontak / WA"
                    value={supplierForm.contact_phone}
                    onChange={(e) =>
                      setSupplierForm({ ...supplierForm, contact_phone: e.target.value })
                    }
                    className="min-h-[44px] lg:min-h-[36px] w-full rounded-lg border border-line-strong bg-white px-2.5 py-2 text-xs text-ink"
                  />
                </div>
                <input
                  type="text"
                  aria-label="Jadwal pengiriman pemasok"
                  placeholder="Jadwal Kirim"
                  value={supplierForm.delivery_schedule}
                  onChange={(e) =>
                    setSupplierForm({ ...supplierForm, delivery_schedule: e.target.value })
                  }
                  className="min-h-[44px] lg:min-h-[36px] w-full rounded-lg border border-line-strong bg-white px-2.5 py-2 text-xs text-ink"
                />
                <button
                  type="submit"
                  disabled={isSavingSupplier}
                  className="min-h-[44px] lg:min-h-[36px] w-full rounded-xl bg-brand py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
                >
                  Simpan Pemasok
                </button>
              </form>

              {ruleDraft && (
                <form onSubmit={handleSaveProcurementRule} className="space-y-2.5 text-xs">
                  <h4 className="font-semibold text-ink flex items-center gap-1.5">
                    <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Atur Pemasok &amp; MOQ per Bahan
                  </h4>
                  <select
                    aria-label="Pilih bahan baku untuk pengaturan MOQ"
                    value={activeRuleIngId}
                    onChange={(e) => handleSelectIngredientForRule(e.target.value)}
                    className="min-h-[44px] lg:min-h-[36px] w-full rounded-lg border border-line-strong bg-white px-2.5 py-2 text-xs font-medium text-ink"
                  >
                    {forecasts.map((f) => (
                      <option key={f.ingredientId} value={f.ingredientId}>
                        {f.ingredientId} — {f.ingredientName} ({f.unit})
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      aria-label="Kategori bahan baku"
                      value={ruleDraft.category}
                      onChange={(e) =>
                        setRuleDraft({
                          ...ruleDraft,
                          category: e.target.value as IngredientCategory,
                        })
                      }
                      className="min-h-[44px] lg:min-h-[36px] w-full rounded-lg border border-line-strong bg-white px-2.5 py-2 text-xs text-ink"
                    >
                      {VALID_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {CATEGORY_SHORT_LABELS[c] ?? c}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Pemasok bahan baku"
                      value={ruleDraft.supplier_id}
                      onChange={(e) =>
                        setRuleDraft({ ...ruleDraft, supplier_id: e.target.value })
                      }
                      className="min-h-[44px] lg:min-h-[36px] w-full rounded-lg border border-line-strong bg-white px-2.5 py-2 text-xs text-ink"
                    >
                      {suppliers.map((s) => (
                        <option key={s.supplier_id} value={s.supplier_id}>
                          {s.supplier_id} — {s.supplier_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label htmlFor="rule-moq-input" className="text-[10px] text-ink-muted">MOQ</label>
                      <input
                        id="rule-moq-input"
                        type="number"
                        min={1}
                        required
                        value={ruleDraft.moq}
                        onChange={(e) =>
                          setRuleDraft({ ...ruleDraft, moq: parseFloat(e.target.value) || 1 })
                        }
                        className="min-h-[44px] lg:min-h-[36px] w-full rounded-lg border border-line-strong bg-white px-2 py-1.5 text-xs font-mono text-ink"
                      />
                    </div>
                    <div>
                      <label htmlFor="rule-order-step-input" className="text-[10px] text-ink-muted">Kelipatan</label>
                      <input
                        id="rule-order-step-input"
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
                        className="min-h-[44px] lg:min-h-[36px] w-full rounded-lg border border-line-strong bg-white px-2 py-1.5 text-xs font-mono text-ink"
                      />
                    </div>
                    <div>
                      <label htmlFor="rule-review-days-input" className="text-[10px] text-ink-muted">Siklus (Hari)</label>
                      <input
                        id="rule-review-days-input"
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
                        className="min-h-[44px] lg:min-h-[36px] w-full rounded-lg border border-line-strong bg-white px-2 py-1.5 text-xs font-mono text-ink"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={isSavingSupplier}
                    className="min-h-[44px] lg:min-h-[36px] w-full rounded-xl border border-coffee bg-white py-2 text-xs font-semibold text-ink hover:bg-surface-muted/60 disabled:opacity-60"
                  >
                    Update Pengaturan Bahan
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
      {showMlMonitoring && (
        <MlMonitoringModal
          isOpen={isMonitoringModalOpen}
          onClose={() => setIsMonitoringModalOpen(false)}
        />
      )}
    </div>
  );
}
