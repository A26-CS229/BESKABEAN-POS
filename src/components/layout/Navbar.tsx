'use client';

import React, { useState, useEffect } from 'react';
import { useApp } from '@/context/AppContext';
import {
  canManageInventory,
  canResetDemoData,
  canUseChatbot,
  ROLE_DEFAULT_TAB,
  ROLE_LABELS,
} from '@/lib/auth/roles';
import ConfirmModal from '@/components/ui/ConfirmModal';
import {
  AlertTriangle,
  RotateCcw,
  Sparkles,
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
  const canOpenChat = currentUser ? canUseChatbot(currentUser.role) : false;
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
      <header className="sticky top-0 z-40 flex h-15 w-full items-center justify-between border-b border-line/70 bg-surface px-4 sm:px-6">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="md:hidden flex h-10 w-10 items-center justify-center rounded-xl bg-surface-muted text-ink-secondary hover:bg-surface-hover transition-colors"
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
            className="flex items-baseline gap-2.5 text-left min-w-0"
          >
            <span className="font-display text-lg font-semibold tracking-tight text-ink">
              BeskaBean
            </span>
            <span className="hidden sm:inline text-xs text-ink-muted truncate">
              UPN Veteran Jakarta
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {lowStockAlerts.length > 0 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowAlertMenu(!showAlertMenu)}
                aria-expanded={showAlertMenu}
                aria-label={`${lowStockAlerts.length} bahan baku menipis`}
                className="flex items-center gap-1.5 rounded-full bg-status-warning-bg border border-status-warning-border px-3 h-9 text-xs font-semibold text-status-warning-text hover:opacity-90 transition"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline tabular-nums">
                  {lowStockAlerts.length} Menipis
                </span>
                <span className="sm:hidden tabular-nums">{lowStockAlerts.length}</span>
                <ChevronDown className="h-3 w-3 opacity-70 hidden sm:inline" />
              </button>

              {showAlertMenu && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl bg-surface border border-line p-3.5 shadow-xl z-50">
                  <div className="flex items-center justify-between pb-2 border-b border-line">
                    <span className="text-xs font-semibold text-ink">
                      Bahan Perlu Restock
                    </span>
                    {canOpenInventory && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowAlertMenu(false);
                          setActiveTab('inventory');
                        }}
                        className="text-[11px] text-accent font-semibold hover:underline"
                      >
                        Buka Stok
                      </button>
                    )}
                  </div>
                  <div className="mt-2 space-y-1.5 max-h-52 overflow-y-auto">
                    {lowStockAlerts.map((ing) => (
                      <div
                        key={ing.id}
                        className="rounded-xl bg-surface-muted/70 px-3 py-2 text-xs flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-ink truncate">{ing.name}</p>
                          <p className="text-[11px] text-ink-muted font-mono tabular-nums">
                            {ing.stock.toLocaleString('id-ID')} {ing.unit} (min {ing.minStock})
                          </p>
                        </div>
                        <span className="text-[10px] font-semibold text-status-danger-text shrink-0">
                          Menipis
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {canOpenChat && (
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              aria-label="Buka Asisten Operasional"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface-muted/60 px-3 h-9 text-xs font-semibold text-ink hover:bg-surface-hover transition-colors"
            >
              <Sparkles className="h-3.5 w-3.5 text-accent" />
              <span>Asisten AI</span>
            </button>
          )}

          {canReset && (
            <button
              type="button"
              onClick={() => setShowResetConfirm(true)}
              title="Reset Data Simulasi"
              aria-label="Reset Data Simulasi"
              className="flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 h-9 text-xs font-medium text-ink-secondary hover:bg-surface-hover transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5 text-ink-muted" />
              <span className="hidden lg:inline">Reset</span>
            </button>
          )}

          {currentUser && (
            <div className="flex items-center gap-2 pl-2 border-l border-line">
              <div className="hidden md:flex items-center gap-2 text-xs">
                <span className="font-semibold text-ink max-w-[110px] truncate">
                  {currentUser.username}
                </span>
                <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-semibold text-ink-secondary uppercase tracking-wider">
                  {ROLE_LABELS[currentUser.role]}
                </span>
              </div>

              <button
                type="button"
                onClick={() => void logout()}
                title="Keluar dari akun"
                aria-label="Keluar dari akun"
                className="flex items-center gap-1.5 rounded-xl border border-line px-3 h-9 text-xs font-medium text-ink-secondary hover:bg-status-danger-bg hover:text-status-danger-text hover:border-status-danger-border transition-colors"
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
