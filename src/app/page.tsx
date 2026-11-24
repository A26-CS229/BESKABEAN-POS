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
  const { activeTab } = useApp();

  return (
    <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full">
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
