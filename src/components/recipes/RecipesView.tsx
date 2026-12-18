'use client';

import React, { useState, useEffect } from 'react';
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

  const handleAddRecipeIngredient = () => {
    setEditingRecipe((prev) => {
      const usedIds = new Set(prev.recipe.map((r) => r.ingredientId));
      const nextAvailable = ingredients.find((ing) => !usedIds.has(ing.id));
      if (!nextAvailable) {
        return prev;
      }
      return {
        ...prev,
        recipe: [...prev.recipe, { ingredientId: nextAvailable.id, amount: 10 }],
      };
    });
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-line pb-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-widest text-accent font-semibold">
            Bill of Materials
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-ink tracking-tight mt-0.5">
            Resep Menu &amp; Analisis HPP
          </h2>
        </div>
        <button
          type="button"
          onClick={handleOpenAdd}
          className="flex items-center justify-center gap-1.5 rounded-md bg-brand px-4 min-h-[42px] text-xs font-semibold text-brand-text hover:bg-brand-hover transition w-full sm:w-auto"
        >
          <Plus className="h-4 w-4 text-highlight" />
          <span>Tambah Menu &amp; Resep</span>
        </button>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Compact Menu Index */}
        <div className="lg:col-span-4 space-y-2">
          <h3 className="font-semibold text-[11px] uppercase tracking-wider text-ink-muted">
            Daftar Menu ({menuItems.length})
          </h3>
          <div className="divide-y divide-line border border-line rounded-lg bg-surface overflow-hidden">
            {menuItems.map((menu) => {
              const isSelected = activeMenu?.id === menu.id;
              const hpp = calculateMenuHPP(menu.recipe);
              const margin = menu.price - hpp;
              const marginPct = menu.price > 0 ? ((margin / menu.price) * 100).toFixed(0) : '0';
              const thumbSrc = resolveMenuImage(menu.name, menu.imageUrl) || undefined;

              return (
                <button
                  key={menu.id}
                  type="button"
                  onClick={() => setSelectedMenu(menu)}
                  className={`relative w-full text-left px-3.5 py-3 transition-colors flex items-center justify-between gap-2.5 ${
                    isSelected ? 'bg-surface-muted/80' : 'hover:bg-surface-muted/40'
                  }`}
                >
                  {isSelected && (
                    <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] bg-accent" aria-hidden="true" />
                  )}
                  <div className="flex items-center gap-2.5 min-w-0">
                    <RecipeThumb
                      key={thumbSrc || 'none'}
                      name={menu.name}
                      src={thumbSrc}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <h4 className="font-semibold text-ink text-sm truncate">
                        {menu.name}
                      </h4>
                      <p className="text-[11px] text-ink-muted font-mono tabular-nums">
                        HPP Rp {hpp.toLocaleString('id-ID')}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-xs font-semibold text-ink tabular-nums">
                      Rp {menu.price.toLocaleString('id-ID')}
                    </p>
                    <p className="font-mono text-[11px] font-semibold text-olive tabular-nums">
                      Margin {marginPct}%
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Barista Spec & Cost Sheet */}
        {activeMenu ? (
          <div className="lg:col-span-8 rounded-lg border border-line bg-surface p-5 sm:p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-4">
              <div className="flex items-start gap-3.5">
                <RecipeThumb
                  key={resolveMenuImage(activeMenu.name, activeMenu.imageUrl) || 'none'}
                  name={activeMenu.name}
                  src={resolveMenuImage(activeMenu.name, activeMenu.imageUrl) || undefined}
                  size="lg"
                />
                <div>
                  <span className="rounded-sm bg-accent-soft border border-accent-border px-2 py-0.5 text-[10px] font-semibold text-accent uppercase tracking-wider">
                    {activeMenu.category}
                  </span>
                  <h3 className="font-display text-2xl font-semibold text-ink mt-1">
                    {activeMenu.name}
                  </h3>
                  <p className="text-xs text-ink-muted mt-0.5">
                    {activeMenu.description || 'Belum ada deskripsi menu.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleOpenEdit(activeMenu)}
                  className="flex items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 min-h-[40px] text-xs font-semibold text-ink hover:bg-surface-hover transition"
                >
                  <Edit3 className="h-3.5 w-3.5 text-accent" />
                  <span>Edit Resep</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(activeMenu)}
                  aria-label={`Hapus menu ${activeMenu.name}`}
                  className="flex items-center gap-1 rounded-md border border-status-danger-border bg-status-danger-bg px-3 min-h-[40px] text-xs font-semibold text-status-danger-text hover:opacity-90 transition"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Hapus</span>
                </button>
              </div>
            </div>

            {/* Cost & Margin Split Strip */}
            <div className="space-y-3">
              <div className="grid grid-cols-3 divide-x divide-line border border-line rounded-md bg-surface-muted/40">
                <div className="p-3.5">
                  <span className="text-[10px] font-semibold text-ink-muted uppercase tracking-wider">
                    Harga Jual
                  </span>
                  <p className="text-lg sm:text-xl font-bold text-ink font-mono tabular-nums mt-0.5">
                    Rp {activeMenu.price.toLocaleString('id-ID')}
                  </p>
                </div>
                <div className="p-3.5">
                  <span className="text-[10px] font-semibold text-accent uppercase tracking-wider">
                    HPP Bahan
                  </span>
                  <p className="text-lg sm:text-xl font-bold text-ink font-mono tabular-nums mt-0.5">
                    Rp {activeHPP.toLocaleString('id-ID')}
                  </p>
                </div>
                <div className="p-3.5">
                  <span className="text-[10px] font-semibold text-olive uppercase tracking-wider">
                    Margin Kotor
                  </span>
                  <p className="text-lg sm:text-xl font-bold text-olive font-mono tabular-nums mt-0.5">
                    {activeMarginPct}%{' '}
                    <span className="text-xs font-medium text-ink-muted hidden sm:inline">
                      (Rp {activeMargin.toLocaleString('id-ID')})
                    </span>
                  </p>
                </div>
              </div>

              <div className="space-y-1">
                <div className="h-2 w-full rounded-full bg-olive-soft overflow-hidden flex border border-line">
                  <div
                    className="h-full bg-accent"
                    style={{
                      width: `${activeMenu.price > 0 ? Math.min(100, Math.round((activeHPP / activeMenu.price) * 100)) : 0}%`,
                    }}
                  />
                  <div className="h-full bg-olive flex-1" />
                </div>
                <div className="flex justify-between text-[11px] font-mono text-ink-muted tabular-nums">
                  <span>Beban HPP ({activeMenu.price > 0 ? Math.round((activeHPP / activeMenu.price) * 100) : 0}%)</span>
                  <span className="text-olive font-semibold">Laba Kotor ({activeMarginPct}%)</span>
                </div>
              </div>
            </div>

            {/* BOM Ingredient Breakdown Table */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="font-semibold text-xs uppercase tracking-wider text-ink-secondary flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-accent" />
                  <span>Komposisi Bill of Materials (BOM) per Cup</span>
                </h4>
                <span className="text-xs text-ink-muted">
                  {activeMenu.recipe.length} Bahan Terhubung
                </span>
              </div>

              <div className="rounded-xl border border-line overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-surface-muted border-b border-line text-ink-muted font-semibold uppercase">
                      <th className="py-2.5 px-3">Bahan Baku</th>
                      <th className="py-2.5 px-3">Takaran / Cup</th>
                      <th className="py-2.5 px-3 hidden sm:table-cell">Harga Dasar / Satuan</th>
                      <th className="py-2.5 px-3">Beban Biaya (HPP)</th>
                      <th className="py-2.5 px-3">Porsi</th>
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
                        <tr key={r.ingredientId} className="hover:bg-surface-hover/50 transition">
                          <td className="py-2.5 px-3 font-semibold text-ink">
                            {ing?.name || r.ingredientId}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-medium text-ink-secondary">
                            {r.amount} {ing?.unit}
                          </td>
                          <td className="py-2.5 px-3 text-ink-muted font-mono hidden sm:table-cell">
                            Rp {ing?.costPerUnit.toLocaleString('id-ID')} /{ing?.unit}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-ink font-mono">
                            Rp {cost.toLocaleString('id-ID')}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2">
                              <div className="h-1.5 w-12 sm:w-16 bg-surface-muted rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-brand rounded-full"
                                  style={{ width: `${costSharePct}%` }}
                                />
                              </div>
                              <span className="text-ink-muted text-[11px] font-mono">{costSharePct}%</span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-xl bg-surface-muted border border-line p-3.5 text-xs text-ink-secondary flex items-start gap-2">
              <Info className="h-4 w-4 text-accent shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Ketika kasir menginput <strong>{activeMenu.name}</strong>, sistem otomatis memotong stok sesuai takaran di atas tanpa perlu hitungan manual di spreadsheet.
              </p>
            </div>
          </div>
        ) : (
          <div className="lg:col-span-2 card-soft rounded-2xl p-10 text-center text-ink-muted text-xs">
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-xl rounded-2xl bg-surface p-6 shadow-xl border border-line space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h3 id="recipe-modal-title" className="font-bold text-base text-ink">
                {editingRecipe.id ? 'Edit Menu & Komposisi Resep' : 'Tambah Menu Baru & Formula BOM'}
              </h3>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setIsModalOpen(false)}
                aria-label="Tutup dialog resep"
                className="text-ink-muted hover:text-ink p-1.5 rounded-lg text-lg font-bold disabled:opacity-40"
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
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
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
                    className="w-full mt-1 rounded-xl border border-line-strong bg-surface p-2.5 text-ink focus:border-accent focus:outline-none"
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
                    className="w-full mt-1 rounded-xl border border-line-strong bg-surface p-2.5 text-ink focus:border-accent focus:outline-none"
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
                    className="w-full mt-1 rounded-xl border border-line-strong bg-surface p-2.5 font-mono text-ink focus:border-accent focus:outline-none"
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
                    className="w-full mt-1 rounded-xl border border-line-strong bg-surface p-2.5 text-ink focus:border-accent focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="recipe-image" className="font-medium text-ink-secondary">
                    URL Foto Menu (Opsional, kosongkan untuk No Image):
                  </label>
                  {editingRecipe.imageUrl && (
                    <button
                      type="button"
                      onClick={() => setEditingRecipe({ ...editingRecipe, imageUrl: '' })}
                      className="text-[11px] text-status-danger-text hover:underline font-medium"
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
                  className="w-full mt-1 rounded-xl border border-line-strong bg-surface p-2.5 text-ink focus:border-accent focus:outline-none"
                />
              </div>

              {/* Recipe Ingredients Builder */}
              <div className="space-y-2 pt-2 border-t border-line">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-ink">
                    Formula Komposisi Resep (BOM):
                  </span>
                  <button
                    type="button"
                    disabled={editingRecipe.recipe.length >= ingredients.length}
                    onClick={handleAddRecipeIngredient}
                    className="text-accent font-semibold hover:underline flex items-center gap-1 disabled:opacity-40 disabled:no-underline"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Komponen
                  </button>
                </div>

                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {editingRecipe.recipe.map((item, idx) => {
                    const ing = ingredients.find((i) => i.id === item.ingredientId);
                    return (
                      <div
                        key={idx}
                        className="flex items-center gap-2 rounded-xl bg-surface-muted p-2 border border-line"
                      >
                        <select
                          aria-label={`Bahan ke-${idx + 1}`}
                          value={item.ingredientId}
                          onChange={(e) => handleRecipeIngredientChange(idx, e.target.value)}
                          className="flex-1 rounded-lg border border-line-strong p-1.5 text-xs bg-surface text-ink focus:outline-none min-w-0"
                        >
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

                        <div className="flex items-center gap-1 w-24 sm:w-28 shrink-0">
                          <input
                            type="number"
                            aria-label={`Takaran bahan ke-${idx + 1}`}
                            min="0.001"
                            step="any"
                            value={item.amount}
                            onChange={(e) =>
                              handleRecipeAmountChange(idx, parseFloat(e.target.value) || 0)
                            }
                            className="w-full rounded-lg border border-line-strong p-1.5 text-xs font-mono bg-surface text-ink focus:outline-none"
                          />
                          <span className="text-ink-muted text-[11px] shrink-0 font-medium">
                            {ing?.unit || ''}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemoveRecipeIngredient(idx)}
                          aria-label={`Hapus bahan ke-${idx + 1}`}
                          className="text-ink-muted hover:text-status-danger-text p-1 shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl bg-accent-soft/60 p-3 border border-accent-border flex justify-between items-center text-xs">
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
