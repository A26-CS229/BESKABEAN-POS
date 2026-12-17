'use client';

import React, { useEffect } from 'react';
import { useApp } from '@/context/AppContext';
import { canAccessTab, ROLE_LABELS, type AppTab } from '@/lib/auth/roles';
import {
  LayoutDashboard,
  ShoppingBag,
  Boxes,
  ScrollText,
  TrendingUp,
  MessageSquare,
  X,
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
    shortLabel: string;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number | null;
  }> = [
    {
      id: 'dashboard',
      shortLabel: 'Beranda',
      label: currentUser?.role === 'kasir' ? 'Dashboard Operasional' : 'Dashboard',
      icon: LayoutDashboard,
    },
    {
      id: 'pos',
      shortLabel: 'Kasir',
      label: 'Kasir POS',
      icon: ShoppingBag,
    },
    {
      id: 'inventory',
      shortLabel: 'Stok',
      label: 'Stok & Opname',
      icon: Boxes,
      badge: lowStockAlerts.length > 0 ? lowStockAlerts.length : null,
    },
    {
      id: 'recipes',
      shortLabel: 'Resep',
      label: 'Resep & HPP',
      icon: ScrollText,
    },
    {
      id: 'forecast',
      shortLabel: 'Prediksi',
      label: 'Prediksi Restock',
      icon: TrendingUp,
    },
    {
      id: 'chat',
      shortLabel: 'Asisten',
      label: 'Asisten Operasional',
      icon: MessageSquare,
    },
  ];

  const navItems = currentUser
    ? allNavItems.filter((item) => canAccessTab(currentUser.role, item.id))
    : [];

  const healthyCount = ingredients.filter(
    (i) => (i.availableStock ?? i.stock) > i.minStock
  ).length;

  const handleSelect = (id: AppTab) => {
    setActiveTab(id);
    setIsMobileMenuOpen(false);
  };

  return (
    <>
      {/* Desktop Fixed Compact POS Rail (always legible, zero hover layout shift) */}
      <aside
        aria-label="Navigasi utama"
        className="hidden md:flex w-[76px] shrink-0 border-r border-line bg-surface flex-col justify-between sticky top-12 h-[calc(100vh-3rem)] py-2.5 px-1.5 z-30"
      >
        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                aria-current={isActive ? 'page' : undefined}
                title={item.label}
                className={`relative flex w-full flex-col items-center justify-center gap-1 rounded-lg py-2.5 px-1 transition-colors ${
                  isActive
                    ? 'bg-accent-soft text-accent font-semibold'
                    : 'text-ink-muted hover:bg-surface-muted hover:text-ink font-medium'
                }`}
              >
                {isActive && (
                  <span
                    className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-accent"
                    aria-hidden="true"
                  />
                )}
                <div className="relative">
                  <Icon className="h-[19px] w-[19px]" strokeWidth={isActive ? 2.1 : 1.75} />
                  {item.badge && (
                    <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-status-warning-text px-1 font-mono text-[9px] font-bold text-white tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </div>
                <span className="text-[11px] leading-none">{item.shortLabel}</span>
              </button>
            );
          })}
        </nav>

        <div
          className="border-t border-line pt-2.5 text-center"
          title={`${healthyCount} dari ${ingredients.length} bahan dalam kondisi aman`}
        >
          <p className="font-mono text-[11px] font-semibold text-accent tabular-nums">
            {healthyCount}/{ingredients.length}
          </p>
          <p className="text-[10px] text-ink-muted mt-0.5">Aman</p>
        </div>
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
            className="fixed inset-0 bg-ink/45"
            onClick={() => setIsMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-68 max-w-[82vw] bg-surface h-full flex flex-col justify-between border-r border-line">
            <div>
              <div className="flex items-center justify-between px-4 py-3 border-b border-line">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-md bg-brand font-display text-xs font-bold text-brand-text">
                    B
                  </span>
                  <div>
                    <p className="font-display text-sm font-semibold text-ink">BeskaBean</p>
                    <p className="text-[11px] text-ink-muted">UPN Veteran Jakarta</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="rounded-lg p-2 min-h-[44px] min-w-[44px] flex items-center justify-center text-ink-muted hover:bg-surface-muted hover:text-ink"
                  aria-label="Tutup menu"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <nav aria-label="Navigasi drawer" className="p-2 space-y-0.5">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelect(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`flex w-full items-center gap-3 px-3 min-h-[44px] rounded-lg text-left transition-colors ${
                        isActive
                          ? 'bg-accent-soft text-accent font-semibold'
                          : 'text-ink-secondary hover:bg-surface-muted'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="text-sm">{item.label}</span>
                      {item.badge && (
                        <span className="ml-auto rounded-full bg-status-warning-bg px-2 py-0.5 font-mono text-[11px] font-semibold text-status-warning-text">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="border-t border-line px-4 py-3 text-xs text-ink-muted flex items-center justify-between">
              <span>{currentUser ? ROLE_LABELS[currentUser.role] : 'Outlet'}</span>
              <span className="font-mono font-semibold text-accent tabular-nums">
                Stok aman {healthyCount}/{ingredients.length}
              </span>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
