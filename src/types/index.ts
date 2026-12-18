export type IngredientCategory = 'coffee' | 'dairy' | 'sweetener' | 'flavor' | 'packaging' | 'other';
export type IngredientStockStatus = 'AMAN' | 'MENIPIS' | 'HABIS';

export interface Ingredient {
  id: string;
  name: string;
  category: IngredientCategory;
  stock: number; // Kuantitas stok fisik saat ini
  reservedStock?: number; // Stok terkunci untuk pesanan aktif
  availableStock?: number; // physical_stock - reserved_stock
  status?: IngredientStockStatus;
  unit: 'gr' | 'ml' | 'pcs';
  minStock: number; // Ambang batas minimum (ROP / safety stock)
  costPerUnit: number; // Biaya per satuan (Rp) untuk hitung HPP
  supplierLeadTimeDays?: number;
  lastRestockDate: string;
}

export interface RecipeItem {
  ingredientId: string;
  amount: number; // Takaran pemakaian per cup
}

export interface MenuItem {
  id: string;
  name: string;
  category: 'Signature Coffee' | 'Classic Coffee' | 'Non-Coffee' | 'Snack';
  price: number; // Harga jual (Rp)
  recipe: RecipeItem[]; // Komposisi bahan (BOM - Bill of Materials)
  imageUrl?: string;
  available: boolean;
  description?: string;
  hppPerUnit?: number;
  grossMargin?: number;
  marginPct?: number;
}

export interface CartItem {
  menuItem: MenuItem;
  quantity: number;
}

export interface OrderItem {
  menuItemId: string;
  menuItemName: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  hppPerUnit: number;
}

export interface Order {
  id: string;
  timestamp: string;
  items: OrderItem[];
  totalAmount: number;
  totalHPP: number;
  paymentMethod: 'cash' | 'qris' | 'transfer';
  cashierName: string;
  notes?: string;
}

export interface StockOpnameRecord {
  id: string;
  date: string;
  ingredientId: string;
  ingredientName: string;
  unit: 'gr' | 'ml' | 'pcs';
  systemStock: number; // Stok yang tercatat di sistem
  physicalStock: number; // Hasil hitung fisik di lapangan
  difference: number; // Selisih (fisik - sistem)
  notes: string;
  performedBy: string;
}

export interface AIForecastItem {
  ingredientId: string;
  ingredientName: string;
  currentStock: number;
  unit: 'gr' | 'ml' | 'pcs';
  avgDailyUsage: number;
  daysUntilDepleted: number | null; // Estimasi hari stok habis (null jika pemakaian 0)
  stockoutDate?: string | null;
  recommendedRestockQty: number; // Rekomendasi kuantitas restock ke pusat
  urgency: 'safe' | 'warning' | 'critical';
  confidenceScore: number | null; // null untuk fallback berbasis rumus
  source?: 'ml' | 'fallback';
  modelVersion?: string;
}

export interface ForecastMeta {
  source: 'ml' | 'fallback';
  cached: boolean;
  modelVersion: string;
  generatedAt: string;
  aiServiceAvailable: boolean;
  message: string;
}

export interface LowStockAlertItem {
  ingredientId: string;
  ingredientName: string;
  unit: 'gr' | 'ml' | 'pcs';
  currentStock: number;
  availableStock: number;
  minStock: number;
  status: IngredientStockStatus;
  severity: 'warning' | 'critical';
  daysUntilDepleted?: number | null;
  recommendedRestockQty?: number;
  reason: string;
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  status?: 'sent' | 'error';
}

export interface ToastNotification {
  id: string;
  status: 'processing' | 'success' | 'error' | 'info';
  title: string;
  message?: string;
}
