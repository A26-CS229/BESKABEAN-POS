'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '@/context/AppContext';
import type { MenuItem, RecipeItem } from '@/types';
import {
  Plus,
  Trash2,
  Edit3,
  Layers,
  Info,
} from 'lucide-react';

export default function RecipesView() {
  const {
    menuItems,
    ingredients,
    calculateMenuHPP,
    addMenuItem,
    updateMenuItem,
  } = useApp();

  const [selectedMenu, setSelectedMenu] = useState<MenuItem | null>(null);
  const activeMenu =
    (selectedMenu ? menuItems.find((m) => m.id === selectedMenu.id) : null) ??
    menuItems[0] ??
    null;
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isAddMenuModalOpen, setIsAddMenuModalOpen] = useState(false);
  const [isSavingMenu, setIsSavingMenu] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const closeModal = useCallback(() => {
    if (isSavingMenu) return;
    setIsEditModalOpen(false);
    setIsAddMenuModalOpen(false);
    setModalError(null);
  }, [isSavingMenu]);

  const isModalOpen = isEditModalOpen || isAddMenuModalOpen;
  useEffect(() => {
    if (!isModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSavingMenu) {
        closeModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isModalOpen, isSavingMenu, closeModal]);

  // Form state for creating / editing menu
  const [editingRecipe, setEditingRecipe] = useState<{
    id?: string;
    name: string;
    category: 'Signature Coffee' | 'Classic Coffee' | 'Non-Coffee' | 'Snack';
    price: number;
    description: string;
    recipe: RecipeItem[];
  }>({
    name: '',
    category: 'Signature Coffee',
    price: 20000,
    description: '',
    recipe: [],
  });

  const handleOpenEdit = (menu: MenuItem) => {
    setModalError(null);
    setEditingRecipe({
      id: menu.id,
      name: menu.name,
      category: menu.category,
      price: menu.price,
      description: menu.description || '',
      recipe: [...menu.recipe],
    });
    setIsEditModalOpen(true);
  };

  const handleOpenAdd = () => {
    setModalError(null);
    const defaultBeanId = ingredients[0]?.id ?? '';
    const defaultCupId =
      ingredients.find((i) => i.category === 'packaging')?.id ??
      ingredients[0]?.id ??
      '';
    setEditingRecipe({
      name: '',
      category: 'Signature Coffee',
      price: 20000,
      description: '',
      recipe: defaultBeanId
        ? [
            { ingredientId: defaultBeanId, amount: 18 },
            ...(defaultCupId && defaultCupId !== defaultBeanId
              ? [{ ingredientId: defaultCupId, amount: 1 }]
              : []),
          ]
        : [],
    });
    setIsAddMenuModalOpen(true);
  };

  const handleAddRecipeIngredient = () => {
    const usedIds = new Set(editingRecipe.recipe.map((r) => r.ingredientId));
    const nextAvailable = ingredients.find((i) => !usedIds.has(i.id));
    if (!nextAvailable) {
      setModalError('Semua bahan baku sudah ditambahkan ke resep ini.');
      return;
    }
    setModalError(null);
    setEditingRecipe((prev) => ({
      ...prev,
      recipe: [
        ...prev.recipe,
        { ingredientId: nextAvailable.id, amount: 10 },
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
    if (!editingRecipe.name.trim() || isSavingMenu) return;

    setModalError(null);
    setIsSavingMenu(true);
    try {
      if (editingRecipe.id) {
        await updateMenuItem(editingRecipe.id, {
          name: editingRecipe.name,
          category: editingRecipe.category,
          price: editingRecipe.price,
          description: editingRecipe.description,
          recipe: editingRecipe.recipe,
        });
        const updated = menuItems.find((m) => m.id === editingRecipe.id);
        if (updated) setSelectedMenu({ ...updated, ...editingRecipe });
        setIsEditModalOpen(false);
        setModalError(null);
      } else {
        await addMenuItem({
          name: editingRecipe.name,
          category: editingRecipe.category,
          price: editingRecipe.price,
          description: editingRecipe.description,
          recipe: editingRecipe.recipe,
          available: true,
        });
        setIsAddMenuModalOpen(false);
        setModalError(null);
      }
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Gagal menyimpan menu.');
    } finally {
      setIsSavingMenu(false);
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
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
            Resep Menu & HPP
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Atur takaran bahan tiap menu untuk perhitungan modal dan pemotongan stok otomatis.
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenAdd}
          className="min-h-[44px] flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition shadow-2xs shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Tambah Menu & Resep</span>
        </button>
      </div>

      {/* Main Grid: Menu list on the left, Detailed BOM Inspector on the right */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Menu Cards */}
        <div className="space-y-3">
          <h3 className="font-bold text-xs uppercase tracking-wider text-slate-600">
            Daftar Menu ({menuItems.length})
          </h3>
          <div className="space-y-2.5">
            {menuItems.map((menu) => {
              const isSelected = activeMenu?.id === menu.id;
              const hpp = calculateMenuHPP(menu.recipe);
              const margin = menu.price - hpp;
              const marginPct =
                menu.price > 0 ? ((margin / menu.price) * 100).toFixed(0) : '0';

              return (
                <button
                  key={menu.id}
                  type="button"
                  onClick={() => setSelectedMenu(menu)}
                  className={`card-soft w-full text-left rounded-xl p-4 transition ${
                    isSelected ? 'border-slate-900 ring-2 ring-slate-900/15' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                        {menu.category}
                      </span>
                      <h4 className="font-bold text-slate-900 text-base mt-1.5 leading-snug">
                        {menu.name}
                      </h4>
                    </div>
                    <span className="font-bold text-slate-900 text-sm shrink-0 tabular-nums">
                      Rp {menu.price.toLocaleString('id-ID')}
                    </span>
                  </div>

                  <div className="mt-3 flex items-center justify-between text-sm border-t border-slate-100 pt-2.5 text-slate-600 tabular-nums">
                    <span>
                      HPP: <strong className="text-slate-900 font-semibold">Rp {hpp.toLocaleString('id-ID')}</strong>
                    </span>
                    <span className="font-bold text-emerald-700">
                      Margin {marginPct}%
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Detailed BOM & HPP Calculation Inspector */}
        {activeMenu && (
          <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <span className="inline-block rounded-full bg-slate-100 px-3 py-0.5 text-xs font-semibold text-slate-700">
                  {activeMenu.category}
                </span>
                <h3 className="text-2xl font-bold text-slate-900 mt-1.5">
                  {activeMenu.name}
                </h3>
                {activeMenu.description && (
                  <p className="text-sm text-slate-600 mt-1">{activeMenu.description}</p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleOpenEdit(activeMenu)}
                  className="min-h-[44px] flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition"
                >
                  <Edit3 className="h-4 w-4 text-slate-600" aria-hidden="true" />
                  <span>Edit Resep</span>
                </button>
              </div>
            </div>

            {/* Financial Summary Highlights */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="rounded-xl bg-slate-50 p-4 border border-slate-200">
                <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  Harga Jual
                </span>
                <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                  Rp {activeMenu.price.toLocaleString('id-ID')}
                </p>
                <p className="text-xs text-slate-600 mt-0.5">Harga per porsi</p>
              </div>

              <div className="rounded-xl bg-slate-50 p-4 border border-slate-200">
                <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  Modal Bahan (HPP)
                </span>
                <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                  Rp {activeHPP.toLocaleString('id-ID')}
                </p>
                <p className="text-xs text-slate-600 mt-0.5">Total biaya resep</p>
              </div>

              <div className="rounded-xl bg-emerald-50 p-4 border border-emerald-200">
                <span className="text-xs font-semibold text-emerald-800 uppercase tracking-wider">
                  Untung Kotor
                </span>
                <p className="text-2xl font-bold text-emerald-900 mt-1 tabular-nums">
                  {activeMarginPct}%
                </p>
                <p className="text-sm font-semibold text-emerald-800 font-mono mt-0.5 tabular-nums">
                  Rp {activeMargin.toLocaleString('id-ID')} / cup
                </p>
              </div>
            </div>

            {/* BOM Ingredient Breakdown Table */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-sm text-slate-800 flex items-center gap-2">
                  <Layers className="h-4 w-4 text-slate-600" aria-hidden="true" />
                  <span>Komposisi Bahan per Porsi</span>
                </h4>
                <span className="text-sm font-medium text-slate-600">
                  {activeMenu.recipe.length} Bahan
                </span>
              </div>

              <div className="rounded-xl border border-slate-200 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold text-xs uppercase">
                      <th className="py-3 px-4">Bahan Baku</th>
                      <th className="py-3 px-4">Takaran</th>
                      <th className="py-3 px-4">Harga / Unit</th>
                      <th className="py-3 px-4">Biaya (HPP)</th>
                      <th className="py-3 px-4">Porsi HPP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeMenu.recipe.map((r) => {
                      const ing = ingredients.find((i) => i.id === r.ingredientId);
                      const cost = ing ? ing.costPerUnit * r.amount : 0;
                      const rawSharePct = activeHPP > 0 ? (cost / activeHPP) * 100 : 0;
                      const clampedSharePct = Math.min(100, Math.max(0, rawSharePct));
                      const costSharePct = clampedSharePct.toFixed(0);

                      return (
                        <tr key={r.ingredientId} className="hover:bg-slate-50 transition">
                          <td className="py-3.5 px-4 font-semibold text-slate-900">
                            {ing?.name || r.ingredientId}
                          </td>
                          <td className="py-3.5 px-4 font-mono font-medium text-slate-800 tabular-nums">
                            {r.amount} {ing?.unit}
                          </td>
                          <td className="py-3.5 px-4 text-slate-700 font-mono tabular-nums">
                            Rp {ing?.costPerUnit.toLocaleString('id-ID')} /{ing?.unit}
                          </td>
                          <td className="py-3.5 px-4 font-bold text-slate-900 font-mono tabular-nums">
                            Rp {cost.toLocaleString('id-ID')}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-2">
                              <div className="h-2 w-16 bg-slate-200 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-slate-800 rounded-full"
                                  style={{ width: `${clampedSharePct}%` }}
                                />
                              </div>
                              <span className="text-slate-700 text-xs font-semibold tabular-nums">{costSharePct}%</span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-sm text-slate-700 flex items-start gap-2.5">
              <Info className="h-5 w-5 text-slate-600 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="leading-relaxed">
                Setiap penjualan <strong>{activeMenu.name}</strong> di Kasir POS otomatis mengurangi stok sesuai takaran di atas.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* EDIT / CREATE MODAL */}
      {(isEditModalOpen || isAddMenuModalOpen) && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3.5">
              <h3 className="font-bold text-lg text-slate-900">
                {isEditModalOpen ? 'Edit Menu & Resep' : 'Tambah Menu & Resep Baru'}
              </h3>
              <button
                type="button"
                aria-label="Tutup modal"
                disabled={isSavingMenu}
                onClick={closeModal}
                className="h-9 w-9 flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 disabled:cursor-not-allowed text-xl font-bold"
              >
                &times;
              </button>
            </div>

            {modalError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
              >
                {modalError}
              </div>
            )}

            <form onSubmit={handleSaveMenu} className="space-y-4 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-800">Nama Menu</label>
                  <input
                    type="text"
                    required
                    value={editingRecipe.name}
                    onChange={(e) =>
                      setEditingRecipe({ ...editingRecipe, name: e.target.value })
                    }
                    placeholder="Contoh: Kopi Susu Aren Spesial"
                    className="w-full min-h-[44px] mt-1.5 rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-800">Kategori</label>
                  <select
                    value={editingRecipe.category}
                    onChange={(e) =>
                      setEditingRecipe({
                        ...editingRecipe,
                        category: e.target.value as MenuItem['category'],
                      })
                    }
                    className="w-full min-h-[44px] mt-1.5 rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                  >
                    <option value="Signature Coffee">Signature Coffee</option>
                    <option value="Classic Coffee">Classic Coffee</option>
                    <option value="Non-Coffee">Non-Coffee</option>
                    <option value="Snack">Snack</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-800">Harga Jual (Rp)</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={editingRecipe.price}
                    onChange={(e) =>
                      setEditingRecipe({
                        ...editingRecipe,
                        price: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full min-h-[44px] mt-1.5 rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-slate-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-800">Deskripsi Singkat</label>
                  <input
                    type="text"
                    value={editingRecipe.description}
                    onChange={(e) =>
                      setEditingRecipe({
                        ...editingRecipe,
                        description: e.target.value,
                      })
                    }
                    placeholder="Deskripsi singkat menu..."
                    className="w-full min-h-[44px] mt-1.5 rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                  />
                </div>
              </div>

              {/* Recipe Ingredients Builder */}
              <div className="space-y-2.5 pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-900">
                    Komposisi Bahan
                  </label>
                  <button
                    type="button"
                    onClick={handleAddRecipeIngredient}
                    className="min-h-[36px] text-slate-900 font-semibold hover:underline flex items-center gap-1 text-sm"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Tambah Bahan
                  </button>
                </div>

                <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                  {editingRecipe.recipe.map((item, idx) => {
                    const ing = ingredients.find((i) => i.id === item.ingredientId);
                    const selectedInOtherRows = new Set(
                      editingRecipe.recipe
                        .filter((_, otherIdx) => otherIdx !== idx)
                        .map((r) => r.ingredientId)
                    );
                    return (
                      <div
                        key={idx}
                        className="flex items-center gap-2 rounded-xl bg-slate-50 p-2.5 border border-slate-200"
                      >
                        <select
                          aria-label="Pilih bahan baku"
                          value={item.ingredientId}
                          onChange={(e) =>
                            handleRecipeIngredientChange(idx, e.target.value)
                          }
                          className="flex-1 min-h-[40px] rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 bg-white focus:border-slate-900 focus:outline-none"
                        >
                          {ingredients.map((ingItem) => (
                            <option
                              key={ingItem.id}
                              value={ingItem.id}
                              disabled={selectedInOtherRows.has(ingItem.id)}
                            >
                              {ingItem.name} ({ingItem.unit})
                            </option>
                          ))}
                        </select>

                        <div className="flex items-center gap-1.5 w-32">
                          <input
                            type="number"
                            aria-label="Takaran bahan"
                            min="0.001"
                            step="any"
                            required
                            value={item.amount}
                            onChange={(e) =>
                              handleRecipeAmountChange(idx, parseFloat(e.target.value) || 0)
                            }
                            className="w-full min-h-[40px] rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-mono text-slate-900 bg-white focus:border-slate-900 focus:outline-none"
                          />
                          <span className="text-slate-700 text-xs shrink-0 font-semibold">
                            {ing?.unit || ''}
                          </span>
                        </div>

                        <button
                          type="button"
                          aria-label="Hapus bahan dari resep"
                          onClick={() => handleRemoveRecipeIngredient(idx)}
                          className="h-9 w-9 flex items-center justify-center rounded-lg text-slate-600 hover:text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Real-time Calculated HPP inside Modal */}
              <div className="rounded-xl bg-slate-50 p-3.5 border border-slate-200 flex justify-between items-center text-sm">
                <span className="font-semibold text-slate-800">
                  Estimasi Total HPP:
                </span>
                <span className="font-mono font-bold text-base text-slate-900 tabular-nums">
                  Rp {calculateMenuHPP(editingRecipe.recipe).toLocaleString('id-ID')}
                </span>
              </div>

              <div className="flex items-center gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={isSavingMenu}
                  onClick={closeModal}
                  className="w-1/2 min-h-[46px] rounded-xl border border-slate-300 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingMenu}
                  className="w-1/2 min-h-[46px] rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 shadow-2xs"
                >
                  {isSavingMenu ? 'Menyimpan...' : 'Simpan Menu & Resep'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
