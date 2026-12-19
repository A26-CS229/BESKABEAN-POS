'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '@/context/AppContext';
import { resolveMenuImage } from '@/lib/menuImage';
import type { MenuItem, RecipeItem } from '@/types';
import ConfirmModal from '@/components/ui/ConfirmModal';
import {
  Plus,
  Trash2,
  Edit3,
  Layers,
  Info,
  AlertCircle,
  Image as ImageIcon,
  Loader2,
  Search,
  X,
} from 'lucide-react';

function RecipeThumb({
  name,
  src,
  size = 'sm',
}: {
  name: string;
  src?: string;
  size?: 'sm' | 'lg';
}) {
  const [hasError, setHasError] = useState(false);
  const dims = size === 'sm' ? 'h-10 w-10 rounded-lg' : 'h-14 w-14 rounded-xl';

  if (!src || hasError) {
    return (
      <div
        className={`${dims} bg-surface-muted border border-line flex flex-col items-center justify-center text-ink-muted shrink-0`}
      >
        <ImageIcon className={size === 'sm' ? 'h-4 w-4' : 'h-5 w-5'} />
        {size === 'lg' && <span className="text-[8px] mt-0.5">No Image</span>}
      </div>
    );
  }

  return (
    <div className={`${dims} relative overflow-hidden shrink-0 border border-line bg-surface-muted`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={name}
        onError={() => setHasError(true)}
        className="w-full h-full object-cover"
      />
    </div>
  );
}

export default function RecipesView() {
  const {
    menuItems,
    ingredients,
    calculateMenuHPP,
    addMenuItem,
    updateMenuItem,
    deleteMenuItem,
    pushToast,
    updateToast,
  } = useApp();

  const [selectedMenu, setSelectedMenu] = useState<MenuItem | null>(null);
  const activeMenu =
    (selectedMenu ? menuItems.find((m) => m.id === selectedMenu.id) : null) ??
    menuItems[0] ??
    null;
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MenuItem | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const recipeListRef = useRef<HTMLDivElement>(null);
  const pendingFocusIndexRef = useRef<number | null>(null);

  const [editingRecipe, setEditingRecipe] = useState<{
    id?: string;
    name: string;
    category: 'Signature Coffee' | 'Classic Coffee' | 'Non-Coffee' | 'Snack';
    price: string;
    description: string;
    imageUrl: string;
    recipe: RecipeItem[];
  }>({
    name: '',
    category: 'Signature Coffee',
    price: '20000',
    description: '',
    imageUrl: '',
    recipe: [],
  });

  useEffect(() => {
    if (!isModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) setIsModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isModalOpen, isSaving]);

  const handleOpenEdit = (menu: MenuItem) => {
    setModalError(null);
    setEditingRecipe({
      id: menu.id,
      name: menu.name,
      category: menu.category,
      price: menu.price.toString(),
      description: menu.description || '',
      imageUrl: menu.imageUrl || '',
      recipe: menu.recipe.map((r) => ({ ...r })),
    });
    setIsModalOpen(true);
  };

  const handleOpenAdd = () => {
    setModalError(null);
    const defaultRecipe: RecipeItem[] = [];
    if (ingredients[0]) {
      defaultRecipe.push({ ingredientId: ingredients[0].id, amount: 18 });
    }
    if (ingredients[6] && ingredients[6].id !== ingredients[0]?.id) {
      defaultRecipe.push({ ingredientId: ingredients[6].id, amount: 1 });
    } else if (ingredients[1] && ingredients[1].id !== ingredients[0]?.id) {
      defaultRecipe.push({ ingredientId: ingredients[1].id, amount: 1 });
    }
    setEditingRecipe({
      name: '',
      category: 'Signature Coffee',
      price: '20000',
      description: '',
      imageUrl: '',
      recipe: defaultRecipe,
    });
    setIsModalOpen(true);
  };

  useEffect(() => {
    if (pendingFocusIndexRef.current === null) return;
    const targetIdx = pendingFocusIndexRef.current;
    pendingFocusIndexRef.current = null;
    if (recipeListRef.current) {
      recipeListRef.current.scrollTop = recipeListRef.current.scrollHeight;
      const selectEl = recipeListRef.current.querySelector<HTMLSelectElement>(
        `select[data-recipe-idx="${targetIdx}"]`
      );
      selectEl?.focus();
    }
  }, [editingRecipe.recipe.length]);

  const handleAddRecipeIngredient = () => {
    setModalError(null);
    const existingEmptyIdx = editingRecipe.recipe.findIndex((r) => !r.ingredientId.trim());
    if (existingEmptyIdx !== -1) {
      if (recipeListRef.current) {
        const selectEl = recipeListRef.current.querySelector<HTMLSelectElement>(
          `select[data-recipe-idx="${existingEmptyIdx}"]`
        );
        selectEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        selectEl?.focus();
      }
      return;
    }

    const usedIds = new Set(editingRecipe.recipe.map((r) => r.ingredientId).filter(Boolean));
    const hasUnused = ingredients.some((ing) => !usedIds.has(ing.id));
    if (!hasUnused) return;

    pendingFocusIndexRef.current = editingRecipe.recipe.length;
    setEditingRecipe((prev) => ({
      ...prev,
      recipe: [...prev.recipe, { ingredientId: '', amount: 0 }],
    }));
  };

  const handleRemoveRecipeIngredient = (index: number) => {
    setEditingRecipe((prev) => ({
      ...prev,
      recipe: prev.recipe.filter((_, idx) => idx !== index),
    }));
  };

  const handleRecipeAmountChange = (index: number, amount: number) => {
    setEditingRecipe((prev) => ({
      ...prev,
      recipe: prev.recipe.map((r, idx) => (idx === index ? { ...r, amount } : r)),
    }));
  };

  const handleRecipeIngredientChange = (index: number, ingredientId: string) => {
    setEditingRecipe((prev) => ({
      ...prev,
      recipe: prev.recipe.map((r, idx) => (idx === index ? { ...r, ingredientId } : r)),
    }));
  };

  const handleSaveMenu = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setModalError(null);

    if (!editingRecipe.name.trim()) {
      const msg = 'Nama menu tidak boleh kosong.';
      setModalError(msg);
      pushToast({ status: 'error', title: 'Validasi Resep Gagal', message: msg });
      return;
    }

    const priceNum = Number(editingRecipe.price);
    if (isNaN(priceNum) || priceNum <= 0) {
      const msg = 'Harga jual harus berupa angka lebih dari 0.';
      setModalError(msg);
      pushToast({ status: 'error', title: 'Validasi Resep Gagal', message: msg });
      return;
    }

    if (editingRecipe.recipe.length === 0) {
      const msg = 'Resep wajib memiliki minimal 1 komponen bahan baku.';
      setModalError(msg);
      pushToast({ status: 'error', title: 'Validasi Resep Gagal', message: msg });
      return;
    }

    if (editingRecipe.recipe.some((r) => !r.ingredientId.trim())) {
      const msg = 'Pilih bahan baku terlebih dahulu pada setiap baris resep yang ditambahkan.';
      setModalError(msg);
      pushToast({ status: 'error', title: 'Validasi Resep Gagal', message: msg });
      return;
    }

    if (editingRecipe.recipe.some((r) => isNaN(r.amount) || r.amount <= 0)) {
      const msg = 'Takaran tiap bahan baku dalam resep harus lebih dari 0.';
      setModalError(msg);
      pushToast({ status: 'error', title: 'Validasi Resep Gagal', message: msg });
      return;
    }

    const recipeIds = editingRecipe.recipe.map((r) => r.ingredientId);
    if (new Set(recipeIds).size !== recipeIds.length) {
      const msg = 'Bahan baku yang sama tidak boleh dipilih lebih dari sekali dalam satu resep.';
      setModalError(msg);
      pushToast({ status: 'error', title: 'Validasi Resep Gagal', message: msg });
      return;
    }

    setIsSaving(true);
    const toastId = pushToast({
      status: 'processing',
      title: editingRecipe.id ? 'Menyimpan Perubahan Resep...' : 'Menambahkan Menu Baru...',
    });

    try {
      const payload = {
        name: editingRecipe.name.trim(),
        category: editingRecipe.category,
        price: priceNum,
        description: editingRecipe.description.trim(),
        imageUrl: editingRecipe.imageUrl.trim() || undefined,
        recipe: editingRecipe.recipe,
      };

      if (editingRecipe.id) {
        await updateMenuItem(editingRecipe.id, payload);
        updateToast(toastId, {
          status: 'success',
          title: 'Resep Diperbarui',
          message: `Menu "${payload.name}" dan komposisi BOM berhasil disimpan.`,
        });
      } else {
        await addMenuItem({ ...payload, available: true });
        updateToast(toastId, {
          status: 'success',
          title: 'Menu Baru Ditambahkan',
          message: `"${payload.name}" kini tersedia di Kasir POS.`,
        });
      }
      setIsModalOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan menu & resep.';
      setModalError(msg);
      updateToast(toastId, {
        status: 'error',
        title: 'Gagal Menyimpan Resep',
        message: msg,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDeleteMenu = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    const toastId = pushToast({
      status: 'processing',
      title: 'Menghapus Menu...',
    });
    try {
      await deleteMenuItem(target.id);
      if (selectedMenu?.id === target.id) {
        setSelectedMenu(null);
      }
      updateToast(toastId, {
        status: 'success',
        title: 'Menu Dihapus',
        message: `"${target.name}" dihapus dari daftar resep & POS.`,
      });
    } catch (err) {
      updateToast(toastId, {
        status: 'error',
        title: 'Gagal Menghapus Menu',
        message: err instanceof Error ? err.message : 'Terjadi kesalahan saat menghapus menu.',
      });
    }
  };

  const activeHPP = activeMenu ? calculateMenuHPP(activeMenu.recipe) : 0;
  const activeMargin = activeMenu ? activeMenu.price - activeHPP : 0;
  const activeMarginPct =
    activeMenu && activeMenu.price > 0
      ? ((activeMargin / activeMenu.price) * 100).toFixed(1)
      : '0';
  const activeHppPct =
    activeMenu && activeMenu.price > 0
      ? Math.min(100, Math.max(0, Math.round((activeHPP / activeMenu.price) * 100)))
      : 0;

  const activeMakeablePortions = activeMenu
    ? activeMenu.recipe.length === 0
      ? Infinity
      : Math.min(
          ...activeMenu.recipe.map((r) => {
            const ing = ingredients.find((i) => i.id === r.ingredientId);
            if (!ing || r.amount <= 0) return 0;
            return Math.floor(Math.max(0, ing.availableStock ?? ing.stock) / r.amount);
          })
        )
    : 0;

  const recipeCategories = ['All', 'Signature Coffee', 'Classic Coffee', 'Non-Coffee', 'Snack'];
  const filteredMenuItems = menuItems.filter((m) => {
    const matchCat = selectedCategory === 'All' || m.category === selectedCategory;
    const matchQ =
      !searchQuery.trim() ||
      m.name.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
      (m.description && m.description.toLowerCase().includes(searchQuery.trim().toLowerCase()));
    return matchCat && matchQ;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-coffee tracking-tight">
            Resep &amp; HPP
          </h1>
          <p className="text-xs sm:text-sm text-ink-muted mt-1">
            Atur komposisi BOM per porsi dan pantau margin kotor tiap menu.
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenAdd}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand px-4 h-11 text-xs sm:text-sm font-semibold text-brand-text hover:bg-brand-hover active:scale-[0.99] transition shadow-xs w-full sm:w-auto shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Tambah Menu &amp; Resep</span>
        </button>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Searchable Menu Index */}
        <div className="lg:col-span-4 min-w-0 space-y-3">
          <div className="space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" aria-hidden="true" />
              <input
                type="text"
                aria-label="Cari resep menu"
                placeholder="Cari resep menu..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-11 lg:h-10 rounded-xl border border-line bg-surface pl-10 pr-11 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Hapus pencarian"
                  className="absolute right-0 top-1/2 -translate-y-1/2 flex h-11 w-11 lg:h-10 lg:w-10 items-center justify-center rounded-r-xl text-ink-muted hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {recipeCategories.map((cat) => {
                const active = selectedCategory === cat;
                const short =
                  cat === 'All'
                    ? `Semua (${menuItems.length})`
                    : cat.replace(' Coffee', '');
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedCategory(cat)}
                    className={`shrink-0 rounded-xl px-3 min-h-[44px] lg:min-h-8 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-coffee text-white shadow-2xs'
                        : 'bg-surface border border-line text-ink-secondary hover:bg-canvas hover:text-coffee'
                    }`}
                  >
                    {short}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="divide-y divide-line border border-line rounded-2xl bg-surface overflow-hidden max-h-[min(640px,65dvh)] overflow-y-auto shadow-2xs">
            {filteredMenuItems.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-ink-muted">
                Tidak ada menu yang cocok dengan filter.
              </div>
            ) : (
              filteredMenuItems.map((menu) => {
                const isSelected = activeMenu?.id === menu.id;
                const hpp = calculateMenuHPP(menu.recipe);
                const margin = menu.price - hpp;
                const marginPct = menu.price > 0 ? ((margin / menu.price) * 100).toFixed(0) : '0';
                const thumbSrc = resolveMenuImage(menu.name, menu.imageUrl) || undefined;

                return (
                  <button
                    key={menu.id}
                    type="button"
                    aria-current={isSelected ? 'true' : undefined}
                    onClick={() => setSelectedMenu(menu)}
                    className={`relative w-full text-left px-3.5 py-3 transition-colors flex items-center justify-between gap-2.5 ${
                      isSelected ? 'bg-accent-soft/55' : 'hover:bg-surface-muted/50'
                    }`}
                  >
                    {isSelected && (
                      <span
                        className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-accent"
                        aria-hidden="true"
                      />
                    )}
                    <div className="flex items-center gap-2.5 min-w-0">
                      <RecipeThumb
                        key={thumbSrc || 'none'}
                        name={menu.name}
                        src={thumbSrc}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <h4 className="font-semibold text-ink text-[13px] truncate">
                          {menu.name}
                        </h4>
                        <p className="text-[11px] text-ink-muted font-mono tabular-nums mt-0.5">
                          HPP Rp {hpp.toLocaleString('id-ID')}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-xs font-semibold text-ink tabular-nums">
                        Rp {menu.price.toLocaleString('id-ID')}
                      </p>
                      <p className="font-mono text-[11px] font-semibold text-accent tabular-nums mt-0.5">
                        {marginPct}%
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Barista Spec & Cost Sheet */}
        {activeMenu ? (
          <div className="lg:col-span-8 min-w-0 card-soft p-4 sm:p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-line pb-5">
              <div className="flex items-start gap-4 min-w-0">
                <RecipeThumb
                  key={resolveMenuImage(activeMenu.name, activeMenu.imageUrl) || 'none'}
                  name={activeMenu.name}
                  src={resolveMenuImage(activeMenu.name, activeMenu.imageUrl) || undefined}
                  size="lg"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-surface-muted border border-line px-2 py-0.5 text-[10px] font-semibold text-ink-secondary uppercase tracking-wider">
                      {activeMenu.category}
                    </span>
                    {Number.isFinite(activeMakeablePortions) && (
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                          activeMakeablePortions <= 0
                            ? 'bg-status-danger-bg text-status-danger-text'
                            : activeMakeablePortions <= 5
                            ? 'bg-status-warning-bg text-status-warning-text'
                            : 'bg-accent-soft text-accent'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            activeMakeablePortions <= 0
                              ? 'bg-status-danger-text'
                              : activeMakeablePortions <= 5
                              ? 'bg-status-warning-text'
                              : 'bg-accent'
                          }`}
                        />
                        {activeMakeablePortions <= 0
                          ? 'Stok bahan habis'
                          : `Kapasitas: ${activeMakeablePortions} porsi`}
                      </span>
                    )}
                  </div>
                  <h3 className="font-display text-2xl font-semibold text-ink mt-1.5 leading-tight break-words">
                    {activeMenu.name}
                  </h3>
                  <p className="text-xs text-ink-muted mt-1 leading-relaxed break-words">
                    {activeMenu.description || 'Belum ada deskripsi menu.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleOpenEdit(activeMenu)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 min-h-[44px] lg:min-h-9 text-xs font-semibold text-ink hover:bg-surface-muted transition-colors"
                >
                  <Edit3 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  <span>Edit Resep</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(activeMenu)}
                  aria-label={`Hapus menu ${activeMenu.name}`}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-3 min-h-[44px] min-w-[44px] lg:min-h-9 lg:min-w-0 text-xs font-semibold text-ink-secondary hover:border-status-danger-border hover:bg-status-danger-bg hover:text-status-danger-text transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Hapus</span>
                </button>
              </div>
            </div>

            {/* Cost & Margin Split Strip */}
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-line border border-line rounded-xl bg-canvas/50 overflow-hidden">
                <div className="p-4">
                  <span className="text-[11px] font-medium text-ink-muted">Harga Jual</span>
                  <p className="font-display text-xl font-bold text-ink tabular-nums mt-0.5">
                    Rp {activeMenu.price.toLocaleString('id-ID')}
                  </p>
                </div>
                <div className="p-4">
                  <span className="text-[11px] font-medium text-ink-muted">Total HPP Bahan</span>
                  <p className="font-display text-xl font-bold text-ink tabular-nums mt-0.5">
                    Rp {activeHPP.toLocaleString('id-ID')}
                  </p>
                </div>
                <div className="p-4">
                  <span className="text-[11px] font-medium text-accent">Laba Kotor / Cup</span>
                  <p className="font-display text-xl font-bold text-accent tabular-nums mt-0.5">
                    Rp {activeMargin.toLocaleString('id-ID')}{' '}
                    <span className="font-mono text-xs font-semibold text-ink-muted">
                      ({activeMarginPct}%)
                    </span>
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="h-2.5 w-full rounded-full bg-surface-muted overflow-hidden flex">
                  <div
                    className="h-full bg-coffee transition-all duration-300"
                    style={{ width: `${activeHppPct}%` }}
                  />
                  <div className="h-full bg-brand flex-1" />
                </div>
                <div className="flex flex-wrap justify-between gap-2 text-xs font-mono text-ink-muted tabular-nums">
                  <span className="inline-flex items-center gap-1.5 text-coffee font-semibold">
                    <span className="h-2 w-2 rounded-full bg-coffee" />
                    Beban HPP ({activeHppPct}%)
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-accent font-semibold">
                    <span className="h-2 w-2 rounded-full bg-brand" />
                    Margin Kotor ({activeMarginPct}%)
                  </span>
                </div>
              </div>
            </div>

            {/* BOM Ingredient Breakdown Table */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="font-semibold text-xs uppercase tracking-wider text-ink-secondary flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-accent" />
                  <span>Komposisi Bahan (BOM) per Porsi</span>
                </h4>
                <span className="font-mono text-xs text-ink-muted tabular-nums">
                  {activeMenu.recipe.length} komponen
                </span>
              </div>

              <div className="rounded-xl border border-line overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-canvas/70 border-b border-line text-ink-muted font-semibold">
                      <th className="py-2.5 px-3.5">Bahan Baku</th>
                      <th className="py-2.5 px-3 text-right">Takaran</th>
                      <th className="py-2.5 px-3 text-right hidden sm:table-cell">Harga / Unit</th>
                      <th className="py-2.5 px-3 text-right">Biaya (HPP)</th>
                      <th className="py-2.5 px-3.5">Kontribusi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {activeMenu.recipe.map((r) => {
                      const ing = ingredients.find((i) => i.id === r.ingredientId);
                      const cost = ing ? ing.costPerUnit * r.amount : 0;
                      const rawPct = activeHPP > 0 ? (cost / activeHPP) * 100 : 0;
                      const clampedPct = Math.min(100, Math.max(0, rawPct));
                      const costSharePct = clampedPct.toFixed(0);

                      return (
                        <tr key={r.ingredientId} className="hover:bg-canvas/40 transition-colors">
                          <td className="py-2.5 px-3.5 font-medium text-ink break-words">
                            {ing?.name || r.ingredientId}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-medium text-ink-secondary tabular-nums whitespace-nowrap">
                            {r.amount} {ing?.unit}
                          </td>
                          <td className="py-2.5 px-3 text-right text-ink-muted font-mono tabular-nums hidden sm:table-cell whitespace-nowrap">
                            Rp {ing?.costPerUnit.toLocaleString('id-ID')}/{ing?.unit}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-ink font-mono tabular-nums whitespace-nowrap">
                            Rp {cost.toLocaleString('id-ID')}
                          </td>
                          <td className="py-2.5 px-3.5">
                            <div className="flex items-center gap-2">
                              <div className="h-1.5 w-14 sm:w-16 bg-surface-muted rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-coffee rounded-full"
                                  style={{ width: `${costSharePct}%` }}
                                />
                              </div>
                              <span className="text-ink-muted text-[11px] font-mono tabular-nums w-8 text-right">
                                {costSharePct}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-canvas/50 border-t border-line font-semibold text-ink">
                      <td className="py-2.5 px-3.5" colSpan={2}>
                        Total HPP per Porsi
                      </td>
                      <td className="hidden sm:table-cell" />
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        Rp {activeHPP.toLocaleString('id-ID')}
                      </td>
                      <td className="py-2.5 px-3.5 font-mono text-[11px] text-ink-muted">100%</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            <div className="rounded-lg bg-canvas/70 border border-line px-3.5 py-3 text-xs text-ink-secondary flex items-start gap-2.5">
              <Info className="h-4 w-4 text-accent shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Setiap transaksi <strong>{activeMenu.name}</strong> di Kasir POS otomatis memotong stok bahan baku sesuai takaran BOM di atas.
              </p>
            </div>
          </div>
        ) : (
          <div className="lg:col-span-8 card-soft p-12 text-center text-ink-muted text-xs">
            Belum ada menu yang dipilih. Klik &ldquo;Tambah Menu &amp; Resep&rdquo; untuk memulai.
          </div>
        )}
      </div>

      {/* EDIT / CREATE MODAL */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="recipe-modal-title"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-xl rounded-2xl bg-surface p-4 sm:p-6 shadow-xl border border-line space-y-4 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2 border-b border-line pb-3">
              <h3 id="recipe-modal-title" className="font-bold text-base text-ink">
                {editingRecipe.id ? 'Edit Menu & Komposisi Resep' : 'Tambah Menu Baru & Formula BOM'}
              </h3>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setIsModalOpen(false)}
                aria-label="Tutup dialog resep"
                className="flex h-11 w-11 -mr-2 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink text-xl leading-none font-bold disabled:opacity-40 shrink-0"
              >
                &times;
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveMenu(e)} className="space-y-4 text-xs">
              {modalError && (
                <div
                  role="alert"
                  className="rounded-xl bg-status-danger-bg border border-status-danger-border p-2.5 text-xs text-status-danger-text flex items-start gap-2"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="recipe-name" className="font-medium text-ink-secondary">
                    Nama Menu:
                  </label>
                  <input
                    id="recipe-name"
                    type="text"
                    value={editingRecipe.name}
                    onChange={(e) => {
                      setEditingRecipe({ ...editingRecipe, name: e.target.value });
                      setModalError(null);
                    }}
                    placeholder="Contoh: Kopi Susu Aren Spesial"
                    className="w-full min-h-[44px] mt-1 rounded-xl border border-line-strong bg-surface p-2.5 text-ink focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  />
                </div>

                <div>
                  <label htmlFor="recipe-category" className="font-medium text-ink-secondary">
                    Kategori Menu:
                  </label>
                  <select
                    id="recipe-category"
                    value={editingRecipe.category}
                    onChange={(e) =>
                      setEditingRecipe({
                        ...editingRecipe,
                        category: e.target.value as MenuItem['category'],
                      })
                    }
                    className="w-full min-h-[44px] mt-1 rounded-xl border border-line-strong bg-surface p-2.5 text-ink focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    <option value="Signature Coffee">Signature Coffee</option>
                    <option value="Classic Coffee">Classic Coffee</option>
                    <option value="Non-Coffee">Non-Coffee</option>
                    <option value="Snack">Snack</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="recipe-price" className="font-medium text-ink-secondary">
                    Harga Jual (Rp):
                  </label>
                  <input
                    id="recipe-price"
                    type="text"
                    inputMode="numeric"
                    value={editingRecipe.price}
                    onChange={(e) => {
                      setEditingRecipe({ ...editingRecipe, price: e.target.value });
                      setModalError(null);
                    }}
                    className="w-full min-h-[44px] mt-1 rounded-xl border border-line-strong bg-surface p-2.5 font-mono text-ink focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  />
                </div>
                <div>
                  <label htmlFor="recipe-desc" className="font-medium text-ink-secondary">
                    Deskripsi Singkat:
                  </label>
                  <input
                    id="recipe-desc"
                    type="text"
                    value={editingRecipe.description}
                    onChange={(e) =>
                      setEditingRecipe({ ...editingRecipe, description: e.target.value })
                    }
                    placeholder="Deskripsi cita rasa..."
                    className="w-full min-h-[44px] mt-1 rounded-xl border border-line-strong bg-surface p-2.5 text-ink focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  />
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="recipe-image" className="font-medium text-ink-secondary">
                    URL Foto Menu (Opsional, kosongkan untuk No Image):
                  </label>
                  {editingRecipe.imageUrl && (
                    <button
                      type="button"
                      onClick={() => setEditingRecipe({ ...editingRecipe, imageUrl: '' })}
                      className="inline-flex items-center min-h-[44px] lg:min-h-7 px-2 rounded-lg text-xs lg:text-[11px] text-status-danger-text hover:underline font-medium"
                    >
                      Hapus Foto
                    </button>
                  )}
                </div>
                <input
                  id="recipe-image"
                  type="url"
                  value={editingRecipe.imageUrl}
                  onChange={(e) =>
                    setEditingRecipe({ ...editingRecipe, imageUrl: e.target.value })
                  }
                  placeholder="https://... (kosongkan jika belum ada foto)"
                  className="w-full min-h-[44px] mt-1 rounded-xl border border-line-strong bg-surface p-2.5 text-ink focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                />
              </div>

              {/* Recipe Ingredients Builder */}
              <div className="space-y-2 pt-2 border-t border-line">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-ink">
                    Formula Komposisi Resep (BOM):
                  </span>
                  <button
                    type="button"
                    disabled={
                      editingRecipe.recipe.filter((r) => Boolean(r.ingredientId)).length >=
                        ingredients.length ||
                      editingRecipe.recipe.some((r) => !r.ingredientId.trim())
                    }
                    onClick={handleAddRecipeIngredient}
                    className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-8 px-2.5 rounded-lg text-accent font-semibold hover:bg-accent-soft/60 disabled:opacity-40 shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Tambah Komponen
                  </button>
                </div>

                <div
                  ref={recipeListRef}
                  className="space-y-2 max-h-52 overflow-y-auto pr-1"
                >
                  {editingRecipe.recipe.map((item, idx) => {
                    const ing = ingredients.find((i) => i.id === item.ingredientId);
                    const isUnselected = !item.ingredientId.trim();
                    return (
                      <div
                        key={idx}
                        className={`flex flex-wrap sm:flex-nowrap items-center gap-2 rounded-xl p-2 border transition-colors ${
                          isUnselected
                            ? 'bg-accent-soft/40 border-accent'
                            : 'bg-surface-muted border-line'
                        }`}
                      >
                        <select
                          data-recipe-idx={idx}
                          aria-label={`Bahan ke-${idx + 1}`}
                          value={item.ingredientId}
                          onChange={(e) => handleRecipeIngredientChange(idx, e.target.value)}
                          className="w-full sm:w-auto sm:flex-1 min-h-[44px] lg:min-h-8 rounded-lg border border-line-strong p-1.5 text-xs bg-surface text-ink focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent min-w-0"
                        >
                          <option value="" disabled>
                            -- Pilih bahan baku --
                          </option>
                          {ingredients.map((ingItem) => {
                            const usedElsewhere = editingRecipe.recipe.some(
                              (other, otherIdx) => otherIdx !== idx && other.ingredientId === ingItem.id
                            );
                            return (
                              <option key={ingItem.id} value={ingItem.id} disabled={usedElsewhere}>
                                {ingItem.name} ({ingItem.unit})
                              </option>
                            );
                          })}
                        </select>

                        <div className="flex items-center gap-1 flex-1 sm:flex-none sm:w-28 shrink-0">
                          <input
                            type="number"
                            aria-label={`Takaran bahan ke-${idx + 1}`}
                            min="0.001"
                            step="any"
                            placeholder="Takaran"
                            value={item.amount > 0 ? item.amount : ''}
                            onChange={(e) =>
                              handleRecipeAmountChange(idx, parseFloat(e.target.value) || 0)
                            }
                            className="w-full min-h-[44px] lg:min-h-8 rounded-lg border border-line-strong p-1.5 text-xs font-mono bg-surface text-ink placeholder:text-ink-muted focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                          />
                          <span className="text-ink-muted text-[11px] shrink-0 font-medium">
                            {ing?.unit || ''}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemoveRecipeIngredient(idx)}
                          aria-label={`Hapus bahan ke-${idx + 1}`}
                          className="flex h-11 w-11 lg:h-8 lg:w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-status-danger-bg hover:text-status-danger-text shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl bg-accent-soft/60 p-3 border border-accent-border flex flex-wrap justify-between items-center gap-2 text-xs">
                <span className="font-medium text-ink">
                  Estimasi Total HPP Hasil Formula Resep:
                </span>
                <span className="font-mono font-bold text-sm text-accent">
                  Rp {calculateMenuHPP(editingRecipe.recipe).toLocaleString('id-ID')}
                </span>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="w-1/2 min-h-[44px] rounded-xl border border-line py-2.5 text-xs font-medium text-ink-secondary hover:bg-surface-hover"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="w-1/2 min-h-[44px] rounded-xl bg-brand py-2.5 text-xs font-semibold text-brand-text hover:bg-brand-hover shadow-2xs flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <span>Simpan Menu &amp; Resep</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE MENU CONFIRM MODAL */}
      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Menu Minuman?"
        description={
          deleteTarget
            ? `Menu "${deleteTarget.name}" akan dihapus dari katalog Resep dan Kasir POS. Riwayat transaksi terdahulu tetap aman.`
            : ''
        }
        confirmLabel="Ya, Hapus Menu"
        variant="danger"
        onConfirm={() => void handleConfirmDeleteMenu()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
