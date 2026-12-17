'use client';

import React, { useState } from 'react';
import { useApp } from '@/context/AppContext';
import { canViewFullOwnerDashboard } from '@/lib/auth/roles';
import type { Order } from '@/types';
import {
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Search,
  Coffee,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Printer,
  Copy,
  Check,
} from 'lucide-react';
import {
  formatReceiptWhatsApp,
  PAYMENT_METHOD_RECEIPT_LABELS,
  printThermalReceipt,
  type ReceiptPaperWidth,
} from '@/lib/pos-receipt';

function generateCheckoutIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `pos-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function MenuThumbnail({ name, src }: { name: string; src?: string }) {
  const [hasError, setHasError] = useState(false);

  // If no image provided or failed to load, show clean "No Image" placeholder as in user reference
  if (!src || hasError) {
    return (
      <div className="w-full aspect-square bg-slate-100 flex flex-col items-center justify-center text-slate-600 p-3 text-center rounded-t-xl select-none border-b border-slate-100">
        <div className="h-9 w-9 rounded-lg bg-slate-200/80 flex items-center justify-center mb-1.5 text-slate-500">
          <ImageIcon className="h-5 w-5" aria-hidden="true" />
        </div>
        <span className="text-xs text-slate-600 font-medium">Tanpa Foto</span>
      </div>
    );
  }

  return (
    <div className="w-full aspect-square relative overflow-hidden rounded-t-xl bg-slate-100 border-b border-slate-100">
      <img
        src={src}
        alt={name}
        onError={() => setHasError(true)}
        className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
      />
    </div>
  );
}

export default function POSView() {
  const {
    currentUser,
    menuItems,
    ingredients,
    cart,
    addToCart,
    removeFromCart,
    updateCartQuantity,
    clearCart,
    checkout,
    calculateMenuHPP,
  } = useApp();

  const canSeeHpp = currentUser
    ? canViewFullOwnerDashboard(currentUser.role)
    : false;

  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('');
  const [orderType, setOrderType] = useState<'Dine In' | 'Take Away' | 'Online Delivery'>('Dine In');
  const [cashGiven, setCashGiven] = useState<number>(0);
  const [showBOMDetails, setShowBOMDetails] = useState<boolean>(false);

  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'qris' | 'transfer'>('qris');
  const [cashierName, setCashierName] = useState<string>(
    currentUser?.fullName || 'Barista Anas'
  );
  const [checkoutResult, setCheckoutResult] = useState<{
    order?: Order;
    message?: string;
    orderType?: 'Dine In' | 'Take Away' | 'Online Delivery';
    customerName?: string;
    cashGiven?: number;
    cashChange?: number;
  } | null>(null);
  const [receiptPaperWidth, setReceiptPaperWidth] = useState<ReceiptPaperWidth>('58mm');
  const [receiptCopied, setReceiptCopied] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const checkoutAttemptRef = React.useRef<{ signature: string; key: string } | null>(null);

  const categories = [
    { id: 'All', label: 'All Items' },
    { id: 'Signature Coffee', label: 'Signature Coffee' },
    { id: 'Classic Coffee', label: 'Classic Coffee' },
    { id: 'Non-Coffee', label: 'Non-Coffee' },
    { id: 'Snack', label: 'Snack' },
  ];

  const filteredMenu = menuItems.filter((m) => {
    if (!m.available) return false;
    const matchesCategory = selectedCategory === 'All' || m.category === selectedCategory;
    const matchesSearch =
      m.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (m.description && m.description.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchesCategory && matchesSearch;
  });

  // Calculate cart totals
  const totalAmount = cart.reduce(
    (sum, item) => sum + item.menuItem.price * item.quantity,
    0
  );
  const totalHPP = cart.reduce(
    (sum, item) =>
      sum + calculateMenuHPP(item.menuItem.recipe) * item.quantity,
    0
  );

  // Compute total ingredients to be deducted
  const previewDeductions: { name: string; amount: number; unit: string; current: number }[] = [];
  const deductionMap: Record<string, number> = {};

  for (const item of cart) {
    for (const r of item.menuItem.recipe) {
      deductionMap[r.ingredientId] =
        (deductionMap[r.ingredientId] || 0) + r.amount * item.quantity;
    }
  }

  for (const [id, needed] of Object.entries(deductionMap)) {
    const ing = ingredients.find((i) => i.id === id);
    if (ing) {
      previewDeductions.push({
        name: ing.name,
        amount: needed,
        unit: ing.unit,
        current: ing.stock,
      });
    }
  }

  const handleCheckout = async () => {
    if (isSubmitting) return;
    if (paymentMethod === 'cash' && cashGiven < totalAmount) {
      setErrorMessage(
        `Uang tunai diterima (Rp ${cashGiven.toLocaleString('id-ID')}) kurang dari total tagihan (Rp ${totalAmount.toLocaleString('id-ID')}).`
      );
      return;
    }

    setErrorMessage(null);
    setIsSubmitting(true);

    const cartSignature = JSON.stringify({
      items: cart.map((c) => [c.menuItem.id, c.quantity]),
      paymentMethod,
      orderType,
      customerName: customerName.trim(),
      cashierName,
    });
    if (!checkoutAttemptRef.current || checkoutAttemptRef.current.signature !== cartSignature) {
      checkoutAttemptRef.current = {
        signature: cartSignature,
        key: generateCheckoutIdempotencyKey(),
      };
    }

    try {
      const trimmedCustomer = customerName.trim();
      const res = await checkout(paymentMethod, cashierName, orderType, {
        notes: trimmedCustomer ? `Pelanggan: ${trimmedCustomer}` : undefined,
        idempotencyKey: checkoutAttemptRef.current.key,
      });
      if (res.success && res.order) {
        checkoutAttemptRef.current = null;
        setCheckoutResult({
          order: res.order,
          message: res.message,
          orderType,
          customerName: trimmedCustomer || undefined,
          cashGiven: paymentMethod === 'cash' ? cashGiven : undefined,
          cashChange: paymentMethod === 'cash' ? Math.max(0, cashGiven - res.order.totalAmount) : undefined,
        });
        setReceiptCopied(false);
        setCustomerName('');
        setCashGiven(0);
      } else {
        setErrorMessage(res.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const cashChange = Math.max(0, cashGiven - totalAmount);

  React.useEffect(() => {
    if (!checkoutResult) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCheckoutResult(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [checkoutResult]);

  return (
    <div className="space-y-5">
      {/* Top Header: Search & Cashier selection */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-1">
          <div className="relative w-full sm:w-80">
            <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-slate-500" aria-hidden="true" />
            <input
              type="text"
              aria-label="Cari menu"
              placeholder="Cari menu kopi atau makanan..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-slate-900 focus:outline-none"
            />
          </div>
          <span className="text-sm font-medium text-slate-600 hidden md:inline shrink-0 tabular-nums">
            {filteredMenu.length} Menu Tersedia
          </span>
        </div>

        <div className="flex items-center gap-2 text-sm">
          <label htmlFor="pos-cashier" className="text-slate-600 font-medium">
            Kasir:
          </label>
          <select
            id="pos-cashier"
            value={cashierName}
            onChange={(e) => setCashierName(e.target.value)}
            className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-slate-900 focus:outline-none"
          >
            {currentUser?.fullName &&
              !['Barista Anas', 'Staf Kasir 1', 'Staf Barista 2'].includes(
                currentUser.fullName
              ) && (
                <option value={currentUser.fullName}>{currentUser.fullName}</option>
              )}
            <option value="Barista Anas">Barista Anas (PIC)</option>
            <option value="Staf Kasir 1">Staf Kasir 1</option>
            <option value="Staf Barista 2">Staf Barista 2</option>
          </select>
        </div>
      </div>

      {/* Main Tablet-Style POS Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Section: Category Bar + Readable Product Grid */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4">
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => {
              const isSelected = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`min-h-[44px] px-4 py-2.5 rounded-xl border text-sm font-semibold transition text-center ${
                    isSelected
                      ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300'
                  }`}
                >
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
            {filteredMenu.map((menu) => {
              const isOutOfStock = menu.recipe.some((r) => {
                const ing = ingredients.find((i) => i.id === r.ingredientId);
                if (!ing) return true;
                const avail = ing.availableStock ?? ing.stock;
                const alreadyReservedInCart = deductionMap[r.ingredientId] || 0;
                return avail - alreadyReservedInCart < r.amount;
              });

              const cartQty = cart.find((c) => c.menuItem.id === menu.id)?.quantity || 0;

              return (
                <button
                  key={menu.id}
                  type="button"
                  disabled={isOutOfStock}
                  onClick={() => addToCart(menu)}
                  className={`group relative text-left rounded-xl border transition flex flex-col justify-between overflow-hidden bg-white shadow-2xs active:scale-[0.98] ${
                    isOutOfStock
                      ? 'opacity-55 border-slate-200'
                      : cartQty > 0
                      ? 'border-slate-900 ring-2 ring-slate-900/15'
                      : 'border-slate-200 hover:border-slate-400'
                  }`}
                >
                  {/* Badge Qty if in cart */}
                  {cartQty > 0 && (
                    <span className="absolute top-2 right-2 z-10 flex h-6 min-w-6 px-2 items-center justify-center rounded-full bg-slate-900 text-white text-xs font-bold shadow-sm tabular-nums">
                      {cartQty}
                    </span>
                  )}

                  {/* Out of stock label */}
                  {isOutOfStock && (
                    <span className="absolute top-2 left-2 z-10 rounded-md bg-rose-600 text-white text-xs font-bold px-2 py-0.5 shadow-sm">
                      Habis
                    </span>
                  )}

                  {/* Image or No-Image Placeholder */}
                  <MenuThumbnail name={menu.name} src={menu.imageUrl} />

                  {/* Readable Bottom Info */}
                  <div className="p-3 bg-white w-full space-y-1">
                    <p className="font-semibold text-slate-900 text-sm line-clamp-2 leading-snug">
                      {menu.name}
                    </p>
                    <p className="font-bold text-slate-900 text-sm tabular-nums">
                      Rp {menu.price.toLocaleString('id-ID')}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Section: Billing Panel */}
        <div className="lg:col-span-5 xl:col-span-4 card-soft rounded-2xl p-5 flex flex-col justify-between min-h-[540px] sticky top-20">
          <div className="space-y-4">
            {/* Header: Customer & Channel selector */}
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-200 gap-2">
              <div className="flex-1 min-w-0">
                <input
                  type="text"
                  aria-label="Nama pelanggan atau meja"
                  placeholder="Nama pelanggan / meja (opsional)"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full min-h-[40px] text-sm font-medium text-slate-900 placeholder:text-slate-500 bg-transparent border-0 p-0 focus:outline-none focus:ring-0"
                />
              </div>

              <select
                aria-label="Kanal pesanan"
                value={orderType}
                onChange={(e) =>
                  setOrderType(
                    e.target.value as 'Dine In' | 'Take Away' | 'Online Delivery'
                  )
                }
                className="min-h-[40px] text-sm font-medium text-slate-800 bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 focus:border-slate-900 focus:outline-none"
              >
                <option value="Dine In">Dine In</option>
                <option value="Take Away">Take Away</option>
                <option value="Online Delivery">Online Delivery</option>
              </select>
            </div>

            {/* Error Message */}
            {errorMessage && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-900 flex items-start gap-2"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Cart Itemized List */}
            {cart.length === 0 ? (
              <div className="py-12 text-center text-slate-600 space-y-2">
                <Coffee className="h-9 w-9 mx-auto stroke-1.5 text-slate-400" aria-hidden="true" />
                <p className="text-sm font-semibold text-slate-700">Keranjang masih kosong</p>
                <p className="text-xs text-slate-600">Pilih menu di sebelah kiri untuk mulai mencatat pesanan</p>
              </div>
            ) : (
              <div className="space-y-3 max-h-64 overflow-y-auto pr-1 divide-y divide-slate-100">
                {cart.map((item) => {
                  const isIncrementDisabled = item.menuItem.recipe.some((r) => {
                    const ing = ingredients.find((i) => i.id === r.ingredientId);
                    if (!ing) return true;
                    const avail = ing.availableStock ?? ing.stock;
                    const alreadyReservedInCart = deductionMap[r.ingredientId] || 0;
                    return avail - alreadyReservedInCart < r.amount;
                  });

                  return (
                  <div
                    key={item.menuItem.id}
                    className="pt-3 first:pt-0 space-y-2 text-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-900 leading-snug break-words">
                          {item.menuItem.name}
                        </p>
                        <p className="text-xs text-slate-600 tabular-nums mt-0.5">
                          @ Rp {item.menuItem.price.toLocaleString('id-ID')}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label={`Hapus ${item.menuItem.name}`}
                        onClick={() => removeFromCart(item.menuItem.id)}
                        className="h-8 w-8 shrink-0 flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`Kurangi ${item.menuItem.name}`}
                          onClick={() => updateCartQuantity(item.menuItem.id, -1)}
                          className="h-8 w-8 rounded-lg bg-slate-100 text-slate-800 hover:bg-slate-200 flex items-center justify-center font-bold"
                        >
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <span className="w-7 text-center font-bold text-slate-900 text-sm tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Tambah ${item.menuItem.name}`}
                          disabled={isIncrementDisabled}
                          onClick={() => updateCartQuantity(item.menuItem.id, 1)}
                          className="h-8 w-8 rounded-lg bg-slate-100 text-slate-800 hover:bg-slate-200 disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-slate-100 flex items-center justify-center font-bold"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <span className="text-right font-bold text-slate-900 text-sm font-mono tabular-nums whitespace-nowrap">
                        Rp {(item.menuItem.price * item.quantity).toLocaleString('id-ID')}
                      </span>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}

            {/* Collapsible BOM Auto-Cut Preview */}
            {previewDeductions.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2 text-sm">
                <button
                  type="button"
                  aria-expanded={showBOMDetails}
                  onClick={() => setShowBOMDetails(!showBOMDetails)}
                  className="w-full flex items-center justify-between text-xs font-semibold text-slate-800 text-left min-h-[32px]"
                >
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-slate-600" aria-hidden="true" />
                    <span>Bahan terpotong otomatis ({previewDeductions.length} item)</span>
                  </div>
                  {showBOMDetails ? (
                    <ChevronUp className="h-4 w-4 text-slate-600" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-slate-600" aria-hidden="true" />
                  )}
                </button>

                {showBOMDetails && (
                  <div className="space-y-1.5 text-xs text-slate-700 pt-2 border-t border-slate-200 max-h-32 overflow-y-auto">
                    {previewDeductions.map((d) => (
                      <div key={d.name} className="flex justify-between items-center">
                        <span className="truncate pr-2">{d.name}</span>
                        <span className="font-mono font-semibold tabular-nums">
                          -{d.amount} {d.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bottom Billing Summary & Action Button */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            {/* Calculation rows */}
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="tabular-nums">Rp {totalAmount.toLocaleString('id-ID')}</span>
              </div>
              {canSeeHpp && (
                <div className="flex justify-between text-slate-600">
                  <span>Estimasi HPP</span>
                  <span className="tabular-nums">Rp {totalHPP.toLocaleString('id-ID')}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-base text-slate-900 pt-2 border-t border-slate-200">
                <span>Total Bayar</span>
                <span className="font-mono tabular-nums">
                  Rp {totalAmount.toLocaleString('id-ID')}
                </span>
              </div>
            </div>

            {/* Clear & Payment Method Selector */}
            {cart.length > 0 && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMethod('qris');
                      setErrorMessage(null);
                    }}
                    className={`min-h-[42px] py-2 px-2 rounded-xl border text-sm font-medium transition text-center ${
                      paymentMethod === 'qris'
                        ? 'border-slate-900 bg-slate-900 text-white font-semibold'
                        : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    QRIS
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMethod('cash');
                      setErrorMessage(null);
                    }}
                    className={`min-h-[42px] py-2 px-2 rounded-xl border text-sm font-medium transition text-center ${
                      paymentMethod === 'cash'
                        ? 'border-slate-900 bg-slate-900 text-white font-semibold'
                        : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Tunai
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMethod('transfer');
                      setErrorMessage(null);
                    }}
                    className={`min-h-[42px] py-2 px-2 rounded-xl border text-sm font-medium transition text-center ${
                      paymentMethod === 'transfer'
                        ? 'border-slate-900 bg-slate-900 text-white font-semibold'
                        : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Transfer
                  </button>
                </div>

                {/* Cash Calculator if Payment Method is Cash */}
                {paymentMethod === 'cash' && (
                  <div className="rounded-xl bg-slate-50 p-3 border border-slate-200 space-y-2.5 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="pos-cash-given" className="text-slate-700 font-medium">
                        Uang Diterima:
                      </label>
                      <input
                        id="pos-cash-given"
                        type="number"
                        min={0}
                        value={cashGiven || ''}
                        onChange={(e) => {
                          const parsed = parseFloat(e.target.value);
                          setCashGiven(Number.isFinite(parsed) ? Math.max(0, parsed) : 0);
                        }}
                        placeholder="Rp 0"
                        className="w-32 min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-right font-mono text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-1.5 justify-end">
                      <button
                        type="button"
                        onClick={() => setCashGiven(totalAmount)}
                        className="min-h-[34px] rounded-lg bg-white border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                      >
                        Uang Pas
                      </button>
                      <button
                        type="button"
                        onClick={() => setCashGiven(50000)}
                        className="min-h-[34px] rounded-lg bg-white border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                      >
                        50rb
                      </button>
                      <button
                        type="button"
                        onClick={() => setCashGiven(100000)}
                        className="min-h-[34px] rounded-lg bg-white border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                      >
                        100rb
                      </button>
                    </div>
                    <div className="flex justify-between items-center text-sm pt-2 border-t border-slate-200">
                      <span className="text-slate-600 font-medium">Kembalian:</span>
                      <span className="text-emerald-700 font-mono font-bold tabular-nums">
                        Rp {cashChange.toLocaleString('id-ID')}
                      </span>
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={clearCart}
                    className="w-1/3 min-h-[48px] py-2.5 text-sm font-semibold text-slate-700 hover:text-slate-900 hover:bg-slate-50 border border-slate-300 rounded-xl"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleCheckout}
                    disabled={isSubmitting}
                    className="w-2/3 min-h-[48px] py-3 rounded-xl bg-slate-900 text-white font-semibold text-sm hover:bg-slate-800 disabled:opacity-60 transition shadow-xs flex items-center justify-center gap-1.5 tabular-nums"
                  >
                    <span>
                      {isSubmitting
                        ? 'Menyimpan...'
                        : `Charge Rp ${totalAmount.toLocaleString('id-ID')}`}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Checkout Receipt Modal */}
      {checkoutResult && checkoutResult.order && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-5">
            <div className="text-center space-y-1.5">
              <div className="h-12 w-12 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto mb-2 border border-emerald-200">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <h3 className="font-bold text-base text-slate-900">
                Transaksi Sukses & Stok Terpotong!
              </h3>
              <p className="text-xs text-slate-600 font-mono tabular-nums">
                {checkoutResult.order.id} &bull; {checkoutResult.order.timestamp}
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 p-4 border border-slate-200 text-sm space-y-2.5">
              <div className="grid grid-cols-2 gap-y-1 text-xs text-slate-600 pb-2.5 border-b border-slate-200">
                <span>Kasir</span>
                <span className="text-right font-semibold text-slate-900 truncate">
                  {checkoutResult.order.cashierName}
                </span>
                {checkoutResult.orderType && (
                  <>
                    <span>Tipe Order</span>
                    <span className="text-right font-semibold text-slate-900">
                      {checkoutResult.orderType}
                    </span>
                  </>
                )}
                {checkoutResult.customerName && (
                  <>
                    <span>Pelanggan</span>
                    <span className="text-right font-semibold text-slate-900 truncate">
                      {checkoutResult.customerName}
                    </span>
                  </>
                )}
                <span>Metode Bayar</span>
                <span className="text-right font-semibold text-slate-900">
                  {PAYMENT_METHOD_RECEIPT_LABELS[checkoutResult.order.paymentMethod]}
                </span>
              </div>

              <div className="flex justify-between text-slate-600 font-semibold border-b border-slate-200 pb-2 text-xs uppercase tracking-wide">
                <span>Rincian Menu</span>
                <span>Subtotal</span>
              </div>
              {checkoutResult.order.items.map((it) => (
                <div key={it.menuItemId} className="flex justify-between text-sm">
                  <span className="font-medium text-slate-900">
                    {it.quantity}x {it.menuItemName}
                  </span>
                  <span className="font-mono text-slate-900 tabular-nums">
                    Rp {it.subtotal.toLocaleString('id-ID')}
                  </span>
                </div>
              ))}
              <div className="border-t border-slate-200 pt-2.5 flex justify-between font-bold text-slate-900 text-base">
                <span>Total Bayar</span>
                <span className="font-mono tabular-nums">
                  Rp {checkoutResult.order.totalAmount.toLocaleString('id-ID')}
                </span>
              </div>
              {checkoutResult.order.paymentMethod === 'cash' &&
                typeof checkoutResult.cashGiven === 'number' &&
                checkoutResult.cashGiven > 0 && (
                  <div className="pt-2 border-t border-slate-200 space-y-1 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>Tunai Diterima</span>
                      <span className="font-mono tabular-nums text-slate-900">
                        Rp {checkoutResult.cashGiven.toLocaleString('id-ID')}
                      </span>
                    </div>
                    <div className="flex justify-between font-bold text-emerald-700">
                      <span>Kembalian</span>
                      <span className="font-mono tabular-nums">
                        Rp {(checkoutResult.cashChange ?? 0).toLocaleString('id-ID')}
                      </span>
                    </div>
                  </div>
                )}
            </div>

            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-900 flex items-start gap-2.5">
              <Sparkles className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <strong>Stok terpotong otomatis:</strong> Bahan baku sesuai resep sudah dikurangi dari inventori.
              </div>
            </div>

            {/* Print & Copy Receipt Controls */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                <span className="font-semibold">Ukuran Kertas Thermal</span>
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
                  {(['58mm', '80mm'] as const).map((width) => (
                    <button
                      key={width}
                      type="button"
                      onClick={() => setReceiptPaperWidth(width)}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                        receiptPaperWidth === width
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {width}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!checkoutResult.order) return;
                    printThermalReceipt(
                      {
                        order: checkoutResult.order,
                        orderType: checkoutResult.orderType,
                        customerName: checkoutResult.customerName,
                        cashGiven: checkoutResult.cashGiven,
                        cashChange: checkoutResult.cashChange,
                      },
                      receiptPaperWidth
                    );
                  }}
                  className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-50 transition flex items-center justify-center gap-1.5"
                >
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  <span>Cetak Struk</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!checkoutResult.order) return;
                    const text = formatReceiptWhatsApp({
                      order: checkoutResult.order,
                      orderType: checkoutResult.orderType,
                      customerName: checkoutResult.customerName,
                      cashGiven: checkoutResult.cashGiven,
                      cashChange: checkoutResult.cashChange,
                    });
                    try {
                      await navigator.clipboard.writeText(text);
                      setReceiptCopied(true);
                      window.setTimeout(() => setReceiptCopied(false), 2500);
                    } catch {
                      // Clipboard fallback unavailable
                    }
                  }}
                  className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-50 transition flex items-center justify-center gap-1.5"
                >
                  {receiptCopied ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                      <span className="text-emerald-700">Struk Tersalin!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" aria-hidden="true" />
                      <span>Salin WA</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setCheckoutResult(null)}
              className="w-full min-h-[46px] rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white hover:bg-slate-800 transition"
            >
              Tutup & Lanjut Pesanan Baru
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
