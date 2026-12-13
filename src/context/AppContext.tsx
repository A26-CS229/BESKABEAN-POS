'use client';

import React, { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  Ingredient,
  MenuItem,
  Order,
  StockOpnameRecord,
  CartItem,
  AIForecastItem,
  HybridForecastResponse,
  RecipeItem,
} from '@/types';
import { BASELINE_DAILY_USAGE_BY_INGREDIENT } from '@/lib/pos-baseline';

export interface DashboardStats {
  totalRevenue: number;
  totalHPP: number;
  completedOrdersCount: number;
  totalOrdersCount: number;
}

interface AppContextType {
  ingredients: Ingredient[];
  menuItems: MenuItem[];
  orders: Order[];
  opnameRecords: StockOpnameRecord[];
  dashboardStats: DashboardStats;
  hybridForecast: HybridForecastResponse | null;
  isForecastLoading: boolean;
  cart: CartItem[];
  activeTab: string;
  lowStockAlerts: Ingredient[];
  isLoading: boolean;
  dbError: string | null;
  setActiveTab: (tab: string) => void;
  refreshPosData: () => Promise<void>;
  refreshForecast: () => Promise<void>;
  addToCart: (menuItem: MenuItem) => void;
  removeFromCart: (menuItemId: string) => void;
  updateCartQuantity: (menuItemId: string, delta: number) => void;
  clearCart: () => void;
  calculateMenuHPP: (recipe: RecipeItem[]) => number;
  checkout: (
    paymentMethod: 'cash' | 'qris' | 'transfer',
    cashierName?: string,
    orderType?: 'Dine In' | 'Take Away'
  ) => Promise<{ success: boolean; message: string; order?: Order }>;
  performStockOpname: (
    ingredientId: string,
    physicalStock: number,
    notes: string,
    performedBy?: string
  ) => Promise<void>;
  addIngredient: (data: Omit<Ingredient, 'id'>) => Promise<void>;
  updateIngredient: (id: string, data: Partial<Ingredient>) => Promise<void>;
  restockIngredient: (id: string, additionalQty: number) => Promise<void>;
  addMenuItem: (data: Omit<MenuItem, 'id'>) => Promise<void>;
  updateMenuItem: (id: string, data: Partial<MenuItem>) => Promise<void>;
  deleteMenuItem: (id: string) => Promise<void>;
  getAIForecasts: () => AIForecastItem[];
  resetToDefaultData: () => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const EMPTY_STATS: DashboardStats = {
  totalRevenue: 0,
  totalHPP: 0,
  completedOrdersCount: 0,
  totalOrdersCount: 0,
};

export function AppProvider({ children }: { children: ReactNode }) {
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [opnameRecords, setOpnameRecords] = useState<StockOpnameRecord[]>([]);
  const [dashboardStats, setDashboardStats] = useState<DashboardStats>(EMPTY_STATS);
  const [hybridForecast, setHybridForecast] = useState<HybridForecastResponse | null>(null);
  const [isForecastLoading, setIsForecastLoading] = useState<boolean>(false);
  const [dailyUsageByIngredient, setDailyUsageByIngredient] = useState<Record<string, number>>(
    BASELINE_DAILY_USAGE_BY_INGREDIENT
  );
  const [cart, setCart] = useState<CartItem[]>([]);
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [dbError, setDbError] = useState<string | null>(null);

  const applyBootstrapPayload = useCallback((data: {
    ingredients?: Ingredient[];
    menuItems?: MenuItem[];
    orders?: Order[];
    opnameRecords?: StockOpnameRecord[];
    stats?: DashboardStats;
    dailyUsageByIngredient?: Record<string, number>;
  }) => {
    setDbError(null);
    setIngredients(data.ingredients ?? []);
    setMenuItems(data.menuItems ?? []);
    setOrders(data.orders ?? []);
    setOpnameRecords(data.opnameRecords ?? []);
    setDashboardStats(data.stats ?? EMPTY_STATS);
    if (data.dailyUsageByIngredient) {
      setDailyUsageByIngredient(data.dailyUsageByIngredient);
    }
  }, []);

  const refreshForecast = useCallback(async () => {
    setIsForecastLoading(true);
    try {
      const res = await fetch('/api/ai/forecast', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as HybridForecastResponse;
        setHybridForecast(data);
      }
    } catch (err) {
      console.warn('Failed to fetch Hybrid AI forecast:', err);
    } finally {
      setIsForecastLoading(false);
    }
  }, []);

  const refreshPosData = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/pos/bootstrap', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memuat data POS dari database.');
      }
      applyBootstrapPayload(data);
      void refreshForecast();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal terhubung ke database.';
      setDbError(msg);
      console.error('Failed to bootstrap POS data:', err);
    } finally {
      setIsLoading(false);
    }
  }, [applyBootstrapPayload, refreshForecast]);

  useEffect(() => {
    let active = true;
    fetch('/api/pos/bootstrap', { cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Gagal memuat data POS dari database.');
        }
        return data;
      })
      .then((data) => {
        if (active) {
          applyBootstrapPayload(data);
          void refreshForecast();
        }
      })
      .catch((err) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message : 'Gagal terhubung ke database.';
        setDbError(msg);
        console.error('Failed to bootstrap POS data:', err);
        void refreshForecast();
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applyBootstrapPayload, refreshForecast]);

  // Compute low stock items
  const lowStockAlerts = ingredients.filter((ing) => ing.stock <= ing.minStock);

  // Calculate HPP for a menu recipe
  const calculateMenuHPP = (recipe: RecipeItem[]): number => {
    return recipe.reduce((total, item) => {
      const ing = ingredients.find((i) => i.id === item.ingredientId);
      if (!ing) return total;
      return total + item.amount * ing.costPerUnit;
    }, 0);
  };

  // Cart operations
  const addToCart = (menuItem: MenuItem) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.menuItem.id === menuItem.id);
      if (existing) {
        return prev.map((i) =>
          i.menuItem.id === menuItem.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [...prev, { menuItem, quantity: 1 }];
    });
  };

  const removeFromCart = (menuItemId: string) => {
    setCart((prev) => prev.filter((i) => i.menuItem.id !== menuItemId));
  };

  const updateCartQuantity = (menuItemId: string, delta: number) => {
    setCart((prev) => {
      return prev
        .map((i) => {
          if (i.menuItem.id === menuItemId) {
            const newQty = i.quantity + delta;
            return newQty > 0 ? { ...i, quantity: newQty } : null;
          }
          return i;
        })
        .filter((i): i is CartItem => i !== null);
    });
  };

  const clearCart = () => setCart([]);

  // Checkout with atomic PostgreSQL transaction & Auto-BOM Deduction
  const checkout = async (
    paymentMethod: 'cash' | 'qris' | 'transfer',
    cashierName: string = 'Staf Kasir Beska',
    orderType: 'Dine In' | 'Take Away' = 'Dine In'
  ): Promise<{ success: boolean; message: string; order?: Order }> => {
    if (cart.length === 0) {
      return { success: false, message: 'Keranjang belanja masih kosong.' };
    }

    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: cart.map((c) => ({
            menuItemId: c.menuItem.id,
            quantity: c.quantity,
          })),
          paymentMethod,
          cashierName,
          orderType,
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        return {
          success: false,
          message: data.error || 'Gagal menyimpan transaksi ke database.',
        };
      }

      if (data.ingredients) {
        setIngredients(data.ingredients);
      }
      if (data.order) {
        setOrders((prev) => [data.order, ...prev].slice(0, 50));
        setDashboardStats((prev) => ({
          totalRevenue: prev.totalRevenue + data.order.totalAmount,
          totalHPP: prev.totalHPP + data.order.totalHPP,
          completedOrdersCount: prev.completedOrdersCount + 1,
          totalOrdersCount: prev.totalOrdersCount + 1,
        }));
      }
      clearCart();
      void refreshForecast();

      return {
        success: true,
        message: data.message,
        order: data.order,
      };
    } catch (err) {
      console.error('Checkout error:', err);
      return {
        success: false,
        message: 'Koneksi ke server database gagal saat memproses transaksi.',
      };
    }
  };

  // Stock Opname
  const performStockOpname = async (
    ingredientId: string,
    physicalStock: number,
    notes: string,
    performedBy: string = 'Barista / PIC Cabang'
  ) => {
    const res = await fetch(`/api/ingredients/${ingredientId}/opname`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ physicalStock, notes, performedBy }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Gagal menyimpan stock opname.');
    }
    if (data.ingredient) {
      setIngredients((prev) =>
        prev.map((i) => (i.id === ingredientId ? data.ingredient : i))
      );
    }
    if (data.opnameRecord) {
      setOpnameRecords((prev) => [data.opnameRecord, ...prev]);
    }
    void refreshForecast();
  };

  // Ingredient Management
  const addIngredient = async (data: Omit<Ingredient, 'id'>) => {
    const res = await fetch('/api/ingredients', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const body = await res.json();
    if (!res.ok) {
      throw new Error(body.error || 'Gagal menambah bahan baku.');
    }
    if (body.ingredient) {
      setIngredients((prev) => [...prev, body.ingredient]);
    }
    void refreshForecast();
  };

  const updateIngredient = async (id: string, data: Partial<Ingredient>) => {
    const res = await fetch(`/api/ingredients/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const body = await res.json();
    if (!res.ok) {
      throw new Error(body.error || 'Gagal memperbarui bahan baku.');
    }
    if (body.ingredient) {
      setIngredients((prev) =>
        prev.map((i) => (i.id === id ? body.ingredient : i))
      );
    }
    void refreshForecast();
  };

  const restockIngredient = async (id: string, additionalQty: number) => {
    const res = await fetch(`/api/ingredients/${id}/restock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: additionalQty }),
    });
    const body = await res.json();
    if (!res.ok) {
      throw new Error(body.error || 'Gagal restock bahan baku.');
    }
    if (body.ingredient) {
      setIngredients((prev) =>
        prev.map((i) => (i.id === id ? body.ingredient : i))
      );
    }
    void refreshForecast();
  };

  // Menu Item Management
  const addMenuItem = async (data: Omit<MenuItem, 'id'>) => {
    const res = await fetch('/api/menus', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const body = await res.json();
    if (!res.ok) {
      throw new Error(body.error || 'Gagal menambah menu baru.');
    }
    if (body.menuItem) {
      setMenuItems((prev) => [...prev, body.menuItem]);
    }
  };

  const updateMenuItem = async (id: string, data: Partial<MenuItem>) => {
    const res = await fetch(`/api/menus/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const body = await res.json();
    if (!res.ok) {
      throw new Error(body.error || 'Gagal memperbarui menu.');
    }
    if (body.menuItem) {
      setMenuItems((prev) =>
        prev.map((m) => (m.id === id ? body.menuItem : m))
      );
    }
  };

  const deleteMenuItem = async (id: string) => {
    const res = await fetch(`/api/menus/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const body = await res.json();
      throw new Error(body.error || 'Gagal menghapus menu.');
    }
    setMenuItems((prev) => prev.filter((m) => m.id !== id));
  };

  // AI Forecasting powered by Hybrid Model (/api/ai/forecast) with graceful fallback
  const getAIForecasts = (): AIForecastItem[] => {
    if (hybridForecast && hybridForecast.items.length > 0) {
      return hybridForecast.items;
    }
    return ingredients.map((ing) => {
      const avgDaily =
        dailyUsageByIngredient[ing.id] || Math.max(10, Math.round(ing.minStock / 5));
      const available = ing.availableStock ?? ing.stock;
      const daysLeft = Math.max(0, Number((available / avgDaily).toFixed(1)));

      let urgency: 'safe' | 'warning' | 'critical' | 'emergency' = 'safe';
      if (available <= ing.minStock * 0.65 || daysLeft <= 2) {
        urgency = 'emergency';
      } else if (daysLeft <= 3 || available <= ing.minStock) {
        urgency = 'critical';
      } else if (daysLeft <= 5) {
        urgency = 'warning';
      }

      const targetDays = ing.category === 'dairy' ? 6 : 10;
      const targetQuantity = avgDaily * targetDays + ing.minStock;
      const recommendedQty = urgency === 'safe' ? 0 : Math.max(0, Math.ceil(targetQuantity - available));

      return {
        ingredientId: ing.id,
        ingredientName: ing.name,
        category: ing.category,
        currentStock: ing.stock,
        reservedStock: ing.reservedStock ?? 0,
        availableStock: available,
        unit: ing.unit,
        avgDailyUsage: avgDaily,
        predNext1dP50: avgDaily,
        predLeadTimeP50: Number((avgDaily * 3).toFixed(1)),
        predLeadTimeP90: Number((avgDaily * 3.6).toFixed(1)),
        staticRop: ing.minStock,
        dynamicRop: Number((avgDaily * 3.6).toFixed(1)),
        dynamicSafetyStock: Number((avgDaily * 0.6).toFixed(1)),
        shelfLifeDays: ing.category === 'dairy' ? 14 : 60,
        supplierLeadTimeDays: 3,
        daysUntilDepleted: daysLeft,
        recommendedRestockQty: recommendedQty,
        moq: 100,
        orderStep: 50,
        unitCost: ing.costPerUnit,
        estimatedPoCostRp: Math.round(recommendedQty * ing.costPerUnit),
        estimatedOverstockSavingsRp: Math.round(recommendedQty * 0.35 * ing.costPerUnit),
        supplierId: 'SUP_FALLBACK',
        supplierName: 'Roastery Pusat / Umum',
        deliverySchedule: 'Senin & Kamis 07:15 WIB',
        poScheduleAction:
          urgency === 'emergency'
            ? 'Emergency Restock Segera'
            : urgency === 'critical'
            ? 'Masuk PO Rutin Terdekat'
            : urgency === 'warning'
            ? 'Jadwalkan PO Rutin'
            : 'Stok Aman',
        shelfLifeCapped: false,
        overstockRiskNote: null,
        skuTestWapePct: null,
        urgency,
        confidenceScore: 0.9,
      };
    });
  };

  const resetToDefaultData = async () => {
    const res = await fetch('/api/pos/reset', { method: 'POST' });
    if (!res.ok) {
      const body = await res.json();
      throw new Error(body.error || 'Gagal mereset data.');
    }
    setCart([]);
    await refreshPosData();
  };

  return (
    <AppContext.Provider
      value={{
        ingredients,
        menuItems,
        orders,
        opnameRecords,
        dashboardStats,
        hybridForecast,
        isForecastLoading,
        cart,
        activeTab,
        lowStockAlerts,
        isLoading,
        dbError,
        setActiveTab,
        refreshPosData,
        refreshForecast,
        addToCart,
        removeFromCart,
        updateCartQuantity,
        clearCart,
        calculateMenuHPP,
        checkout,
        performStockOpname,
        addIngredient,
        updateIngredient,
        restockIngredient,
        addMenuItem,
        updateMenuItem,
        deleteMenuItem,
        getAIForecasts,
        resetToDefaultData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
}
