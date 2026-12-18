'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  DeductedStockItem,
  Ingredient,
  MenuItem,
  Order,
  OrderItemModifiers,
  RestoredStockItem,
  StockOpnameRecord,
  CartItem,
  AIForecastItem,
  ForecastMeta,
  RecipeItem,
  ToastNotification,
} from '@/types';
import { BASELINE_DAILY_USAGE_BY_INGREDIENT } from '@/lib/pos-baseline';
import { buildCartLineKey, normalizeModifiers } from '@/lib/pos-modifiers';
import {
  canAccessTab,
  canViewForecast,
  ROLE_ALLOWED_TABS,
  ROLE_DEFAULT_TAB,
  type AppTab,
  type AuthUser,
} from '@/lib/auth/roles';

export interface DashboardStats {
  totalRevenue: number;
  totalHPP: number;
  completedOrdersCount: number;
  totalOrdersCount: number;
}

function extractApiError(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== 'object') return fallback;
  const obj = payload as {
    error?: string | { message?: string };
    message?: string;
  };
  if (typeof obj.error === 'string' && obj.error.trim()) return obj.error;
  if (
    obj.error &&
    typeof obj.error === 'object' &&
    typeof obj.error.message === 'string' &&
    obj.error.message.trim()
  ) {
    return obj.error.message;
  }
  if (typeof obj.message === 'string' && obj.message.trim()) return obj.message;
  return fallback;
}

interface AppContextType {
  currentUser: AuthUser | null;
  isAuthLoading: boolean;
  allowedTabs: readonly AppTab[];
  logout: () => Promise<void>;
  ingredients: Ingredient[];
  menuItems: MenuItem[];
  orders: Order[];
  opnameRecords: StockOpnameRecord[];
  dashboardStats: DashboardStats;
  cart: CartItem[];
  activeTab: AppTab;
  lowStockAlerts: Ingredient[];
  isLoading: boolean;
  dbError: string | null;
  forecasts: AIForecastItem[];
  forecastMeta: ForecastMeta | null;
  isForecastLoading: boolean;
  toasts: ToastNotification[];
  isMobileMenuOpen: boolean;
  setIsMobileMenuOpen: (open: boolean) => void;
  pushToast: (toast: Omit<ToastNotification, 'id'>, durationMs?: number) => string;
  updateToast: (id: string, data: Partial<Omit<ToastNotification, 'id'>>, durationMs?: number) => void;
  dismissToast: (id: string) => void;
  setActiveTab: (tab: string) => void;
  refreshPosData: () => Promise<void>;
  refreshForecasts: (forceRefresh?: boolean) => Promise<void>;
  addToCart: (menuItem: MenuItem, modifiers?: OrderItemModifiers) => void;
  removeFromCart: (lineKeyOrMenuId: string) => void;
  updateCartQuantity: (lineKeyOrMenuId: string, delta: number) => void;
  updateCartItemModifiers: (lineKey: string, modifiers: OrderItemModifiers) => void;
  clearCart: () => void;
  calculateMenuHPP: (recipe: RecipeItem[]) => number;
  checkout: (
    paymentMethod: 'cash' | 'qris' | 'transfer',
    cashierName?: string,
    orderType?: 'Dine In' | 'Take Away' | 'Online Delivery',
    options?: { notes?: string; idempotencyKey?: string }
  ) => Promise<{ success: boolean; message: string; order?: Order }>;
  cancelOrder: (
    orderId: string,
    reason?: string
  ) => Promise<{
    success: boolean;
    message: string;
    order?: Order;
    restoredItems?: RestoredStockItem[];
    stockAction?: 'restored_physical' | 'released_reserve' | 'none';
  }>;
  completeOrder: (
    orderId: string
  ) => Promise<{
    success: boolean;
    message: string;
    order?: Order;
    deductedItems?: DeductedStockItem[];
    alreadyDeducted?: boolean;
  }>;
  performStockOpname: (
    ingredientId: string,
    physicalStock: number,
    notes: string,
    performedBy?: string
  ) => Promise<void>;
  addIngredient: (data: Omit<Ingredient, 'id'>) => Promise<void>;
  updateIngredient: (id: string, data: Partial<Ingredient>) => Promise<void>;
  deleteIngredient: (id: string) => Promise<void>;
  restockIngredient: (id: string, additionalQty: number, unitCost?: number) => Promise<void>;
  addMenuItem: (data: Omit<MenuItem, 'id'>) => Promise<void>;
  updateMenuItem: (id: string, data: Partial<MenuItem>) => Promise<void>;
  deleteMenuItem: (id: string) => Promise<void>;
  getAIForecasts: () => AIForecastItem[];
  resetToDefaultData: (adminToken?: string) => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const EMPTY_STATS: DashboardStats = {
  totalRevenue: 0,
  totalHPP: 0,
  completedOrdersCount: 0,
  totalOrdersCount: 0,
};

export function AppProvider({ children }: { children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [opnameRecords, setOpnameRecords] = useState<StockOpnameRecord[]>([]);
  const [dashboardStats, setDashboardStats] =
    useState<DashboardStats>(EMPTY_STATS);
  const [dailyUsageByIngredient, setDailyUsageByIngredient] = useState<
    Record<string, number>
  >(BASELINE_DAILY_USAGE_BY_INGREDIENT);
  const [forecasts, setForecasts] = useState<AIForecastItem[]>([]);
  const [forecastMeta, setForecastMeta] = useState<ForecastMeta | null>(null);
  const [isForecastLoading, setIsForecastLoading] = useState<boolean>(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [activeTab, setActiveTabState] = useState<AppTab>('dashboard');
  const [toasts, setToasts] = useState<ToastNotification[]>([]);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [dbError, setDbError] = useState<string | null>(null);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastNotification, 'id'>, durationMs: number = 4000) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      if (toast.status !== 'processing' && durationMs > 0) {
        setTimeout(() => dismissToast(id), durationMs);
      }
      return id;
    },
    [dismissToast]
  );

