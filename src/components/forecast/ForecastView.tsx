'use client';

import React, { useMemo, useState } from 'react';
import { useApp } from '@/context/AppContext';
import type {
  AIForecastItem,
  IngredientCategory,
  SupplierRecord,
} from '@/types';
import {
  TrendingUp,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Info,
  Check,
  ShieldCheck,
  RefreshCw,
  Truck,
  Layers,
  Plus,
  Trash2,
  Settings2,
  X,
} from 'lucide-react';

const CATEGORY_LABELS: Record<IngredientCategory, string> = {
  coffee: 'Coffee',
  dairy: 'Dairy (Perishable)',
  sweetener: 'Sweetener',
  flavor: 'Flavor',
  packaging: 'Packaging',
  other: 'Other',
};

const VALID_CATEGORIES: IngredientCategory[] = [
  'coffee',
  'dairy',
  'sweetener',
  'flavor',
  'packaging',
  'other',
];

function formatRp(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

export default function ForecastView() {
  const {
    getAIForecasts,
    hybridForecast,
    isForecastLoading,
    refreshForecast,
  } = useApp();

  const [viewMode, setViewMode] = useState<'category' | 'supplier'>('category');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isSupplierModalOpen, setIsSupplierModalOpen] = useState(false);
  const [supplierFeedback, setSupplierFeedback] = useState<string | null>(null);
  const [supplierError, setSupplierError] = useState<string | null>(null);
  const [isSavingSupplier, setIsSavingSupplier] = useState(false);

  // Form states for Supplier CRUD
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

  // Form state for ingredient procurement mapping
  const forecasts = getAIForecasts();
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

  const filteredForecasts = useMemo(() => {
    if (selectedCategory === 'all') return forecasts;
    return forecasts.filter((f) => f.category === selectedCategory);
  }, [forecasts, selectedCategory]);

  const groupedByCategory = useMemo(() => {
    const map = new Map<IngredientCategory, AIForecastItem[]>();
    for (const item of filteredForecasts) {
      const existing = map.get(item.category) ?? [];
      existing.push(item);
      map.set(item.category, existing);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [filteredForecasts]);

  const groupedBySupplier = useMemo(() => {
    if (hybridForecast?.bySupplier && selectedCategory === 'all') {
      return hybridForecast.bySupplier;
    }
    const map = new Map<string, AIForecastItem[]>();
    for (const item of filteredForecasts) {
      const existing = map.get(item.supplierId) ?? [];
      existing.push(item);
      map.set(item.supplierId, existing);
    }
    return [...map.entries()].map(([supplierId, items]) => {
      const orderItems = items.filter((i) => i.recommendedRestockQty > 0);
      const totalPo = orderItems.reduce((s, i) => s + i.estimatedPoCostRp, 0);
      const supplierName = items[0]?.supplierName ?? supplierId;
      const deliverySchedule = items[0]?.deliverySchedule ?? 'Senin & Kamis 07:15 WIB';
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
        ingredientCount: items.length,
        orderItemCount: orderItems.length,
        urgentCount: items.filter((i) => i.urgency === 'emergency' || i.urgency === 'critical')
          .length,
        totalEstimatedPoCostRp: totalPo,
        whatsappDraft: lines.join('\n'),
        items,
      };
    });
  }, [hybridForecast, filteredForecasts, selectedCategory]);

  const handleCopyText = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2500);
  };

  const handleCopyAllOrders = () => {
    const sections = groupedBySupplier
      .filter((s) => s.orderItemCount > 0)
      .map((s) => s.whatsappDraft)
      .join('\n\n────────────────────────\n\n');

    const header = `*REKAP RENCANA REPLENISHMENT AI — BESKABEAN UPN JAKARTA*\nTanggal: ${new Date().toLocaleDateString('id-ID')}\nModel: ${hybridForecast?.modelArchitecture ?? 'Hybrid ML (TS + XGBoost P50/P90)'}\nTotal Estimasi PO: ${formatRp(totalPoRp)}\n\n`;
    handleCopyText(header + (sections || 'Seluruh stok bahan baku aman.'), 'all');
  };

  const handleOpenSupplierModal = () => {
    setSupplierFeedback(null);
    setSupplierError(null);
    if (activeRuleItem) {
      const rule = hybridForecast?.ingredientProcurement?.[activeRuleItem.ingredientId];
      setRuleDraft({
        category: rule?.category ?? activeRuleItem.category,
        supplier_id: rule?.supplier_id ?? activeRuleItem.supplierId,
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
      setRuleDraft({
        category: rule?.category ?? target.category,
        supplier_id: rule?.supplier_id ?? target.supplierId,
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
        throw new Error(data.error || 'Gagal menyimpan supplier.');
      }
      setSupplierFeedback(`Supplier ${data.supplier.supplier_id} berhasil disimpan.`);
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
      setSupplierError(err instanceof Error ? err.message : 'Gagal menyimpan supplier.');
    } finally {
      setIsSavingSupplier(false);
    }
  };

  const handleDeleteSupplier = async (supplierId: string) => {
    setSupplierError(null);
    setSupplierFeedback(null);
    try {
      const res = await fetch(
        `/api/ai/suppliers?supplier_id=${encodeURIComponent(supplierId)}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menghapus supplier.');
      }
      setSupplierFeedback(`Supplier ${supplierId} dihapus.`);
      await refreshForecast();
    } catch (err) {
      setSupplierError(err instanceof Error ? err.message : 'Gagal menghapus supplier.');
    }
  };

  const handleSaveProcurementRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRuleIngId || !ruleDraft) return;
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
        throw new Error(data.error || 'Gagal memperbarui aturan MOQ & supplier.');
      }
      setSupplierFeedback(`Pemetaan supplier & MOQ untuk ${activeRuleIngId} berhasil diperbarui.`);
      await refreshForecast();
    } catch (err) {
      setSupplierError(err instanceof Error ? err.message : 'Gagal menyimpan pemetaan.');
    } finally {
      setIsSavingSupplier(false);
    }
  };

  const renderUrgencyBadge = (urgency: AIForecastItem['urgency']) => {
    if (urgency === 'emergency') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800 border border-rose-300">
          <AlertTriangle className="h-3 w-3" />
          Emergency
        </span>
      );
    }
    if (urgency === 'critical') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-semibold text-orange-700 border border-orange-200">
          <AlertTriangle className="h-3 w-3" />
          Kritis
        </span>
      );
    }
    if (urgency === 'warning') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700 border border-amber-200">
          Waspada
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 border border-emerald-200">
        <CheckCircle2 className="h-3 w-3" />
        Aman
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-amber-300 uppercase flex items-center gap-1">
              <Sparkles className="h-3 w-3" />
              Hybrid AI (Time-Series + XGBoost P50/P90)
            </span>
            {summary?.hybridLeadTimeWapePct != null && (
              <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 font-mono">
                Lead-Time WAPE: {summary.hybridLeadTimeWapePct}% (Naive:{' '}
                {summary.naiveLeadTimeWapePct}%)
              </span>
            )}
            {summary?.hybridLeadTimeP90CoveragePct != null && (
              <span className="rounded-md bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 font-mono">
                P90 Safety Coverage: {summary.hybridLeadTimeP90CoveragePct}%
              </span>
            )}
          </div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight mt-1.5">
            Prediksi Kebutuhan Pasokan &amp; Rekomendasi Restock AI
          </h2>
          <p className="text-xs text-slate-500">
            Replenishment tepat waktu &amp; tepat jumlah berbasis stok siap pakai (
            <span className="font-mono">available = physical - reserved</span>), Dynamic ROP,
            batas umur simpan (anti-spoilage), serta dikelompokkan per kategori &amp; supplier.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleOpenSupplierModal}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            <Settings2 className="h-3.5 w-3.5 text-slate-500" />
            <span>Supplier &amp; MOQ ({suppliers.length})</span>
          </button>

          <button
            onClick={() => void refreshForecast()}
            disabled={isForecastLoading}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isForecastLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            onClick={handleCopyAllOrders}
            className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition shadow-2xs"
          >
            {copiedKey === 'all' ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span>Rekap PO Tersalin!</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Salin Rekap PO (WhatsApp)</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 4 Summary Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4 text-rose-950 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-700">
              Emergency (&le; 65% ROP)
            </span>
            <AlertTriangle className="h-4 w-4 text-rose-600" />
          </div>
          <div className="mt-2">
            <h3 className="text-2xl font-bold text-rose-900">{emergencyCount} Bahan</h3>
            <p className="text-xs text-rose-700 mt-0.5">
              Wajib Emergency Restock segera agar tidak stockout.
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-orange-200 bg-orange-50/70 p-4 text-orange-950 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-orange-800">
              Kritis (&le; Dynamic ROP)
            </span>
            <TrendingUp className="h-4 w-4 text-orange-600" />
          </div>
          <div className="mt-2">
            <h3 className="text-2xl font-bold text-orange-900">{criticalCount} Bahan</h3>
            <p className="text-xs text-orange-800 mt-0.5">
              Masuk jadwal PO rutin terdekat (Senin/Kamis 07:15).
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-amber-950 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">
              Waspada / Aman
            </span>
            <CheckCircle2 className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2">
            <h3 className="text-2xl font-bold text-amber-900">
              {warningCount} Waspada &bull; {safeCount} Aman
            </h3>
            <p className="text-xs text-amber-800 mt-0.5">
              Stok terkendali dalam batas umur simpan (FEFO).
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-900 p-4 text-white shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Total Estimasi PO
            </span>
            <Truck className="h-4 w-4 text-amber-300" />
          </div>
          <div className="mt-2">
            <h3 className="text-2xl font-bold text-white">{formatRp(totalPoRp)}</h3>
            <p className="text-xs text-emerald-300 mt-0.5">
              Potensi hemat overstock ~{formatRp(overstockSavingsRp)}
            </p>
          </div>
        </div>
      </div>

      {/* View Switcher + Category Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
        <div className="inline-flex rounded-xl bg-slate-100 p-1">
          <button
            onClick={() => setViewMode('category')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              viewMode === 'category'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Per Kategori Bahan</span>
          </button>
          <button
            onClick={() => setViewMode('supplier')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              viewMode === 'supplier'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Truck className="h-3.5 w-3.5" />
            <span>Purchase Order per Supplier</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          <button
            onClick={() => setSelectedCategory('all')}
            className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
              selectedCategory === 'all'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
          >
            Semua ({forecasts.length})
          </button>
          {VALID_CATEGORIES.filter((c) => forecasts.some((f) => f.category === c)).map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium capitalize transition ${
                selectedCategory === cat
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* VIEW 1: GROUPED BY CATEGORY */}
      {viewMode === 'category' && (
        <div className="space-y-4">
          {groupedByCategory.map(([category, items]) => {
            const catPoTotal = items.reduce((sum, i) => sum + i.estimatedPoCostRp, 0);
            const catUrgent = items.filter(
              (i) => i.urgency === 'emergency' || i.urgency === 'critical'
            ).length;

            return (
              <div
                key={category}
                className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden"
              >
                <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                      {CATEGORY_LABELS[category] ?? category}
                    </span>
                    <span className="text-xs text-slate-600 font-medium">
                      {items.length} bahan &bull;{' '}
                      <strong className={catUrgent > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                        {catUrgent} perlu restock segera
                      </strong>
                    </span>
                  </div>
                  <span className="text-xs font-mono font-bold text-slate-900">
                    Est. PO Kategori: {formatRp(catPoTotal)}
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-white border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                        <th className="py-3 px-4">Bahan Baku &amp; Supplier</th>
                        <th className="py-3 px-3">Stok Siap Pakai</th>
                        <th className="py-3 px-3">Prediksi / Hari (Hybrid)</th>
                        <th className="py-3 px-3">Dynamic ROP (P90)</th>
                        <th className="py-3 px-3">Sisa Hari</th>
                        <th className="py-3 px-3">Saran Order (MOQ)</th>
                        <th className="py-3 px-3">Est. Biaya PO</th>
                        <th className="py-3 px-4">Status AI</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {items.map((f) => (
                        <tr key={f.ingredientId} className="hover:bg-slate-50 transition">
                          <td className="py-3 px-4">
                            <p className="font-semibold text-slate-900">{f.ingredientName}</p>
                            <p className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                              <Truck className="h-3 w-3 text-slate-400" />
                              <span>{f.supplierName}</span>
                              <span>&bull; LT {f.supplierLeadTimeDays}h</span>
                              <span>&bull; Umur {f.shelfLifeDays}h</span>
                            </p>
                            {f.overstockRiskNote && (
                              <p className="text-[10px] text-amber-700 mt-0.5 font-medium">
                                ⚠️ {f.overstockRiskNote}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono text-slate-800">
                            <span className="font-bold">
                              {f.availableStock.toLocaleString('id-ID')} {f.unit}
                            </span>
                            {f.reservedStock > 0 && (
                              <p className="text-[10px] text-slate-400">
                                Fisik: {f.currentStock.toLocaleString('id-ID')} (Terkunci:{' '}
                                {f.reservedStock.toLocaleString('id-ID')})
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono text-slate-700">
                            ~{f.avgDailyUsage.toLocaleString('id-ID')} {f.unit}/h
                            <p className="text-[10px] text-slate-400">
                              LT ({f.supplierLeadTimeDays}h):{' '}
                              {f.predLeadTimeP50.toLocaleString('id-ID')}
                            </p>
                          </td>
                          <td className="py-3 px-3 font-mono text-slate-700">
                            {f.dynamicRop.toLocaleString('id-ID')} {f.unit}
                            <p className="text-[10px] text-slate-400">
                              Safety: +{f.dynamicSafetyStock.toLocaleString('id-ID')}
                            </p>
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`font-mono font-bold ${
                                f.urgency === 'emergency'
                                  ? 'text-rose-600'
                                  : f.urgency === 'critical'
                                  ? 'text-orange-700'
                                  : f.urgency === 'warning'
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                              }`}
                            >
                              ~{f.daysUntilDepleted} Hari
                            </span>
                          </td>
                          <td className="py-3 px-3 font-mono">
                            {f.recommendedRestockQty > 0 ? (
                              <div>
                                <span className="text-slate-900 font-bold">
                                  +{f.recommendedRestockQty.toLocaleString('id-ID')} {f.unit}
                                </span>
                                <p className="text-[10px] text-slate-400">
                                  MOQ: {f.moq.toLocaleString('id-ID')} {f.unit}
                                </p>
                              </div>
                            ) : (
                              <span className="text-slate-400 font-normal">Cukup (0)</span>
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono font-semibold text-slate-900">
                            {f.estimatedPoCostRp > 0 ? formatRp(f.estimatedPoCostRp) : '-'}
                          </td>
                          <td className="py-3 px-4">
                            <div className="space-y-1">
                              {renderUrgencyBadge(f.urgency)}
                              <p className="text-[10px] text-slate-400">
                                Conf: {Math.round(f.confidenceScore * 100)}%
                              </p>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* VIEW 2: PURCHASE ORDER PER SUPPLIER */}
      {viewMode === 'supplier' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {groupedBySupplier.map((sup) => (
            <div
              key={sup.supplierId}
              className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-mono font-bold text-amber-300">
                        {sup.supplierId}
                      </span>
                      <h3 className="font-bold text-sm text-slate-900">{sup.supplierName}</h3>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">{sup.deliverySchedule}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[10px] uppercase text-slate-400 font-semibold">
                      Est. Total PO
                    </p>
                    <p className="text-sm font-mono font-bold text-slate-900">
                      {formatRp(sup.totalEstimatedPoCostRp)}
                    </p>
                  </div>
                </div>

                <div className="divide-y divide-slate-100">
                  {sup.items.map((item) => (
                    <div
                      key={item.ingredientId}
                      className="p-3.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-900 truncate">
                            {item.ingredientName}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] uppercase text-slate-600">
                            {item.category}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Stok siap: {item.availableStock.toLocaleString('id-ID')} {item.unit} &bull;
                          Sisa ~{item.daysUntilDepleted} hari &bull; MOQ:{' '}
                          {item.moq.toLocaleString('id-ID')}
                        </p>
                      </div>
                      <div className="text-right shrink-0 space-y-1">
                        <div>{renderUrgencyBadge(item.urgency)}</div>
                        <p className="font-mono font-bold text-slate-900 text-xs">
                          {item.recommendedRestockQty > 0
                            ? `+${item.recommendedRestockQty.toLocaleString('id-ID')} ${item.unit}`
                            : 'Cukup'}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between">
                <span className="text-[11px] text-slate-500">
                  {sup.orderItemCount} dari {sup.ingredientCount} bahan perlu dipesan
                </span>
                <button
                  onClick={() => handleCopyText(sup.whatsappDraft, sup.supplierId)}
                  className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 transition"
                >
                  {copiedKey === sup.supplierId ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" />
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
      )}

      {/* Business Impact & Model Info Box */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 space-y-2 text-xs text-slate-600">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Info className="h-4 w-4 text-slate-600" />
            <span>Arsitektur Hybrid Replenishment &amp; Penunjang Optimasi HPP:</span>
          </div>
          <span className="text-[11px] text-slate-500 font-mono flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Versi: {hybridForecast?.modelVersion ?? 'fallback-baseline'}
          </span>
        </div>
        <p className="leading-relaxed">
          1. <strong>Hybrid Forecasting (1 Tabel Terpadu):</strong> Menggabungkan{' '}
          <em>Per-SKU Statistical Time-Series (Holt-Winters + RidgeCV)</em> dan{' '}
          <em>Global Panel XGBoost (Point P50 &amp; Quantile P90)</em> untuk menangkap lonjakan
          akhir pekan (+40%) dan periode gajian (+20%).
          <br />
          2. <strong>Anti-Stockout &amp; Anti-Spoilage:</strong> Dynamic Safety Stock dihitung dari
          kuantil atas P90, sementara bahan <em>dairy</em> umur simpan 14 hari dibatasi{' '}
          <em>Shelf-Life Cap</em> agar tidak basi sebelum terjual.
          <br />
          3. <strong>Transparansi HPP &amp; Pembelian:</strong> Estimasi nilai PO per kategori &amp;
          per supplier membantu pengendalian arus kas UMKM sekaligus mendukung evaluasi perubahan
          harga pemasok (Moving Average / FIFO).
        </p>
      </div>

      {/* MODAL: SUPPLIER & MOQ MANAGER (CRUD RINGAN ALIGN DENGAN RAG.MD) */}
      {isSupplierModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-2xs">
          <div className="w-full max-w-3xl rounded-2xl bg-white p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-bold text-base text-slate-900">
                  Kelola Master Supplier &amp; Pemetaan MOQ Bahan Baku
                </h3>
                <p className="text-xs text-slate-500">
                  Tersinkron langsung dengan konfigurasi{' '}
                  <span className="font-mono">ai-service/config/replenishment_policy.json</span>{' '}
                  &amp; panduan <span className="font-mono">data/RAG.md</span>.
                </p>
              </div>
              <button
                onClick={() => setIsSupplierModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {supplierFeedback && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800">
                {supplierFeedback}
              </div>
            )}
            {supplierError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800">
                {supplierError}
              </div>
            )}

            {/* Existing Suppliers List */}
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Daftar Pemasok Aktif ({suppliers.length})
              </h4>
              <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 max-h-48 overflow-y-auto">
                {suppliers.map((sup) => (
                  <div
                    key={sup.supplier_id}
                    className="p-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-slate-900 mr-2">
                        {sup.supplier_id}
                      </span>
                      <span className="font-semibold text-slate-800">{sup.supplier_name}</span>
                      <p className="text-[11px] text-slate-500 truncate">
                        Lead time: {sup.lead_time_days} hari &bull; {sup.delivery_schedule}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSupplier(sup.supplier_id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
                      title="Hapus supplier (jika tidak sedang dipakai bahan)"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
              {/* Add / Edit Supplier Form */}
              <form onSubmit={handleSaveSupplier} className="space-y-2.5 text-xs">
                <h4 className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <Plus className="h-3.5 w-3.5" />
                  Tambah / Perbarui Supplier
                </h4>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Kode (mis. SUP06)"
                    value={supplierForm.supplier_id}
                    onChange={(e) =>
                      setSupplierForm({ ...supplierForm, supplier_id: e.target.value })
                    }
                    className="rounded-lg border border-slate-300 p-2 text-xs font-mono"
                  />
                  <input
                    type="number"
                    min={1}
                    max={30}
                    required
                    placeholder="Lead time (hari)"
                    value={supplierForm.lead_time_days}
                    onChange={(e) =>
                      setSupplierForm({
                        ...supplierForm,
                        lead_time_days: parseInt(e.target.value, 10) || 3,
                      })
                    }
                    className="rounded-lg border border-slate-300 p-2 text-xs font-mono"
                  />
                </div>
                <input
                  type="text"
                  required
                  placeholder="Nama Toko / Supplier"
                  value={supplierForm.supplier_name}
                  onChange={(e) =>
                    setSupplierForm({ ...supplierForm, supplier_name: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 p-2 text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={supplierForm.category_focus}
                    onChange={(e) =>
                      setSupplierForm({
                        ...supplierForm,
                        category_focus: e.target.value as IngredientCategory,
                      })
                    }
                    className="rounded-lg border border-slate-300 p-2 text-xs capitalize"
                  >
                    {VALID_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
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
                    className="rounded-lg border border-slate-300 p-2 text-xs"
                  />
                </div>
                <input
                  type="text"
                  placeholder="Jadwal Kirim"
                  value={supplierForm.delivery_schedule}
                  onChange={(e) =>
                    setSupplierForm({ ...supplierForm, delivery_schedule: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 p-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={isSavingSupplier}
                  className="w-full rounded-xl bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  Simpan Supplier
                </button>
              </form>

              {/* Map Ingredient -> Supplier & MOQ */}
              {ruleDraft && (
                <form onSubmit={handleSaveProcurementRule} className="space-y-2.5 text-xs">
                  <h4 className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <Settings2 className="h-3.5 w-3.5" />
                    Atur Supplier &amp; MOQ per Bahan
                  </h4>
                  <select
                    value={activeRuleIngId}
                    onChange={(e) => handleSelectIngredientForRule(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 p-2 text-xs font-medium"
                  >
                    {forecasts.map((f) => (
                      <option key={f.ingredientId} value={f.ingredientId}>
                        {f.ingredientId} — {f.ingredientName} ({f.unit})
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={ruleDraft.category}
                      onChange={(e) =>
                        setRuleDraft({
                          ...ruleDraft,
                          category: e.target.value as IngredientCategory,
                        })
                      }
                      className="rounded-lg border border-slate-300 p-2 text-xs capitalize"
                    >
                      {VALID_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <select
                      value={ruleDraft.supplier_id}
                      onChange={(e) =>
                        setRuleDraft({ ...ruleDraft, supplier_id: e.target.value })
                      }
                      className="rounded-lg border border-slate-300 p-2 text-xs"
                    >
                      {suppliers.map((s) => (
                        <option key={s.supplier_id} value={s.supplier_id}>
                          {s.supplier_id} — {s.supplier_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="text-[10px] text-slate-500">MOQ</label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={ruleDraft.moq}
                        onChange={(e) =>
                          setRuleDraft({ ...ruleDraft, moq: parseFloat(e.target.value) || 1 })
                        }
                        className="w-full rounded-lg border border-slate-300 p-1.5 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-500">Kelipatan</label>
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
                        className="w-full rounded-lg border border-slate-300 p-1.5 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-500">Siklus (Hari)</label>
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
                        className="w-full rounded-lg border border-slate-300 p-1.5 text-xs font-mono"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={isSavingSupplier}
                    className="w-full rounded-xl border border-slate-900 bg-white py-2 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-60"
                  >
                    Update Pemetaan Bahan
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
