'use client';

import React, { useState } from 'react';
import { useApp } from '@/context/AppContext';
import {
  TrendingUp,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Info,
  Check,
  ShieldCheck,
} from 'lucide-react';

export default function ForecastView() {
  const { getAIForecasts } = useApp();
  const [copied, setCopied] = useState(false);

  const forecasts = getAIForecasts();

  const criticalCount = forecasts.filter((f) => f.urgency === 'critical').length;
  const warningCount = forecasts.filter((f) => f.urgency === 'warning').length;
  const safeCount = forecasts.filter((f) => f.urgency === 'safe').length;

  const handleCopyOrderPlan = () => {
    const list = forecasts
      .filter((f) => f.recommendedRestockQty > 0)
      .map(
        (f) =>
          `• *${f.ingredientName}*: ${f.recommendedRestockQty.toLocaleString('id-ID')} ${f.unit} (Sisa saat ini: ~${f.daysUntilDepleted} hari)`
      )
      .join('\n');

    const text = `*RENCANA PENGAJUAN RESTOCK ROASTERY PALEMBANG*\nOutlet: BeskaBean Cabang UPN Veteran Jakarta\nTanggal Rekomendasi: ${new Date().toLocaleDateString('id-ID')}\n\nDaftar Pasokan yang Direkomendasikan AI (Mencegah Overstock 20-50%):\n${list}\n\n_Dihasilkan otomatis oleh Sistem AI Stock Opname BeskaBean_`;

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 uppercase flex items-center gap-1 border border-slate-200">
              <Sparkles className="h-3 w-3 text-slate-700" />
              Machine Learning Model
            </span>
            <span className="text-xs text-slate-400">&bull; Time-Series & BOM Forecast</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight mt-1">
            Prediksi Kebutuhan Pasokan & Rekomendasi Restock AI
          </h2>
          <p className="text-xs text-slate-500">
            Menggantikan tebakan manual (margin berlebih 20–50%) dengan estimasi hari habis dan kuantitas order optimal ke pusat Palembang.
          </p>
        </div>

        <button
          onClick={handleCopyOrderPlan}
          className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition shadow-2xs"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              <span>Tersalin ke WhatsApp Draft!</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Salin Draft Order Palembang</span>
            </>
          )}
        </button>
      </div>

      {/* Summary Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4 text-rose-950 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-700">
              Kritis (&lt; 2.5 Hari)
            </span>
            <AlertTriangle className="h-4 w-4 text-rose-600" />
          </div>
          <div className="mt-2">
            <h3 className="text-2xl font-bold text-rose-900">{criticalCount} Bahan</h3>
            <p className="text-xs text-rose-700 mt-0.5">
              Wajib segera dipesan ke Palembang agar operasional tidak terhenti.
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-amber-950 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">
              Waspada (3 - 5 Hari)
            </span>
            <TrendingUp className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2">
            <h3 className="text-2xl font-bold text-amber-900">{warningCount} Bahan</h3>
            <p className="text-xs text-amber-800 mt-0.5">
              Disarankan masuk ke dalam jadwal pengiriman mingguan berikutnya.
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-emerald-950 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
              Aman (&gt; 5 Hari)
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2">
            <h3 className="text-2xl font-bold text-emerald-900">{safeCount} Bahan</h3>
            <p className="text-xs text-emerald-800 mt-0.5">
              Kuantitas mencukupi untuk memenuhi pesanan tanpa risiko kekosongan.
            </p>
          </div>
        </div>
      </div>

      {/* Main Table: Forecast Analytics */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-sm text-slate-900">
              Hasil Analisis Prediksi Konsumsi Bahan Baku
            </h3>
            <p className="text-xs text-slate-500">
              Dihitung berdasarkan laju pemotongan harian dan estimasi waktu pengiriman Palembang - Jakarta (lead time 2-3 hari).
            </p>
          </div>
          <span className="text-[11px] text-slate-500 font-mono font-medium flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5 text-slate-600" />
            Confidence: 92%
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider">
                <th className="py-3 px-4">Bahan Baku</th>
                <th className="py-3 px-4">Stok Saat Ini</th>
                <th className="py-3 px-4">Rata-rata Pakai / Hari</th>
                <th className="py-3 px-4">Estimasi Hari Habis</th>
                <th className="py-3 px-4">Rekomendasi Order Restock</th>
                <th className="py-3 px-4">Status AI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {forecasts.map((f) => (
                <tr key={f.ingredientId} className="hover:bg-slate-50 transition">
                  <td className="py-3.5 px-4 font-semibold text-slate-900">
                    {f.ingredientName}
                  </td>
                  <td className="py-3.5 px-4 font-mono text-slate-800">
                    {f.currentStock.toLocaleString('id-ID')} {f.unit}
                  </td>
                  <td className="py-3.5 px-4 font-mono text-slate-600">
                    ~{f.avgDailyUsage.toLocaleString('id-ID')} {f.unit}/hari
                  </td>
                  <td className="py-3.5 px-4">
                    <span
                      className={`font-mono font-bold ${
                        f.daysUntilDepleted <= 2.5
                          ? 'text-rose-600'
                          : f.daysUntilDepleted <= 5
                          ? 'text-amber-700'
                          : 'text-slate-700'
                      }`}
                    >
                      ~{f.daysUntilDepleted} Hari
                    </span>
                  </td>
                  <td className="py-3.5 px-4 font-mono font-semibold text-slate-900">
                    {f.recommendedRestockQty > 0 ? (
                      <span className="text-slate-900 font-bold">
                        +{f.recommendedRestockQty.toLocaleString('id-ID')} {f.unit}
                      </span>
                    ) : (
                      <span className="text-slate-400 font-normal">Cukup (0 {f.unit})</span>
                    )}
                  </td>
                  <td className="py-3.5 px-4">
                    {f.urgency === 'critical' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 border border-rose-200">
                        <AlertTriangle className="h-3 w-3" />
                        Segera Pesan
                      </span>
                    ) : f.urgency === 'warning' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700 border border-amber-200">
                        Waspada
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 border border-emerald-200">
                        Aman
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Business Impact Box */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 space-y-2 text-xs text-slate-600">
        <div className="flex items-center gap-2 font-semibold text-slate-900">
          <Info className="h-4 w-4 text-slate-600" />
          <span>Dampak Bisnis Solusi AI Bagi BeskaBean:</span>
        </div>
        <p className="leading-relaxed">
          1. <strong>Eliminasi Overstock 20–50%:</strong> Sebelumnya pengiriman dari Palembang selalu dilebihkan karena tebakan kasar. Dengan model ini, kuantitas disesuaikan secara presisi sesuai laju konsumsi riil.<br />
          2. <strong>Keamanan Pasokan:</strong> Melindungi stok bahan baku agar tidak pernah kosong mendadak di tengah jam ramai operasional kafe.<br />
          3. <strong>Arus Kas Optimal:</strong> Modal usaha UMKM tidak tertahan dalam bentuk tumpukan bahan baku berlebih yang berisiko rusak atau kadaluwarsa.
        </p>
      </div>
    </div>
  );
}
