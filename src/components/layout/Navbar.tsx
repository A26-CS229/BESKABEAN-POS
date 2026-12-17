'use client';

import React, { useState, useEffect } from 'react';
import { useApp } from '@/context/AppContext';
import {
  canManageInventory,
  canResetDemoData,
  canUseChatbot,
  ROLE_LABELS,
} from '@/lib/auth/roles';
import {
  Coffee,
  AlertTriangle,
  RotateCcw,
  Sparkles,
  Clock,
  ChevronDown,
  LogOut,
  UserCircle2,
} from 'lucide-react';

export default function Navbar() {
  const {
    currentUser,
    logout,
    lowStockAlerts,
    resetToDefaultData,
    setActiveTab,
  } = useApp();
  const [time, setTime] = useState<string>('');
  const [showAlertMenu, setShowAlertMenu] = useState(false);

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setTime(
        now.toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }) + ' WIB'
      );
    };
    updateTime();
    const timer = setInterval(updateTime, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!showAlertMenu) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowAlertMenu(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showAlertMenu]);

  const canOpenInventory = currentUser
    ? canManageInventory(currentUser.role)
    : false;
  const canOpenChat = currentUser ? canUseChatbot(currentUser.role) : false;
  const canReset = currentUser ? canResetDemoData(currentUser.role) : false;

  const roleBadgeClass =
    currentUser?.role === 'developer'
      ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
      : currentUser?.role === 'owner'
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : 'bg-emerald-50 text-emerald-700 border-emerald-200';

  return (
    <header className="sticky top-0 z-40 flex min-h-[68px] w-full items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6 py-2">
      {/* Brand & Outlet Info */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-amber-400 shadow-xs">
          <Coffee className="h-5 w-5" aria-hidden="true" />
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-900 tracking-tight text-lg leading-tight">
              BeskaBean
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 truncate">
            Outlet UPN Veteran Jakarta
          </p>
        </div>
      </div>

      {/* Center: Readable Clock */}
      <div className="hidden xl:flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-sm text-slate-700 font-mono tabular-nums">
        <Clock className="h-4 w-4 text-slate-500" aria-hidden="true" />
        <span>{time || 'Memuat jam...'}</span>
      </div>

      {/* Right Actions, Alerts & User Account */}
      <div className="flex items-center gap-2">
        {/* Low Stock Alert Dropdown */}
        {lowStockAlerts.length > 0 && (
          <div className="relative">
            <button
              type="button"
              aria-expanded={showAlertMenu}
              aria-haspopup="true"
              onClick={() => setShowAlertMenu(!showAlertMenu)}
              className="flex min-h-[40px] items-center gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2 text-sm font-semibold text-rose-800 hover:bg-rose-100 transition"
            >
              <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">
                {lowStockAlerts.length} Bahan Menipis
              </span>
              <span className="sm:hidden">{lowStockAlerts.length}</span>
              <ChevronDown className="h-4 w-4 opacity-70" aria-hidden="true" />
            </button>

            {showAlertMenu && (
              <div className="absolute right-0 mt-2 w-80 rounded-2xl bg-white border border-slate-200 p-4 shadow-lg z-50">
                <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                  <span className="text-sm font-bold text-slate-900">
                    Bahan Perlu Diperhatikan
                  </span>
                  {canOpenInventory && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowAlertMenu(false);
                        setActiveTab('inventory');
                      }}
                      className="text-xs text-slate-900 font-semibold hover:underline"
                    >
                      Buka Stok
                    </button>
                  )}
                </div>
                <div className="mt-2.5 space-y-2 max-h-60 overflow-y-auto">
                  {lowStockAlerts.map((ing) => (
                    <div
                      key={ing.id}
                      className="rounded-xl bg-slate-50 p-2.5 text-sm border border-slate-100 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">
                          {ing.name}
                        </p>
                        <p className="text-xs text-slate-600 tabular-nums">
                          Sisa: {(ing.availableStock ?? ing.stock).toLocaleString('id-ID')} {ing.unit} (Min: {ing.minStock})
                        </p>
                      </div>
                      <span className="shrink-0 rounded-md bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-800">
                        Menipis
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* AI Assistant Quick Pill (Owner & Developer only) */}
        {canOpenChat && (
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 transition shadow-2xs"
          >
            <Sparkles className="h-4 w-4 text-amber-300" aria-hidden="true" />
            <span className="hidden sm:inline">Tanya AI</span>
          </button>
        )}

        {/* Reset Demo Data Button (Developer only) */}
        {canReset && (
          <button
            type="button"
            onClick={async () => {
              if (
                confirm(
                  'Kembalikan seluruh data simulasi ke setelan awal default BeskaBean?'
                )
              ) {
                try {
                  await resetToDefaultData();
                } catch (err) {
                  alert(
                    err instanceof Error
                      ? err.message
                      : 'Gagal mereset data demo.'
                  );
                }
              }
            }}
            title="Reset Data Simulasi (Developer)"
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition"
          >
            <RotateCcw className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <span className="hidden md:inline">Reset Demo</span>
          </button>
        )}

        {/* Current User Pill + Logout */}
        {currentUser && (
          <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
            <div className="hidden md:flex items-center gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3 py-1.5">
              <UserCircle2 className="h-4 w-4 text-slate-600" aria-hidden="true" />
              <span className="text-sm font-semibold text-slate-900 max-w-[120px] truncate">
                {currentUser.username}
              </span>
              <span
                className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${roleBadgeClass}`}
              >
                {ROLE_LABELS[currentUser.role]}
              </span>
            </div>

            <button
              type="button"
              onClick={() => void logout()}
              aria-label="Keluar dari akun"
              title="Keluar dari akun"
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-rose-50 hover:text-rose-800 hover:border-rose-200 transition"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
