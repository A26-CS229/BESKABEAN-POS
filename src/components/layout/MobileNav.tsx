'use client';

import React from 'react';
import { useApp } from '@/context/AppContext';
import { canAccessTab, type AppTab } from '@/lib/auth/roles';
import {
  LayoutDashboard,
  ShoppingBag,
  Boxes,
  ScrollText,
  TrendingUp,
} from 'lucide-react';

export default function MobileNav() {
  const { currentUser, activeTab, setActiveTab, cart, lowStockAlerts } = useApp();
  if (!currentUser) return null;

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const allItems: Array<{
    id: AppTab;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number | null;
    badgeClass?: string;
  }> = [
    {
      id: 'dashboard',
      label: currentUser.role === 'kasir' ? 'Overview' : 'Beranda',
      icon: LayoutDashboard,
    },
    {
      id: 'pos',
      label: 'Kasir',
      icon: ShoppingBag,
      badge: cartCount > 0 ? cartCount : null,
      badgeClass: 'bg-brand text-brand-text',
    },
    {
      id: 'inventory',
      label: 'Stok',
      icon: Boxes,
      badge: lowStockAlerts.length > 0 ? lowStockAlerts.length : null,
      badgeClass: 'bg-status-warning-text text-white',
    },
    { id: 'recipes', label: 'Resep', icon: ScrollText },
    { id: 'forecast', label: 'Prediksi', icon: TrendingUp },
  ];

  const items = allItems.filter((item) => canAccessTab(currentUser.role, item.id));
  if (items.length === 0) return null;

  return (
    <nav
      aria-label="Navigasi bawah mobile"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-line bg-surface px-1.5 pt-1.5 pb-safe shadow-[0_-2px_10px_rgba(107,66,47,0.06)]"
    >
      <div
        className="grid gap-1"
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
      >
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex min-w-0 flex-col items-center justify-center min-h-[44px] py-1 px-0.5 rounded-xl transition-colors ${
                isActive ? 'bg-coffee text-white' : 'text-ink-muted hover:text-coffee'
              }`}
            >
              <div className="relative">
                <Icon className="h-4 w-4" strokeWidth={isActive ? 2.2 : 1.75} aria-hidden="true" />
                {item.badge && (
                  <span
                    className={`absolute -top-1.5 -right-2.5 min-w-4 h-4 px-1 rounded-full font-mono text-[9px] font-bold flex items-center justify-center ${
                      isActive ? 'bg-brand text-white' : item.badgeClass
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </div>
              <span
                className={`text-[11px] mt-0.5 max-w-full truncate leading-tight ${
                  isActive ? 'font-semibold' : 'font-medium'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
