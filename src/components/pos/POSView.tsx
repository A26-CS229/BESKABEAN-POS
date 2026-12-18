'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '@/context/AppContext';
import { canViewFullOwnerDashboard } from '@/lib/auth/roles';
import { resolveMenuImage } from '@/lib/menuImage';
import {
  formatReceiptWhatsApp,
  printThermalReceipt,
  type ReceiptPaperWidth,
} from '@/lib/pos-receipt';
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
  QrCode,
  Banknote,
  Landmark,
  Trash2,
  UtensilsCrossed,
  Bike,
  Printer,
  Copy,
} from 'lucide-react';

function generateCheckoutIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `pos-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const rp = (n: number) => `Rp ${n.toLocaleString('id-ID')}`;

const PAYMENT_OPTIONS = [
  { id: 'qris' as const, label: 'QRIS', icon: QrCode },
  { id: 'cash' as const, label: 'Tunai', icon: Banknote },
  { id: 'transfer' as const, label: 'Transfer', icon: Landmark },
];

const PAYMENT_LABELS = { qris: 'QRIS', cash: 'Tunai', transfer: 'Transfer' } as const;
const QUICK_CASH = [20000, 50000, 100000];
const LOW_PORTION_THRESHOLD = 5;

function ProductImage({ name, src }: { name: string; src: string | null }) {
  const [hasError, setHasError] = useState(false);

  if (!src || hasError) {
    return (
      <div className="h-24 sm:h-28 w-full bg-surface-muted flex items-center justify-center select-none">
        <Coffee className="h-5 w-5 text-ink-muted/60" strokeWidth={1.6} />
      </div>
    );
  }

  return (
    <div className="h-24 sm:h-28 w-full overflow-hidden bg-surface-muted">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={name}
        loading="lazy"
        onError={() => setHasError(true)}
        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03] motion-reduce:transition-none"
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
  const [orderType, setOrderType] = useState<'Dine In' | 'Take Away' | 'Online Delivery'>('Dine In');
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
    orderType: 'Dine In' | 'Take Away' | 'Online Delivery';
    customerName?: string;
  } | null>(null);
  const [receiptPaperWidth, setReceiptPaperWidth] = useState<ReceiptPaperWidth>('58mm');
  const [receiptCopied, setReceiptCopied] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const checkoutAttemptRef = useRef<{ signature: string; key: string } | null>(null);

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
    { id: 'All', label: 'Semua' },
    { id: 'Signature Coffee', label: 'Signature' },
    { id: 'Classic Coffee', label: 'Classic' },
    { id: 'Non-Coffee', label: 'Non-Coffee' },
    { id: 'Snack', label: 'Snack' },
  ];

  const availableMenus = menuItems.filter((m) => m.available);

  const countFor = (id: string) =>
    id === 'All' ? availableMenus.length : availableMenus.filter((m) => m.category === id).length;

  const filteredMenu = availableMenus.filter((m) => {
    const matchesCategory = selectedCategory === 'All' || m.category === selectedCategory;
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      m.name.toLowerCase().includes(q) ||
      (m.description && m.description.toLowerCase().includes(q));
    return matchesCategory && matchesSearch;
  });

  const deductionMap: Record<string, number> = {};

  for (const item of cart) {
    for (const r of item.menuItem.recipe) {
      deductionMap[r.ingredientId] = (deductionMap[r.ingredientId] || 0) + r.amount * item.quantity;
    }
  }

  // Matches backend availableStock (physical - reserved) used by PIC Dashboard & Capacity tab.
  // Also tracks live remaining makeable portions after subtracting items already in the active cart.
  const getMenuCapacity = (menu: MenuItem) => {
    if (menu.recipe.length === 0) {
      return { dbPortions: Infinity, livePortions: Infinity, bottleneck: null as string | null };
    }
    let dbMin = Infinity;
    let liveMin = Infinity;
    let bottleneck: string | null = null;

    for (const r of menu.recipe) {
      const ing = ingredients.find((i) => i.id === r.ingredientId);
      if (!ing || r.amount <= 0) {
        return { dbPortions: 0, livePortions: 0, bottleneck: ing?.name ?? 'Bahan baku' };
      }
      const available = ing.availableStock ?? ing.stock;
      const inCart = deductionMap[r.ingredientId] || 0;
      const dbCap = Math.floor(Math.max(0, available) / r.amount);
      const liveCap = Math.floor(Math.max(0, available - inCart) / r.amount);

      if (dbCap < dbMin) dbMin = dbCap;
      if (liveCap < liveMin) {
        liveMin = liveCap;
        bottleneck = ing.name;
      }
    }

    return { dbPortions: dbMin, livePortions: liveMin, bottleneck };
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

    const trimmedCustomer = customerName.trim();
    const cartSignature = JSON.stringify({
      items: cart.map((c) => [c.menuItem.id, c.quantity]),
      paymentMethod,
      orderType,
      customerName: trimmedCustomer,
      cashierName,
    });
    if (!checkoutAttemptRef.current || checkoutAttemptRef.current.signature !== cartSignature) {
      checkoutAttemptRef.current = {
        signature: cartSignature,
        key: generateCheckoutIdempotencyKey(),
      };
    }

    setIsSubmitting(true);
    const toastId = pushToast({
      status: 'processing',
      title: 'Memproses Pesanan...',
      message: 'Memvalidasi stok dan memotong takaran resep (BOM).',
    });

    try {
      const res = await checkout(paymentMethod, cashierName, orderType, {
        notes: trimmedCustomer ? `Pelanggan: ${trimmedCustomer}` : undefined,
        idempotencyKey: checkoutAttemptRef.current.key,
      });
      if (res.success && res.order) {
        checkoutAttemptRef.current = null;
        updateToast(toastId, {
          status: 'success',
          title: `Transaksi ${res.order.id} Berhasil`,
          message: 'Pesanan tersimpan dan stok bahan baku otomatis terpotong.',
        });
        setCheckoutResult({
          order: res.order,
          message: res.message,
          paymentMethod,
          cashGiven,
          orderType,
          customerName: trimmedCustomer || undefined,
        });
        setReceiptCopied(false);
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
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_390px] xl:grid-cols-[minmax(0,1fr)_410px] lg:h-[calc(100dvh-3rem)]">
      {/* LEFT WORKSPACE: Single-Row Toolbar + Compact Product Grid */}
      <section aria-label="Katalog menu" className="flex flex-col min-h-0 lg:overflow-y-auto">
        {/* Unified Single-Row Toolbar */}
        <div className="sticky top-12 lg:top-0 z-20 bg-surface border-b border-line px-4 sm:px-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 lg:gap-4 py-2.5 lg:py-0 lg:min-h-[52px]">
            {/* Clean Underline Category Tabs */}
            <nav
              aria-label="Kategori menu"
              className="flex items-center gap-5 overflow-x-auto -mb-2.5 lg:mb-0"
            >
              {categories.map((cat) => {
                const isSelected = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    aria-pressed={isSelected}
                    className={`relative shrink-0 h-11 lg:h-[52px] inline-flex items-center gap-1.5 text-[13px] transition-colors ${
                      isSelected
                        ? 'font-semibold text-ink'
                        : 'font-medium text-ink-muted hover:text-ink'
                    }`}
                  >
                    <span>{cat.label}</span>
                    <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                      {countFor(cat.id)}
                    </span>
                    {isSelected && (
                      <span
                        className="absolute inset-x-0 bottom-0 h-[2px] bg-accent"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Compact Search + Cashier Selector */}
            <div className="flex items-center gap-2 shrink-0">
              <div className="relative flex-1 sm:w-56 lg:w-52 xl:w-64">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-muted" />
                <input
                  type="text"
                  aria-label="Cari menu"
                  placeholder="Cari menu..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-9 rounded-lg border border-line bg-canvas pl-8 pr-7 text-xs text-ink placeholder:text-ink-muted focus:bg-surface focus:border-accent focus:outline-none transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Hapus pencarian"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <select
                id="pos-cashier"
                aria-label="Pilih kasir bertugas"
                value={cashierName}
                onChange={(e) => setCashierName(e.target.value)}
                className="h-9 rounded-lg border border-line bg-canvas px-2.5 text-xs font-medium text-ink focus:bg-surface focus:border-accent focus:outline-none transition-colors max-w-[140px] truncate"
              >
                {currentUser?.fullName &&
                  !['Barista Anas', 'Staf Kasir 1', 'Staf Barista 2'].includes(currentUser.fullName) && (
                    <option value={currentUser.fullName}>{currentUser.fullName}</option>
                  )}
                <option value="Barista Anas">Barista Anas</option>
                <option value="Staf Kasir 1">Staf Kasir 1</option>
                <option value="Staf Barista 2">Staf Barista 2</option>
              </select>
            </div>
          </div>
        </div>

        {/* Balanced Compact Product Grid */}
        <div className="flex-1 p-4 sm:p-5 pb-28 lg:pb-6">
          {filteredMenu.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line-strong bg-surface py-14 px-4 text-center space-y-1.5">
              <p className="text-sm font-semibold text-ink">Menu tidak ditemukan</p>
              <p className="text-xs text-ink-muted">
                Coba kata kunci lain atau pilih kategori Semua.
              </p>
            </div>
          ) : (
            <ul className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
              {filteredMenu.map((menu) => {
                const { dbPortions, livePortions, bottleneck } = getMenuCapacity(menu);
                const isDbOutOfStock = dbPortions <= 0;
                const isLimitReached = !isDbOutOfStock && livePortions <= 0;
                const isLow = !isDbOutOfStock && livePortions > 0 && livePortions <= LOW_PORTION_THRESHOLD;
                const cartQty = cart.find((c) => c.menuItem.id === menu.id)?.quantity || 0;
                const capacityTitle =
                  !Number.isFinite(livePortions)
                    ? 'Resep belum terhubung ke bahan baku'
                    : isDbOutOfStock
                    ? `Stok bahan habis (${bottleneck ?? 'bahan baku'})`
                    : `Bisa dibuat: ${livePortions} porsi lagi dari stok tersedia (pembatas: ${bottleneck ?? 'bahan baku'})`;

                return (
                  <li key={menu.id}>
                    <button
                      type="button"
                      disabled={isDbOutOfStock || isLimitReached || isSubmitting}
                      title={capacityTitle}
                      onClick={() => {
                        setErrorMessage(null);
                        addToCart(menu);
                      }}
                      aria-label={`Tambah ${menu.name}, ${rp(menu.price)}, ${
                        isDbOutOfStock
                          ? 'stok habis'
                          : isLimitReached
                          ? 'batas stok tercapai di keranjang'
                          : `tersedia ${livePortions} porsi`
                      }`}
                      className={`group relative flex h-full w-full flex-col overflow-hidden rounded-lg bg-surface text-left transition-all duration-150 ${
                        isDbOutOfStock
                          ? 'opacity-50 cursor-not-allowed border border-line'
                          : isLimitReached
                          ? 'border border-accent ring-1 ring-accent cursor-not-allowed'
                          : cartQty > 0
                          ? 'border border-accent ring-1 ring-accent active:scale-[0.98]'
                          : 'border border-line hover:border-line-strong active:scale-[0.98]'
                      } motion-reduce:transition-none`}
                    >
                      <div className={`relative w-full ${isDbOutOfStock ? 'grayscale' : ''}`}>
                        <ProductImage name={menu.name} src={resolveMenuImage(menu.name, menu.imageUrl)} />

                        {cartQty > 0 && (
                          <span className="absolute top-2 right-2 flex h-6 min-w-6 items-center justify-center rounded-md bg-accent px-1.5 font-mono text-xs font-bold text-white tabular-nums">
                            {cartQty}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-1 flex-col justify-between gap-2 px-3 py-2.5">
                        <p className="text-[13px] font-semibold leading-snug text-ink line-clamp-2">
                          {menu.name}
                        </p>

                        <div className="flex items-center justify-between gap-1.5">
                          <span className="font-mono text-[13px] font-semibold text-ink tabular-nums">
                            {rp(menu.price)}
                          </span>

                          {Number.isFinite(livePortions) && (
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap tabular-nums ${
                                isDbOutOfStock
                                  ? 'text-status-danger-text font-semibold'
                                  : isLimitReached || isLow
                                  ? 'text-status-warning-text font-semibold'
                                  : 'text-ink-muted'
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                                  isDbOutOfStock
                                    ? 'bg-status-danger-text'
                                    : isLimitReached || isLow
                                    ? 'bg-status-warning-text'
                                    : 'bg-accent'
                                }`}
                              />
                              {isDbOutOfStock
                                ? 'Habis'
                                : isLimitReached
                                ? 'Maks. stok'
                                : isLow
                                ? `Sisa ${livePortions}`
                                : `Tersedia ${livePortions}`}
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

      {/* Mobile Order Sheet Backdrop */}
      {isTicketOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-ink/45"
          onClick={() => setIsTicketOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* RIGHT PANEL: Integrated Flush Order Dock (Zero Cards Inside Cards) */}
      <aside
        id="pos-billing-panel"
        aria-label="Ringkasan pesanan"
        className={`${
          isTicketOpen ? 'flex' : 'hidden'
        } lg:flex fixed lg:static inset-x-0 bottom-0 z-50 lg:z-auto max-h-[90dvh] lg:max-h-none flex-col rounded-t-xl lg:rounded-none border-t lg:border-t-0 lg:border-l border-line bg-surface min-h-0`}
      >
        {/* Order Header */}
        <header className="px-4 pt-3.5 pb-3 border-b border-line space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="font-display text-base font-semibold text-ink">Pesanan</h2>
              {totalCartItems > 0 && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-accent-soft px-1.5 font-mono text-[11px] font-bold text-accent tabular-nums">
                  {totalCartItems}
                </span>
              )}
              {cart.length > 0 && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    clearCart();
                    setCashGiven(0);
                  }}
                  title="Kosongkan keranjang pesanan"
                  className="inline-flex items-center gap-1 rounded-md px-1.5 h-6 text-[11px] font-medium text-ink-muted hover:bg-status-danger-bg hover:text-status-danger-text disabled:opacity-40 transition-colors"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <div
                role="group"
                aria-label="Tipe pesanan"
                className="inline-flex rounded-lg bg-surface-muted p-0.5 border border-line/70"
              >
                {([
                  { id: 'Dine In' as const, label: 'Dine In', icon: UtensilsCrossed },
                  { id: 'Take Away' as const, label: 'Take Away', icon: ShoppingBag },
                  { id: 'Online Delivery' as const, label: 'Delivery', icon: Bike },
                ]).map(({ id: t, label, icon: ModeIcon }) => {
                  const active = orderType === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setOrderType(t)}
                      className={`inline-flex items-center gap-1 rounded-md px-2 h-7 text-[11px] transition-all ${
                        active
                          ? 'bg-surface text-ink font-semibold shadow-2xs'
                          : 'text-ink-muted hover:text-ink font-medium'
                      }`}
                    >
                      <ModeIcon className={`h-3 w-3 ${active ? 'text-accent' : ''}`} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setIsTicketOpen(false)}
                aria-label="Tutup panel pesanan"
                className="lg:hidden flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <input
            type="text"
            aria-label="Nama pelanggan atau nomor meja"
            placeholder="Nama pelanggan / no. meja (opsional)"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            className="w-full h-9 rounded-lg bg-canvas px-3 text-xs text-ink placeholder:text-ink-muted border border-transparent focus:bg-surface focus:border-accent focus:outline-none transition-colors"
          />
        </header>

        {/* Flat Order Line List */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4">
          {errorMessage && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-lg border border-status-danger-border bg-status-danger-bg px-3 py-2 text-xs text-status-danger-text"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {cart.length === 0 ? (
            <div className="flex h-full min-h-[200px] flex-col items-center justify-center text-center px-6">
              <ShoppingBag className="h-7 w-7 text-ink-muted/45" strokeWidth={1.5} />
              <p className="mt-2.5 text-sm font-medium text-ink">Belum ada pesanan</p>
              <p className="mt-0.5 text-xs text-ink-muted">
                Ketuk produk di sebelah kiri untuk menambahkan ke pesanan.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {cart.map((item) => {
                const { livePortions } = getMenuCapacity(item.menuItem);
                const canAddMore = livePortions > 0;
                return (
                <li
                  key={item.menuItem.id}
                  className="animate-line-in flex items-center gap-2.5 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-ink">
                      {item.menuItem.name}
                    </p>
                    <p className="font-mono text-xs text-ink-muted tabular-nums">
                      {rp(item.menuItem.price)}
                    </p>
                  </div>

                  {/* Flat Inline Stepper */}
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      aria-label={`Kurangi ${item.menuItem.name}`}
                      onClick={() => updateCartQuantity(item.menuItem.id, -1)}
                      className="flex h-8 w-8 items-center justify-center rounded-md text-ink-secondary hover:bg-surface-muted transition-colors"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-6 text-center font-mono text-[13px] font-semibold text-ink tabular-nums">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      disabled={!canAddMore}
                      aria-label={`Tambah ${item.menuItem.name}`}
                      onClick={() => updateCartQuantity(item.menuItem.id, 1)}
                      className="flex h-8 w-8 items-center justify-center rounded-md text-ink-secondary hover:bg-surface-muted disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <span className="w-[70px] text-right font-mono text-[13px] font-semibold text-ink tabular-nums">
                    {(item.menuItem.price * item.quantity).toLocaleString('id-ID')}
                  </span>

                  <button
                    type="button"
                    aria-label={`Hapus ${item.menuItem.name}`}
                    onClick={() => removeFromCart(item.menuItem.id)}
                    className="flex h-8 w-7 items-center justify-center rounded-md text-ink-muted hover:text-status-danger-text transition-colors"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
                );
              })}
            </ul>
          )}

          {/* Quiet Collapsible BOM Deduction Row */}
          {previewDeductions.length > 0 && (
            <div className="border-t border-line py-2">
              <button
                type="button"
                onClick={() => setShowBOMDetails(!showBOMDetails)}
                aria-expanded={showBOMDetails}
                className="flex w-full h-8 items-center justify-between text-xs text-ink-secondary hover:text-ink transition-colors"
              >
                <span className="flex items-center gap-2 font-medium">
                  <span>Pemotongan bahan ({previewDeductions.length})</span>
                  {hasInsufficient && (
                    <span className="text-[11px] font-semibold text-status-danger-text">
                      Stok kurang
                    </span>
                  )}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-ink-muted transition-transform ${
                    showBOMDetails ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {showBOMDetails && (
                <div className="mt-1 pb-1 space-y-1 text-xs">
                  {previewDeductions.map((d) => (
                    <div
                      key={d.name}
                      className={`flex justify-between gap-2 ${
                        d.insufficient ? 'text-status-danger-text font-semibold' : 'text-ink-muted'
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

        {/* Anchored Checkout Dock */}
        <footer className="border-t border-line bg-canvas/55 px-4 pt-3 pb-4 space-y-3 pb-safe">
          {/* Totals */}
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
            <div className="flex items-baseline justify-between pt-2 border-t border-line">
              <dt className="text-sm font-semibold text-ink">Total</dt>
              <dd className="font-display text-2xl font-bold text-ink tabular-nums">
                {rp(totalAmount)}
              </dd>
            </div>
          </dl>

          {/* Payment Method Selector */}
          <div role="group" aria-label="Metode pembayaran" className="grid grid-cols-3 gap-1.5">
            {PAYMENT_OPTIONS.map(({ id, label, icon: Icon }) => {
              const active = paymentMethod === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setPaymentMethod(id);
                    setErrorMessage(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 h-10 rounded-lg border text-xs font-semibold transition-colors ${
                    active
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {/* Compact Cash Tender & Change */}
          {paymentMethod === 'cash' && (
            <div className="space-y-2 pt-0.5">
              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  disabled={totalAmount === 0}
                  onClick={() => setCashGiven(totalAmount)}
                  className={`h-8 rounded-md border text-xs font-medium transition-colors disabled:opacity-40 ${
                    cashGiven === totalAmount && totalAmount > 0
                      ? 'border-brand bg-brand text-brand-text'
                      : 'border-line bg-surface text-ink hover:bg-surface-muted'
                  }`}
                >
                  Pas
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
                    className={`h-8 rounded-md border font-mono text-xs font-medium transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
                      cashGiven === amt && cashGiven !== totalAmount
                        ? 'border-brand bg-brand text-brand-text'
                        : 'border-line bg-surface text-ink hover:bg-surface-muted'
                    }`}
                  >
                    {amt / 1000}rb
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2 items-center">
                <div className="relative">
                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-xs text-ink-muted">
                    Rp
                  </span>
                  <input
                    id="pos-cash-given"
                    aria-label="Uang tunai diterima"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    value={cashGiven || ''}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setCashGiven(Number.isFinite(val) ? Math.max(0, val) : 0);
                      setErrorMessage(null);
                    }}
                    placeholder="Diterima"
                    className="w-full h-9 rounded-lg border border-line-strong bg-surface pl-8 pr-2.5 text-right font-mono text-xs font-semibold text-ink tabular-nums focus:border-accent focus:outline-none"
                  />
                </div>

                <div
                  aria-live="polite"
                  className={`flex items-center justify-between h-9 rounded-lg px-2.5 text-xs ${
                    isCashInsufficient
                      ? 'bg-status-danger-bg text-status-danger-text'
                      : 'bg-accent-soft text-accent'
                  }`}
                >
                  <span className="font-medium">{isCashInsufficient ? 'Kurang' : 'Kembali'}</span>
                  <span className="font-mono font-bold tabular-nums">
                    {(isCashInsufficient ? totalAmount - cashGiven : cashChange).toLocaleString(
                      'id-ID'
                    )}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Single Full-Width Primary Payment CTA */}
          <button
            type="button"
            onClick={handleCheckout}
            disabled={!canPay}
            className="flex w-full h-12 items-center justify-between rounded-lg bg-brand px-4 text-sm font-semibold text-brand-text hover:bg-brand-hover active:scale-[0.99] disabled:opacity-40 disabled:cursor-not-allowed transition-all"
          >
            {isSubmitting ? (
              <span className="flex items-center gap-2 mx-auto">
                <Loader2 className="h-4 w-4 animate-spin" />
                Memproses transaksi...
              </span>
            ) : (
              <>
                <span>Bayar {PAYMENT_LABELS[paymentMethod]}</span>
                <span className="font-mono tabular-nums">{rp(totalAmount)}</span>
              </>
            )}
          </button>
        </footer>
      </aside>

      {/* Mobile Sticky Order Bar */}
      {cart.length > 0 && !isTicketOpen && (
        <div className="lg:hidden fixed bottom-16 inset-x-3 z-30">
          <button
            type="button"
            onClick={() => setIsTicketOpen(true)}
            className="flex w-full h-12 items-center justify-between rounded-lg bg-brand px-4 text-sm text-brand-text shadow-lg"
          >
            <span className="font-semibold">Lihat pesanan ({totalCartItems})</span>
            <span className="font-mono font-semibold tabular-nums">{rp(totalAmount)}</span>
          </button>
        </div>
      )}

      {/* Clean Receipt Dialog */}
      {checkoutResult && checkoutResult.order && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="receipt-modal-title"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/45 p-4"
          onClick={() => setCheckoutResult(null)}
        >
          <div
            className="w-full max-w-sm rounded-xl bg-surface p-6 shadow-xl border border-line"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-center">
              <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft text-accent">
                <Check className="h-5 w-5" />
              </span>
              <h3
                id="receipt-modal-title"
                className="mt-3 font-display text-lg font-semibold text-ink"
              >
                Pembayaran diterima
              </h3>
              <p className="mt-0.5 font-mono text-xs text-ink-muted">
                {checkoutResult.order.id} &middot; {checkoutResult.order.timestamp}
              </p>
              <p className="mt-1 text-xs text-ink-secondary">
                {checkoutResult.orderType}
                {checkoutResult.customerName ? ` • ${checkoutResult.customerName}` : ''}
              </p>
            </div>

            <div className="my-4 border-y border-dashed border-line-strong py-3 space-y-1.5 font-mono text-xs">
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
                <div className="flex justify-between font-semibold text-accent">
                  <dt>Kembalian</dt>
                  <dd className="tabular-nums">
                    {rp(Math.max(0, checkoutResult.cashGiven - checkoutResult.order.totalAmount))}
                  </dd>
                </div>
              )}
            </dl>

            <p className="mt-3 text-center text-xs text-ink-muted">
              Stok bahan baku otomatis terpotong sesuai resep.
            </p>

            {/* Thermal Print & WhatsApp E-Receipt Controls */}
            <div className="mt-4 pt-3 border-t border-line space-y-2.5">
              <div className="flex items-center justify-between text-xs text-ink-secondary">
                <span className="font-medium">Kertas Thermal</span>
                <div className="inline-flex rounded-md bg-surface-muted p-0.5 border border-line/70">
                  {(['58mm', '80mm'] as const).map((width) => (
                    <button
                      key={width}
                      type="button"
                      onClick={() => setReceiptPaperWidth(width)}
                      className={`rounded px-2 py-0.5 font-mono text-[11px] font-semibold transition-colors ${
                        receiptPaperWidth === width
                          ? 'bg-brand text-brand-text'
                          : 'text-ink-muted hover:text-ink'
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
                        cashGiven:
                          checkoutResult.paymentMethod === 'cash'
                            ? checkoutResult.cashGiven
                            : undefined,
                        cashChange:
                          checkoutResult.paymentMethod === 'cash'
                            ? Math.max(0, checkoutResult.cashGiven - checkoutResult.order.totalAmount)
                            : undefined,
                      },
                      receiptPaperWidth
                    );
                  }}
                  className="h-10 rounded-lg border border-line-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-muted transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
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
                      cashGiven:
                        checkoutResult.paymentMethod === 'cash'
                          ? checkoutResult.cashGiven
                          : undefined,
                      cashChange:
                        checkoutResult.paymentMethod === 'cash'
                          ? Math.max(0, checkoutResult.cashGiven - checkoutResult.order.totalAmount)
                          : undefined,
                    });
                    try {
                      await navigator.clipboard.writeText(text);
                      setReceiptCopied(true);
                      window.setTimeout(() => setReceiptCopied(false), 2500);
                    } catch {
                      // Clipboard unavailable
                    }
                  }}
                  className="h-10 rounded-lg border border-line-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-muted transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  {receiptCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                      <span className="text-accent">Tersalin!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Salin WA</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <button
              type="button"
              autoFocus
              onClick={() => setCheckoutResult(null)}
              className="mt-3 w-full h-11 rounded-lg bg-brand text-sm font-semibold text-brand-text hover:bg-brand-hover transition-colors"
            >
              Pesanan Baru
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
