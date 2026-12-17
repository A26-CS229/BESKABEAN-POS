'use client';

import React, { useState, useEffect } from 'react';
import { useApp } from '@/context/AppContext';
import { canViewFullOwnerDashboard } from '@/lib/auth/roles';
import { resolveMenuImage } from '@/lib/menuImage';
import type { MenuItem, Order } from '@/types';
import {
  Plus,
  Minus,
  X,
  Check,
  AlertCircle,
  Search,
  ChevronDown,
  Loader2,
  ShoppingBag,
  Coffee,
  Trash2,
} from 'lucide-react';

const rp = (n: number) => `Rp ${n.toLocaleString('id-ID')}`;

const PAYMENT_LABELS = { qris: 'QRIS', cash: 'Tunai', transfer: 'Transfer' } as const;
const QUICK_CASH = [20000, 50000, 100000];
const LOW_PORTION_THRESHOLD = 5;

function MenuPhoto({ name, src }: { name: string; src: string | null }) {
  const [hasError, setHasError] = useState(false);

  if (!src || hasError) {
    return (
      <div className="aspect-[4/3] w-full rounded-xl bg-surface-muted flex flex-col items-center justify-center gap-1 select-none">
        <Coffee className="h-6 w-6 text-ink-muted/60" strokeWidth={1.6} />
        <span className="font-display text-sm text-ink-muted/70">{name.charAt(0)}</span>
      </div>
    );
  }

  return (
    <div className="aspect-[4/3] w-full overflow-hidden rounded-xl bg-surface-muted">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={name}
        loading="lazy"
        onError={() => setHasError(true)}
        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none"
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

  const canSeeHpp = currentUser ? canViewFullOwnerDashboard(currentUser.role) : false;

  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('');
  const [orderType, setOrderType] = useState<'Dine In' | 'Take Away'>('Dine In');
  const [cashGiven, setCashGiven] = useState<number>(0);
  const [showBOMDetails, setShowBOMDetails] = useState<boolean>(false);
  const [isTicketOpen, setIsTicketOpen] = useState<boolean>(false);

  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'qris' | 'transfer'>('qris');
  const [cashierName, setCashierName] = useState<string>(
    currentUser?.fullName || 'Barista Anas'
  );
  const [checkoutResult, setCheckoutResult] = useState<{
    order?: Order;
    message?: string;
    paymentMethod: 'cash' | 'qris' | 'transfer';
    cashGiven: number;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (!checkoutResult && !isTicketOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (checkoutResult) setCheckoutResult(null);
      else setIsTicketOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [checkoutResult, isTicketOpen]);

  const categories = [
    { id: 'All', label: 'Semua Menu' },
    { id: 'Signature Coffee', label: 'Signature' },
    { id: 'Classic Coffee', label: 'Classic' },
    { id: 'Non-Coffee', label: 'Non-Coffee' },
  ];

  const countFor = (id: string) =>
    id === 'All' ? menuItems.length : menuItems.filter((m) => m.category === id).length;

  const filteredMenu = menuItems.filter((m) => {
    const matchesCategory = selectedCategory === 'All' || m.category === selectedCategory;
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      m.name.toLowerCase().includes(q) ||
      (m.description && m.description.toLowerCase().includes(q));
    return matchesCategory && matchesSearch;
  });

  const portionsLeft = (menu: MenuItem) => {
    if (menu.recipe.length === 0) return Infinity;
    return Math.min(
      ...menu.recipe.map((r) => {
        const ing = ingredients.find((i) => i.id === r.ingredientId);
        if (!ing || r.amount <= 0) return 0;
        return Math.floor((ing.availableStock ?? ing.stock) / r.amount);
      })
    );
  };

  const totalAmount = cart.reduce((sum, item) => sum + item.menuItem.price * item.quantity, 0);
  const totalHPP = cart.reduce(
    (sum, item) => sum + calculateMenuHPP(item.menuItem.recipe) * item.quantity,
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
      deductionMap[r.ingredientId] = (deductionMap[r.ingredientId] || 0) + r.amount * item.quantity;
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
  const hasInsufficient = previewDeductions.some((d) => d.insufficient);

  const isCashInsufficient = paymentMethod === 'cash' && cashGiven > 0 && cashGiven < totalAmount;
  const cashChange = Math.max(0, cashGiven - totalAmount);
  const canPay =
    cart.length > 0 && !isSubmitting && (paymentMethod !== 'cash' || cashGiven >= totalAmount);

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
          : `Uang tunai kurang ${rp(totalAmount - cashGiven)}.`;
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
        setCheckoutResult({ order: res.order, message: res.message, paymentMethod, cashGiven });
        setCustomerName('');
        setCashGiven(0);
        setIsTicketOpen(false);
      } else {
        updateToast(toastId, { status: 'error', title: 'Transaksi Gagal', message: res.message });
        setErrorMessage(res.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_410px] lg:h-[calc(100dvh-3.75rem)]">
      {/* Left: Catalog Workspace */}
      <section aria-label="Katalog menu" className="flex flex-col min-h-0 lg:overflow-y-auto">
        <div className="sticky top-15 lg:top-0 z-20 bg-canvas/95 backdrop-blur-xs px-4 sm:px-6 pt-5 pb-3.5 space-y-3.5">
          {/* Search & Cashier Row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" />
              <input
                type="search"
                aria-label="Cari menu"
                placeholder="Cari kopi, signature, atau non-kopi..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-11 rounded-xl border border-line bg-surface pl-10 pr-4 text-sm text-ink placeholder:text-ink-muted shadow-2xs focus:border-accent focus:outline-none transition"
              />
            </div>

            <div className="flex items-center gap-2.5 text-xs">
              <label htmlFor="pos-cashier" className="text-ink-muted font-medium">
                Kasir
              </label>
              <select
                id="pos-cashier"
                value={cashierName}
                onChange={(e) => setCashierName(e.target.value)}
                className="h-11 rounded-xl border border-line bg-surface px-3.5 text-xs font-semibold text-ink shadow-2xs focus:border-accent focus:outline-none transition"
              >
                {currentUser?.fullName &&
                  !['Barista Anas', 'Staf Kasir 1', 'Staf Barista 2'].includes(currentUser.fullName) && (
                    <option value={currentUser.fullName}>{currentUser.fullName}</option>
                  )}
                <option value="Barista Anas">Barista Anas (PIC)</option>
                <option value="Staf Kasir 1">Staf Kasir 1</option>
                <option value="Staf Barista 2">Staf Barista 2</option>
              </select>
            </div>
          </div>

          {/* Interactive Pill Category Tabs */}
          <nav aria-label="Kategori menu" className="flex gap-2 overflow-x-auto pb-0.5">
            {categories.map((cat) => {
              const isSelected = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  aria-pressed={isSelected}
                  className={`shrink-0 inline-flex items-center gap-2 rounded-full px-4 min-h-[40px] text-xs font-semibold transition-all duration-150 ${
                    isSelected
                      ? 'bg-brand text-brand-text shadow-xs'
                      : 'bg-surface text-ink-secondary border border-line hover:bg-surface-hover hover:text-ink'
                  }`}
                >
                  <span>{cat.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                      isSelected ? 'bg-surface/15 text-brand-text' : 'bg-surface-muted text-ink-muted'
                    }`}
                  >
                    {countFor(cat.id)}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Breathable Product Card Grid */}
        <div className="flex-1 px-4 sm:px-6 pt-1 pb-28 lg:pb-8">
          {filteredMenu.length === 0 ? (
            <div className="card-soft py-16 px-4 text-center space-y-2">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-surface-muted text-ink-muted">
                <Coffee className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold text-ink">Tidak ada menu yang cocok</p>
              <p className="text-xs text-ink-muted">
                Ubah kata kunci atau pilih kategori Semua Menu.
              </p>
            </div>
          ) : (
            <ul className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-4">
              {filteredMenu.map((menu) => {
                const portions = portionsLeft(menu);
                const isOutOfStock = portions <= 0;
                const isLow = !isOutOfStock && portions <= LOW_PORTION_THRESHOLD;
                const cartQty = cart.find((c) => c.menuItem.id === menu.id)?.quantity || 0;

                return (
                  <li key={menu.id}>
                    <button
                      type="button"
                      disabled={isOutOfStock || isSubmitting}
                      onClick={() => {
                        setErrorMessage(null);
                        addToCart(menu);
                      }}
                      aria-label={`Tambah ${menu.name}, ${rp(menu.price)}${
                        isOutOfStock ? ', stok habis' : ''
                      }`}
                      className={`group relative flex h-full w-full flex-col rounded-2xl bg-surface p-2.5 text-left transition-all duration-200 ${
                        isOutOfStock
                          ? 'opacity-55 cursor-not-allowed border border-line'
                          : cartQty > 0
                          ? 'border-2 border-accent shadow-sm ring-2 ring-accent/10 active:scale-[0.98]'
                          : 'border border-line shadow-2xs hover:shadow-md hover:-translate-y-0.5 active:scale-[0.98]'
                      } motion-reduce:transition-none motion-reduce:hover:translate-y-0`}
                    >
                      <div className={`relative w-full ${isOutOfStock ? 'grayscale' : ''}`}>
                        <MenuPhoto name={menu.name} src={resolveMenuImage(menu.name, menu.imageUrl)} />

                        {cartQty > 0 && (
                          <span className="absolute top-2 right-2 flex h-7 min-w-7 items-center justify-center rounded-full bg-brand px-2 font-mono text-xs font-bold text-brand-text shadow-sm tabular-nums">
                            {cartQty}
                          </span>
                        )}

                        {(isOutOfStock || isLow) && (
                          <span
                            className={`absolute bottom-2 left-2 rounded-full px-2.5 py-0.5 text-[10px] font-semibold shadow-2xs ${
                              isOutOfStock
                                ? 'bg-status-danger-bg text-status-danger-text border border-status-danger-border'
                                : 'bg-status-warning-bg text-status-warning-text border border-status-warning-border'
                            }`}
                          >
                            {isOutOfStock ? 'Habis' : `Sisa ${portions}`}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-1 flex-col justify-between gap-1.5 pt-2.5 px-1 pb-0.5">
                        <p className="text-[13px] sm:text-sm font-semibold leading-snug text-ink line-clamp-2">
                          {menu.name}
                        </p>
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <span className="font-mono text-[13px] font-bold text-accent tabular-nums">
                            {rp(menu.price)}
                          </span>
                          {!isOutOfStock && (
                            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-muted text-ink-secondary group-hover:bg-brand group-hover:text-brand-text transition-colors">
                              <Plus className="h-3.5 w-3.5" />
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      {/* Mobile ticket backdrop */}
      {isTicketOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-ink/40"
          onClick={() => setIsTicketOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Right: Order Summary Panel */}
      <aside
        id="pos-billing-panel"
        aria-label="Ringkasan pesanan"
        className="lg:p-4 lg:pl-0 flex flex-col min-h-0"
      >
        <div
          className={`${
            isTicketOpen ? 'flex' : 'hidden'
          } lg:flex fixed lg:static inset-x-0 bottom-0 z-50 max-h-[90dvh] lg:max-h-none lg:h-full flex-col rounded-t-2xl lg:rounded-2xl border border-line bg-surface shadow-sm min-h-0 overflow-hidden`}
        >
          {/* Clean Header */}
          <header className="px-5 pt-4 pb-3.5 border-b border-line/70 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-semibold text-ink leading-none">
                  Pesanan
                </h2>
                <p className="mt-1 text-xs text-ink-muted tabular-nums">
                  {totalCartItems} item &middot; {cashierName}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {/* Modern Segmented Control */}
                <div
                  role="group"
                  aria-label="Tipe pesanan"
                  className="inline-flex rounded-xl bg-surface-muted p-1 gap-1"
                >
                  {(['Dine In', 'Take Away'] as const).map((t) => {
                    const active = orderType === t;
                    return (
                      <button
                        key={t}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setOrderType(t)}
                        className={`rounded-lg px-3 min-h-[34px] text-xs font-semibold transition-all ${
                          active
                            ? 'bg-surface text-ink shadow-2xs'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {t}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setIsTicketOpen(false)}
                  aria-label="Tutup panel pesanan"
                  className="lg:hidden flex h-9 w-9 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-hover"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <input
              type="text"
              aria-label="Nama pelanggan atau nomor meja"
              placeholder="+ Nama pelanggan / nomor meja (opsional)"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="w-full h-10 rounded-xl bg-surface-muted/70 px-3.5 text-xs sm:text-sm text-ink placeholder:text-ink-muted border border-transparent focus:bg-surface focus:border-accent focus:outline-none transition"
            />
          </header>

          {/* Scrollable Items */}
          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-3">
            {errorMessage && (
              <div
                role="alert"
                className="mb-3 flex items-start gap-2 rounded-xl border border-status-danger-border bg-status-danger-bg p-3 text-xs text-status-danger-text"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            {cart.length === 0 ? (
              <div className="flex h-full min-h-[200px] flex-col items-center justify-center text-center px-4">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-surface-muted text-accent mb-3">
                  <ShoppingBag className="h-6 w-6" strokeWidth={1.6} />
                </div>
                <p className="text-sm font-semibold text-ink">Keranjang masih kosong</p>
                <p className="mt-1 text-xs text-ink-muted max-w-[220px]">
                  Pilih menu di sebelah kiri untuk mulai mencatat transaksi kasir.
                </p>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {cart.map((item) => (
                  <li
                    key={item.menuItem.id}
                    className="animate-line-in flex items-center gap-2.5 rounded-xl bg-surface-muted/50 px-3 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs sm:text-sm font-semibold text-ink">
                        {item.menuItem.name}
                      </p>
                      <p className="font-mono text-[11px] text-ink-muted tabular-nums">
                        {rp(item.menuItem.price)}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 rounded-xl bg-surface p-0.5 border border-line">
                      <button
                        type="button"
                        aria-label={`Kurangi ${item.menuItem.name}`}
                        onClick={() => updateCartQuantity(item.menuItem.id, -1)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-muted transition"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-6 text-center font-mono text-xs font-bold text-ink tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={`Tambah ${item.menuItem.name}`}
                        onClick={() => updateCartQuantity(item.menuItem.id, 1)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-muted transition"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <span className="w-18 text-right font-mono text-xs font-bold text-ink tabular-nums">
                      {(item.menuItem.price * item.quantity).toLocaleString('id-ID')}
                    </span>

                    <button
                      type="button"
                      aria-label={`Hapus ${item.menuItem.name}`}
                      onClick={() => removeFromCart(item.menuItem.id)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-status-danger-bg hover:text-status-danger-text transition"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {previewDeductions.length > 0 && (
              <div className="mt-3 rounded-xl bg-surface-muted/60 px-3 py-2">
                <button
                  type="button"
                  onClick={() => setShowBOMDetails(!showBOMDetails)}
                  aria-expanded={showBOMDetails}
                  className="flex w-full min-h-[34px] items-center justify-between text-xs font-semibold text-ink-secondary"
                >
                  <span className="flex items-center gap-2">
                    Auto-potong bahan ({previewDeductions.length})
                    {hasInsufficient && (
                      <span className="rounded-full bg-status-danger-bg px-2 py-0.5 text-[10px] text-status-danger-text">
                        Stok kurang
                      </span>
                    )}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 text-ink-muted transition-transform ${showBOMDetails ? 'rotate-180' : ''}`}
                  />
                </button>
                {showBOMDetails && (
                  <div className="mt-1.5 space-y-1 border-t border-line/70 pt-2 text-[11px]">
                    {previewDeductions.map((d) => (
                      <div
                        key={d.name}
                        className={`flex justify-between gap-2 ${
                          d.insufficient ? 'text-status-danger-text font-semibold' : 'text-ink-secondary'
                        }`}
                      >
                        <span className="truncate">{d.name}</span>
                        <span className="font-mono tabular-nums shrink-0">
                          -{d.amount.toLocaleString('id-ID')} {d.unit} (sisa{' '}
                          {Math.max(0, d.current - d.amount).toLocaleString('id-ID')})
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Checkout Footer */}
          <footer className="border-t border-line/70 bg-surface-muted/40 px-5 pt-3.5 pb-4 space-y-3 pb-safe">
            <dl className="space-y-1 text-xs">
              <div className="flex justify-between text-ink-muted">
                <dt>Subtotal</dt>
                <dd className="font-mono tabular-nums">{rp(totalAmount)}</dd>
              </div>
              {canSeeHpp && (
                <div className="flex justify-between text-ink-muted">
                  <dt>Estimasi HPP</dt>
                  <dd className="font-mono tabular-nums">{rp(totalHPP)}</dd>
                </div>
              )}
              <div className="flex items-baseline justify-between pt-2 border-t border-line/70">
                <dt className="text-sm font-bold text-ink">Total Tagihan</dt>
                <dd className="font-display text-2xl font-semibold text-ink tabular-nums">
                  {rp(totalAmount)}
                </dd>
              </div>
            </dl>

            {/* Modern Payment Method Segmented Control */}
            <div
              role="group"
              aria-label="Metode pembayaran"
              className="grid grid-cols-3 rounded-xl bg-surface-muted p-1 gap-1"
            >
              {(['qris', 'cash', 'transfer'] as const).map((method) => {
                const active = paymentMethod === method;
                return (
                  <button
                    key={method}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setPaymentMethod(method);
                      setErrorMessage(null);
                    }}
                    className={`min-h-[38px] rounded-lg text-xs font-semibold transition-all ${
                      active
                        ? 'bg-brand text-brand-text shadow-2xs'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {PAYMENT_LABELS[method]}
                  </button>
                );
              })}
            </div>

            {paymentMethod === 'cash' && (
              <div className="rounded-xl bg-surface p-3 border border-line space-y-2.5">
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={totalAmount === 0}
                    onClick={() => setCashGiven(totalAmount)}
                    className={`flex-1 min-h-[36px] rounded-lg text-xs font-semibold transition disabled:opacity-40 ${
                      cashGiven === totalAmount && totalAmount > 0
                        ? 'bg-brand text-brand-text'
                        : 'bg-surface-muted text-ink hover:bg-surface-hover'
                    }`}
                  >
                    Uang Pas
                  </button>
                  {QUICK_CASH.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      disabled={amt < totalAmount}
                      onClick={() => {
                        setCashGiven(amt);
                        setErrorMessage(null);
                      }}
                      className={`flex-1 min-h-[36px] rounded-lg font-mono text-xs font-semibold transition disabled:opacity-35 disabled:cursor-not-allowed ${
                        cashGiven === amt && cashGiven !== totalAmount
                          ? 'bg-brand text-brand-text'
                          : 'bg-surface-muted text-ink hover:bg-surface-hover'
                      }`}
                    >
                      {amt / 1000}rb
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-3">
                  <label htmlFor="pos-cash-given" className="text-xs font-medium text-ink-muted shrink-0">
                    Diterima
                  </label>
                  <div className="relative flex-1">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs text-ink-muted">
                      Rp
                    </span>
                    <input
                      id="pos-cash-given"
                      type="number"
                      inputMode="numeric"
                      min="0"
                      value={cashGiven || ''}
                      onChange={(e) => {
                        setCashGiven(parseFloat(e.target.value) || 0);
                        setErrorMessage(null);
                      }}
                      placeholder="0"
                      className="w-full h-10 rounded-xl border border-line bg-surface-muted/50 pl-9 pr-3 text-right font-mono text-sm font-semibold text-ink tabular-nums focus:bg-surface focus:border-accent focus:outline-none"
                    />
                  </div>
                </div>

                <div
                  aria-live="polite"
                  className={`flex items-baseline justify-between rounded-xl px-3 py-2 ${
                    isCashInsufficient ? 'bg-status-danger-bg' : 'bg-olive-soft'
                  }`}
                >
                  <span
                    className={`text-xs font-semibold ${
                      isCashInsufficient ? 'text-status-danger-text' : 'text-olive'
                    }`}
                  >
                    {isCashInsufficient ? 'Kurang' : 'Kembalian'}
                  </span>
                  <span
                    className={`font-mono text-base font-bold tabular-nums ${
                      isCashInsufficient ? 'text-status-danger-text' : 'text-olive'
                    }`}
                  >
                    {rp(isCashInsufficient ? totalAmount - cashGiven : cashChange)}
                  </span>
                </div>
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                disabled={isSubmitting || cart.length === 0}
                onClick={() => {
                  clearCart();
                  setCashGiven(0);
                }}
                className="min-h-[46px] px-4 rounded-xl bg-surface border border-line text-xs font-semibold text-ink-secondary hover:bg-surface-hover disabled:opacity-40 transition"
              >
                Kosongkan
              </button>
              <button
                type="button"
                onClick={handleCheckout}
                disabled={!canPay}
                className="flex flex-1 min-h-[46px] items-center justify-between gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-brand-text shadow-xs hover:bg-brand-hover active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed transition"
              >
                {isSubmitting ? (
                  <span className="flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Menyimpan...
                  </span>
                ) : (
                  <>
                    <span>Bayar {PAYMENT_LABELS[paymentMethod]}</span>
                    <span className="font-mono tabular-nums">{rp(totalAmount)}</span>
                  </>
                )}
              </button>
            </div>
          </footer>
        </div>
      </aside>

      {/* Mobile sticky order bar */}
      {cart.length > 0 && !isTicketOpen && (
        <div className="lg:hidden fixed bottom-16 inset-x-3 z-30">
          <button
            type="button"
            onClick={() => setIsTicketOpen(true)}
            className="flex w-full min-h-[52px] items-center justify-between rounded-2xl bg-brand px-4 text-sm text-brand-text shadow-lg"
          >
            <span className="font-semibold">Lihat pesanan ({totalCartItems})</span>
            <span className="font-mono font-semibold tabular-nums">{rp(totalAmount)}</span>
          </button>
        </div>
      )}

      {/* Receipt Dialog */}
      {checkoutResult && checkoutResult.order && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="receipt-modal-title"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/45 p-4"
          onClick={() => setCheckoutResult(null)}
        >
          <div
            className="w-full max-w-xs rounded-2xl bg-surface p-6 shadow-xl border border-line"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-center">
              <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-olive-soft text-olive">
                <Check className="h-5 w-5" />
              </span>
              <h3 id="receipt-modal-title" className="mt-3 font-display text-lg font-semibold text-ink">
                Pembayaran diterima
              </h3>
              <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
                {checkoutResult.order.id} &middot; {checkoutResult.order.timestamp}
              </p>
            </div>

            <div className="my-4 rounded-xl bg-surface-muted/60 p-3.5 space-y-1.5 font-mono text-xs">
              {checkoutResult.order.items.map((it) => (
                <div key={it.menuItemId} className="flex justify-between gap-3 text-ink">
                  <span className="truncate">
                    {it.quantity}&times; {it.menuItemName}
                  </span>
                  <span className="tabular-nums">{it.subtotal.toLocaleString('id-ID')}</span>
                </div>
              ))}
            </div>

            <dl className="space-y-1 font-mono text-xs">
              <div className="flex justify-between font-bold text-ink text-sm">
                <dt>Total</dt>
                <dd className="tabular-nums">{rp(checkoutResult.order.totalAmount)}</dd>
              </div>
              <div className="flex justify-between text-ink-muted">
                <dt>{PAYMENT_LABELS[checkoutResult.paymentMethod]}</dt>
                <dd className="tabular-nums">
                  {rp(
                    checkoutResult.paymentMethod === 'cash'
                      ? checkoutResult.cashGiven
                      : checkoutResult.order.totalAmount
                  )}
                </dd>
              </div>
              {checkoutResult.paymentMethod === 'cash' && (
                <div className="flex justify-between font-semibold text-olive">
                  <dt>Kembalian</dt>
                  <dd className="tabular-nums">
                    {rp(Math.max(0, checkoutResult.cashGiven - checkoutResult.order.totalAmount))}
                  </dd>
                </div>
              )}
            </dl>

            <p className="mt-4 text-center text-[11px] text-ink-muted">
              Stok bahan baku otomatis terpotong sesuai resep.
            </p>

            <button
              type="button"
              autoFocus
              onClick={() => setCheckoutResult(null)}
              className="mt-4 w-full min-h-[44px] rounded-xl bg-brand text-sm font-semibold text-brand-text hover:bg-brand-hover transition"
            >
              Pesanan Baru
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
