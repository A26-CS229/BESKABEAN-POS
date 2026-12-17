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
} from 'lucide-react';

function MenuThumbnail({ name, src }: { name: string; src?: string }) {
  const [hasError, setHasError] = useState(false);

  // If no image provided or failed to load, show clean "No Image" placeholder as in user reference
  if (!src || hasError) {
    return (
      <div className="w-full aspect-square bg-slate-100 flex flex-col items-center justify-center text-slate-400 p-2 text-center rounded-t-xl select-none border-b border-slate-100">
        <div className="h-8 w-8 rounded-lg bg-slate-200/70 flex items-center justify-center mb-1 text-slate-400">
          <ImageIcon className="h-4 w-4" />
        </div>
        <span className="text-[10px] text-slate-400 font-medium">No Image</span>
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
  const [orderType, setOrderType] = useState<'Dine In' | 'Take Away'>('Dine In');
  const [cashGiven, setCashGiven] = useState<number>(0);
  const [showBOMDetails, setShowBOMDetails] = useState<boolean>(false);

  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'qris' | 'transfer'>('qris');
  const [cashierName, setCashierName] = useState<string>(
    currentUser?.fullName || 'Barista Anas'
  );
  const [checkoutResult, setCheckoutResult] = useState<{
    order?: Order;
    message?: string;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const categories = [
    { id: 'All', label: 'All Items' },
    { id: 'Signature Coffee', label: 'Signature Coffee' },
    { id: 'Classic Coffee', label: 'Classic Coffee' },
    { id: 'Non-Coffee', label: 'Non-Coffee' },
  ];

  const filteredMenu = menuItems.filter((m) => {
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
    setErrorMessage(null);
    setIsSubmitting(true);
    try {
      const res = await checkout(paymentMethod, cashierName, orderType);
      if (res.success && res.order) {
        setCheckoutResult({ order: res.order, message: res.message });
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

  return (
    <div className="space-y-4">
      {/* Top Header: Search & Cashier selection */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="relative w-64 sm:w-80">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              placeholder="Cari menu kopi atau makanan..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs focus:border-slate-800 focus:outline-none"
            />
          </div>
          <span className="text-xs text-slate-400 hidden md:inline">
            {filteredMenu.length} Menu Tersedia
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-400">Kasir:</span>
          <select
            value={cashierName}
            onChange={(e) => setCashierName(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 focus:outline-none"
          >
            <option value="Barista Anas">Barista Anas (PIC)</option>
            <option value="Staf Kasir 1">Staf Kasir 1</option>
            <option value="Staf Barista 2">Staf Barista 2</option>
          </select>
        </div>
      </div>

      {/* Main Tablet-Style POS Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Section (7 or 8 cols): Category Grid + Compact Product Grid */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-3">
          {/* Category Bar: Clear & Bold Full Names */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5">
            {categories.map((cat) => {
              const isSelected = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`flex items-center justify-center py-3 px-3 rounded-xl border text-xs sm:text-sm font-bold transition text-center tracking-tight ${
                    isSelected
                      ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300'
                  }`}
                >
                  <span className="truncate">{cat.label}</span>
                </button>
              );
            })}
          </div>

          {/* Compact Product Grid (Like Moka / Tablet POS) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-4 gap-2.5 sm:gap-3">
            {filteredMenu.map((menu) => {
              const isOutOfStock = menu.recipe.some((r) => {
                const ing = ingredients.find((i) => i.id === r.ingredientId);
                return !ing || ing.stock < r.amount;
              });

              const cartQty = cart.find((c) => c.menuItem.id === menu.id)?.quantity || 0;

              return (
                <button
                  key={menu.id}
                  type="button"
                  disabled={isOutOfStock}
                  onClick={() => addToCart(menu)}
                  className={`group relative text-left rounded-xl border transition flex flex-col justify-between overflow-hidden bg-white shadow-2xs active:scale-95 ${
                    isOutOfStock
                      ? 'opacity-50 cursor-not-allowed border-slate-200'
                      : cartQty > 0
                      ? 'border-slate-900 ring-2 ring-slate-900/10'
                      : 'border-slate-200 hover:border-slate-400'
                  }`}
                >
                  {/* Badge Qty if in cart */}
                  {cartQty > 0 && (
                    <span className="absolute top-1.5 right-1.5 z-10 flex h-5 min-w-5 px-1.5 items-center justify-center rounded-full bg-slate-900 text-white text-[10px] font-bold shadow-sm">
                      {cartQty}
                    </span>
                  )}

                  {/* Out of stock label */}
                  {isOutOfStock && (
                    <span className="absolute top-1.5 left-1.5 z-10 rounded bg-rose-600 text-white text-[9px] font-bold px-1.5 py-0.5 shadow-sm">
                      Habis
                    </span>
                  )}

                  {/* Image or No-Image Placeholder */}
                  <MenuThumbnail name={menu.name} src={menu.imageUrl} />

                  {/* Compact Bottom Info */}
                  <div className="p-2 sm:p-2.5 bg-white w-full space-y-0.5">
                    <p className="font-semibold text-slate-800 text-xs truncate leading-tight">
                      {menu.name}
                    </p>
                    <p className="font-bold text-slate-900 text-[11px]">
                      Rp {menu.price.toLocaleString('id-ID')}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Section (5 or 4 cols): Tablet Style Billing List Panel */}
        <div className="lg:col-span-5 xl:col-span-4 card-soft rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-h-[520px] sticky top-20">
          <div className="space-y-3">
            {/* Header: Add Customer & Dine In selector */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 gap-2">
              <div className="flex-1">
                <input
                  type="text"
                  placeholder="+ Nama Pelanggan / Meja"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full text-xs font-semibold text-slate-800 placeholder:text-slate-400 bg-transparent border-0 p-0 focus:outline-none focus:ring-0"
                />
              </div>

              <select
                value={orderType}
                onChange={(e) => setOrderType(e.target.value as 'Dine In' | 'Take Away')}
                className="text-[11px] font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 focus:outline-none"
              >
                <option value="Dine In">Dine In</option>
                <option value="Take Away">Take Away</option>
              </select>
            </div>

            {/* Error Message */}
            {errorMessage && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-2 text-xs text-rose-800 flex items-start gap-1.5 animate-in fade-in">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-600 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Cart Itemized List */}
            {cart.length === 0 ? (
              <div className="py-12 text-center text-slate-400 space-y-1">
                <Coffee className="h-8 w-8 mx-auto stroke-1 text-slate-300" />
                <p className="text-xs font-medium">Keranjang masih kosong</p>
                <p className="text-[10px] text-slate-400">Pilih menu di sebelah kiri</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1 divide-y divide-slate-100">
                {cart.map((item) => (
                  <div
                    key={item.menuItem.id}
                    className="pt-2 first:pt-0 flex items-center justify-between text-xs"
                  >
                    <div className="flex-1 pr-2">
                      <p className="font-semibold text-slate-800 truncate">
                        {item.menuItem.name}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        @ Rp {item.menuItem.price.toLocaleString('id-ID')}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => updateCartQuantity(item.menuItem.id, -1)}
                        className="h-5 w-5 rounded bg-slate-100 text-slate-600 hover:bg-slate-200 flex items-center justify-center font-bold"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-4 text-center font-semibold text-slate-900 text-xs">
                        {item.quantity}
                      </span>
                      <button
                        onClick={() => updateCartQuantity(item.menuItem.id, 1)}
                        className="h-5 w-5 rounded bg-slate-100 text-slate-600 hover:bg-slate-200 flex items-center justify-center font-bold"
                      >
                        <Plus className="h-3 w-3" />
                      </button>

                      <span className="w-16 text-right font-semibold text-slate-900 text-xs font-mono ml-1">
                        Rp {(item.menuItem.price * item.quantity).toLocaleString('id-ID')}
                      </span>

                      <button
                        onClick={() => removeFromCart(item.menuItem.id)}
                        className="text-slate-300 hover:text-rose-600 p-0.5 ml-1"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Collapsible BOM Auto-Cut Preview */}
            {previewDeductions.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setShowBOMDetails(!showBOMDetails)}
                  className="w-full flex items-center justify-between text-[11px] font-semibold text-slate-700 text-left"
                >
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-slate-500" />
                    <span>Auto-Potong Bahan ({previewDeductions.length} item):</span>
                  </div>
                  {showBOMDetails ? (
                    <ChevronUp className="h-3.5 w-3.5 text-slate-500" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
                  )}
                </button>

                {showBOMDetails && (
                  <div className="space-y-1 text-[10px] text-slate-600 pt-1 border-t border-slate-200 max-h-24 overflow-y-auto">
                    {previewDeductions.map((d) => (
                      <div key={d.name} className="flex justify-between items-center">
                        <span className="truncate pr-2">• {d.name}</span>
                        <span className="font-mono font-medium">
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
          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            {/* Calculation rows */}
            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-slate-400 text-[11px]">
                <span>Sub-Total</span>
                <span>Rp {totalAmount.toLocaleString('id-ID')}</span>
              </div>
              {canSeeHpp && (
                <div className="flex justify-between text-slate-400 text-[11px]">
                  <span>Estimasi HPP</span>
                  <span>Rp {totalHPP.toLocaleString('id-ID')}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-sm text-slate-900 pt-1 border-t border-slate-100">
                <span>Total</span>
                <span className="font-mono">
                  Rp {totalAmount.toLocaleString('id-ID')}
                </span>
              </div>
            </div>

            {/* Clear & Payment Method Selector */}
            {cart.length > 0 && (
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('qris')}
                    className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium transition text-center ${
                      paymentMethod === 'qris'
                        ? 'border-slate-900 bg-slate-900 text-white font-semibold'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    QRIS
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('cash')}
                    className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium transition text-center ${
                      paymentMethod === 'cash'
                        ? 'border-slate-900 bg-slate-900 text-white font-semibold'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Tunai
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('transfer')}
                    className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium transition text-center ${
                      paymentMethod === 'transfer'
                        ? 'border-slate-900 bg-slate-900 text-white font-semibold'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Transfer
                  </button>
                </div>

                {/* Cash Calculator if Payment Method is Cash */}
                {paymentMethod === 'cash' && (
                  <div className="rounded-lg bg-slate-50 p-2 border border-slate-200 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-slate-600 font-medium">Uang Diterima:</span>
                      <input
                        type="number"
                        value={cashGiven || ''}
                        onChange={(e) => setCashGiven(parseFloat(e.target.value) || 0)}
                        placeholder="Rp 0"
                        className="w-24 rounded border border-slate-300 p-1 text-right font-mono text-xs focus:border-slate-800 focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-1 justify-end">
                      <button
                        type="button"
                        onClick={() => setCashGiven(totalAmount)}
                        className="rounded bg-white border border-slate-200 px-1.5 py-0.5 text-[9px] font-medium text-slate-700"
                      >
                        Uang Pas
                      </button>
                      <button
                        type="button"
                        onClick={() => setCashGiven(50000)}
                        className="rounded bg-white border border-slate-200 px-1.5 py-0.5 text-[9px] font-medium text-slate-700"
                      >
                        50rb
                      </button>
                      <button
                        type="button"
                        onClick={() => setCashGiven(100000)}
                        className="rounded bg-white border border-slate-200 px-1.5 py-0.5 text-[9px] font-medium text-slate-700"
                      >
                        100rb
                      </button>
                    </div>
                    <div className="flex justify-between items-center text-[11px] pt-1 border-t border-slate-200">
                      <span className="text-slate-500">Kembalian:</span>
                      <span className="text-emerald-700 font-mono font-semibold">
                        Rp {cashChange.toLocaleString('id-ID')}
                      </span>
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={clearCart}
                    className="w-1/3 py-2 text-xs font-medium text-slate-500 hover:text-slate-800 border border-slate-200 rounded-xl"
                  >
                    Clear Sale
                  </button>
                  <button
                    onClick={handleCheckout}
                    disabled={isSubmitting}
                    className="w-2/3 py-2.5 rounded-xl bg-slate-900 text-white font-semibold text-xs hover:bg-slate-800 disabled:opacity-60 transition shadow-xs flex items-center justify-center gap-1.5"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-2xs">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="text-center space-y-1">
              <div className="h-10 w-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-2 border border-emerald-200">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <h3 className="font-bold text-sm text-slate-900">
                Transaksi Sukses & Stok Terpotong!
              </h3>
              <p className="text-[11px] text-slate-500 font-mono">
                {checkoutResult.order.id} &bull; {checkoutResult.order.timestamp}
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 p-3.5 border border-slate-100 text-xs space-y-2">
              <div className="flex justify-between text-slate-400 font-semibold border-b border-slate-200 pb-1.5 text-[11px]">
                <span>Rincian Menu</span>
                <span>Subtotal</span>
              </div>
              {checkoutResult.order.items.map((it) => (
                <div key={it.menuItemId} className="flex justify-between text-[11px]">
                  <span className="font-medium text-slate-800">
                    {it.quantity}x {it.menuItemName}
                  </span>
                  <span className="font-mono text-slate-900">
                    Rp {it.subtotal.toLocaleString('id-ID')}
                  </span>
                </div>
              ))}
              <div className="border-t border-slate-200 pt-1.5 flex justify-between font-bold text-slate-900 text-xs">
                <span>Total Omzet</span>
                <span>
                  Rp {checkoutResult.order.totalAmount.toLocaleString('id-ID')}
                </span>
              </div>
            </div>

            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 text-[11px] text-emerald-900 flex items-start gap-2">
              <Sparkles className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <strong>BOM Auto-Deduction Berhasil:</strong> Kuantitas bahan baku sesuai resep otomatis terpotong dari stok inventori.
              </div>
            </div>

            <button
              onClick={() => setCheckoutResult(null)}
              className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition"
            >
              Tutup & Lanjut Pesanan Baru
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
