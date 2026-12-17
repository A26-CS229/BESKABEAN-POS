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
      label: 'Kasir POS',
      desc: 'Catat order & potong stok',
      icon: ShoppingCart,
      badge: null,
    },
    {
      id: 'inventory',
      label: 'Stok & Opname',
      desc: 'Cek fisik & restock',
      icon: Boxes,
      badge: lowStockAlerts.length > 0 ? `${lowStockAlerts.length}` : null,
      badgeColor:
        'bg-rose-50 text-rose-800 border border-rose-200 font-semibold',
    },
    {
      id: 'recipes',
      label: 'Resep Menu & HPP',
      desc: 'Takaran bahan & margin',
      icon: ScrollText,
      badge: null,
    },
    {
      id: 'forecast',
      label: 'Prediksi Restock',
      desc: 'Rekomendasi belanja bahan',
      icon: TrendingUp,
      badge: null,
    },
    {
      id: 'chat',
      label: 'Asisten AI',
      desc: 'Tanya stok & HPP',
      icon: MessageSquare,
      badge: null,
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
    <aside className="w-full md:w-72 shrink-0 border-r border-slate-200 bg-white p-4 flex flex-col justify-between">
      <div className="space-y-2">
        <div className="px-3 py-1.5 flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Menu Navigasi
          </span>
          {currentUser && (
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
              {ROLE_LABELS[currentUser.role]}
            </span>
          )}
        </div>

        <nav aria-label="Navigasi Utama" className="space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => setActiveTab(item.id)}
                className={`group flex w-full min-h-[52px] items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <div
                  className={`rounded-lg p-2 transition-colors shrink-0 ${
                    isActive
                      ? 'bg-white/15 text-white'
                      : 'bg-slate-100 text-slate-600 group-hover:bg-slate-200 group-hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm truncate">
                      {item.label}
                    </span>
                    {item.badge && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold shrink-0 tabular-nums ${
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
                    className={`text-xs truncate mt-0.5 ${
                      isActive ? 'text-slate-200' : 'text-slate-600'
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
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 mt-6 space-y-2.5">
        <div className="flex items-center justify-between text-sm">
          <span className="font-semibold text-slate-800 flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-slate-600" aria-hidden="true" />
            Kesehatan Stok
          </span>
          <span className="font-bold text-slate-900 tabular-nums">{healthPercent}%</span>
        </div>

        <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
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

        <div className="flex items-center justify-between text-xs font-medium text-slate-700 tabular-nums">
          <span>{healthyIngredientsCount} Bahan Aman</span>
          <span>{lowStockAlerts.length} Perlu Restock</span>
        </div>
      </div>
    </aside>
  );
}
