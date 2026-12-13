export type IngredientCategory = 'coffee' | 'dairy' | 'sweetener' | 'flavor' | 'packaging' | 'other';

export interface Ingredient {
  id: string;
  name: string;
  category: IngredientCategory;
  stock: number; // Kuantitas stok fisik saat ini
  reservedStock?: number; // Stok terkunci pesanan PAID_RESERVED / PROCESSING
  availableStock?: number; // physicalStock - reservedStock
  unit: 'gr' | 'ml' | 'pcs';
  minStock: number; // Ambang batas minimum (ROP statis)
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

export type ForecastUrgency = 'safe' | 'warning' | 'critical' | 'emergency';

export interface AIForecastItem {
  ingredientId: string;
  ingredientName: string;
  category: IngredientCategory;
  currentStock: number;
  reservedStock: number;
  availableStock: number;
  unit: 'gr' | 'ml' | 'pcs';
  avgDailyUsage: number;
  predNext1dP50: number;
  predLeadTimeP50: number;
  predLeadTimeP90: number;
  staticRop: number;
  dynamicRop: number;
  dynamicSafetyStock: number;
  shelfLifeDays: number;
  supplierLeadTimeDays: number;
  daysUntilDepleted: number; // Estimasi hari stok habis
  recommendedRestockQty: number; // Rekomendasi kuantitas restock (MOQ + Shelf-Life safe)
  moq: number;
  orderStep: number;
  unitCost: number;
  estimatedPoCostRp: number;
  estimatedOverstockSavingsRp: number;
  supplierId: string;
  supplierName: string;
  deliverySchedule: string;
  poScheduleAction: string;
  shelfLifeCapped: boolean;
  overstockRiskNote?: string | null;
  skuTestWapePct?: number | null;
  urgency: ForecastUrgency;
  confidenceScore: number;
}

export interface SupplierRecord {
  supplier_id: string;
  supplier_name: string;
  category_focus: IngredientCategory[];
  lead_time_days: number;
  delivery_schedule: string;
  contact_pic: string;
  contact_phone: string;
  notes: string;
}

export interface IngredientProcurementRule {
  category: IngredientCategory;
  supplier_id: string;
  moq: number;
  order_step: number;
  review_period_days: number;
  max_coverage_days: number;
}

export interface SupplierOrderGroup {
  supplierId: string;
  supplierName: string;
  deliverySchedule: string;
  ingredientCount: number;
  orderItemCount: number;
  urgentCount: number;
  totalEstimatedPoCostRp: number;
  whatsappDraft: string;
  items: AIForecastItem[];
}

export interface CategoryOrderGroup {
  category: IngredientCategory;
  ingredientCount: number;
  urgentCount: number;
  warningCount: number;
  safeCount: number;
  totalEstimatedPoCostRp: number;
  items: AIForecastItem[];
}

export interface HybridForecastSummary {
  totalIngredients: number;
  emergencyCount: number;
  criticalCount: number;
  warningCount: number;
  safeCount: number;
  totalEstimatedPoCostRp: number;
  estimatedOverstockSavingsRp: number;
  hybridNext1dWapePct: number | null;
  naiveNext1dWapePct: number | null;
  hybridLeadTimeWapePct: number | null;
  naiveLeadTimeWapePct: number | null;
  hybridLeadTimeP90CoveragePct: number | null;
}

export interface HybridForecastResponse {
  schemaVersion: string;
  modelVersion: string;
  modelArchitecture: string;
  generatedAt: string;
  forecastReferenceDate: string;
  sourceMode: 'ai_service_http' | 'hybrid_artifact_live_db' | 'fallback_baseline';
  valuationMethodDefault: 'moving_average' | 'fifo';
  summary: HybridForecastSummary;
  items: AIForecastItem[];
  byCategory: CategoryOrderGroup[];
  bySupplier: SupplierOrderGroup[];
  suppliers: SupplierRecord[];
  ingredientProcurement: Record<string, IngredientProcurementRule>;
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
}