  const updateToast = useCallback(
    (id: string, data: Partial<Omit<ToastNotification, 'id'>>, durationMs: number = 4000) => {
      setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, ...data } : t)));
      if (data.status && data.status !== 'processing' && durationMs > 0) {
        setTimeout(() => dismissToast(id), durationMs);
      }
    },
    [dismissToast]
  );

  const allowedTabs: readonly AppTab[] = currentUser
    ? ROLE_ALLOWED_TABS[currentUser.role]
    : [];

  const setActiveTab = useCallback(
    (tab: string) => {
      if (!currentUser) return;
      if (canAccessTab(currentUser.role, tab as AppTab)) {
        setActiveTabState(tab as AppTab);
      }
    },
    [currentUser]
  );

  const applyBootstrapPayload = useCallback(
    (data: {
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
    },
    []
  );

  const refreshForecasts = useCallback(
    async (forceRefresh = false, userOverride?: AuthUser | null) => {
      const effectiveUser = userOverride ?? currentUser;
      if (!effectiveUser || !canViewForecast(effectiveUser.role)) {
        return;
      }

      setIsForecastLoading(true);
      try {
        const url = forceRefresh
          ? '/api/forecast/stock?refresh=true'
          : '/api/forecast/stock';
        const res = await fetch(url, { cache: 'no-store' });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(
            extractApiError(data, 'Gagal memuat prediksi stok dari server.')
          );
        }
        if (Array.isArray(data.forecasts)) {
          setForecasts(data.forecasts);
        }
        if (data.meta) {
          setForecastMeta(data.meta);
        }
      } catch (err) {
        console.error('Failed to fetch stock forecasts:', err);
        setForecastMeta({
          source: 'fallback',
          cached: false,
          modelVersion: 'client-unavailable',
          generatedAt: new Date().toISOString(),
          aiServiceAvailable: false,
          message:
            'Layanan prediksi AI sedang tidak dapat dihubungi. Silakan muat ulang beberapa saat lagi.',
        });
      } finally {
        setIsForecastLoading(false);
      }
    },
    [currentUser]
  );

  const refreshPosData = useCallback(
    async (userOverride?: AuthUser | null) => {
      const effectiveUser = userOverride ?? currentUser;
      if (!effectiveUser) return;

      setIsLoading(true);
      try {
        const res = await fetch('/api/pos/bootstrap', { cache: 'no-store' });
        if (res.status === 401) {
          window.location.replace('/login');
          return;
        }
        const data = await res.json();
        if (!res.ok) {
          throw new Error(
            extractApiError(data, 'Gagal memuat data POS dari database.')
          );
        }
        applyBootstrapPayload(data);
        if (canViewForecast(effectiveUser.role)) {
          void refreshForecasts(false, effectiveUser);
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Gagal terhubung ke database.';
        setDbError(msg);
        console.error('Failed to bootstrap POS data:', err);
      } finally {
        setIsLoading(false);
      }
    },
    [applyBootstrapPayload, currentUser, refreshForecasts]
  );

  useEffect(() => {
    let active = true;

    async function initAuthAndBootstrap() {
      try {
        const meRes = await fetch('/api/auth/me', { cache: 'no-store' });
        const meData = (await meRes.json()) as {
          authenticated?: boolean;
          user?: AuthUser | null;
        };

        if (!active) return;

        if (!meRes.ok || !meData.authenticated || !meData.user) {
          setCurrentUser(null);
          setIsAuthLoading(false);
          setIsLoading(false);
          window.location.replace('/login');
          return;
        }

        const user = meData.user;
        setCurrentUser(user);
        setActiveTabState(ROLE_DEFAULT_TAB[user.role]);
        setIsAuthLoading(false);

        const res = await fetch('/api/pos/bootstrap', { cache: 'no-store' });
        if (!active) return;
        if (res.status === 401) {
          window.location.replace('/login');
          return;
        }
        const data = await res.json();
        if (!res.ok) {
          throw new Error(
            extractApiError(data, 'Gagal memuat data POS dari database.')
          );
        }
        if (active) {
          applyBootstrapPayload(data);
          if (canViewForecast(user.role)) {
            void refreshForecasts(false, user);
          }
        }
      } catch (err) {
        if (!active) return;
        const msg =
          err instanceof Error ? err.message : 'Gagal terhubung ke server.';
        setDbError(msg);
        console.error('Failed to initialize auth/POS data:', err);
      } finally {
        if (active) {
          setIsAuthLoading(false);
          setIsLoading(false);
        }
      }
    }

    void initAuthAndBootstrap();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setCurrentUser(null);
      setCart([]);
      window.location.replace('/login');
    }
  }, []);

  // Compute low stock items
  const lowStockAlerts = ingredients.filter(
    (ing) => (ing.availableStock ?? ing.stock) <= ing.minStock
  );

  // Calculate HPP for a menu recipe (matches backend hppService.calculateMenuHpp rounding)
  const calculateMenuHPP = (recipe: RecipeItem[]): number => {
    const total = recipe.reduce((acc, item) => {
      const ing = ingredients.find((i) => i.id === item.ingredientId);
      if (!ing) return acc;
      return acc + item.amount * ing.costPerUnit;
    }, 0);
    return Math.round(total * 100) / 100;
  };

  // Cart operations
  const addToCart = (menuItem: MenuItem, modifiers?: OrderItemModifiers) => {
    const normalized = normalizeModifiers(modifiers);
    const lineKey = buildCartLineKey(menuItem.id, normalized);
    setCart((prev) => {
      const existing = prev.find((i) => i.lineKey === lineKey);
      if (existing) {
        return prev.map((i) =>
          i.lineKey === lineKey
            ? { ...i, quantity: i.quantity + 1 }
            : i
        );
      }
      return [
        ...prev,
        {
          lineKey,
          menuItem,
          quantity: 1,
          ...(normalized ? { modifiers: normalized } : {}),
        },
      ];
    });
  };

  const removeFromCart = (lineKeyOrMenuId: string) => {
    setCart((prev) => {
      const hasExactLineKey = prev.some((i) => i.lineKey === lineKeyOrMenuId);
      if (hasExactLineKey) {
        return prev.filter((i) => i.lineKey !== lineKeyOrMenuId);
      }
      return prev.filter((i) => i.menuItem.id !== lineKeyOrMenuId);
    });
  };

  const updateCartQuantity = (lineKeyOrMenuId: string, delta: number) => {
    setCart((prev) => {
      const hasExactLineKey = prev.some((i) => i.lineKey === lineKeyOrMenuId);
      let matchedFallback = false;
      return prev
        .map((i) => {
          const isTarget = hasExactLineKey
            ? i.lineKey === lineKeyOrMenuId
            : !matchedFallback && i.menuItem.id === lineKeyOrMenuId;
          if (isTarget) {
            if (!hasExactLineKey) matchedFallback = true;
            const newQty = i.quantity + delta;
            return newQty > 0 ? { ...i, quantity: newQty } : null;
          }
          return i;
        })
        .filter((i): i is CartItem => i !== null);
    });
  };

  const updateCartItemModifiers = (
    lineKey: string,
    modifiers: OrderItemModifiers
  ) => {
    setCart((prev) => {
      const targetIndex = prev.findIndex((i) => i.lineKey === lineKey);
      if (targetIndex === -1) return prev;
      const target = prev[targetIndex];
      const normalized = normalizeModifiers(modifiers);
      const nextLineKey = buildCartLineKey(target.menuItem.id, normalized);

      if (nextLineKey === target.lineKey) {
        return prev.map((item, idx) =>
          idx === targetIndex
            ? {
                lineKey: nextLineKey,
                menuItem: item.menuItem,
                quantity: item.quantity,
                ...(normalized ? { modifiers: normalized } : {}),
              }
            : item
        );
      }

      const existingMergeIndex = prev.findIndex(
        (i, idx) => idx !== targetIndex && i.lineKey === nextLineKey
      );

      if (existingMergeIndex !== -1) {
        return prev
          .map((item, idx) =>
            idx === existingMergeIndex
              ? { ...item, quantity: item.quantity + target.quantity }
              : item
          )
          .filter((_, idx) => idx !== targetIndex);
      }

      return prev.map((item, idx) =>
        idx === targetIndex
          ? {
              lineKey: nextLineKey,
              menuItem: item.menuItem,
              quantity: item.quantity,
              ...(normalized ? { modifiers: normalized } : {}),
            }
          : item
      );
    });
  };

  const clearCart = () => setCart([]);

  // Checkout with atomic PostgreSQL transaction, Auto-BOM Deduction & Idempotency-Key
  const checkout = async (
    paymentMethod: 'cash' | 'qris' | 'transfer',
    cashierName?: string,
    orderType: 'Dine In' | 'Take Away' | 'Online Delivery' = 'Dine In',
    options?: { notes?: string; idempotencyKey?: string }
  ): Promise<{ success: boolean; message: string; order?: Order }> => {
    if (cart.length === 0) {
      return { success: false, message: 'Keranjang belanja masih kosong.' };
    }

    const idempotencyKey =
      options?.idempotencyKey?.trim() ||
      (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `pos-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
    const trimmedNotes = options?.notes?.trim();

    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          items: cart.map((c) => ({
            menuItemId: c.menuItem.id,
            quantity: c.quantity,
            ...(c.modifiers ? { modifiers: c.modifiers } : {}),
          })),
          paymentMethod,
          cashierName: cashierName || currentUser?.fullName || 'Staf Kasir Beska',
          orderType,
          ...(trimmedNotes ? { notes: trimmedNotes } : {}),
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        return {
          success: false,
          message: extractApiError(
            data,
            'Gagal menyimpan transaksi ke database.'
          ),
        };
      }

      if (data.ingredients) {
        setIngredients(data.ingredients);
      }
      if (data.order) {
        const incomingOrder: Order = data.order;
        const alreadyTracked = orders.some((o) => o.id === incomingOrder.id);
        if (!alreadyTracked) {
          setOrders((prev) =>
            prev.some((o) => o.id === incomingOrder.id)
              ? prev
              : [incomingOrder, ...prev].slice(0, 50)
          );
          setDashboardStats((prev) => ({
            totalRevenue: prev.totalRevenue + incomingOrder.totalAmount,
            totalHPP: prev.totalHPP + incomingOrder.totalHPP,
            completedOrdersCount: prev.completedOrdersCount + 1,
            totalOrdersCount: prev.totalOrdersCount + 1,
          }));
        }
      }
      clearCart();
      if (currentUser && canViewForecast(currentUser.role)) {
        void refreshForecasts(false);
      }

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

  const cancelOrder = async (
    orderId: string,
    reason?: string
  ): Promise<{
    success: boolean;
    message: string;
    order?: Order;
    restoredItems?: RestoredStockItem[];
    stockAction?: 'restored_physical' | 'released_reserve' | 'none';
  }> => {
    const existingOrder = orders.find((o) => o.id === orderId);
    const wasCompleted = existingOrder
      ? (existingOrder.status ?? 'COMPLETED') === 'COMPLETED'
      : true;
    const trimmedReason = reason?.trim();

    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(trimmedReason ? { reason: trimmedReason } : {}),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        return {
          success: false,
          message: extractApiError(data, 'Gagal membatalkan transaksi.'),
        };
      }

      if (data.order) {
        setOrders((prev) =>
          prev.map((o) => (o.id === data.order.id ? data.order : o))
        );
      }
      if (data.ingredients) {
        setIngredients(data.ingredients);
      }
      if (wasCompleted) {
        const revDelta = existingOrder?.totalAmount ?? data.order?.totalAmount ?? 0;
        const hppDelta = existingOrder?.totalHPP ?? data.order?.totalHPP ?? 0;
        setDashboardStats((prev) => ({
          ...prev,
          totalRevenue: Math.max(0, Math.round((prev.totalRevenue - revDelta) * 100) / 100),
          totalHPP: Math.max(0, Math.round((prev.totalHPP - hppDelta) * 100) / 100),
          completedOrdersCount: Math.max(0, prev.completedOrdersCount - 1),
        }));
      }
      if (currentUser && canViewForecast(currentUser.role)) {
        void refreshForecasts(false);
      }

      return {
        success: true,
        message:
          data.message || 'Transaksi berhasil dibatalkan.',
        order: data.order,
        restoredItems: Array.isArray(data.restoredItems) ? data.restoredItems : [],
        stockAction: data.stockAction,
      };
    } catch (err) {
      console.error('Cancel order error:', err);
      return {
        success: false,
        message: 'Koneksi ke server database gagal saat membatalkan transaksi.',
      };
    }
  };

  const completeOrder = async (
    orderId: string
  ): Promise<{
    success: boolean;
    message: string;
    order?: Order;
    deductedItems?: DeductedStockItem[];
    alreadyDeducted?: boolean;
  }> => {
    const existingOrder = orders.find((o) => o.id === orderId);
    const wasCompleted = existingOrder
      ? (existingOrder.status ?? 'COMPLETED') === 'COMPLETED'
      : false;

    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/complete`, {
        method: 'POST',
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        return {
          success: false,
          message: extractApiError(data, 'Gagal menyelesaikan pesanan.'),
        };
      }

      if (data.order) {
        setOrders((prev) =>
          prev.map((o) => (o.id === data.order.id ? data.order : o))
        );
      }
      if (data.ingredients) {
        setIngredients(data.ingredients);
      }
      if (!wasCompleted && data.order) {
        const revDelta = Number(data.order.totalAmount ?? existingOrder?.totalAmount ?? 0);
        const hppDelta = Number(data.order.totalHPP ?? existingOrder?.totalHPP ?? 0);
        setDashboardStats((prev) => ({
          ...prev,
          totalRevenue: Math.round((prev.totalRevenue + revDelta) * 100) / 100,
          totalHPP: Math.round((prev.totalHPP + hppDelta) * 100) / 100,
          completedOrdersCount: prev.completedOrdersCount + 1,
        }));
      }
      if (currentUser && canViewForecast(currentUser.role)) {
        void refreshForecasts(false);
      }

      return {
        success: true,
        message: data.message || 'Pesanan berhasil diselesaikan.',
        order: data.order,
        deductedItems: Array.isArray(data.deductedItems) ? data.deductedItems : [],
        alreadyDeducted: Boolean(data.alreadyDeducted),
      };
    } catch (err) {
      console.error('Complete order error:', err);
      return {
        success: false,
        message: 'Koneksi ke server database gagal saat menyelesaikan pesanan.',
      };
    }
  };

  // Stock Opname
  const performStockOpname = async (
    ingredientId: string,
    physicalStock: number,
    notes: string,
    performedBy?: string
  ) => {
    const res = await fetch(`/api/ingredients/${ingredientId}/opname`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        physicalStock,
        notes,
        performedBy: performedBy || currentUser?.fullName || 'Barista / PIC Cabang',
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(extractApiError(data, 'Gagal menyimpan stock opname.'));
    }
    if (data.ingredient) {
      setIngredients((prev) =>
        prev.map((i) => (i.id === ingredientId ? data.ingredient : i))
      );
    }
    if (data.opnameRecord) {
      setOpnameRecords((prev) => [data.opnameRecord, ...prev]);
    }
    void refreshForecasts(false);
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
      throw new Error(extractApiError(body, 'Gagal menambah bahan baku.'));
    }
    if (body.ingredient) {
      setIngredients((prev) => [...prev, body.ingredient]);
    }
    void refreshForecasts(false);
  };

  const updateIngredient = async (id: string, data: Partial<Ingredient>) => {
    const restData = { ...data };
    delete restData.stock;
    const res = await fetch(`/api/ingredients/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(restData),
    });
    const body = await res.json();
    if (!res.ok) {
      throw new Error(extractApiError(body, 'Gagal memperbarui bahan baku.'));
    }
    if (body.ingredient) {
      setIngredients((prev) =>
        prev.map((i) => (i.id === id ? body.ingredient : i))
      );
    }
    void refreshForecasts(false);
  };

  const deleteIngredient = async (id: string) => {
    const res = await fetch(`/api/ingredients/${id}`, { method: 'DELETE' });
    const body = await res.json();
    if (!res.ok) {
      throw new Error(extractApiError(body, 'Gagal menghapus bahan baku.'));
    }
    setIngredients((prev) => prev.filter((i) => i.id !== id));
    void refreshForecasts(false);
  };

  const restockIngredient = async (
    id: string,
    additionalQty: number,
    unitCost?: number
  ) => {
    const res = await fetch(`/api/ingredients/${id}/restock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: additionalQty,
        ...(unitCost !== undefined ? { unitCost } : {}),
        performedBy: currentUser?.fullName,
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      throw new Error(extractApiError(body, 'Gagal restock bahan baku.'));
    }
    if (body.ingredient) {
      setIngredients((prev) =>
        prev.map((i) => (i.id === id ? body.ingredient : i))
      );
    }
    void refreshForecasts(false);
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
      throw new Error(extractApiError(body, 'Gagal menambah menu baru.'));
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
      throw new Error(extractApiError(body, 'Gagal memperbarui menu.'));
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
      throw new Error(extractApiError(body, 'Gagal menghapus menu.'));
    }
    setMenuItems((prev) => prev.filter((m) => m.id !== id));
  };

  // Server-backed forecasts with initial local placeholder only before first API fetch completes
  const getAIForecasts = (): AIForecastItem[] => {
    if (forecasts.length > 0) {
      return forecasts;
    }
    return ingredients.map((ing) => {
      const avgDaily = dailyUsageByIngredient[ing.id] ?? 0;
      const available = ing.availableStock ?? ing.stock;
      const daysLeft =
        avgDaily > 0
          ? Math.max(0, Number((available / avgDaily).toFixed(1)))
          : null;

      let urgency: 'safe' | 'warning' | 'critical' = 'safe';
      if (available <= ing.minStock || (daysLeft !== null && daysLeft <= 2.5)) {
        urgency = 'critical';
      } else if (daysLeft !== null && daysLeft <= 5) {
        urgency = 'warning';
      }

      const targetQuantity = avgDaily * 10 + ing.minStock;
      const recommendedQty = Math.max(0, Math.ceil(targetQuantity - available));

      return {
        ingredientId: ing.id,
        ingredientName: ing.name,
        currentStock: available,
        unit: ing.unit,
        avgDailyUsage: avgDaily,
        daysUntilDepleted: daysLeft,
        recommendedRestockQty: recommendedQty,
        urgency,
        confidenceScore: null,
        source: 'fallback',
      };
    });
  };

  const resetToDefaultData = async (adminToken?: string) => {
    const headers: Record<string, string> = {};
    if (adminToken) {
      headers['x-admin-token'] = adminToken;
    }
    const res = await fetch('/api/pos/reset', { method: 'POST', headers });
    if (!res.ok) {
      const body = await res.json();
      throw new Error(extractApiError(body, 'Gagal mereset data.'));
    }
    setCart([]);
    await refreshPosData();
  };

  return (
    <AppContext.Provider
      value={{
        currentUser,
        isAuthLoading,
        allowedTabs,
        logout,
        ingredients,
        menuItems,
        orders,
        opnameRecords,
        dashboardStats,
        cart,
        activeTab,
        lowStockAlerts,
        isLoading,
        dbError,
        forecasts,
        forecastMeta,
        isForecastLoading,
        toasts,
        isMobileMenuOpen,
        setIsMobileMenuOpen,
        pushToast,
        updateToast,
        dismissToast,
        setActiveTab,
        refreshPosData,
        refreshForecasts,
        addToCart,
        removeFromCart,
        updateCartQuantity,
        updateCartItemModifiers,
        clearCart,
        calculateMenuHPP,
        checkout,
        cancelOrder,
        completeOrder,
        performStockOpname,
        addIngredient,
        updateIngredient,
        deleteIngredient,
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
