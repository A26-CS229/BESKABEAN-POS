'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import {
  Ingredient,
  MenuItem,
  Order,
  StockOpnameRecord,
  CartItem,
  AIForecastItem,
  RecipeItem,
} from '@/types';
import {
  INITIAL_INGREDIENTS,
  INITIAL_MENU_ITEMS,
  INITIAL_ORDERS,
  INITIAL_OPNAME_RECORDS,
} from '@/data/initialData';

interface AppContextType {
  ingredients: Ingredient[];
  menuItems: MenuItem[];
  orders: Order[];
  opnameRecords: StockOpnameRecord[];
  cart: CartItem[];
  activeTab: string;
  lowStockAlerts: Ingredient[];
  setActiveTab: (tab: string) => void;
  addToCart: (menuItem: MenuItem) => void;
  removeFromCart: (menuItemId: string) => void;
  updateCartQuantity: (menuItemId: string, delta: number) => void;
  clearCart: () => void;
  calculateMenuHPP: (recipe: RecipeItem[]) => number;
  checkout: (
    paymentMethod: 'cash' | 'qris' | 'transfer',
    cashierName?: string
  ) => { success: boolean; message: string; order?: Order };
  performStockOpname: (
    ingredientId: string,
    physicalStock: number,
    notes: string,
    performedBy?: string
  ) => void;
  addIngredient: (data: Omit<Ingredient, 'id'>) => void;
  updateIngredient: (id: string, data: Partial<Ingredient>) => void;
  restockIngredient: (id: string, additionalQty: number) => void;
  addMenuItem: (data: Omit<MenuItem, 'id'>) => void;
  updateMenuItem: (id: string, data: Partial<MenuItem>) => void;
  deleteMenuItem: (id: string) => void;
  getAIForecasts: () => AIForecastItem[];
  resetToDefaultData: () => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export function AppProvider({ children }: { children: ReactNode }) {
  const [ingredients, setIngredients] = useState<Ingredient[]>(INITIAL_INGREDIENTS);
  const [menuItems, setMenuItems] = useState<MenuItem[]>(INITIAL_MENU_ITEMS);
  const [orders, setOrders] = useState<Order[]>(INITIAL_ORDERS);
  const [opnameRecords, setOpnameRecords] = useState<StockOpnameRecord[]>(INITIAL_OPNAME_RECORDS);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [isClient, setIsClient] = useState(false);

  // Initialize from LocalStorage on client mount
  useEffect(() => {
    setIsClient(true);
    const storedIngredients = localStorage.getItem('beskabean_ingredients');
    const storedMenuItems = localStorage.getItem('beskabean_menu_items');
    const storedOrders = localStorage.getItem('beskabean_orders');
    const storedOpname = localStorage.getItem('beskabean_opname_records');

    if (storedIngredients) {
      try { setIngredients(JSON.parse(storedIngredients)); } catch {}
    }
    if (storedMenuItems) {
      try { setMenuItems(JSON.parse(storedMenuItems)); } catch {}
    }
    if (storedOrders) {
      try { setOrders(JSON.parse(storedOrders)); } catch {}
    }
    if (storedOpname) {
      try { setOpnameRecords(JSON.parse(storedOpname)); } catch {}
    }
  }, []);

  // Save to LocalStorage whenever state updates
  useEffect(() => {
    if (isClient) {
      localStorage.setItem('beskabean_ingredients', JSON.stringify(ingredients));
      localStorage.setItem('beskabean_menu_items', JSON.stringify(menuItems));
      localStorage.setItem('beskabean_orders', JSON.stringify(orders));
      localStorage.setItem('beskabean_opname_records', JSON.stringify(opnameRecords));
    }
  }, [ingredients, menuItems, orders, opnameRecords, isClient]);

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

  // Checkout with Auto-BOM Deduction
  const checkout = (
    paymentMethod: 'cash' | 'qris' | 'transfer',
    cashierName: string = 'Staf Kasir Beska'
  ) => {
    if (cart.length === 0) {
      return { success: false, message: 'Keranjang belanja masih kosong.' };
    }

    // 1. Calculate required ingredients across all items in cart
    const requiredUsage: Record<string, number> = {};

    for (const item of cart) {
      for (const recipeItem of item.menuItem.recipe) {
        const currentNeeded = requiredUsage[recipeItem.ingredientId] || 0;
        requiredUsage[recipeItem.ingredientId] = currentNeeded + recipeItem.amount * item.quantity;
      }
    }

    // 2. Validate stock availability
    for (const [ingId, needed] of Object.entries(requiredUsage)) {
      const ing = ingredients.find((i) => i.id === ingId);
      if (!ing) {
        return { success: false, message: `Bahan baku dengan ID ${ingId} tidak ditemukan.` };
      }
      if (ing.stock < needed) {
        return {
          success: false,
          message: `Stok tidak cukup! "${ing.name}" tersisa ${ing.stock} ${ing.unit}, dibutuhkan ${needed} ${ing.unit}.`,
        };
      }
    }

    // 3. Deduct stock automatically
    const updatedIngredients = ingredients.map((ing) => {
      const needed = requiredUsage[ing.id] || 0;
      if (needed > 0) {
        return {
          ...ing,
          stock: Math.max(0, ing.stock - needed),
        };
      }
      return ing;
    });

    // 4. Create Order Object
    let totalAmount = 0;
    let totalHPP = 0;

    const orderItems = cart.map((item) => {
      const subtotal = item.menuItem.price * item.quantity;
      const hppPerUnit = calculateMenuHPP(item.menuItem.recipe);
      totalAmount += subtotal;
      totalHPP += hppPerUnit * item.quantity;

      return {
        menuItemId: item.menuItem.id,
        menuItemName: item.menuItem.name,
        quantity: item.quantity,
        unitPrice: item.menuItem.price,
        subtotal,
        hppPerUnit,
      };
    });

    const now = new Date();
    const formattedDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;

    const newOrder: Order = {
      id: `ORD-${Date.now().toString().slice(-6)}`,
      timestamp: formattedDate,
      items: orderItems,
      totalAmount,
      totalHPP,
      paymentMethod,
      cashierName,
    };

    // 5. Update State
    setIngredients(updatedIngredients);
    setOrders((prev) => [newOrder, ...prev]);
    clearCart();

    return {
      success: true,
      message: 'Transaksi berhasil disimpan dan stok bahan baku otomatis dipotong!',
      order: newOrder,
    };
  };

  // Stock Opname
  const performStockOpname = (
    ingredientId: string,
    physicalStock: number,
    notes: string,
    performedBy: string = 'Barista / PIC Cabang'
  ) => {
    const ing = ingredients.find((i) => i.id === ingredientId);
    if (!ing) return;

    const difference = physicalStock - ing.stock;
    const now = new Date();
    const formattedDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const newOpnameRecord: StockOpnameRecord = {
      id: `OPN-${Date.now().toString().slice(-6)}`,
      date: formattedDate,
      ingredientId,
      ingredientName: ing.name,
      unit: ing.unit,
      systemStock: ing.stock,
      physicalStock,
      difference,
      notes: notes || (difference === 0 ? 'Sesuai (Match)' : 'Penyesuaian stok opname'),
      performedBy,
    };

    // Update ingredient stock to physical count
    setIngredients((prev) =>
      prev.map((i) => (i.id === ingredientId ? { ...i, stock: physicalStock } : i))
    );
    setOpnameRecords((prev) => [newOpnameRecord, ...prev]);
  };

  // Ingredient Management
  const addIngredient = (data: Omit<Ingredient, 'id'>) => {
    const newIng: Ingredient = {
      ...data,
      id: `ing-${Date.now()}`,
    };
    setIngredients((prev) => [...prev, newIng]);
  };

  const updateIngredient = (id: string, data: Partial<Ingredient>) => {
    setIngredients((prev) => prev.map((i) => (i.id === id ? { ...i, ...data } : i)));
  };

  const restockIngredient = (id: string, additionalQty: number) => {
    const today = new Date().toISOString().split('T')[0];
    setIngredients((prev) =>
      prev.map((i) =>
        i.id === id
          ? {
              ...i,
              stock: i.stock + additionalQty,
              lastRestockDate: today,
            }
          : i
      )
    );
  };

  // Menu Item Management
  const addMenuItem = (data: Omit<MenuItem, 'id'>) => {
    const newMenu: MenuItem = {
      ...data,
      id: `menu-${Date.now()}`,
    };
    setMenuItems((prev) => [...prev, newMenu]);
  };

  const updateMenuItem = (id: string, data: Partial<MenuItem>) => {
    setMenuItems((prev) => prev.map((m) => (m.id === id ? { ...m, ...data } : m)));
  };

  const deleteMenuItem = (id: string) => {
    setMenuItems((prev) => prev.filter((m) => m.id !== id));
  };

  // AI Forecasting
  const getAIForecasts = (): AIForecastItem[] => {
    // Model baseline: calculate consumption rates
    const baselineDailyUsage: Record<string, number> = {
      'ing-1': 550, // 550 gr beans per day (~30 cups)
      'ing-2': 3200, // 3.2L milk per day
      'ing-3': 500, // 500ml gula aren
      'ing-4': 250, // 250gr krimer
      'ing-5': 300, // 300ml karamel
      'ing-6': 90, // 90gr matcha
      'ing-7': 35, // 35 cups
      'ing-8': 35, // 35 lids
    };

    return ingredients.map((ing) => {
      const avgDaily = baselineDailyUsage[ing.id] || Math.max(10, Math.round(ing.minStock / 5));
      const daysLeft = Math.max(0, Number((ing.stock / avgDaily).toFixed(1)));

      let urgency: 'safe' | 'warning' | 'critical' = 'safe';
      if (daysLeft <= 2.5 || ing.stock <= ing.minStock) {
        urgency = 'critical';
      } else if (daysLeft <= 5) {
        urgency = 'warning';
      }

      // Restock calculation: target 14 days of inventory + safety stock buffer
      const targetDays = 14;
      const targetQuantity = avgDaily * targetDays + ing.minStock;
      const recommendedQty = Math.max(0, Math.ceil(targetQuantity - ing.stock));

      return {
        ingredientId: ing.id,
        ingredientName: ing.name,
        currentStock: ing.stock,
        unit: ing.unit,
        avgDailyUsage: avgDaily,
        daysUntilDepleted: daysLeft,
        recommendedRestockQty: recommendedQty,
        urgency,
        confidenceScore: 0.92,
      };
    });
  };

  const resetToDefaultData = () => {
    setIngredients(INITIAL_INGREDIENTS);
    setMenuItems(INITIAL_MENU_ITEMS);
    setOrders(INITIAL_ORDERS);
    setOpnameRecords(INITIAL_OPNAME_RECORDS);
    setCart([]);
    localStorage.removeItem('beskabean_ingredients');
    localStorage.removeItem('beskabean_menu_items');
    localStorage.removeItem('beskabean_orders');
    localStorage.removeItem('beskabean_opname_records');
  };

  return (
    <AppContext.Provider
      value={{
        ingredients,
        menuItems,
        orders,
        opnameRecords,
        cart,
        activeTab,
        lowStockAlerts,
        setActiveTab,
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

