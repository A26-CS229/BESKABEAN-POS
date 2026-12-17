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
        <div className="text-center space-y-2">
          <div className="h-8 w-8 rounded-full border-2 border-slate-300 border-t-slate-900 animate-spin mx-auto" />
          <p className="text-xs font-medium text-slate-500">
            {isAuthLoading || !currentUser
              ? 'Memverifikasi sesi pengguna...'
              : 'Memuat data POS dari PostgreSQL Supabase...'}
          </p>
        </div>
      </main>
    );
  }

  const isAllowed = canAccessTab(currentUser.role, activeTab);

  return (
    <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full space-y-4">
      {dbError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-center justify-between gap-3">
          <span>{dbError}</span>
          <button
            onClick={() => void refreshPosData()}
            className="shrink-0 rounded-lg bg-rose-700 px-3 py-1 font-semibold text-white hover:bg-rose-800 transition"
          >
            Muat Ulang
          </button>
        </div>
      )}

      {!isAllowed ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center space-y-2 max-w-lg mx-auto mt-10">
          <ShieldAlert className="h-8 w-8 text-amber-600 mx-auto" />
          <h2 className="text-base font-bold text-amber-950">Akses Dibatasi</h2>
          <p className="text-xs text-amber-800">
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
