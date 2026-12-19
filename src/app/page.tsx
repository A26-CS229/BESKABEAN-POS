'use client';

import React from 'react';
import { AppProvider, useApp } from '@/context/AppContext';
import Navbar from '@/components/layout/Navbar';
import Sidebar from '@/components/layout/Sidebar';
import MobileNav from '@/components/layout/MobileNav';
import StatusToast from '@/components/ui/StatusToast';
import DashboardView from '@/components/dashboard/DashboardView';
import POSView from '@/components/pos/POSView';
import InventoryView from '@/components/inventory/InventoryView';
import RecipesView from '@/components/recipes/RecipesView';
import ForecastView from '@/components/forecast/ForecastView';
import ChatView from '@/components/chat/ChatView';
import { canAccessTab, ROLE_DEFAULT_TAB, ROLE_LABELS } from '@/lib/auth/roles';
import { ShieldAlert } from 'lucide-react';

function MainContent() {
  const {
    currentUser,
    isAuthLoading,
    activeTab,
    setActiveTab,
    isLoading,
    dbError,
    refreshPosData,
  } = useApp();

  if (isAuthLoading || !currentUser || isLoading) {
    return (
      <main className="flex-1 min-w-0 p-6 max-w-7xl mx-auto w-full flex items-center justify-center min-h-[60vh]">
        <div role="status" className="text-center space-y-2">
          <div
            aria-hidden="true"
            className="h-7 w-7 rounded-full border-2 border-line-strong border-t-accent animate-spin mx-auto"
          />
          <p className="text-xs font-medium text-ink-muted">
            {isAuthLoading || !currentUser
              ? 'Memverifikasi sesi pengguna...'
              : 'Memuat data POS dari PostgreSQL Supabase...'}
          </p>
        </div>
      </main>
    );
  }

  const isAllowed = canAccessTab(currentUser.role, activeTab);
  const isFullBleed = isAllowed && activeTab === 'pos';

  return (
    <main
      className={
        isFullBleed
          ? 'flex-1 min-w-0 w-full'
          : 'flex-1 min-w-0 px-4 pt-4 sm:px-6 sm:pt-6 lg:px-8 lg:pt-8 pb-24 md:pb-8 max-w-7xl mx-auto w-full space-y-5'
      }
    >
      {dbError && (
        <div
          role="alert"
          className={`rounded-md border border-status-danger-border bg-status-danger-bg px-4 py-3 text-xs text-status-danger-text flex flex-wrap items-center justify-between gap-3 ${
            isFullBleed ? 'm-4 mb-0' : ''
          }`}
        >
          <span className="min-w-0 flex-1 break-words">{dbError}</span>
          <button
            type="button"
            onClick={() => void refreshPosData()}
            className="shrink-0 min-h-[44px] lg:min-h-0 rounded-md bg-status-danger-text px-3 py-1.5 font-semibold text-white hover:opacity-90 transition"
          >
            Muat Ulang
          </button>
        </div>
      )}

      {!isAllowed ? (
        <section
          role="alert"
          aria-labelledby="forbidden-heading"
          className="rounded-lg border border-accent-border bg-accent-soft p-4 sm:p-6 text-center space-y-3 max-w-lg mx-auto mt-4 sm:mt-10"
        >
          <ShieldAlert className="h-8 w-8 text-accent mx-auto" aria-hidden="true" />
          <h1 id="forbidden-heading" className="font-display text-lg font-semibold text-ink">
            Akses Dibatasi
          </h1>
          <p className="text-xs text-ink-secondary break-words">
            Peran <strong>{ROLE_LABELS[currentUser.role]}</strong> tidak memiliki
            izin untuk membuka halaman ini.
          </p>
          <button
            type="button"
            onClick={() => setActiveTab(ROLE_DEFAULT_TAB[currentUser.role])}
            className="min-h-[44px] lg:min-h-0 rounded-md bg-brand px-4 py-2 text-xs font-semibold text-brand-text hover:bg-brand-hover transition"
          >
            Kembali ke Halaman Utama
          </button>
        </section>
      ) : (
        <>
          {activeTab === 'dashboard' && <DashboardView />}
          {activeTab === 'pos' && <POSView />}
          {activeTab === 'inventory' && <InventoryView />}
          {activeTab === 'recipes' && <RecipesView />}
          {activeTab === 'forecast' && <ForecastView />}
          {activeTab === 'chat' && <ChatView />}
        </>
      )}
    </main>
  );
}

export default function Home() {
  return (
    <AppProvider>
      <div className="min-h-screen flex flex-col bg-canvas">
        <Navbar />
        <StatusToast />
        <div className="flex-1 flex flex-col md:flex-row min-w-0">
          <Sidebar />
          <MainContent />
        </div>
        <MobileNav />
      </div>
    </AppProvider>
  );
}
