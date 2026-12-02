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

function MainContent() {
  const { activeTab, isLoading, dbError, refreshPosData } = useApp();

  if (isLoading) {
    return (
      <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full flex items-center justify-center min-h-[60vh]">
        <div className="text-center space-y-2">
          <div className="h-8 w-8 rounded-full border-2 border-slate-300 border-t-slate-900 animate-spin mx-auto" />
          <p className="text-xs font-medium text-slate-500">
            Memuat data POS dari PostgreSQL Supabase...
          </p>
        </div>
      </main>
    );
  }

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
      {activeTab === 'dashboard' && <DashboardView />}
      {activeTab === 'pos' && <POSView />}
      {activeTab === 'inventory' && <InventoryView />}
      {activeTab === 'recipes' && <RecipesView />}
      {activeTab === 'forecast' && <ForecastView />}
      {activeTab === 'chat' && <ChatView />}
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
