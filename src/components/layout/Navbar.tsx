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
      <header className="sticky top-0 z-40 flex h-12 w-full items-center justify-between border-b border-line bg-surface px-3 sm:px-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="md:hidden flex h-9 w-9 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-muted transition-colors"
            aria-label={isMobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
            aria-expanded={isMobileMenuOpen}
          >
            {isMobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => {
              if (currentUser) setActiveTab(ROLE_DEFAULT_TAB[currentUser.role]);
            }}
            className="flex items-center gap-2.5 text-left min-w-0"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-brand font-display text-xs font-bold text-brand-text shrink-0">
              B
            </span>
            <div className="flex items-baseline gap-2 min-w-0">
              <span className="font-display text-[15px] font-semibold tracking-tight text-ink">
                BeskaBean
              </span>
              <span className="hidden sm:inline text-xs text-ink-muted truncate">
                UPN Veteran Jakarta
              </span>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {/* Quiet inline low-stock indicator */}
          {lowStockAlerts.length > 0 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowAlertMenu(!showAlertMenu)}
                aria-expanded={showAlertMenu}
                aria-label={`${lowStockAlerts.length} bahan baku menipis`}
                className="flex items-center gap-2 rounded-lg border border-line bg-surface px-2.5 h-8 text-xs font-medium text-ink hover:bg-surface-muted transition-colors"
              >
                <span className="h-2 w-2 rounded-full bg-status-warning-text shrink-0" />
                <span className="tabular-nums">
                  <strong className="font-semibold">{lowStockAlerts.length}</strong>
                  <span className="hidden sm:inline text-ink-secondary"> stok menipis</span>
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-ink-muted hidden sm:inline" />
              </button>

              {showAlertMenu && (
                <div className="absolute right-0 mt-1.5 w-76 rounded-xl bg-surface border border-line p-3 shadow-lg z-50">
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
                  <ul className="mt-1.5 divide-y divide-line max-h-56 overflow-y-auto">
                    {lowStockAlerts.map((ing) => (
                      <li
                        key={ing.id}
                        className="py-2 text-xs flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-ink truncate">{ing.name}</p>
                          <p className="text-[11px] text-ink-muted font-mono tabular-nums">
                            Sisa {ing.stock.toLocaleString('id-ID')} {ing.unit} / min {ing.minStock}
                          </p>
                        </div>
                        <span className="text-[11px] font-semibold text-status-warning-text shrink-0">
                          Menipis
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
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
            <div className="flex items-center gap-2 pl-2 border-l border-line">
              <div className="hidden md:flex items-center gap-1.5 text-xs">
                <span className="font-medium text-ink max-w-[110px] truncate">
                  {currentUser.username}
                </span>
                <span className="text-ink-muted">({ROLE_LABELS[currentUser.role]})</span>
              </div>

              <button
                type="button"
                onClick={() => void logout()}
                title="Keluar dari akun"
                aria-label="Keluar dari akun"
                className="flex items-center gap-1.5 rounded-lg px-2.5 h-8 text-xs font-medium text-ink-secondary hover:bg-status-danger-bg hover:text-status-danger-text transition-colors"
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
