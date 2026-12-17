'use client';

import React from 'react';
import { AppProvider, useApp } from '@/context/AppContext';
import Navbar from '@/components/layout/Navbar';
import Sidebar from '@/components/layout/Sidebar';
import DashboardView from '@/components/dashboard/DashboardView';
import POSView from '@/components/pos/POSView';
import InventoryView from '@/components/inventory/InventoryView';
import RecipesView from '@/components/recipes/RecipesView';
import ForecastView from '@/components/forecast/ForecastView';
import ChatView from '@/components/chat/ChatView';
import { canAccessTab, ROLE_LABELS } from '@/lib/auth/roles';
import { ShieldAlert } from 'lucide-react';

function MainContent() {
  const {
    currentUser,
    isAuthLoading,
    activeTab,
    isLoading,
    dbError,
    refreshPosData,
  } = useApp();

  if (isAuthLoading || !currentUser || isLoading) {
    return (
      <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full flex items-center justify-center min-h-[60vh]">
        <div className="text-center space-y-3">
          <div className="h-9 w-9 rounded-full border-2 border-slate-300 border-t-slate-900 animate-spin mx-auto" />
          <p className="text-sm font-medium text-slate-700">
            {isAuthLoading || !currentUser
              ? 'Memverifikasi sesi pengguna...'
              : 'Memuat data gerai BeskaBean...'}
          </p>
        </div>
      </main>
    );
  }

  const isAllowed = canAccessTab(currentUser.role, activeTab);

  return (
    <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full space-y-5">
      {dbError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 flex items-center justify-between gap-3"
        >
          <span>{dbError}</span>
          <button
            type="button"
            onClick={() => void refreshPosData()}
            className="shrink-0 min-h-[40px] rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-800 transition"
          >
            Muat Ulang
          </button>
        </div>
      )}

      {!isAllowed ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-8 text-center space-y-3 max-w-lg mx-auto mt-10">
          <ShieldAlert className="h-9 w-9 text-amber-700 mx-auto" aria-hidden="true" />
          <h2 className="text-lg font-bold text-amber-950">Akses Dibatasi</h2>
          <p className="text-sm text-amber-900 leading-relaxed">
            Peran <strong>{ROLE_LABELS[currentUser.role]}</strong> tidak memiliki
            izin untuk membuka halaman ini.
          </p>
        </div>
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
      <div className="min-h-screen flex flex-col bg-stone-50">
        <Navbar />
        <div className="flex-1 flex flex-col md:flex-row">
          <Sidebar />
          <MainContent />
        </div>
      </div>
    </AppProvider>
  );
}
