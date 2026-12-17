'use client';

import React, { useState, useEffect } from 'react';
import { useApp } from '@/context/AppContext';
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
      if (e.key === 'Escape') setIsModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isModalOpen]);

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
    setEditingRecipe({
      name: '',
      category: 'Signature Coffee',
      price: '20000',
      description: '',
      imageUrl: '',
      recipe: [
        { ingredientId: ingredients[0]?.id || 'ing-1', amount: 18 },
        { ingredientId: ingredients[6]?.id || 'ing-7', amount: 1 },
      ],
    });
    setIsModalOpen(true);
  };

  const handleAddRecipeIngredient = () => {
    setEditingRecipe((prev) => ({
      ...prev,
      recipe: [
        ...prev.recipe,
        { ingredientId: ingredients[0]?.id || 'ing-1', amount: 10 },
      ],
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

    if (editingRecipe.recipe.some((r) => isNaN(r.amount) || r.amount <= 0)) {
      const msg = 'Takaran tiap bahan baku dalam resep harus lebih dari 0.';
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-ink tracking-tight">
            Resep Menu (BOM) &amp; Evaluasi HPP Presisi
          </h2>
          <p className="text-xs text-ink-muted">
            Hubungkan setiap menu dengan komponen bahan baku untuk otomatisasi pemotongan stok dan kalkulasi HPP presisi.
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenAdd}
          className="flex items-center justify-center gap-1.5 rounded-xl bg-brand px-4 min-h-[44px] sm:min-h-0 sm:py-2.5 text-xs font-semibold text-brand-text hover:bg-brand-hover transition shadow-2xs w-full sm:w-auto"
        >
          <Plus className="h-4 w-4 text-highlight" />
          <span>Tambah Menu &amp; Resep</span>
        </button>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Menu Cards */}
        <div className="space-y-2">
          <h3 className="font-semibold text-xs uppercase tracking-wider text-ink-muted">
            Pilih Menu Minuman ({menuItems.length})
          </h3>
          <div className="space-y-2">
            {menuItems.map((menu) => {
              const isSelected = activeMenu?.id === menu.id;
              const hpp = calculateMenuHPP(menu.recipe);
              const margin = menu.price - hpp;
              const marginPct = menu.price > 0 ? ((margin / menu.price) * 100).toFixed(0) : '0';

              return (
                <button
                  key={menu.id}
                  type="button"
                  onClick={() => setSelectedMenu(menu)}
                  className={`w-full text-left card-soft rounded-xl p-3.5 transition ${
                    isSelected ? 'border-accent ring-1 ring-accent bg-accent-soft/20' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <RecipeThumb
                        key={menu.imageUrl || 'none'}
                        name={menu.name}
                        src={menu.imageUrl}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <span className="rounded bg-surface-muted border border-line px-1.5 py-0.5 text-[10px] font-medium text-ink-secondary uppercase">
                          {menu.category}
                        </span>
                        <h4 className="font-semibold text-ink text-sm mt-0.5 truncate">
                          {menu.name}
                        </h4>
                      </div>
                    </div>
                    <span className="font-semibold text-ink text-sm font-mono shrink-0">
                      Rp {menu.price.toLocaleString('id-ID')}
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between text-xs border-t border-line pt-2 text-ink-muted">
                    <span>
                      HPP: <strong className="text-ink font-semibold font-mono">Rp {hpp.toLocaleString('id-ID')}</strong>
                    </span>
                    <span className="font-semibold text-status-success-text">
                      Margin {marginPct}%
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Detailed BOM & HPP Inspector */}
        {activeMenu ? (
          <div className="lg:col-span-2 card-soft rounded-2xl p-5 sm:p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-4">
              <div className="flex items-start gap-3">
                <RecipeThumb
                  key={activeMenu.imageUrl || 'none'}
                  name={activeMenu.name}
                  src={activeMenu.imageUrl}
                  size="lg"
                />
                <div>
                  <span className="rounded-full bg-accent-soft border border-accent-border px-2.5 py-0.5 text-[10px] font-semibold text-accent uppercase">
                    {activeMenu.category}
                  </span>
                  <h3 className="text-xl font-bold text-ink mt-1">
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
                  className="flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 min-h-[40px] text-xs font-medium text-ink-secondary hover:bg-surface-hover transition"
                >
                  <Edit3 className="h-3.5 w-3.5 text-accent" />
                  <span>Edit Formula Resep</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(activeMenu)}
                  aria-label={`Hapus menu ${activeMenu.name}`}
                  className="flex items-center gap-1 rounded-xl border border-status-danger-border bg-status-danger-bg px-3 min-h-[40px] text-xs font-semibold text-status-danger-text hover:opacity-90 transition"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Hapus</span>
                </button>
              </div>
            </div>

            {/* Financial Summary Highlights */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl bg-surface-muted p-3.5 border border-line">
                <span className="text-[10px] font-semibold text-ink-muted uppercase tracking-wider">
                  Harga Jual
                </span>
                <p className="text-xl font-bold text-ink font-mono mt-0.5">
                  Rp {activeMenu.price.toLocaleString('id-ID')}
                </p>
                <p className="text-[11px] text-ink-muted">Harga konsumen</p>
              </div>

              <div className="rounded-xl bg-accent-soft/50 p-3.5 border border-accent-border">
                <span className="text-[10px] font-semibold text-accent uppercase tracking-wider">
                  Total HPP Bahan Baku
                </span>
                <p className="text-xl font-bold text-ink font-mono mt-0.5">
                  Rp {activeHPP.toLocaleString('id-ID')}
                </p>
                <p className="text-[11px] text-ink-muted">Biaya riil komposisi</p>
              </div>

              <div className="rounded-xl bg-status-success-bg p-3.5 border border-status-success-border">
                <span className="text-[10px] font-semibold text-status-success-text uppercase tracking-wider">
                  Gross Profit Margin
                </span>
                <p className="text-xl font-bold text-status-success-text mt-0.5">
                  {activeMarginPct}%{' '}
                  <span className="text-xs font-normal font-mono">
                    (Rp {activeMargin.toLocaleString('id-ID')})
                  </span>
                </p>
                <p className="text-[11px] text-status-success-text">Laba kotor per cup</p>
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
                      const costSharePct = activeHPP > 0 ? ((cost / activeHPP) * 100).toFixed(0) : '0';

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
                onClick={() => setIsModalOpen(false)}
                aria-label="Tutup dialog resep"
                className="text-ink-muted hover:text-ink p-1.5 rounded-lg text-lg font-bold"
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
                    onClick={handleAddRecipeIngredient}
                    className="text-accent font-semibold hover:underline flex items-center gap-1"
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
                          {ingredients.map((ingItem) => (
                            <option key={ingItem.id} value={ingItem.id}>
                              {ingItem.name} ({ingItem.unit})
                            </option>
                          ))}
                        </select>

                        <div className="flex items-center gap-1 w-24 sm:w-28 shrink-0">
                          <input
                            type="number"
                            aria-label={`Takaran bahan ke-${idx + 1}`}
                            min="0.1"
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
