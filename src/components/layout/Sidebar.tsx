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
    label: string;
    icon: typeof LayoutDashboard;
    badge?: string | null;
  }> = [
    {
      id: 'dashboard',
      label: currentUser?.role === 'kasir' ? 'Overview' : 'Dashboard',
      icon: LayoutDashboard,
    },
    {
      id: 'pos',
      label: 'Kasir POS',
      icon: ShoppingCart,
    },
    {
      id: 'inventory',
      label: 'Stok & Opname',
      icon: Boxes,
      badge: lowStockAlerts.length > 0 ? `${lowStockAlerts.length}` : null,
    },
    {
      id: 'recipes',
      label: 'Resep & HPP',
      icon: ScrollText,
    },
    {
      id: 'forecast',
      label: 'Prediksi Restock',
      icon: TrendingUp,
    },
    {
      id: 'chat',
      label: 'Asisten AI',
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
      {/* Desktop Slim Minimal Sidebar */}
      <aside
        aria-label="Navigasi samping"
        className="group/rail hidden md:flex w-17 hover:w-56 focus-within:w-56 shrink-0 border-r border-line/70 bg-surface flex-col justify-between sticky top-15 h-[calc(100vh-3.75rem)] overflow-hidden transition-[width] duration-200 motion-reduce:transition-none z-30"
      >
        <nav aria-label="Navigasi utama" className="p-2.5 space-y-1">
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
                className={`relative flex w-full items-center gap-3 px-3 min-h-[44px] rounded-xl text-left transition-all duration-150 ${
                  isActive
                    ? 'bg-brand text-brand-text font-semibold shadow-2xs'
                    : 'text-ink-muted hover:bg-surface-muted hover:text-ink font-medium'
                }`}
              >
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 ${
                    isActive ? 'text-highlight' : ''
                  }`}
                />
                <span className="text-[13px] whitespace-nowrap opacity-0 group-hover/rail:opacity-100 group-focus-within/rail:opacity-100 transition-opacity duration-150">
                  {item.label}
                </span>
                {item.badge && (
                  <span
                    className={`ml-auto rounded-full px-2 py-0.5 font-mono text-[10px] font-bold opacity-0 group-hover/rail:opacity-100 group-focus-within/rail:opacity-100 transition-opacity ${
                      isActive
                        ? 'bg-surface/20 text-brand-text'
                        : 'bg-status-warning-bg text-status-warning-text'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-line px-4 py-3 text-[11px] text-ink-muted whitespace-nowrap opacity-0 group-hover/rail:opacity-100 group-focus-within/rail:opacity-100 transition-opacity duration-150">
          <div className="flex items-center justify-between font-mono tabular-nums">
            <span>Stok aman</span>
            <span className="font-semibold text-olive">
              {healthyCount}/{ingredients.length}
            </span>
          </div>
          {currentUser && (
            <p className="mt-1 text-[10px] uppercase tracking-wider text-ink-muted">
              Peran: {ROLE_LABELS[currentUser.role]}
            </p>
          )}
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
              <div className="flex items-center justify-between px-4 py-3.5 border-b border-line">
                <div>
                  <p className="font-display text-lg font-semibold text-ink">BeskaBean</p>
                  <p className="text-[11px] text-ink-muted">Outlet UPN Veteran Jakarta</p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="rounded-md p-2 min-h-[44px] min-w-[44px] flex items-center justify-center text-ink-muted hover:bg-surface-hover hover:text-ink"
                  aria-label="Tutup menu"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <nav aria-label="Navigasi drawer" className="py-2">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelect(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`relative flex w-full items-center gap-3 px-4 min-h-[46px] text-left transition-colors ${
                        isActive
                          ? 'bg-surface-muted/80 text-ink font-semibold'
                          : 'text-ink-secondary hover:bg-surface-hover/50'
                      }`}
                    >
                      {isActive && (
                        <span
                          className="absolute left-0 top-1.5 bottom-1.5 w-[3px] bg-accent"
                          aria-hidden="true"
                        />
                      )}
                      <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-accent' : 'text-ink-muted'}`} />
                      <span className="text-sm">{item.label}</span>
                      {item.badge && (
                        <span className="ml-auto rounded-sm bg-status-danger-bg border border-status-danger-border px-1.5 py-0.5 font-mono text-[10px] font-bold text-status-danger-text">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="border-t border-line px-4 py-3 text-xs text-ink-muted flex items-center justify-between">
              <span>Stok aman</span>
              <span className="font-mono font-semibold text-olive tabular-nums">
                {healthyCount}/{ingredients.length}
              </span>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
