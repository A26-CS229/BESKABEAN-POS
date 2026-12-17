'use client';

import React, { useState, useEffect } from 'react';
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
  ShoppingCart,
  Loader2,
} from 'lucide-react';

function MenuThumbnail({ name, src }: { name: string; src?: string }) {
  const [hasError, setHasError] = useState(false);

  if (!src || hasError) {
    return (
      <div className="w-full aspect-square bg-surface-muted flex flex-col items-center justify-center text-ink-muted p-2 text-center rounded-t-xl select-none border-b border-line">
        <div className="h-8 w-8 rounded-lg bg-line/70 flex items-center justify-center mb-1 text-ink-muted">
          <ImageIcon className="h-4 w-4" />
        </div>
        <span className="text-[11px] text-ink-muted font-medium">No Image</span>
      </div>
    );
  }

  return (
    <div className="w-full aspect-square relative overflow-hidden rounded-t-xl bg-surface-muted border-b border-line">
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
    pushToast,
    updateToast,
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

  useEffect(() => {
    if (!checkoutResult) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCheckoutResult(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [checkoutResult]);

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

  const totalAmount = cart.reduce(
    (sum, item) => sum + item.menuItem.price * item.quantity,
    0
  );
  const totalHPP = cart.reduce(
    (sum, item) =>
      sum + calculateMenuHPP(item.menuItem.recipe) * item.quantity,
    0
  );
  const totalCartItems = cart.reduce((sum, i) => sum + i.quantity, 0);

  const previewDeductions: {
    name: string;
    amount: number;
    unit: string;
    current: number;
    insufficient: boolean;
  }[] = [];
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
      const available = ing.availableStock ?? ing.stock;
      previewDeductions.push({
        name: ing.name,
        amount: needed,
        unit: ing.unit,
        current: available,
        insufficient: available < needed,
      });
    }
  }

  const isCashInsufficient = paymentMethod === 'cash' && cashGiven > 0 && cashGiven < totalAmount;
  const cashChange = Math.max(0, cashGiven - totalAmount);

  const handleCheckout = async () => {
    if (isSubmitting) return;
    setErrorMessage(null);

    if (cart.length === 0) {
      const msg = 'Keranjang belanja masih kosong.';
      setErrorMessage(msg);
      pushToast({ status: 'error', title: 'Transaksi Gagal', message: msg });
      return;
    }

    if (paymentMethod === 'cash' && cashGiven < totalAmount) {
      const msg =
        cashGiven === 0
          ? 'Masukkan nominal uang tunai yang diterima dari pelanggan.'
          : `Uang tunai kurang Rp ${(totalAmount - cashGiven).toLocaleString('id-ID')}.`;
      setErrorMessage(msg);
      pushToast({ status: 'error', title: 'Pembayaran Kurang', message: msg });
      return;
    }

    setIsSubmitting(true);
    const toastId = pushToast({
      status: 'processing',
      title: 'Memproses Pesanan...',
      message: 'Memvalidasi stok dan memotong takaran resep (BOM).',
    });

    try {
      const res = await checkout(paymentMethod, cashierName, orderType);
      if (res.success && res.order) {
        updateToast(toastId, {
          status: 'success',
          title: `Transaksi ${res.order.id} Berhasil`,
          message: 'Pesanan tersimpan dan stok bahan baku otomatis terpotong.',
        });
        setCheckoutResult({ order: res.order, message: res.message });
        setCustomerName('');
        setCashGiven(0);
      } else {
        updateToast(toastId, {
          status: 'error',
          title: 'Transaksi Gagal',
          message: res.message,
        });
        setErrorMessage(res.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const scrollToBilling = () => {
    const el = document.getElementById('pos-billing-panel');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-4">
      {/* Top Header: Search & Cashier selection */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-80">
            <Search className="absolute left-3 top-3 h-3.5 w-3.5 text-ink-muted" />
            <input
              type="text"
              aria-label="Cari menu kopi atau makanan"
              placeholder="Cari menu kopi atau makanan..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-line bg-surface py-2.5 pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
            />
          </div>
          <span className="text-xs text-ink-muted hidden md:inline shrink-0">
            {filteredMenu.length} Menu Tersedia
          </span>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2 text-xs">
          <label htmlFor="pos-cashier" className="text-ink-muted font-medium">
            Kasir:
          </label>
          <select
            id="pos-cashier"
            value={cashierName}
            onChange={(e) => setCashierName(e.target.value)}
            className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium text-ink focus:outline-none focus:border-accent"
          >
            <option value="Barista Anas">Barista Anas (PIC)</option>
            <option value="Staf Kasir 1">Staf Kasir 1</option>
            <option value="Staf Barista 2">Staf Barista 2</option>
          </select>
        </div>
      </div>

      {/* Main Tablet-Style POS Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Section: Category Grid + Compact Product Grid */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-3">
          {/* Category Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5">
            {categories.map((cat) => {
              const isSelected = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`flex items-center justify-center min-h-[44px] py-2.5 px-3 rounded-xl border text-xs sm:text-sm font-bold transition text-center tracking-tight ${
                    isSelected
                      ? 'border-brand bg-brand text-brand-text shadow-xs'
                      : 'border-line bg-surface text-ink-secondary hover:bg-surface-hover hover:border-line-strong'
                  }`}
                >
                  <span className="truncate">{cat.label}</span>
                </button>
              );
            })}
          </div>

          {filteredMenu.length === 0 ? (
            <div className="card-soft rounded-2xl py-12 px-4 text-center space-y-2">
              <Coffee className="h-8 w-8 mx-auto text-ink-muted" />
              <p className="text-xs font-semibold text-ink">Menu tidak ditemukan</p>
              <p className="text-[11px] text-ink-muted">
                Coba ubah kata kunci pencarian atau pilih kategori All Items.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 sm:gap-3">
              {filteredMenu.map((menu) => {
                const isOutOfStock = menu.recipe.some((r) => {
                  const ing = ingredients.find((i) => i.id === r.ingredientId);
                  const available = ing ? ing.availableStock ?? ing.stock : 0;
                  return !ing || available < r.amount;
                });

                const cartQty = cart.find((c) => c.menuItem.id === menu.id)?.quantity || 0;

                return (
                  <button
                    key={menu.id}
                    type="button"
                    disabled={isOutOfStock || isSubmitting}
                    onClick={() => {
                      setErrorMessage(null);
                      addToCart(menu);
                    }}
                    className={`group relative text-left rounded-xl border transition flex flex-col justify-between overflow-hidden bg-surface shadow-2xs active:scale-95 ${
                      isOutOfStock
                        ? 'opacity-55 cursor-not-allowed border-line'
                        : cartQty > 0
                        ? 'border-accent ring-2 ring-accent/20'
                        : 'border-line hover:border-line-strong'
                    }`}
                  >
                    {cartQty > 0 && (
                      <span className="absolute top-1.5 right-1.5 z-10 flex h-5 min-w-5 px-1.5 items-center justify-center rounded-full bg-brand text-brand-text text-[10px] font-bold shadow-sm">
                        {cartQty}
                      </span>
                    )}

                    {isOutOfStock && (
                      <span className="absolute top-1.5 left-1.5 z-10 rounded bg-status-danger-text text-brand-text text-[9px] font-bold px-1.5 py-0.5 shadow-sm">
                        Habis
                      </span>
                    )}

                    <MenuThumbnail name={menu.name} src={menu.imageUrl} />

                    <div className="p-2.5 bg-surface w-full space-y-0.5">
                      <p className="font-semibold text-ink text-xs truncate leading-tight">
                        {menu.name}
                      </p>
                      <p className="font-bold text-accent text-[11px] font-mono">
                        Rp {menu.price.toLocaleString('id-ID')}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Section: Billing List Panel */}
        <div
          id="pos-billing-panel"
          className="lg:col-span-5 xl:col-span-4 card-soft rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-h-[480px] lg:sticky lg:top-20"
        >
          <div className="space-y-3">
            {/* Header: Customer & Order Type */}
            <div className="flex items-center justify-between pb-3 border-b border-line gap-2">
              <div className="flex-1">
                <input
                  type="text"
                  aria-label="Nama Pelanggan atau Nomor Meja"
                  placeholder="+ Nama Pelanggan / Meja"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full text-xs font-semibold text-ink placeholder:text-ink-muted bg-transparent border-0 p-1 focus:outline-none"
                />
              </div>

              <select
                aria-label="Tipe pesanan"
                value={orderType}
                onChange={(e) => setOrderType(e.target.value as 'Dine In' | 'Take Away')}
                className="text-[11px] font-medium text-ink-secondary bg-surface-muted border border-line rounded-lg px-2 py-1.5 focus:outline-none"
              >
                <option value="Dine In">Dine In</option>
                <option value="Take Away">Take Away</option>
              </select>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="rounded-xl bg-status-danger-bg border border-status-danger-border p-2.5 text-xs text-status-danger-text flex items-start gap-2"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            {cart.length === 0 ? (
              <div className="py-12 text-center text-ink-muted space-y-1.5">
                <Coffee className="h-8 w-8 mx-auto stroke-1 opacity-50" />
                <p className="text-xs font-medium text-ink-secondary">Keranjang masih kosong</p>
                <p className="text-[11px] text-ink-muted">Pilih menu di sebelah kiri</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1 divide-y divide-line">
                {cart.map((item) => (
                  <div
                    key={item.menuItem.id}
                    className="pt-2 first:pt-0 flex items-center justify-between text-xs gap-1"
                  >
                    <div className="flex-1 pr-2 min-w-0">
                      <p className="font-semibold text-ink truncate">
                        {item.menuItem.name}
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        @ Rp {item.menuItem.price.toLocaleString('id-ID')}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Kurangi ${item.menuItem.name}`}
                        onClick={() => updateCartQuantity(item.menuItem.id, -1)}
                        className="h-8 w-8 sm:h-6 sm:w-6 rounded-md bg-surface-muted text-ink-secondary hover:bg-line flex items-center justify-center font-bold"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-5 text-center font-semibold text-ink text-xs">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={`Tambah ${item.menuItem.name}`}
                        onClick={() => updateCartQuantity(item.menuItem.id, 1)}
                        className="h-8 w-8 sm:h-6 sm:w-6 rounded-md bg-surface-muted text-ink-secondary hover:bg-line flex items-center justify-center font-bold"
                      >
                        <Plus className="h-3 w-3" />
                      </button>

                      <span className="w-16 text-right font-semibold text-ink text-xs font-mono ml-1">
                        Rp {(item.menuItem.price * item.quantity).toLocaleString('id-ID')}
                      </span>

                      <button
                        type="button"
                        aria-label={`Hapus ${item.menuItem.name}`}
                        onClick={() => removeFromCart(item.menuItem.id)}
                        className="text-ink-muted hover:text-status-danger-text p-1.5"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Collapsible BOM Auto-Cut Preview */}
            {previewDeductions.length > 0 && (
              <div className="rounded-xl border border-accent-border bg-accent-soft/50 p-2.5 space-y-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setShowBOMDetails(!showBOMDetails)}
                  aria-expanded={showBOMDetails}
                  className="w-full flex items-center justify-between text-[11px] font-semibold text-ink text-left"
                >
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-accent" />
                    <span>Auto-Potong Bahan ({previewDeductions.length} item):</span>
                  </div>
                  {showBOMDetails ? (
                    <ChevronUp className="h-3.5 w-3.5 text-ink-muted" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 text-ink-muted" />
                  )}
                </button>

                {showBOMDetails && (
                  <div className="space-y-1 text-[11px] text-ink-secondary pt-1 border-t border-accent-border max-h-24 overflow-y-auto">
                    {previewDeductions.map((d) => (
                      <div key={d.name} className="flex justify-between items-center">
                        <span className="truncate pr-2">&bull; {d.name}</span>
                        <span
                          className={`font-mono font-semibold shrink-0 ${
                            d.insufficient ? 'text-status-danger-text' : ''
                          }`}
                        >
                          -{d.amount} {d.unit} (sisa {Math.max(0, d.current - d.amount)})
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bottom Billing Summary & Action Button */}
          <div className="pt-3 border-t border-line space-y-2.5">
            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-ink-muted text-[11px]">
                <span>Sub-Total</span>
                <span className="font-mono">Rp {totalAmount.toLocaleString('id-ID')}</span>
              </div>
              {canSeeHpp && (
                <div className="flex justify-between text-ink-muted text-[11px]">
                  <span>Estimasi HPP</span>
                  <span className="font-mono">Rp {totalHPP.toLocaleString('id-ID')}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-sm text-ink pt-1 border-t border-line">
                <span>Total</span>
                <span className="font-mono text-accent">
                  Rp {totalAmount.toLocaleString('id-ID')}
                </span>
              </div>
            </div>

            {cart.length > 0 && (
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-1.5 pt-1">
                  {(['qris', 'cash', 'transfer'] as const).map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => {
                        setPaymentMethod(method);
                        setErrorMessage(null);
                      }}
                      className={`min-h-[40px] py-1.5 px-2 rounded-lg border text-[11px] font-medium transition text-center ${
                        paymentMethod === method
                          ? 'border-brand bg-brand text-brand-text font-semibold'
                          : 'border-line text-ink-secondary hover:bg-surface-hover'
                      }`}
                    >
                      {method === 'qris' ? 'QRIS' : method === 'cash' ? 'Tunai' : 'Transfer'}
                    </button>
                  ))}
                </div>

                {paymentMethod === 'cash' && (
                  <div className="rounded-xl bg-surface-muted p-2.5 border border-line space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="pos-cash-given" className="text-[11px] text-ink-secondary font-medium">
                        Uang Diterima:
                      </label>
                      <input
                        id="pos-cash-given"
                        type="number"
                        min="0"
                        value={cashGiven || ''}
                        onChange={(e) => {
                          setCashGiven(parseFloat(e.target.value) || 0);
                          setErrorMessage(null);
                        }}
                        placeholder="Rp 0"
                        className="w-28 rounded-lg border border-line-strong bg-surface p-1.5 text-right font-mono text-xs text-ink focus:border-accent focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-1 justify-end">
                      <button
                        type="button"
                        onClick={() => setCashGiven(totalAmount)}
                        className="rounded-md bg-surface border border-line px-2 py-1 text-[10px] font-medium text-ink-secondary hover:bg-surface-hover"
                      >
                        Uang Pas
                      </button>
                      <button
                        type="button"
                        onClick={() => setCashGiven(50000)}
                        className="rounded-md bg-surface border border-line px-2 py-1 text-[10px] font-medium text-ink-secondary hover:bg-surface-hover"
                      >
                        50rb
                      </button>
                      <button
                        type="button"
                        onClick={() => setCashGiven(100000)}
                        className="rounded-md bg-surface border border-line px-2 py-1 text-[10px] font-medium text-ink-secondary hover:bg-surface-hover"
                      >
                        100rb
                      </button>
                    </div>
                    {isCashInsufficient ? (
                      <p className="text-[11px] text-status-danger-text font-semibold text-right">
                        Kurang Rp {(totalAmount - cashGiven).toLocaleString('id-ID')}
                      </p>
                    ) : (
                      <div className="flex justify-between items-center text-[11px] pt-1 border-t border-line">
                        <span className="text-ink-muted">Kembalian:</span>
                        <span className="text-status-success-text font-mono font-semibold">
                          Rp {cashChange.toLocaleString('id-ID')}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={clearCart}
                    className="w-1/3 min-h-[44px] py-2 text-xs font-medium text-ink-secondary hover:text-ink border border-line rounded-xl disabled:opacity-50"
                  >
                    Clear Sale
                  </button>
                  <button
                    type="button"
                    onClick={handleCheckout}
                    disabled={isSubmitting}
                    className="w-2/3 min-h-[44px] py-2.5 rounded-xl bg-brand text-brand-text font-semibold text-xs hover:bg-brand-hover disabled:opacity-60 transition shadow-xs flex items-center justify-center gap-1.5"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Menyimpan...</span>
                      </>
                    ) : (
                      <span>Charge Rp {totalAmount.toLocaleString('id-ID')}</span>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Floating Cart Summary Pill */}
      {cart.length > 0 && (
        <div className="lg:hidden fixed bottom-16 left-3 right-3 z-30">
          <button
            type="button"
            onClick={scrollToBilling}
            className="w-full rounded-2xl bg-brand text-brand-text px-4 py-3 min-h-[48px] shadow-lg flex items-center justify-between text-xs border border-accent-border/40"
          >
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-highlight" />
              <span className="font-semibold">{totalCartItems} Item di Keranjang</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono font-bold text-highlight">
                Rp {totalAmount.toLocaleString('id-ID')}
              </span>
              <span className="rounded-lg bg-surface/15 px-2 py-0.5 text-[10px]">
                Lihat Tagihan
              </span>
            </div>
          </button>
        </div>
      )}

      {/* Checkout Receipt Modal */}
      {checkoutResult && checkoutResult.order && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="receipt-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-surface p-5 shadow-xl border border-line space-y-4">
            <div className="text-center space-y-1">
              <div className="h-10 w-10 rounded-full bg-status-success-bg text-status-success-text flex items-center justify-center mx-auto mb-2 border border-status-success-border">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <h3 id="receipt-modal-title" className="font-bold text-sm text-ink">
                Transaksi Sukses &amp; Stok Terpotong!
              </h3>
              <p className="text-[11px] text-ink-muted font-mono">
                {checkoutResult.order.id} &bull; {checkoutResult.order.timestamp}
              </p>
            </div>

            <div className="rounded-xl bg-surface-muted p-3.5 border border-line text-xs space-y-2">
              <div className="flex justify-between text-ink-muted font-semibold border-b border-line pb-1.5 text-[11px]">
                <span>Rincian Menu</span>
                <span>Subtotal</span>
              </div>
              {checkoutResult.order.items.map((it) => (
                <div key={it.menuItemId} className="flex justify-between text-[11px]">
                  <span className="font-medium text-ink">
                    {it.quantity}x {it.menuItemName}
                  </span>
                  <span className="font-mono text-ink">
                    Rp {it.subtotal.toLocaleString('id-ID')}
                  </span>
                </div>
              ))}
              <div className="border-t border-line pt-1.5 flex justify-between font-bold text-ink text-xs">
                <span>Total Omzet</span>
                <span className="font-mono">
                  Rp {checkoutResult.order.totalAmount.toLocaleString('id-ID')}
                </span>
              </div>
            </div>

            <div className="rounded-xl bg-status-success-bg border border-status-success-border p-2.5 text-[11px] text-status-success-text flex items-start gap-2">
              <Sparkles className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <div>
                <strong>BOM Auto-Deduction Berhasil:</strong> Kuantitas bahan baku sesuai resep otomatis terpotong dari stok inventori.
              </div>
            </div>

            <button
              type="button"
              onClick={() => setCheckoutResult(null)}
              className="w-full rounded-xl bg-brand py-2.5 min-h-[44px] text-xs font-semibold text-brand-text hover:bg-brand-hover transition"
            >
              Tutup &amp; Lanjut Pesanan Baru
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
