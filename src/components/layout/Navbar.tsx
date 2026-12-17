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
  Coffee,
  AlertTriangle,
  RotateCcw,
  Sparkles,
  Clock,
  ChevronDown,
  LogOut,
  UserCircle2,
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
  const [time, setTime] = useState<string>('');
  const [showAlertMenu, setShowAlertMenu] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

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
      ? 'bg-surface-muted text-ink border-line-strong'
      : currentUser?.role === 'owner'
      ? 'bg-accent-soft text-accent border-accent-border'
      : 'bg-status-success-bg text-status-success-text border-status-success-border';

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
      <header className="sticky top-0 z-40 flex h-16 w-full items-center justify-between border-b border-line bg-surface px-3 sm:px-6">
        {/* Left: Mobile drawer button + Brand */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="md:hidden flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface-muted text-ink-secondary hover:bg-surface-hover transition"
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
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-highlight shrink-0">
              <Coffee className="h-4 w-4" />
            </div>

            <div>
              <div className="flex items-center gap-1.5 sm:gap-2">
                <span className="font-bold text-ink tracking-tight text-sm sm:text-base">
                  BeskaBean
                </span>
                <span className="rounded-md bg-accent-soft border border-accent-border px-1.5 py-0.5 text-[10px] font-semibold text-accent uppercase tracking-wide">
                  Roastery
                </span>
                <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-status-success-bg px-2 py-0.5 text-[10px] font-medium text-status-success-text border border-status-success-border">
                  <span className="h-1.5 w-1.5 rounded-full bg-status-success-text"></span>
                  Outlet Buka
                </span>
              </div>
              <p className="text-[11px] text-ink-muted truncate max-w-[165px] sm:max-w-none">
                Cabang UPN Veteran Jakarta &bull; PIC: Anas Gilang Pratama
              </p>
            </div>
          </button>
        </div>

        {/* Center: Subtle Clock */}
        <div className="hidden xl:flex items-center gap-2 rounded-xl border border-line bg-surface-muted px-3 py-1.5 text-xs text-ink-secondary font-mono">
          <Clock className="h-3.5 w-3.5 text-accent" />
          <span>{time || 'Memuat jam...'}</span>
        </div>

        {/* Right Actions, Alerts & User Account */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Low Stock Alert Dropdown */}
          {lowStockAlerts.length > 0 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowAlertMenu(!showAlertMenu)}
                aria-expanded={showAlertMenu}
                aria-label={`${lowStockAlerts.length} bahan baku menipis`}
                className="flex items-center gap-1.5 rounded-xl bg-status-danger-bg border border-status-danger-border px-2.5 sm:px-3 min-h-[44px] sm:min-h-0 sm:py-1.5 text-xs font-semibold text-status-danger-text hover:opacity-90 transition"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">
                  {lowStockAlerts.length} Bahan Menipis
                </span>
                <span className="sm:hidden">{lowStockAlerts.length}</span>
                <ChevronDown className="h-3 w-3 opacity-70 hidden sm:inline" />
              </button>

              {showAlertMenu && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl bg-surface border border-line p-3 shadow-lg z-50">
                  <div className="flex items-center justify-between pb-2 border-b border-line">
                    <span className="text-xs font-semibold text-ink">
                      Bahan Perlu Diperhatikan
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
                        Buka Opname
                      </button>
                    )}
                  </div>
                  <div className="mt-2 space-y-1.5 max-h-48 overflow-y-auto">
                    {lowStockAlerts.map((ing) => (
                      <div
                        key={ing.id}
                        className="rounded-xl bg-surface-muted p-2 text-xs border border-line flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-ink truncate">
                            {ing.name}
                          </p>
                          <p className="text-[11px] text-ink-muted">
                            Sisa: {ing.stock.toLocaleString('id-ID')} {ing.unit}{' '}
                            (Min: {ing.minStock})
                          </p>
                        </div>
                        <span className="rounded bg-status-danger-bg border border-status-danger-border px-1.5 py-0.5 text-[10px] font-semibold text-status-danger-text shrink-0">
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
              aria-label="Buka Asisten AI"
              className="flex items-center gap-1.5 rounded-xl bg-brand px-3 min-h-[44px] sm:min-h-0 sm:py-1.5 text-xs font-medium text-brand-text hover:bg-brand-hover transition"
            >
              <Sparkles className="h-3.5 w-3.5 text-highlight" />
              <span className="hidden sm:inline">Tanya AI</span>
            </button>
          )}

          {/* Reset Demo Data Button (Developer only) */}
          {canReset && (
            <button
              type="button"
              onClick={() => setShowResetConfirm(true)}
              title="Reset Data Simulasi (Developer)"
              aria-label="Reset Data Simulasi"
              className="flex items-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 min-h-[44px] sm:min-h-0 sm:py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-hover transition"
            >
              <RotateCcw className="h-3.5 w-3.5 text-ink-muted" />
              <span className="hidden lg:inline">Reset Demo</span>
            </button>
          )}

          {/* Current User Pill + Logout */}
          {currentUser && (
            <div className="flex items-center gap-1.5 pl-1.5 border-l border-line">
              <div className="hidden md:flex items-center gap-1.5 rounded-xl bg-surface-muted border border-line px-2.5 py-1">
                <UserCircle2 className="h-4 w-4 text-ink-muted" />
                <span className="text-xs font-semibold text-ink max-w-[120px] truncate">
                  {currentUser.username}
                </span>
                <span
                  className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${roleBadgeClass}`}
                >
                  {ROLE_LABELS[currentUser.role]}
                </span>
              </div>

              <button
                type="button"
                onClick={() => void logout()}
                title="Keluar dari akun"
                aria-label="Keluar dari akun"
                className="flex items-center gap-1 rounded-xl border border-line bg-surface px-2.5 min-h-[44px] sm:min-h-0 sm:py-1.5 text-xs font-medium text-ink-secondary hover:bg-status-danger-bg hover:text-status-danger-text hover:border-status-danger-border transition"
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
