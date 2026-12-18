'use client';

import React, { useState, useEffect } from 'react';
import { useApp } from '@/context/AppContext';
import {
  canManageInventory,
  canResetDemoData,
  ROLE_DEFAULT_TAB,
  ROLE_LABELS,
} from '@/lib/auth/roles';
import ConfirmModal from '@/components/ui/ConfirmModal';
import {
  RotateCcw,
  ChevronDown,
  LogOut,
  Menu,
  X,
  Bell,
  Coffee,
} from 'lucide-react';

export default function Navbar() {
  const {
    currentUser,
    logout,
    lowStockAlerts,
    resetToDefaultData,
    setActiveTab,
    isMobileMenuOpen,
    setIsMobileMenuOpen,
    pushToast,
    updateToast,
  } = useApp();
  const [showAlertMenu, setShowAlertMenu] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  useEffect(() => {
    if (!showAlertMenu) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowAlertMenu(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showAlertMenu]);

  const canOpenInventory = currentUser ? canManageInventory(currentUser.role) : false;
  const canReset = currentUser ? canResetDemoData(currentUser.role) : false;

  const handleConfirmReset = async () => {
    setShowResetConfirm(false);
    const toastId = pushToast({
      status: 'processing',
      title: 'Mereset Data Simulasi...',
      message: 'Mengembalikan data stok, menu, dan transaksi awal.',
    });
    try {
      await resetToDefaultData();
      updateToast(toastId, {
        status: 'success',
        title: 'Data Simulasi Direset',
        message: 'Seluruh data kembali ke setelan awal BeskaBean.',
      });
    } catch (err) {
      updateToast(toastId, {
        status: 'error',
        title: 'Gagal Reset Data',
        message: err instanceof Error ? err.message : 'Gagal mereset data demo.',
      });
    }
  };

  return (
    <>
      <header className="sticky top-0 z-50 flex h-14 w-full items-center justify-between border-b border-line bg-surface px-4 sm:px-5 shadow-[0_1px_4px_rgba(107,66,47,0.04)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="md:hidden flex h-11 w-11 -ml-1.5 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-muted transition-colors"
            aria-label={isMobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
            aria-expanded={isMobileMenuOpen}
          >
            {isMobileMenuOpen ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              if (currentUser) setActiveTab(ROLE_DEFAULT_TAB[currentUser.role]);
            }}
            className="flex items-center gap-2.5 text-left min-w-0"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-coffee text-white shadow-xs shrink-0">
              <Coffee className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
            </span>
            <div className="flex items-baseline gap-2 min-w-0">
              <span className="font-display text-base font-bold tracking-tight text-coffee">
                BeskaBean
              </span>
              <span className="hidden sm:inline-flex items-center rounded-lg bg-canvas px-2 py-0.5 text-[11px] font-medium text-ink-muted truncate">
                UPN Veteran Jakarta
              </span>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {/* Refined low-stock notification control */}
          {lowStockAlerts.length > 0 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowAlertMenu(!showAlertMenu)}
                aria-expanded={showAlertMenu}
                aria-label={`${lowStockAlerts.length} bahan baku menipis`}
                className="flex items-center gap-2 rounded-lg border border-status-warning-border bg-status-warning-bg px-2.5 h-8 text-xs font-medium text-status-warning-text hover:brightness-95 transition"
              >
                <Bell className="h-3.5 w-3.5 shrink-0" strokeWidth={2.1} />
                <span className="hidden sm:inline font-semibold">Stok Menipis</span>
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-status-warning-text px-1.5 font-mono text-[11px] font-bold text-white tabular-nums">
                  {lowStockAlerts.length}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 opacity-75 hidden sm:inline transition-transform duration-150 ${
                    showAlertMenu ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {showAlertMenu && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setShowAlertMenu(false)}
                    aria-hidden="true"
                  />
                  <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl bg-surface border border-line p-3.5 shadow-xl z-50">
                    <div className="flex items-center justify-between pb-2 border-b border-line">
                      <span className="text-xs font-semibold text-ink">
                        Bahan di Bawah Batas Aman
                      </span>
                      {canOpenInventory && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowAlertMenu(false);
                            setActiveTab('inventory');
                          }}
                          className="text-xs text-accent font-semibold hover:underline"
                        >
                          Kelola Stok
                        </button>
                      )}
                    </div>
                    <ul className="mt-1.5 divide-y divide-line max-h-60 overflow-y-auto">
                      {lowStockAlerts.map((ing) => (
                        <li
                          key={ing.id}
                          className="py-2 text-xs flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-ink truncate">{ing.name}</p>
                            <p className="text-[11px] text-ink-muted font-mono tabular-nums">
                              Sisa {(ing.availableStock ?? ing.stock).toLocaleString('id-ID')} {ing.unit} / min {ing.minStock}
                            </p>
                          </div>
                          <span className="rounded bg-status-warning-bg px-1.5 py-0.5 text-[10px] font-semibold text-status-warning-text shrink-0">
                            Menipis
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </>
              )}
            </div>
          )}

          {canReset && (
            <button
              type="button"
              onClick={() => setShowResetConfirm(true)}
              title="Reset Data Simulasi"
              aria-label="Reset Data Simulasi"
              className="flex items-center gap-1.5 rounded-lg px-2.5 h-8 text-xs font-medium text-ink-secondary hover:bg-surface-muted hover:text-ink transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Reset</span>
            </button>
          )}

          {currentUser && (
            <div className="flex items-center gap-2 pl-2.5 border-l border-line">
              <div className="hidden md:flex items-center gap-2 rounded-xl bg-canvas pl-1.5 pr-2.5 h-8 border border-line/80">
                <span className="flex h-5 w-5 items-center justify-center rounded-lg bg-coffee text-[10px] font-bold uppercase text-white shrink-0">
                  {currentUser.username.charAt(0)}
                </span>
                <span className="text-xs font-semibold text-ink max-w-[96px] truncate">
                  {currentUser.username}
                </span>
                <span className="rounded bg-surface border border-line px-1.5 py-0.5 text-[10px] font-semibold text-ink-secondary leading-none">
                  {ROLE_LABELS[currentUser.role]}
                </span>
              </div>

              <button
                type="button"
                onClick={() => void logout()}
                title="Keluar dari akun"
                aria-label="Keluar dari akun"
                className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 h-8 text-xs font-medium text-ink-secondary hover:border-status-danger-border hover:bg-status-danger-bg hover:text-status-danger-text transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Keluar</span>
              </button>
            </div>
          )}
        </div>
      </header>

      <ConfirmModal
        isOpen={showResetConfirm}
        title="Reset Data Simulasi?"
        description="Kembalikan seluruh data stok, menu, dan riwayat transaksi di PostgreSQL Supabase ke data awal default BeskaBean?"
        confirmLabel="Ya, Reset Data"
        variant="primary"
        onConfirm={() => void handleConfirmReset()}
        onCancel={() => setShowResetConfirm(false)}
      />
    </>
  );
}
