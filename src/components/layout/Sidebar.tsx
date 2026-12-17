'use client';

import React from 'react';
import { useApp } from '@/context/AppContext';
import { canAccessTab, ROLE_LABELS, type AppTab } from '@/lib/auth/roles';
import {
  LayoutDashboard,
  ShoppingCart,
  Boxes,
  ScrollText,
  TrendingUp,
  MessageSquare,
  ShieldCheck,
} from 'lucide-react';

export default function Sidebar() {
  const { currentUser, activeTab, setActiveTab, lowStockAlerts, ingredients } =
    useApp();

  const allNavItems: Array<{
    id: AppTab;
    label: string;
    desc: string;
    icon: typeof LayoutDashboard;
    badge: string | null;
    badgeColor?: string;
  }> = [
    {
      id: 'dashboard',
      label:
        currentUser?.role === 'kasir'
          ? 'Dashboard Operasional'
          : 'Dashboard Overview',
      desc:
        currentUser?.role === 'kasir'
          ? 'Ringkasan shift, stok & transaksi'
          : 'Ringkasan penjualan, HPP & stok',
      icon: LayoutDashboard,
      badge: null,
    },
    {
      id: 'pos',
      label: 'Kasir POS (Auto-BOM)',
      desc: 'Simulasi order & potong resep',
      icon: ShoppingCart,
      badge: 'Live',
      badgeColor: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    },
    {
      id: 'inventory',
      label: 'Stok & Opname',
      desc: 'Pencatatan fisik & restock',
      icon: Boxes,
      badge: lowStockAlerts.length > 0 ? `${lowStockAlerts.length}` : null,
      badgeColor:
        'bg-rose-50 text-rose-700 border border-rose-200 font-semibold',
    },
    {
      id: 'recipes',
      label: 'Resep Menu & HPP',
      desc: 'Kalkulator takaran & margin',
      icon: ScrollText,
      badge: null,
    },
    {
      id: 'forecast',
      label: 'Prediksi Restock AI',
      desc: 'Rekomendasi order Palembang',
      icon: TrendingUp,
      badge: 'ML',
      badgeColor: 'bg-indigo-50 text-indigo-700 border border-indigo-200',
    },
    {
      id: 'chat',
      label: 'Asisten Chatbot AI',
      desc: 'Tanya stok & evaluasi F&B',
      icon: MessageSquare,
      badge: 'Gemini',
      badgeColor: 'bg-purple-50 text-purple-700 border border-purple-200',
    },
  ];

  const navItems = currentUser
    ? allNavItems.filter((item) => canAccessTab(currentUser.role, item.id))
    : [];

  const healthyIngredientsCount = ingredients.filter(
    (i) => (i.availableStock ?? i.stock) > i.minStock
  ).length;
  const healthPercent =
    ingredients.length > 0
      ? Math.round((healthyIngredientsCount / ingredients.length) * 100)
      : 100;

  return (
    <aside className="w-full md:w-68 shrink-0 border-r border-slate-200 bg-white p-4 flex flex-col justify-between">
      <div className="space-y-1">
        <div className="px-3 py-1.5 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Menu Navigasi
          </span>
          {currentUser && (
            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
              {ROLE_LABELS[currentUser.role]}
            </span>
          )}
        </div>

        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`group flex w-full items-start gap-3 rounded-xl p-2.5 text-left transition-colors ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <div
                  className={`rounded-lg p-1.5 transition-colors ${
                    isActive
                      ? 'bg-white/10 text-white'
                      : 'bg-slate-100 text-slate-500 group-hover:bg-slate-200 group-hover:text-slate-800'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold text-xs truncate">
                      {item.label}
                    </span>
                    {item.badge && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[9px] font-medium shrink-0 ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : item.badgeColor
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </div>
                  <p
                    className={`text-[11px] truncate mt-0.5 ${
                      isActive ? 'text-slate-300' : 'text-slate-400'
                    }`}
                  >
                    {item.desc}
                  </p>
                </div>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Stock Health Footer */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 mt-6 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-700 flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-slate-500" />
            Kesehatan Stok
          </span>
          <span className="font-semibold text-slate-900">{healthPercent}%</span>
        </div>

        <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              healthPercent > 70
                ? 'bg-emerald-500'
                : healthPercent > 40
                ? 'bg-amber-500'
                : 'bg-rose-500'
            }`}
            style={{ width: `${healthPercent}%` }}
          />
        </div>

        <div className="flex items-center justify-between text-[10px] text-slate-400">
          <span>{healthyIngredientsCount} Bahan Aman</span>
          <span>{lowStockAlerts.length} Perlu Restock</span>
        </div>
      </div>
    </aside>
  );
}
