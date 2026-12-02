'use client';

import React from 'react';
import { useApp } from '@/context/AppContext';
import {
  TrendingUp,
  AlertTriangle,
  Receipt,
  Boxes,
  ShieldAlert,
  Sparkles,
  CheckCircle2,
  ShoppingCart,
  ClipboardCheck,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';

export default function DashboardView() {
  const {
    ingredients,
    orders,
    dashboardStats,
    lowStockAlerts,
    getAIForecasts,
    setActiveTab,
  } = useApp();

  // Metrics calculations from full PostgreSQL dataset aggregates
  const totalRevenue =
    dashboardStats.totalRevenue > 0
      ? dashboardStats.totalRevenue
      : orders.reduce((sum, ord) => sum + ord.totalAmount, 0);
  const totalHPP =
    dashboardStats.totalHPP > 0
      ? dashboardStats.totalHPP
      : orders.reduce((sum, ord) => sum + ord.totalHPP, 0);
  const totalOrdersCount =
    dashboardStats.completedOrdersCount > 0
      ? dashboardStats.completedOrdersCount
      : orders.length;
  const grossProfit = totalRevenue - totalHPP;
  const grossMarginPct = totalRevenue > 0 ? ((grossProfit / totalRevenue) * 100).toFixed(1) : '0';

  const forecasts = getAIForecasts();
  const criticalItems = forecasts.filter((f) => f.urgency === 'critical');

  return (
    <div className="space-y-6">
      {/* Welcome & Quick Action Card (Clean, Eye-Friendly Design) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl bg-white border border-slate-200 p-6 shadow-xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-slate-700 uppercase">
              Outlet BeskaBean UPN Jakarta
            </span>
            <span className="text-xs text-slate-400">&bull; Sistem HPP & Stok Terpadu</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Selamat Datang, Barista Anas ☕
          </h2>
          <p className="text-xs text-slate-500 max-w-xl leading-relaxed">
            Pantau ketersediaan bahan baku dan evaluasi margin HPP secara real-time. Setiap transaksi di kasir otomatis memotong takaran resep bahan.
          </p>
        </div>

        {/* Quick Action Buttons */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('pos')}
            className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition shadow-xs"
          >
            <ShoppingCart className="h-3.5 w-3.5" />
            <span>Kasir POS</span>
          </button>
          <button
            onClick={() => setActiveTab('inventory')}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
          >
            <ClipboardCheck className="h-3.5 w-3.5 text-slate-500" />
            <span>Opname Fisik</span>
          </button>
        </div>
      </div>

      {/* Top Banner Alert if low stock */}
      {lowStockAlerts.length > 0 && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50/70 p-4 text-rose-900">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-rose-100 p-2 text-rose-700">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h4 className="font-semibold text-sm">
                Peringatan Stok Menipis ({lowStockAlerts.length} Bahan Butuh Restock)
              </h4>
              <p className="text-xs text-rose-700">
                Bahan seperti{' '}
                <span className="font-semibold">
                  {lowStockAlerts.map((i) => i.name).join(', ')}
                </span>{' '}
                sudah berada di bawah batas minimum keamanan.
              </p>
            </div>
          </div>
          <button
            onClick={() => setActiveTab('inventory')}
            className="shrink-0 rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 transition"
          >
            Periksa Stok Fisik &rarr;
          </button>
        </div>
      )}

      {/* 4 Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Omzet */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Total Penjualan
            </span>
            <div className="rounded-lg bg-emerald-50 p-2 text-emerald-600">
              <TrendingUp className="h-3.5 w-3.5" />
            </div>
          </div>
          <div className="mt-2.5">
            <h3 className="text-2xl font-bold text-slate-900">
              Rp {totalRevenue.toLocaleString('id-ID')}
            </h3>
            <p className="mt-1 text-xs text-emerald-700 font-medium">
              {totalOrdersCount.toLocaleString('id-ID')} Transaksi Tercatat
            </p>
          </div>
        </div>

        {/* HPP & Margin */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Beban HPP Bahan
            </span>
            <div className="rounded-lg bg-amber-50 p-2 text-amber-700">
              <Receipt className="h-3.5 w-3.5" />
            </div>
          </div>
          <div className="mt-2.5">
            <h3 className="text-2xl font-bold text-slate-900">
              Rp {totalHPP.toLocaleString('id-ID')}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Margin:{' '}
              <span className="font-semibold text-slate-800">
                {grossMarginPct}% (Rp {grossProfit.toLocaleString('id-ID')})
              </span>
            </p>
          </div>
        </div>

        {/* Status Stok */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Kesehatan Bahan
            </span>
            <div className="rounded-lg bg-blue-50 p-2 text-blue-600">
              <Boxes className="h-3.5 w-3.5" />
            </div>
          </div>
          <div className="mt-2.5">
            <h3 className="text-2xl font-bold text-slate-900">
              {ingredients.length - lowStockAlerts.length} / {ingredients.length}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              {lowStockAlerts.length > 0 ? (
                <span className="text-rose-600 font-medium">
                  {lowStockAlerts.length} bahan menipis
                </span>
              ) : (
                <span className="text-emerald-600 font-medium">Semua bahan aman</span>
              )}
            </p>
          </div>
        </div>

        {/* Prediksi ML */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Prediksi Restock AI
            </span>
            <div className="rounded-lg bg-purple-50 p-2 text-purple-600">
              <Sparkles className="h-3.5 w-3.5" />
            </div>
          </div>
          <div className="mt-2.5">
            <h3 className="text-2xl font-bold text-slate-900">
              {criticalItems.length} Bahan Prioritas
            </h3>
            <button
              onClick={() => setActiveTab('forecast')}
              className="mt-1 text-xs font-semibold text-slate-800 hover:text-slate-950 flex items-center gap-1"
            >
              Lihat Analisis &rarr;
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Grid: Stock Snapshot vs AI Smart Assistant */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Real-time Stock Snapshot */}
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-bold text-base text-slate-900">
                Snapshot Pemakaian & Sisa Stok Bahan
              </h3>
              <p className="text-xs text-slate-500">
                Stok otomatis terpotong sesuai resep (BOM) setiap pesanan kasir masuk.
              </p>
            </div>
            <button
              onClick={() => setActiveTab('inventory')}
              className="text-xs font-semibold text-slate-800 hover:underline flex items-center gap-1"
            >
              Kelola Semua &rarr;
            </button>
          </div>

          <div className="space-y-3">
            {ingredients.slice(0, 5).map((ing) => {
              const isLow = ing.stock <= ing.minStock;
              const maxDisplay = ing.minStock * 2.5;
              const pct = Math.min(100, Math.round((ing.stock / maxDisplay) * 100));

              return (
                <div key={ing.id} className="space-y-1 rounded-xl bg-slate-50/70 p-3 border border-slate-100">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800 flex items-center gap-2">
                      {ing.name}
                      {isLow ? (
                        <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                          Menipis
                        </span>
                      ) : (
                        <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                          Aman
                        </span>
                      )}
                    </span>
                    <span className="text-slate-500">
                      <strong className={isLow ? 'text-rose-600 font-bold' : 'text-slate-900 font-bold'}>
                        {ing.stock.toLocaleString('id-ID')}
                      </strong>{' '}
                      / min {ing.minStock.toLocaleString('id-ID')} {ing.unit}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${isLow ? 'bg-rose-500' : 'bg-slate-800'
                        }`}
                      style={{ width: `${Math.max(8, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: AI Smart Assistant & Forecast Card */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 text-white shadow-xs flex flex-col justify-between">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-medium text-slate-300 border border-white/10 flex items-center gap-1.5">
                <Sparkles className="h-3 w-3 text-amber-300" />
                Prediksi Cerdas Restock
              </span>
              <span className="text-[10px] text-slate-400 uppercase font-medium">
                Drop Point UPN
              </span>
            </div>

            <div>
              <h4 className="text-base font-bold text-white">
                Rekomendasi Order ke Palembang
              </h4>
              <p className="text-xs text-slate-400 leading-relaxed mt-1">
                Mengurangi selisih tebakan manual (margin 20–50%) dengan estimasi hari habis berbasis data konsumsi riil.
              </p>
            </div>

            <div className="space-y-2 pt-1">
              {forecasts.slice(0, 3).map((f) => (
                <div
                  key={f.ingredientId}
                  className="rounded-xl bg-white/5 p-2.5 border border-white/10 flex items-center justify-between text-xs"
                >
                  <div>
                    <p className="font-semibold text-white">{f.ingredientName}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Sisa: ~<strong className="text-amber-300">{f.daysUntilDepleted} hari</strong>
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[9px] text-slate-400 uppercase">Saran Order</p>
                    <p className="font-bold text-amber-300 text-xs">
                      +{f.recommendedRestockQty.toLocaleString('id-ID')} {f.unit}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <button
            onClick={() => setActiveTab('forecast')}
            className="mt-5 w-full rounded-xl bg-white text-slate-900 py-2.5 text-xs font-semibold hover:bg-slate-100 transition text-center flex items-center justify-center gap-1.5"
          >
            <span>Jadwal Order Lengkap</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Recent Orders / Transaksi Terakhir */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="font-bold text-base text-slate-900">
              Riwayat Transaksi Kasir & Bukti Potong Resep (BOM)
            </h3>
            <p className="text-xs text-slate-500">
              Sistem secara otomatis memotong stok bahan baku dan mencatat beban HPP untuk setiap menu yang terjual.
            </p>
          </div>
          <button
            onClick={() => setActiveTab('pos')}
            className="rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition"
          >
            + Kasir POS
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-400 font-semibold uppercase tracking-wider">
                <th className="py-2.5 px-3">No. Transaksi</th>
                <th className="py-2.5 px-3">Waktu</th>
                <th className="py-2.5 px-3">Item Pesanan</th>
                <th className="py-2.5 px-3">Metode Bayar</th>
                <th className="py-2.5 px-3">Total Omzet</th>
                <th className="py-2.5 px-3">HPP Bahan</th>
                <th className="py-2.5 px-3 text-center">Status Pemotongan BOM</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.slice(0, 5).map((order) => (
                <tr key={order.id} className="hover:bg-slate-50 transition">
                  <td className="py-3 px-3 font-mono font-medium text-slate-800">
                    {order.id}
                  </td>
                  <td className="py-3 px-3 text-slate-500">{order.timestamp}</td>
                  <td className="py-3 px-3">
                    <span className="font-medium text-slate-800">
                      {order.items
                        .map((i) => `${i.quantity}x ${i.menuItemName}`)
                        .join(', ')}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium uppercase text-[10px] text-slate-700">
                      {order.paymentMethod}
                    </span>
                  </td>
                  <td className="py-3 px-3 font-bold text-slate-900">
                    Rp {order.totalAmount.toLocaleString('id-ID')}
                  </td>
                  <td className="py-3 px-3 text-slate-500">
                    Rp {order.totalHPP.toLocaleString('id-ID')}
                  </td>
                  <td className="py-3 px-3 text-center">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-medium text-emerald-700 border border-emerald-200">
                      <CheckCircle2 className="h-3 w-3" />
                      Auto-Deducted
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
