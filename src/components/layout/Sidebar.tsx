'use client';

import React, { useEffect } from 'react';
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
  X,
  Coffee,
} from 'lucide-react';

export default function Sidebar() {
  const {
    currentUser,
    activeTab,
    setActiveTab,
    lowStockAlerts,
    ingredients,
    isMobileMenuOpen,
    setIsMobileMenuOpen,
  } = useApp();

  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMobileMenuOpen, setIsMobileMenuOpen]);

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
      badgeColor: 'bg-status-success-bg text-status-success-text border border-status-success-border',
    },
    {
      id: 'inventory',
      label: 'Stok & Opname',
      desc: 'Pencatatan fisik & restock',
      icon: Boxes,
      badge: lowStockAlerts.length > 0 ? `${lowStockAlerts.length}` : null,
      badgeColor: 'bg-status-danger-bg text-status-danger-text border border-status-danger-border font-semibold',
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
      badgeColor: 'bg-accent-soft text-accent border border-accent-border',
    },
    {
      id: 'chat',
      label: 'Asisten Chatbot AI',
      desc: 'Tanya stok & evaluasi F&B',
      icon: MessageSquare,
      badge: 'AI',
      badgeColor: 'bg-surface-muted text-ink-secondary border border-line',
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

  const handleSelect = (id: AppTab) => {
    setActiveTab(id);
    setIsMobileMenuOpen(false);
  };

  const navContent = (
    <div className="flex flex-col justify-between h-full">
      <div className="space-y-1.5">
        <div className="px-3 py-1.5 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Menu Navigasi
          </span>
          {currentUser && (
            <span className="rounded-md bg-accent-soft border border-accent-border px-1.5 py-0.5 text-[10px] font-semibold text-accent">
              {ROLE_LABELS[currentUser.role]}
            </span>
          )}
        </div>

        <nav aria-label="Navigasi utama" className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`group flex w-full items-start gap-3 rounded-xl p-2.5 min-h-[44px] text-left transition-colors ${
                  isActive
                    ? 'bg-brand text-brand-text'
                    : 'text-ink-secondary hover:bg-surface-hover hover:text-ink'
                }`}
              >
                <div
                  className={`rounded-lg p-1.5 transition-colors ${
                    isActive
                      ? 'bg-surface/15 text-highlight'
                      : 'bg-surface-muted text-ink-muted group-hover:text-ink'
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
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium shrink-0 ${
                          isActive ? 'bg-surface/20 text-brand-text' : item.badgeColor
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </div>
                  <p
                    className={`text-[11px] truncate mt-0.5 ${
                      isActive ? 'text-brand-text/80' : 'text-ink-muted'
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
      <div className="rounded-xl border border-line bg-surface-muted p-3.5 mt-6 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-ink-secondary flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-accent" />
            Kesehatan Stok
          </span>
          <span className="font-semibold text-ink">{healthPercent}%</span>
        </div>

        <div className="h-1.5 w-full rounded-full bg-line overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              healthPercent > 70
                ? 'bg-status-success-text'
                : healthPercent > 40
                ? 'bg-status-warning-text'
                : 'bg-status-danger-text'
            }`}
            style={{ width: `${healthPercent}%` }}
          />
        </div>

        <div className="flex items-center justify-between text-[11px] text-ink-muted">
          <span>{healthyIngredientsCount} Bahan Aman</span>
          <span>{lowStockAlerts.length} Perlu Restock</span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden md:flex md:w-68 shrink-0 border-r border-line bg-surface p-4 flex-col sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto">
        {navContent}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {isMobileMenuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menu navigasi mobile"
          className="fixed inset-0 z-50 md:hidden flex"
        >
          <div
            className="fixed inset-0 bg-black/45"
            onClick={() => setIsMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-surface h-full p-4 shadow-2xl flex flex-col overflow-y-auto">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-line">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-highlight">
                  <Coffee className="h-4 w-4" />
                </div>
                <div>
                  <p className="font-bold text-sm text-ink">BeskaBean POS</p>
                  <p className="text-[11px] text-ink-muted">Outlet UPN Veteran Jakarta</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileMenuOpen(false)}
                className="rounded-xl p-2 min-h-[44px] min-w-[44px] flex items-center justify-center text-ink-muted hover:bg-surface-hover hover:text-ink"
                aria-label="Tutup menu"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1">{navContent}</div>
          </aside>
        </div>
      )}
    </>
  );
}
