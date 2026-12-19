'use client';

import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useApp } from '@/context/AppContext';
import { canViewFullOwnerDashboard } from '@/lib/auth/roles';
import {
  formatRibuan,
  getCursorPosForDigits,
  parseRibuanDigits,
} from '@/lib/format-currency';
import { resolveMenuImage } from '@/lib/menuImage';
import {
  computeModifiedRecipe,
  computeModifierPriceDelta,
  formatModifierSummary,
  getAvailableModifierGroups,
  hasNonDefaultModifiers,
  isDrinkMenu,
  sanitizeModifiersForMenu,
} from '@/lib/pos-modifiers';
import {
  formatReceiptWhatsApp,
  printThermalReceipt,
  type ReceiptPaperWidth,
} from '@/lib/pos-receipt';
import type { CartItem, MenuItem, Order, OrderItemModifiers } from '@/types';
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
  SlidersHorizontal,
  LayoutGrid,
  Sparkles,
  CupSoda,
} from 'lucide-react';

function generateCheckoutIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `pos-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const rp = (n: number) => `Rp ${formatRibuan(n)}`;
const round3 = (n: number) => Math.round(n * 1000) / 1000;
const round2 = (n: number) => Math.round(n * 100) / 100;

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
      <div className="h-[72px] w-[72px] @min-[295px]/card:h-20 @min-[295px]/card:w-20 @min-[340px]/card:h-24 @min-[340px]/card:w-24 rounded-xl bg-canvas flex items-center justify-center select-none shrink-0 border border-line/60">
        <Coffee className="h-6 w-6 text-coffee/45" strokeWidth={1.6} aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className="h-[72px] w-[72px] @min-[295px]/card:h-20 @min-[295px]/card:w-20 @min-[340px]/card:h-24 @min-[340px]/card:w-24 overflow-hidden rounded-xl bg-canvas shrink-0 border border-line/60">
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
    updateCartItemModifiers,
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
  const [editingLineKey, setEditingLineKey] = useState<string | null>(null);
  const [draftModifiers, setDraftModifiers] = useState<OrderItemModifiers>({});
  const checkoutAttemptRef = useRef<{ signature: string; key: string } | null>(null);
  const cashInputRef = useRef<HTMLInputElement | null>(null);
  const pendingCashCursorRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (pendingCashCursorRef.current === null) return;
    const input = cashInputRef.current;
    const pos = pendingCashCursorRef.current;
    pendingCashCursorRef.current = null;
    if (input && document.activeElement === input) {
      input.setSelectionRange(pos, pos);
    }
  }, [cashGiven]);

  const applyCashInput = (rawInput: string, selectionStart: number | null) => {
    const digitsBeforeCursor =
      selectionStart === null
        ? null
        : rawInput.slice(0, selectionStart).replace(/\D/g, '').length;
    const { value: nextValue, normalizedDigits, leadingZerosRemoved } =
      parseRibuanDigits(rawInput);
    const nextFormatted = nextValue > 0 ? formatRibuan(nextValue) : '';

    if (digitsBeforeCursor !== null) {
      const effectiveDigits = Math.min(
        normalizedDigits.length,
        Math.max(0, digitsBeforeCursor - leadingZerosRemoved)
      );
      const nextCursor = getCursorPosForDigits(nextFormatted, effectiveDigits);
      if (nextValue !== cashGiven) {
        pendingCashCursorRef.current = nextCursor;
      } else {
        requestAnimationFrame(() => {
          const el = cashInputRef.current;
          if (el && document.activeElement === el) {
            el.setSelectionRange(nextCursor, nextCursor);
          }
        });
      }
    }

    setCashGiven(nextValue);
    setErrorMessage(null);
  };

  const handleCashKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const input = e.currentTarget;
    const start = input.selectionStart;
    const end = input.selectionEnd;

    if (e.key.length === 1 && !/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      return;
    }

    if (start === null || end === null || start !== end) return;

    const { value } = input;
    if (e.key === 'Backspace' && start > 1 && value[start - 1] === '.') {
      e.preventDefault();
      const nextRaw = value.slice(0, start - 2) + value.slice(start - 1);
      applyCashInput(nextRaw, start - 2);
    } else if (e.key === 'Delete' && start < value.length - 1 && value[start] === '.') {
      e.preventDefault();
      const nextRaw = value.slice(0, start) + value.slice(start + 2);
      applyCashInput(nextRaw, start);
    }
  };

  const editingCartItem = editingLineKey
    ? cart.find((c) => c.lineKey === editingLineKey) ?? null
    : null;

  useEffect(() => {
    if (!editingLineKey && !checkoutResult && !isTicketOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (editingLineKey) setEditingLineKey(null);
      else if (checkoutResult) setCheckoutResult(null);
      else setIsTicketOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingLineKey, checkoutResult, isTicketOpen]);

  const ingredientMap = useMemo(
    () => new Map(ingredients.map((ing) => [ing.id, ing])),
    [ingredients]
  );

  const openModifierModal = (item: CartItem) => {
    setEditingLineKey(item.lineKey);
    setDraftModifiers(item.modifiers ? { ...item.modifiers } : {});
  };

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
    const effectiveRecipe = computeModifiedRecipe(
      item.menuItem,
      ingredientMap,
      item.modifiers
    );
    for (const r of effectiveRecipe) {
      deductionMap[r.ingredientId] = round3(
        (deductionMap[r.ingredientId] || 0) + round3(r.amount * item.quantity)
      );
    }
  }

  // Matches backend availableStock (physical - reserved) used by PIC Dashboard & Capacity tab.
  // Also tracks live remaining makeable portions after subtracting modified recipes already in the active cart.
  const getMenuCapacity = (menu: MenuItem, modifiers?: OrderItemModifiers) => {
    const effectiveRecipe = modifiers
      ? computeModifiedRecipe(menu, ingredientMap, modifiers)
      : menu.recipe;
    if (effectiveRecipe.length === 0) {
      return { dbPortions: Infinity, livePortions: Infinity, bottleneck: null as string | null };
    }
    let dbMin = Infinity;
    let liveMin = Infinity;
    let bottleneck: string | null = null;

    for (const r of effectiveRecipe) {
      const ing = ingredientMap.get(r.ingredientId);
      if (!ing || r.amount <= 0) {
        return { dbPortions: 0, livePortions: 0, bottleneck: ing?.name ?? 'Bahan baku' };
      }
      const available = ing.availableStock ?? ing.stock;
      const inCart = deductionMap[r.ingredientId] || 0;
      const remaining = round3(Math.max(0, available - inCart));
      const reqMilli = Math.round(r.amount * 1000);
      const availMilli = Math.round(round3(Math.max(0, available)) * 1000);
      const remMilli = Math.round(remaining * 1000);
      const dbCap = reqMilli > 0 ? Math.floor(availMilli / reqMilli) : 0;
      const liveCap = reqMilli > 0 ? Math.floor(remMilli / reqMilli) : 0;

      if (dbCap < dbMin) dbMin = dbCap;
      if (liveCap < liveMin) {
        liveMin = liveCap;
        bottleneck = ing.name;
      }
    }

    return { dbPortions: dbMin, livePortions: liveMin, bottleneck };
  };

  const totalAmount = round2(
    cart.reduce((sum, item) => {
      const unitPrice =
        item.menuItem.price +
        computeModifierPriceDelta(item.menuItem, ingredientMap, item.modifiers);
      return sum + round2(unitPrice * item.quantity);
    }, 0)
  );
  const totalHPP = round2(
    cart.reduce((sum, item) => {
      const effectiveRecipe = computeModifiedRecipe(
        item.menuItem,
        ingredientMap,
        item.modifiers
      );
      return sum + calculateMenuHPP(effectiveRecipe) * item.quantity;
    }, 0)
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
    const ing = ingredientMap.get(id);
    if (ing) {
      const available = ing.availableStock ?? ing.stock;
      previewDeductions.push({
        name: ing.name,
        amount: needed,
        unit: ing.unit,
        current: available,
        insufficient: round3(available - needed) < 0,
      });
    }
  }
  const insufficientItems = previewDeductions.filter((d) => d.insufficient);
  const hasInsufficient = insufficientItems.length > 0;

  const isCashInsufficient = paymentMethod === 'cash' && cashGiven > 0 && cashGiven < totalAmount;
  const cashChange = Math.max(0, cashGiven - totalAmount);
  const canPay =
    cart.length > 0 &&
    !isSubmitting &&
    !hasInsufficient &&
    (paymentMethod !== 'cash' || cashGiven >= totalAmount);

  const handleCheckout = async () => {
    if (isSubmitting) return;
    setErrorMessage(null);

    if (cart.length === 0) {
      const msg = 'Keranjang belanja masih kosong.';
      setErrorMessage(msg);
      pushToast({ status: 'error', title: 'Transaksi Gagal', message: msg });
      return;
    }

    if (hasInsufficient) {
      const msg = `Stok bahan tidak cukup: ${insufficientItems
        .map(
          (d) =>
            `${d.name} (butuh ${d.amount.toLocaleString('id-ID')} ${d.unit}, tersedia ${d.current.toLocaleString('id-ID')} ${d.unit})`
        )
        .join('; ')}.`;
      setErrorMessage(msg);
      pushToast({ status: 'error', title: 'Stok Tidak Mencukupi', message: msg });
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
      items: cart.map((c) => [c.lineKey, c.quantity]),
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
    <div className="mx-auto max-w-[1600px] px-4 sm:px-6 pt-5 lg:pt-6 pb-36 md:pb-24 lg:pb-8 lg:grid lg:grid-cols-[minmax(0,1fr)_410px] xl:grid-cols-[minmax(0,1fr)_430px] lg:gap-6 items-start">
      {/* LEFT STAGE: Fresh Café Menu Catalog */}
      <section aria-label="Katalog menu" className="min-w-0 space-y-5">
        {/* Friendly Café Header + Prominent Search */}
        <div className="flex flex-col md:flex-row lg:flex-col xl:flex-row md:items-center lg:items-stretch xl:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-coffee">
                Menu BeskaBean
              </h1>
              <span className="rounded-lg bg-accent-soft border border-accent-border px-2.5 py-0.5 text-xs font-semibold text-accent">
                {filteredMenu.length} minuman
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <span>Kasir bertugas:</span>
              <select
                id="pos-cashier"
                aria-label="Pilih kasir bertugas"
                value={cashierName}
                onChange={(e) => setCashierName(e.target.value)}
                className="min-h-[44px] lg:min-h-8 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-coffee focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition-colors"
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

          <div className="relative w-full md:w-80 lg:w-full xl:w-80 min-w-0">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="text"
              aria-label="Cari menu"
              placeholder="Cari Kopi Susu, Americano, Matcha..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-11 rounded-2xl border border-line bg-surface pl-10 pr-11 text-sm text-ink placeholder:text-ink-muted shadow-sm focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Hapus pencarian"
                className="absolute right-0 top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-r-2xl text-ink-muted hover:text-coffee"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Tactile Category Cards Strip */}
        <nav aria-label="Kategori menu" className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 gap-2.5">
          {categories.map((cat) => {
            const isSelected = selectedCategory === cat.id;
            const CatIcon =
              cat.id === 'All'
                ? LayoutGrid
                : cat.id === 'Signature Coffee'
                  ? Sparkles
                  : cat.id === 'Classic Coffee'
                    ? Coffee
                    : CupSoda;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                aria-pressed={isSelected}
                className={`flex items-center justify-between gap-2 rounded-2xl px-2.5 sm:px-4 py-3 text-left transition-all min-w-0 ${isSelected
                    ? 'bg-coffee text-white shadow-md'
                    : 'bg-surface text-ink-secondary border border-line hover:border-highlight hover:text-coffee shadow-2xs'
                  }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-xl shrink-0 ${isSelected ? 'bg-surface/15 text-highlight' : 'bg-canvas text-coffee'
                      }`}
                  >
                    <CatIcon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="text-xs sm:text-sm font-bold truncate">{cat.label}</span>
                </div>
                <span
                  className={`font-mono text-xs font-bold tabular-nums ${isSelected ? 'text-highlight' : 'text-ink-muted'
                    }`}
                >
                  {countFor(cat.id)}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Horizontal Kopi Kenangan-Style Café Menu Cards */}
        <div className="@container/catalog">
          {filteredMenu.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line-strong bg-surface py-16 px-4 text-center space-y-2">
              <Coffee className="h-8 w-8 mx-auto text-coffee/40" />
              <p className="text-base font-bold text-coffee">Menu tidak ditemukan</p>
              <p className="text-sm text-ink-muted">
                Coba kata kunci lain atau pilih kategori Semua.
              </p>
            </div>
          ) : (
            <ul className="grid grid-cols-1 @min-[560px]/catalog:grid-cols-2 @min-[900px]/catalog:grid-cols-3 gap-3.5 sm:gap-4">
              {filteredMenu.map((menu) => {
                const { dbPortions, livePortions, bottleneck } = getMenuCapacity(menu);
                const isDbOutOfStock = dbPortions <= 0;
                const isLimitReached = !isDbOutOfStock && livePortions <= 0;
                const isLow = !isDbOutOfStock && livePortions > 0 && livePortions <= LOW_PORTION_THRESHOLD;
                const cartQty = cart
                  .filter((c) => c.menuItem.id === menu.id)
                  .reduce((sum, c) => sum + c.quantity, 0);
                const capacityTitle =
                  !Number.isFinite(livePortions)
                    ? 'Resep belum terhubung ke bahan baku'
                    : isDbOutOfStock
                      ? `Stok bahan habis (${bottleneck ?? 'bahan baku'})`
                      : `Bisa dibuat: ${livePortions} porsi lagi dari stok tersedia (pembatas: ${bottleneck ?? 'bahan baku'})`;

                return (
                  <li key={menu.id} className="@container/card">
                    <button
                      type="button"
                      disabled={isDbOutOfStock || isLimitReached || isSubmitting}
                      title={capacityTitle}
                      onClick={() => {
                        setErrorMessage(null);
                        addToCart(menu);
                      }}
                      aria-label={`Tambah ${menu.name}, ${rp(menu.price)}, ${isDbOutOfStock
                          ? 'stok habis'
                          : isLimitReached
                            ? 'batas stok tercapai di keranjang'
                            : `tersedia ${livePortions} porsi`
                        }`}
                      className={`group relative flex h-full w-full items-center gap-3 @min-[340px]/card:gap-3.5 rounded-2xl bg-surface p-3 text-left transition-all duration-200 ${isDbOutOfStock
                          ? 'opacity-55 cursor-not-allowed border border-line'
                          : isLimitReached
                            ? 'border border-brand ring-1 ring-brand shadow-sm cursor-not-allowed'
                            : cartQty > 0
                              ? 'border border-brand ring-1 ring-brand shadow-md active:scale-[0.99]'
                              : 'border border-line shadow-[0_2px_10px_-2px_rgba(107,66,47,0.07)] hover:border-highlight hover:shadow-[0_10px_24px_-6px_rgba(107,66,47,0.14)] hover:-translate-y-0.5 active:scale-[0.99]'
                        } motion-reduce:transition-none motion-reduce:hover:translate-y-0`}
                    >
                      <div className={`relative shrink-0 ${isDbOutOfStock ? 'grayscale' : ''}`}>
                        <ProductImage
                          key={resolveMenuImage(menu.name, menu.imageUrl) || 'none'}
                          name={menu.name}
                          src={resolveMenuImage(menu.name, menu.imageUrl)}
                        />
                        {cartQty > 0 && (
                          <span className="absolute -top-1.5 -right-1.5 flex h-6 min-w-6 items-center justify-center rounded-lg bg-brand px-1.5 font-mono text-xs font-bold text-white shadow-sm tabular-nums">
                            {cartQty}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-1 flex-col justify-between min-w-0 self-stretch py-0.5">
                        <div className="space-y-1">
                          <p className="text-[15px] font-bold leading-snug text-coffee line-clamp-1">
                            {menu.name}
                          </p>
                          <p className="text-xs text-ink-muted line-clamp-1">
                            {menu.description || menu.category}
                          </p>
                        </div>

                        <div className="flex flex-wrap @min-[270px]/card:flex-nowrap items-end justify-between gap-1.5 pt-2">
                          <div className="min-w-0 @min-[270px]/card:flex-1">
                            <span className="block font-mono text-sm @min-[310px]/card:text-[15px] font-bold text-ink tabular-nums truncate">
                              {rp(menu.price)}
                            </span>
                            {Number.isFinite(livePortions) && (
                              <span
                                className={`flex items-center gap-1 text-[11px] font-medium tabular-nums min-w-0 ${isDbOutOfStock
                                    ? 'text-status-danger-text font-semibold'
                                    : isLimitReached || isLow
                                      ? 'text-status-warning-text font-semibold'
                                      : 'text-ink-muted'
                                  }`}
                              >
                                <span
                                  className={`h-1.5 w-1.5 rounded-full shrink-0 ${isDbOutOfStock
                                      ? 'bg-status-danger-text'
                                      : isLimitReached || isLow
                                        ? 'bg-status-warning-text'
                                        : 'bg-brand'
                                    }`}
                                />
                                <span className="truncate">
                                  {isDbOutOfStock
                                    ? 'Stok habis'
                                    : isLimitReached
                                      ? 'Maks. stok'
                                      : isLow
                                        ? `Sisa ${livePortions} porsi`
                                        : `Tersedia ${livePortions}`}
                                </span>
                              </span>
                            )}
                          </div>

                          {!isDbOutOfStock && (
                            <span
                              className={`inline-flex h-8 min-w-[5.25rem] items-center justify-center gap-1 rounded-xl border px-2 text-xs font-bold whitespace-nowrap transition-colors shrink-0 ${isLimitReached
                                  ? 'border-transparent bg-surface-muted text-ink-muted'
                                  : cartQty > 0
                                    ? 'border-accent-border bg-accent-soft text-accent'
                                    : 'border-transparent bg-brand text-white group-hover:bg-brand-hover'
                                }`}
                            >
                              <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>{cartQty > 0 ? 'Tambah' : 'Pilih'}</span>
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
          className="lg:hidden fixed inset-0 z-[55] bg-ink/40"
          onClick={() => setIsTicketOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* RIGHT PANEL: Floating Café Order Ticket with Warm Coffee Brown Header */}
      <aside
        id="pos-billing-panel"
        aria-label="Ringkasan pesanan"
        className={`${isTicketOpen ? 'flex' : 'hidden'
          } lg:flex fixed lg:sticky lg:top-[4.5rem] inset-x-0 bottom-0 z-[60] lg:z-auto max-h-[90dvh] lg:h-[calc(100dvh-5.5rem)] flex-col rounded-t-3xl lg:rounded-3xl border border-line bg-surface shadow-md overflow-x-hidden overflow-y-auto min-h-0`}
      >
        {/* Warm Coffee Brown Ticket Banner */}
        <div className="shrink-0 bg-coffee px-5 py-3 text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <h2 className="font-display text-lg font-bold tracking-tight truncate">Pesanan Aktif</h2>
            {totalCartItems > 0 && (
              <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-lg bg-highlight px-2 font-mono text-xs font-bold text-ink tabular-nums shrink-0">
                {totalCartItems}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {cart.length > 0 && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  clearCart();
                  setCashGiven(0);
                }}
                title="Kosongkan keranjang pesanan"
                className="inline-flex items-center gap-1 rounded-lg bg-surface/15 px-3 lg:px-2.5 min-h-[44px] lg:min-h-8 text-xs font-semibold text-white hover:bg-surface/25 disabled:opacity-40 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsTicketOpen(false)}
              aria-label="Tutup panel pesanan"
              className="lg:hidden flex h-11 w-11 items-center justify-center rounded-lg bg-surface/15 text-white hover:bg-surface/25"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Order Fulfillment & Customer Input */}
        <header className="shrink-0 px-4 pt-3 pb-3 border-b border-line bg-canvas/55 space-y-2.5">
          <div
            role="group"
            aria-label="Tipe pesanan"
            className="grid grid-cols-3 rounded-xl bg-surface p-1 border border-line gap-1"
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
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg min-h-[44px] lg:min-h-8 px-1.5 text-xs transition-all min-w-0 ${active
                      ? 'bg-coffee text-white font-semibold shadow-2xs'
                      : 'text-ink-secondary hover:bg-canvas font-medium'
                    }`}
                >
                  <ModeIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>

          <input
            type="text"
            aria-label="Nama pelanggan atau nomor meja"
            placeholder="Nama pelanggan / no. meja (opsional)"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            className="w-full h-11 lg:h-9 rounded-xl bg-surface px-3 text-xs sm:text-sm text-ink placeholder:text-ink-muted border border-line focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition-colors"
          />
        </header>

        {/* Flat Order Line List (Matches feat/ui-pos-redesign Single-Row Rhythm) */}
        <div className="flex-1 min-h-[88px] overflow-y-auto px-4">
          {errorMessage && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-lg border border-status-danger-border bg-status-danger-bg px-3 py-2 text-xs sm:text-sm text-status-danger-text"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span className="min-w-0 break-words">{errorMessage}</span>
            </div>
          )}

          {cart.length === 0 ? (
            <div className="flex h-full min-h-[120px] flex-col items-center justify-center text-center px-6 py-4">
              <ShoppingBag className="h-8 w-8 text-ink-muted/45" strokeWidth={1.5} aria-hidden="true" />
              <p className="mt-2.5 text-base font-medium text-ink">Belum ada pesanan</p>
              <p className="mt-0.5 text-sm text-ink-muted">
                Ketuk produk di sebelah kiri untuk menambahkan ke pesanan.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {cart.map((item) => {
                const { livePortions } = getMenuCapacity(item.menuItem, item.modifiers);
                const canAddMore = livePortions > 0;
                const availableGroups = isDrinkMenu(item.menuItem.category)
                  ? getAvailableModifierGroups(item.menuItem, ingredientMap)
                  : [];
                const canCustomize = availableGroups.length > 0;
                const modifierSummary = formatModifierSummary(item.modifiers);
                const priceDelta = computeModifierPriceDelta(
                  item.menuItem,
                  ingredientMap,
                  item.modifiers
                );
                const unitPrice = item.menuItem.price + priceDelta;
                const lineSubtotal = round2(unitPrice * item.quantity);

                return (
                  <li
                    key={item.lineKey}
                    className="animate-line-in flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 py-3"
                  >
                    <div className="min-w-0 flex-1 basis-full sm:basis-auto">
                      <p className="text-sm font-medium text-ink leading-snug break-words">
                        {item.menuItem.name}
                      </p>
                      {modifierSummary && (
                        <p className="mt-0.5 text-xs font-medium text-accent leading-snug">
                          {modifierSummary}
                        </p>
                      )}
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-ink-muted tabular-nums">
                          {rp(unitPrice)}
                        </span>
                        {canCustomize && (
                          <button
                            type="button"
                            onClick={() => openModifierModal(item)}
                            aria-label={`Atur takaran ${item.menuItem.name}${modifierSummary ? `, saat ini ${modifierSummary}` : ''}`}
                            className={`inline-flex items-center gap-1 rounded-md border px-2.5 lg:px-2 min-h-[44px] lg:min-h-7 text-xs font-medium transition-colors ${modifierSummary
                                ? 'border-accent-border bg-accent-soft text-accent hover:bg-highlight'
                                : 'border-line-strong bg-surface text-ink-secondary hover:bg-surface-muted hover:text-ink'
                              }`}
                          >
                            <SlidersHorizontal className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>{modifierSummary ? 'Ubah' : 'Takaran'}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-1.5 w-full sm:w-auto shrink-0">
                      {/* Flat Inline Stepper */}
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          aria-label={`Kurangi ${item.menuItem.name}${modifierSummary ? ` (${modifierSummary})` : ''}`}
                          onClick={() => updateCartQuantity(item.lineKey, -1)}
                          className="flex h-11 w-11 lg:h-9 lg:w-9 items-center justify-center rounded-md text-ink-secondary hover:bg-surface-muted transition-colors"
                        >
                          <Minus className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <span className="w-6 text-center font-mono text-sm font-semibold text-ink tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={!canAddMore}
                          aria-label={`Tambah ${item.menuItem.name}${modifierSummary ? ` (${modifierSummary})` : ''}`}
                          onClick={() => updateCartQuantity(item.lineKey, 1)}
                          className="flex h-11 w-11 lg:h-9 lg:w-9 items-center justify-center rounded-md text-ink-secondary hover:bg-surface-muted disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                        >
                          <Plus className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <span className="w-[74px] shrink-0 text-right font-mono text-sm font-semibold text-ink tabular-nums">
                          {formatRibuan(lineSubtotal)}
                        </span>

                        <button
                          type="button"
                          aria-label={`Hapus ${item.menuItem.name}${modifierSummary ? ` (${modifierSummary})` : ''}`}
                          onClick={() => removeFromCart(item.lineKey)}
                          className="flex h-11 w-11 lg:h-9 lg:w-8 shrink-0 items-center justify-center rounded-md text-ink-muted hover:text-status-danger-text transition-colors"
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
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
                className="flex w-full min-h-[44px] lg:min-h-9 items-center justify-between text-xs sm:text-sm text-ink-secondary hover:text-ink transition-colors"
              >
                <span className="flex items-center gap-2 font-medium">
                  <span>Pemotongan bahan ({previewDeductions.length})</span>
                  {hasInsufficient && (
                    <span className="text-xs font-semibold text-status-danger-text">
                      Stok kurang
                    </span>
                  )}
                </span>
                <ChevronDown
                  className={`h-4 w-4 text-ink-muted transition-transform ${showBOMDetails ? 'rotate-180' : ''
                    }`}
                  aria-hidden="true"
                />
              </button>

              {showBOMDetails && (
                <div className="mt-1 pb-1.5 space-y-1 text-xs">
                  {previewDeductions.map((d) => (
                    <div
                      key={d.name}
                      className={`flex justify-between gap-2 ${d.insufficient ? 'text-status-danger-text font-semibold' : 'text-ink-muted'
                        }`}
                    >
                      <span className="min-w-0 truncate">{d.name}</span>
                      <span className="font-mono tabular-nums shrink-0">
                        -{d.amount.toLocaleString('id-ID')} {d.unit} (sisa{' '}
                        {Math.max(0, round3(d.current - d.amount)).toLocaleString('id-ID')})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Anchored Checkout Dock (Matches feat/ui-pos-redesign) */}
        <footer className="shrink-0 border-t border-line bg-canvas/55 px-4 pt-3 pb-4 space-y-3 pb-safe">
          {/* Totals */}
          <dl className="space-y-1 text-xs sm:text-sm">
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
              <dt className="text-sm sm:text-base font-semibold text-ink">Total</dt>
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
                  className={`flex items-center justify-center gap-1.5 min-h-[44px] lg:min-h-10 rounded-lg border text-xs sm:text-sm font-semibold transition-colors min-w-0 px-1.5 ${active
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted'
                    }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{label}</span>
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
                  onClick={() => {
                    pendingCashCursorRef.current = null;
                    setCashGiven(totalAmount);
                    setErrorMessage(null);
                  }}
                  className={`min-h-[44px] lg:min-h-9 rounded-md border text-xs sm:text-sm font-medium transition-colors disabled:opacity-40 ${cashGiven === totalAmount && totalAmount > 0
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
                      pendingCashCursorRef.current = null;
                      setCashGiven(amt);
                      setErrorMessage(null);
                    }}
                    className={`min-h-[44px] lg:min-h-9 rounded-md border font-mono text-xs sm:text-sm font-medium transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${cashGiven === amt && cashGiven !== totalAmount
                        ? 'border-brand bg-brand text-brand-text'
                        : 'border-line bg-surface text-ink hover:bg-surface-muted'
                      }`}
                  >
                    {amt / 1000}rb
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 min-[340px]:grid-cols-2 gap-2 items-center">
                <div className="relative min-w-0">
                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-xs text-ink-muted">
                    Rp
                  </span>
                  <input
                    ref={cashInputRef}
                    id="pos-cash-given"
                    aria-label="Uang tunai diterima"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="off"
                    value={cashGiven > 0 ? formatRibuan(cashGiven) : ''}
                    onChange={(e) => applyCashInput(e.target.value, e.target.selectionStart)}
                    onKeyDown={handleCashKeyDown}
                    placeholder="Diterima"
                    className="w-full h-11 lg:h-10 rounded-lg border border-line-strong bg-surface pl-8 pr-2.5 text-right font-mono text-sm font-semibold text-ink tabular-nums focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                </div>

                <div
                  aria-live="polite"
                  className={`flex items-center justify-between gap-1.5 min-w-0 h-11 lg:h-10 rounded-lg px-2.5 text-xs sm:text-sm ${isCashInsufficient
                      ? 'bg-status-danger-bg text-status-danger-text'
                      : 'bg-accent-soft text-accent'
                    }`}
                >
                  <span className="font-medium">{isCashInsufficient ? 'Kurang' : 'Kembali'}</span>
                  <span className="font-mono font-bold tabular-nums">
                    {formatRibuan(isCashInsufficient ? totalAmount - cashGiven : cashChange)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Inline Stock Shortage Alert (Visible Even When BOM Accordion Is Collapsed) */}
          {hasInsufficient && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-status-danger-border bg-status-danger-bg px-3 py-2 text-xs sm:text-sm text-status-danger-text"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0 space-y-0.5">
                <p className="font-semibold">Stok bahan tidak mencukupi untuk pesanan ini</p>
                <p className="break-words text-xs">
                  {insufficientItems
                    .map(
                      (d) =>
                        `${d.name} (butuh ${d.amount.toLocaleString('id-ID')} ${d.unit}, tersedia ${d.current.toLocaleString('id-ID')} ${d.unit})`
                    )
                    .join('; ')}
                  . Kurangi jumlah atau ubah takaran.
                </p>
              </div>
            </div>
          )}

          {/* Single Full-Width Primary Payment CTA */}
          <button
            type="button"
            onClick={handleCheckout}
            disabled={!canPay}
            className="flex w-full h-12 items-center justify-between rounded-xl bg-brand px-5 text-sm sm:text-base font-bold text-brand-text shadow-[0_6px_18px_-4px_rgba(52,118,83,0.35)] hover:bg-brand-hover active:scale-[0.99] disabled:opacity-40 disabled:shadow-none disabled:cursor-not-allowed transition-all"
          >
            {isSubmitting ? (
              <span className="flex items-center gap-2 mx-auto">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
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
        <div className="lg:hidden fixed bottom-[4.5rem] md:bottom-4 inset-x-3 z-30">
          <button
            type="button"
            onClick={() => setIsTicketOpen(true)}
            className="flex w-full h-12 items-center justify-between rounded-lg bg-brand px-4 text-sm font-semibold text-brand-text shadow-lg"
          >
            <span>Lihat pesanan ({totalCartItems})</span>
            <span className="font-mono font-semibold tabular-nums">{rp(totalAmount)}</span>
          </button>
        </div>
      )}

      {/* Measurable Drink Modifier Modal */}
      {editingCartItem && (() => {
        const modalGroups = getAvailableModifierGroups(editingCartItem.menuItem, ingredientMap);
        const sanitizedDraft = sanitizeModifiersForMenu(
          editingCartItem.menuItem,
          ingredientMap,
          draftModifiers
        );
        const draftRecipe = computeModifiedRecipe(
          editingCartItem.menuItem,
          ingredientMap,
          sanitizedDraft
        );
        const draftPriceDelta = computeModifierPriceDelta(
          editingCartItem.menuItem,
          ingredientMap,
          sanitizedDraft
        );
        const draftUnitPrice = editingCartItem.menuItem.price + draftPriceDelta;
        const draftHppPerUnit = calculateMenuHPP(draftRecipe);
        const draftHasChanges = hasNonDefaultModifiers(sanitizedDraft);

        const currentLineRecipe = computeModifiedRecipe(
          editingCartItem.menuItem,
          ingredientMap,
          editingCartItem.modifiers
        );
        const currentLineUsage: Record<string, number> = {};
        for (const r of currentLineRecipe) {
          currentLineUsage[r.ingredientId] = round3(
            (currentLineUsage[r.ingredientId] || 0) + r.amount * editingCartItem.quantity
          );
        }
        const draftShortages: { name: string; needed: number; available: number; unit: string }[] = [];
        for (const r of draftRecipe) {
          const ing = ingredientMap.get(r.ingredientId);
          if (!ing) continue;
          const available = ing.availableStock ?? ing.stock;
          const otherNeed = Math.max(
            0,
            round3((deductionMap[r.ingredientId] || 0) - (currentLineUsage[r.ingredientId] || 0))
          );
          const totalNeed = round3(otherNeed + r.amount * editingCartItem.quantity);
          if (round3(available - totalNeed) < 0) {
            draftShortages.push({
              name: ing.name,
              needed: totalNeed,
              available,
              unit: ing.unit,
            });
          }
        }

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="modifier-modal-title"
            className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center bg-ink/45 sm:p-4"
            onClick={() => setEditingLineKey(null)}
          >
            <div
              className="w-full sm:max-w-lg max-h-[90dvh] flex flex-col rounded-t-xl sm:rounded-xl bg-surface border border-line shadow-xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <header className="shrink-0 flex items-start justify-between gap-3 border-b border-line px-4 sm:px-5 py-3.5 sm:py-4">
                <div className="min-w-0">
                  <h3
                    id="modifier-modal-title"
                    className="font-display text-lg font-semibold text-ink leading-snug break-words"
                  >
                    Takaran: {editingCartItem.menuItem.name}
                  </h3>
                  <p className="mt-1 text-sm text-ink-muted">
                    Pilih takaran resep per cup ({editingCartItem.quantity}x di keranjang). Pemotongan stok mengikuti takaran ini.
                  </p>
                </div>
                <button
                  type="button"
                  autoFocus
                  onClick={() => setEditingLineKey(null)}
                  aria-label="Tutup pengaturan takaran"
                  className="flex h-11 w-11 -mr-1.5 -mt-1 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </header>

              <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-4 space-y-5">
                {modalGroups.map((group) => {
                  const selectedValue = draftModifiers[group.key] ?? 'normal';
                  return (
                    <fieldset key={group.key} className="space-y-2.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                        <legend className="text-sm font-semibold text-ink">
                          {group.label}
                        </legend>
                        <span className="text-xs sm:text-sm text-ink-muted">
                          {group.ingredientNames.length > 0 && group.baseAmount !== null && group.unit
                            ? `${group.ingredientNames.join(' + ')} (Normal: ${group.baseAmount.toLocaleString('id-ID')} ${group.unit})`
                            : 'Catatan penyajian (tidak memotong stok)'}
                        </span>
                      </div>

                      <div
                        role="radiogroup"
                        aria-label={group.label}
                        className="grid grid-cols-2 sm:grid-cols-3 gap-2.5"
                      >
                        {group.options.map((opt) => {
                          const isSelected = selectedValue === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              role="radio"
                              aria-checked={isSelected}
                              onClick={() =>
                                setDraftModifiers((prev) => ({
                                  ...prev,
                                  [group.key]: opt.value,
                                }))
                              }
                              className={`flex min-h-[52px] flex-col items-start justify-center rounded-lg border px-3.5 py-2.5 text-left transition-colors ${isSelected
                                  ? 'border-accent bg-accent-soft ring-1 ring-accent'
                                  : 'border-line bg-surface hover:border-line-strong hover:bg-surface-muted'
                                }`}
                            >
                              <span className="text-sm font-semibold leading-tight text-ink">
                                {opt.label}
                              </span>
                              {(opt.targetAmount !== null && opt.unit) ? (
                                <span className="mt-1 font-mono text-xs text-ink-secondary tabular-nums leading-tight">
                                  {opt.targetAmount.toLocaleString('id-ID')} {opt.unit}
                                  {opt.priceDelta > 0 && (
                                    <span className="text-accent font-semibold">
                                      {' '}(+{rp(opt.priceDelta)})
                                    </span>
                                  )}
                                </span>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    </fieldset>
                  );
                })}

                {draftShortages.length > 0 && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-lg border border-status-warning-border bg-status-warning-bg px-3.5 py-3 text-sm text-status-warning-text"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-0.5">
                      <p className="font-semibold">Stok bahan tidak mencukupi untuk takaran ini</p>
                      <p className="text-xs sm:text-sm">
                        {draftShortages
                          .map(
                            (s) =>
                              `${s.name}: butuh ${s.needed.toLocaleString('id-ID')} ${s.unit}, tersedia ${s.available.toLocaleString('id-ID')} ${s.unit}`
                          )
                          .join('; ')}
                      </p>
                    </div>
                  </div>
                )}

                <div className="rounded-lg border border-line bg-canvas p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-semibold text-ink">Ringkasan BOM per cup</span>
                    {canSeeHpp && (
                      <span className="font-mono text-xs text-ink-muted tabular-nums">
                        HPP/cup: {rp(draftHppPerUnit)}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-xs sm:text-sm text-ink-secondary">
                    {draftRecipe.map((r) => {
                      const ing = ingredientMap.get(r.ingredientId);
                      if (!ing) return null;
                      return (
                        <span key={r.ingredientId} className="font-mono tabular-nums">
                          {ing.name}: {r.amount.toLocaleString('id-ID')} {ing.unit}
                        </span>
                      );
                    })}
                    {sanitizedDraft?.sweetness === 'none' && (
                      <span className="font-mono text-accent font-medium">
                        Pemanis: 0 (tidak dipotong)
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <footer className="shrink-0 border-t border-line bg-canvas/60 px-4 sm:px-5 py-3.5 sm:py-4 space-y-3 pb-safe">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <span className="text-sm font-semibold text-ink">Harga/cup</span>
                    {draftPriceDelta > 0 && (
                      <span className="ml-2 text-sm font-semibold text-accent">
                        (+{rp(draftPriceDelta)})
                      </span>
                    )}
                  </div>
                  <span className="text-xl font-bold text-ink font-mono tabular-nums">
                    {rp(draftUnitPrice)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={!draftHasChanges}
                    onClick={() => setDraftModifiers({})}
                    className="h-12 rounded-xl border border-line-strong bg-surface px-3.5 sm:px-4 text-sm font-semibold text-ink hover:bg-surface-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    Reset Normal
                  </button>
                  <button
                    type="button"
                    disabled={draftShortages.length > 0}
                    onClick={() => {
                      if (draftShortages.length > 0) return;
                      updateCartItemModifiers(editingCartItem.lineKey, sanitizedDraft ?? {});
                      setErrorMessage(null);
                      setEditingLineKey(null);
                    }}
                    className="h-12 flex-1 min-w-[140px] rounded-xl bg-brand px-4 sm:px-5 text-sm sm:text-base font-semibold text-brand-text hover:bg-brand-hover active:scale-[0.99] disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                  >
                    Simpan Takaran
                  </button>
                </div>
              </footer>
            </div>
          </div>
        );
      })()}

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
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-xl bg-surface p-4 sm:p-6 shadow-xl border border-line"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent">
                <Check className="h-6 w-6" aria-hidden="true" />
              </span>
              <h3
                id="receipt-modal-title"
                className="mt-3 font-display text-xl font-semibold text-ink"
              >
                Pembayaran diterima
              </h3>
              <p className="mt-1 font-mono text-sm text-ink-muted">
                {checkoutResult.order.id} &middot; {checkoutResult.order.timestamp}
              </p>
              <p className="mt-1 text-sm text-ink-secondary">
                {checkoutResult.orderType}
                {checkoutResult.customerName ? ` • ${checkoutResult.customerName}` : ''}
              </p>
            </div>

            <div className="my-4 border-y border-dashed border-line-strong py-3.5 space-y-2 font-mono text-sm">
              {checkoutResult.order.items.map((it, idx) => (
                <div
                  key={`${it.menuItemId}-${it.menuItemName}-${idx}`}
                  className="flex items-start justify-between gap-3 text-ink"
                >
                  <span className="min-w-0 break-words leading-snug">
                    {it.quantity}&times; {it.menuItemName}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {formatRibuan(it.subtotal)}
                  </span>
                </div>
              ))}
            </div>

            <dl className="space-y-1.5 font-mono text-sm">
              <div className="flex justify-between font-bold text-ink text-base">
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

            <p className="mt-3.5 text-center text-sm text-ink-muted">
              Stok bahan baku otomatis terpotong sesuai resep.
            </p>

            {/* Thermal Print & WhatsApp E-Receipt Controls */}
            <div className="mt-4 pt-3.5 border-t border-line space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-secondary">
                <span className="font-medium">Kertas Thermal</span>
                <div className="inline-flex rounded-lg bg-surface-muted p-0.5 border border-line/70">
                  {(['58mm', '80mm'] as const).map((width) => (
                    <button
                      key={width}
                      type="button"
                      aria-pressed={receiptPaperWidth === width}
                      onClick={() => setReceiptPaperWidth(width)}
                      className={`rounded-md px-3 min-h-[44px] lg:min-h-9 font-mono text-xs font-semibold transition-colors ${receiptPaperWidth === width
                          ? 'bg-brand text-brand-text'
                          : 'text-ink-muted hover:text-ink'
                        }`}
                    >
                      {width}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5">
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
                  className="h-11 rounded-lg border border-line-strong bg-surface px-3.5 text-sm font-semibold text-ink hover:bg-surface-muted transition-colors inline-flex items-center justify-center gap-2"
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
                  className="h-11 rounded-lg border border-line-strong bg-surface px-3.5 text-sm font-semibold text-ink hover:bg-surface-muted transition-colors inline-flex items-center justify-center gap-2"
                >
                  {receiptCopied ? (
                    <>
                      <Check className="h-4 w-4 text-accent" aria-hidden="true" />
                      <span className="text-accent">Tersalin!</span>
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
              autoFocus
              onClick={() => setCheckoutResult(null)}
              className="mt-3.5 w-full h-12 rounded-xl bg-brand text-base font-semibold text-brand-text hover:bg-brand-hover transition-colors"
            >
              Pesanan Baru
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
