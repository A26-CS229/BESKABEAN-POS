'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { canAccessTab, ROLE_LABELS, type AppTab } from '@/lib/auth/roles';
import {
  LayoutDashboard,
  ShoppingBag,
  Boxes,
  ScrollText,
  TrendingUp,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  X,
} from 'lucide-react';

export default function Sidebar() {
  const {
    currentUser,
    isAuthLoading,
    activeTab,
    setActiveTab,
    lowStockAlerts,
    ingredients,
    isMobileMenuOpen,
    setIsMobileMenuOpen,
  } = useApp();

  const [isCollapsed, setIsCollapsed] = useState(false);
  const closeDrawerBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isMobileMenuOpen || !currentUser) return;
    const prevOverflow = document.body.style.overflow;
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = 'hidden';
    closeDrawerBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMobileMenuOpen(false);
    };
    const mq = window.matchMedia('(min-width: 768px)');
    const onMediaChange = (e: MediaQueryListEvent) => {
      if (e.matches) setIsMobileMenuOpen(false);
    };

    window.addEventListener('keydown', onKeyDown);
    mq.addEventListener('change', onMediaChange);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      mq.removeEventListener('change', onMediaChange);
      prevFocus?.focus();
    };
  }, [isMobileMenuOpen, currentUser, setIsMobileMenuOpen]);

  if (isAuthLoading) {
    return (
      <aside
        aria-hidden="true"
        className="hidden md:flex shrink-0 w-60 border-r border-line bg-surface sticky top-14 h-[calc(100dvh-3.5rem)] z-30"
      />
    );
  }

  if (!currentUser) return null;

  const allNavItems: Array<{
    id: AppTab;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number | null;
  }> = [
    {
      id: 'dashboard',
      label: currentUser?.role === 'kasir' ? 'Dashboard Operasional' : 'Dashboard',
      icon: LayoutDashboard,
    },
    {
      id: 'pos',
      label: 'Kasir POS',
      icon: ShoppingBag,
    },
    {
      id: 'inventory',
      label: 'Stok & Opname',
      icon: Boxes,
      badge: lowStockAlerts.length > 0 ? lowStockAlerts.length : null,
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
      label: 'Asisten Operasional',
      icon: MessageSquare,
    },
  ];

  const navItems = currentUser
    ? allNavItems.filter((item) => canAccessTab(currentUser.role, item.id))
    : [];

  const canOpenInventory = currentUser ? canAccessTab(currentUser.role, 'inventory') : false;

  const healthyCount = ingredients.filter(
    (i) => (i.availableStock ?? i.stock) > i.minStock
  ).length;
  const totalIngredients = ingredients.length;
  const healthPercent =
    totalIngredients > 0 ? Math.round((healthyCount / totalIngredients) * 100) : 100;
  const healthBarClass =
    healthPercent > 70
      ? 'bg-accent'
      : healthPercent > 40
      ? 'bg-status-warning-text'
      : 'bg-status-danger-text';

  const handleSelect = (id: AppTab) => {
    setActiveTab(id);
    setIsMobileMenuOpen(false);
  };

  const stockHealthContent = (
    <>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
          <ShieldCheck className="h-4 w-4 text-accent shrink-0" aria-hidden="true" />
          <span>Kesehatan Stok</span>
        </span>
        <span className="font-mono font-bold text-ink tabular-nums">{healthPercent}%</span>
      </div>

      <div
        className="h-1.5 w-full rounded-full bg-surface-muted overflow-hidden"
        aria-hidden="true"
      >
        <div
          className={`h-full rounded-full transition-all duration-300 motion-reduce:transition-none ${healthBarClass}`}
          style={{ width: `${healthPercent}%` }}
        />
      </div>

      <div className="flex items-center justify-between gap-2 text-xs text-ink-secondary tabular-nums">
        <span>{healthyCount} aman</span>
        <span
          className={
            lowStockAlerts.length > 0 ? 'font-semibold text-status-warning-text' : 'text-ink-muted'
          }
        >
          {lowStockAlerts.length > 0 ? `${lowStockAlerts.length} menipis` : 'Semua aman'}
        </span>
      </div>
    </>
  );

  return (
    <>
      {/* Desktop Collapsible Sidebar (Expanded 240px by default for clear scanning, collapsible to 72px) */}
      <aside
        aria-label="Navigasi utama"
        className={`hidden md:flex shrink-0 border-r border-line bg-surface flex-col justify-between sticky top-14 h-[calc(100dvh-3.5rem)] overflow-y-auto z-30 transition-[width] duration-200 motion-reduce:transition-none ${
          isCollapsed ? 'w-[72px] px-2 py-3.5' : 'w-60 px-3 py-4'
        }`}
      >
        <div className="space-y-3">
          <div
            className={`flex items-center ${
              isCollapsed ? 'justify-center' : 'justify-between px-2'
            }`}
          >
            {!isCollapsed && (
              <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Navigasi
              </span>
            )}
            <button
              type="button"
              onClick={() => setIsCollapsed((prev) => !prev)}
              aria-label={isCollapsed ? 'Perluas sidebar navigasi' : 'Perkecil sidebar navigasi'}
              aria-expanded={!isCollapsed}
              title={isCollapsed ? 'Perluas sidebar' : 'Perkecil sidebar'}
              className="flex h-11 w-11 lg:h-9 lg:w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors"
            >
              {isCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>

          <nav aria-label="Menu operasional" className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;

              if (isCollapsed) {
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    aria-label={item.badge ? `${item.label} (${item.badge} menipis)` : item.label}
                    title={item.label}
                    className={`relative flex w-full min-h-[44px] items-center justify-center rounded-xl transition-colors ${
                      isActive
                        ? 'bg-coffee text-white shadow-xs'
                        : 'text-ink-secondary hover:bg-canvas hover:text-coffee'
                    }`}
                  >
                    <Icon
                      className="h-[19px] w-[19px]"
                      strokeWidth={isActive ? 2.1 : 1.8}
                      aria-hidden="true"
                    />
                    {item.badge && (
                      <span className="absolute top-1 right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-status-warning-text px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              }

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex w-full min-h-[44px] items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors ${
                    isActive
                      ? 'bg-coffee text-white font-semibold shadow-xs'
                      : 'text-ink-secondary hover:bg-surface-muted hover:text-ink font-medium'
                  }`}
                >
                  <Icon
                    className="h-[18px] w-[18px] shrink-0"
                    strokeWidth={isActive ? 2.1 : 1.8}
                    aria-hidden="true"
                  />
                  <span className="flex-1 truncate">{item.label}</span>
                  {item.badge && (
                    <span
                      className={`inline-flex min-w-6 items-center justify-center rounded-md px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums shrink-0 ${
                        isActive
                          ? 'bg-white/20 text-brand-text'
                          : 'bg-status-warning-bg text-status-warning-text border border-status-warning-border'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Footer: Stock Health */}
        <div className="pt-4 mt-4 border-t border-line">
          {isCollapsed ? (
            canOpenInventory ? (
              <button
                type="button"
                onClick={() => handleSelect('inventory')}
                aria-label={`Kesehatan stok ${healthPercent} persen (${healthyCount} dari ${totalIngredients} aman). Buka Stok & Opname`}
                title={`Kesehatan Stok: ${healthyCount}/${totalIngredients} aman (${healthPercent}%)`}
                className="flex w-full min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-lg bg-canvas border border-line hover:border-line-strong transition-colors"
              >
                <span className="font-mono text-xs font-bold text-ink tabular-nums">
                  {healthyCount}/{totalIngredients}
                </span>
                <span className="text-[11px] font-medium text-ink-muted leading-none">Stok</span>
              </button>
            ) : (
              <div
                className="flex w-full min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-lg bg-canvas border border-line"
                title={`Kesehatan Stok: ${healthyCount}/${totalIngredients} aman (${healthPercent}%)`}
              >
                <span className="font-mono text-xs font-bold text-ink tabular-nums">
                  {healthyCount}/{totalIngredients}
                </span>
                <span className="text-[11px] font-medium text-ink-muted leading-none">Stok</span>
              </div>
            )
          ) : canOpenInventory ? (
            <button
              type="button"
              onClick={() => handleSelect('inventory')}
              className="w-full rounded-lg border border-line bg-canvas p-3 text-left space-y-2 hover:border-line-strong transition-colors"
            >
              {stockHealthContent}
            </button>
          ) : (
            <div className="w-full rounded-lg border border-line bg-canvas p-3 space-y-2">
              {stockHealthContent}
            </div>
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
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-surface h-full flex flex-col justify-between border-r border-line overflow-y-auto">
            <div>
              <div className="flex items-center justify-between px-4 py-3 border-b border-line">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="flex h-8 w-8 items-center justify-center rounded-md bg-brand font-display text-sm font-bold text-brand-text shrink-0">
                    B
                  </span>
                  <div className="min-w-0">
                    <p className="font-display text-sm font-semibold text-ink truncate">
                      BeskaBean
                    </p>
                    <p className="text-xs text-ink-muted truncate">UPN Veteran Jakarta</p>
                  </div>
                </div>
                <button
                  ref={closeDrawerBtnRef}
                  type="button"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors"
                  aria-label="Tutup menu navigasi"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="px-4 pt-3 pb-1 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Navigasi
                </span>
                {currentUser && (
                  <span className="rounded-md bg-surface-muted border border-line px-2 py-0.5 text-xs font-semibold text-ink-secondary shrink-0">
                    {ROLE_LABELS[currentUser.role]}
                  </span>
                )}
              </div>

              <nav aria-label="Navigasi drawer" className="p-2.5 space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelect(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`flex w-full items-center gap-3 px-3 min-h-[44px] rounded-lg text-left text-sm transition-colors ${
                        isActive
                          ? 'bg-brand text-brand-text font-semibold'
                          : 'text-ink-secondary hover:bg-surface-muted hover:text-ink font-medium'
                      }`}
                    >
                      <Icon
                        className="h-[18px] w-[18px] shrink-0"
                        strokeWidth={isActive ? 2.1 : 1.8}
                        aria-hidden="true"
                      />
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.badge && (
                        <span
                          className={`inline-flex min-w-6 items-center justify-center rounded-md px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums shrink-0 ${
                            isActive
                              ? 'bg-surface text-brand'
                              : 'bg-status-warning-bg text-status-warning-text border border-status-warning-border'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="border-t border-line p-3.5">
              {canOpenInventory ? (
                <button
                  type="button"
                  onClick={() => handleSelect('inventory')}
                  className="w-full rounded-lg border border-line bg-canvas p-3 text-left space-y-2 hover:border-line-strong transition-colors"
                >
                  {stockHealthContent}
                </button>
              ) : (
                <div className="w-full rounded-lg border border-line bg-canvas p-3 space-y-2">
                  {stockHealthContent}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
