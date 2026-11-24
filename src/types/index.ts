export type IngredientCategory = 'coffee' | 'dairy' | 'sweetener' | 'flavor' | 'packaging' | 'other';

export interface Ingredient {
  id: string;
  name: string;
  category: IngredientCategory;
  stock: number; // Kuantitas stok saat ini
  unit: 'gr' | 'ml' | 'pcs';
  minStock: number; // Ambang batas minimum (safety stock)
  costPerUnit: number; // Biaya per satuan (Rp) untuk hitung HPP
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
  daysUntilDepleted: number; // Estimasi hari stok habis
  recommendedRestockQty: number; // Rekomendasi kuantitas restock ke pusat
  urgency: 'safe' | 'warning' | 'critical';
  confidenceScore: number;
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

