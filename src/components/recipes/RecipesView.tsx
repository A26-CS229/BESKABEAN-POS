'use client';

import React, { useState } from 'react';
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
    if (!ingredients[0]?.id) return;
    setEditingRecipe((prev) => ({
      ...prev,
      recipe: [
        ...prev.recipe,
        { ingredientId: ingredients[0].id, amount: 10 },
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
    if (!editingRecipe.name.trim()) return;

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
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Gagal menyimpan menu.');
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
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">
            Resep Menu (BOM) & Evaluasi HPP Presisi
          </h2>
          <p className="text-xs text-slate-500">
            Hubungkan setiap menu dengan komponen bahan baku untuk otomatisasi pemotongan stok dan kalkulasi HPP presisi.
          </p>
        </div>
        <button
          onClick={handleOpenAdd}
          className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition shadow-2xs"
        >
          <Plus className="h-4 w-4" />
          <span>Tambah Menu & Resep</span>
        </button>
      </div>

      {/* Main Grid: Menu list on the left, Detailed BOM Inspector on the right */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Menu Cards */}
        <div className="space-y-2">
          <h3 className="font-semibold text-xs uppercase tracking-wider text-slate-400">
            Pilih Menu Minuman ({menuItems.length})
          </h3>
          <div className="space-y-2">
            {menuItems.map((menu) => {
              const isSelected = activeMenu?.id === menu.id;
              const hpp = calculateMenuHPP(menu.recipe);
              const margin = menu.price - hpp;
              const marginPct = ((margin / menu.price) * 100).toFixed(0);

              return (
                <div
                  key={menu.id}
                  onClick={() => setSelectedMenu(menu)}
                  className={`card-soft cursor-pointer rounded-xl p-3.5 transition ${
                    isSelected ? 'border-slate-900 ring-1 ring-slate-900' : ''
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 uppercase">
                        {menu.category}
                      </span>
                      <h4 className="font-semibold text-slate-900 text-sm mt-1">
                        {menu.name}
                      </h4>
                    </div>
                    <span className="font-semibold text-slate-900 text-sm">
                      Rp {menu.price.toLocaleString('id-ID')}
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between text-xs border-t border-slate-100 pt-2 text-slate-500">
                    <span>
                      HPP: <strong className="text-slate-800 font-semibold">Rp {hpp.toLocaleString('id-ID')}</strong>
                    </span>
                    <span className="font-semibold text-emerald-700">
                      Margin {marginPct}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Detailed BOM & HPP Calculation Inspector */}
        {activeMenu && (
          <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700 uppercase">
                  {activeMenu.category}
                </span>
                <h3 className="text-xl font-bold text-slate-900 mt-1">
                  {activeMenu.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">{activeMenu.description}</p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleOpenEdit(activeMenu)}
                  className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
                >
                  <Edit3 className="h-3.5 w-3.5 text-slate-500" />
                  <span>Edit Formula Resep</span>
                </button>
              </div>
            </div>

            {/* Financial Summary Highlights */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl bg-slate-50 p-3.5 border border-slate-100">
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                  Harga Jual
                </span>
                <p className="text-xl font-bold text-slate-900 mt-0.5">
                  Rp {activeMenu.price.toLocaleString('id-ID')}
                </p>
                <p className="text-[11px] text-slate-400">Harga konsumen</p>
              </div>

              <div className="rounded-xl bg-slate-50 p-3.5 border border-slate-100">
                <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                  Total HPP Bahan Baku
                </span>
                <p className="text-xl font-bold text-slate-900 mt-0.5">
                  Rp {activeHPP.toLocaleString('id-ID')}
                </p>
                <p className="text-[11px] text-slate-400">Biaya riil komposisi</p>
              </div>

              <div className="rounded-xl bg-emerald-50/70 p-3.5 border border-emerald-200/60">
                <span className="text-[10px] font-semibold text-emerald-800 uppercase tracking-wider">
                  Gross Profit Margin
                </span>
                <p className="text-xl font-bold text-emerald-900 mt-0.5">
                  {activeMarginPct}%{' '}
                  <span className="text-xs font-normal text-emerald-700 font-mono">
                    (Rp {activeMargin.toLocaleString('id-ID')})
                  </span>
                </p>
                <p className="text-[11px] text-emerald-700">Laba kotor per cup</p>
              </div>
            </div>

            {/* BOM Ingredient Breakdown Table */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="font-semibold text-xs uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-slate-500" />
                  <span>Komposisi Bill of Materials (BOM) per Cup</span>
                </h4>
                <span className="text-xs text-slate-400">
                  {activeMenu.recipe.length} Bahan Terhubung
                </span>
              </div>

              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase">
                      <th className="py-2.5 px-3">Bahan Baku</th>
                      <th className="py-2.5 px-3">Takaran / Cup</th>
                      <th className="py-2.5 px-3">Harga Dasar / Satuan</th>
                      <th className="py-2.5 px-3">Beban Biaya (HPP)</th>
                      <th className="py-2.5 px-3">Porsi Terhadap HPP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeMenu.recipe.map((r) => {
                      const ing = ingredients.find((i) => i.id === r.ingredientId);
                      const cost = ing ? ing.costPerUnit * r.amount : 0;
                      const costSharePct = activeHPP > 0 ? ((cost / activeHPP) * 100).toFixed(0) : '0';

                      return (
                        <tr key={r.ingredientId} className="hover:bg-slate-50 transition">
                          <td className="py-2.5 px-3 font-semibold text-slate-900">
                            {ing?.name || r.ingredientId}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-medium text-slate-700">
                            {r.amount} {ing?.unit}
                          </td>
                          <td className="py-2.5 px-3 text-slate-500">
                            Rp {ing?.costPerUnit.toLocaleString('id-ID')} /{ing?.unit}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-slate-900 font-mono">
                            Rp {cost.toLocaleString('id-ID')}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2">
                              <div className="h-1.5 w-16 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-slate-800 rounded-full"
                                  style={{ width: `${costSharePct}%` }}
                                />
                              </div>
                              <span className="text-slate-400 text-[10px]">{costSharePct}%</span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-600 flex items-start gap-2">
              <Info className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Ketika kasir menginput <strong>{activeMenu.name}</strong>, sistem otomatis memotong stok sesuai takaran di atas tanpa perlu hitungan manual di spreadsheet.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* EDIT / CREATE MODAL */}
      {(isEditModalOpen || isAddMenuModalOpen) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-2xs">
          <div className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-base text-slate-900">
                {isEditModalOpen ? 'Edit Menu & Komposisi Resep' : 'Tambah Menu Baru & Formula BOM'}
              </h3>
              <button
                onClick={() => {
                  setIsEditModalOpen(false);
                  setIsAddMenuModalOpen(false);
                }}
                className="text-slate-400 hover:text-slate-700 text-lg font-bold"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSaveMenu} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-medium text-slate-700">Nama Menu:</label>
                  <input
                    type="text"
                    required
                    value={editingRecipe.name}
                    onChange={(e) =>
                      setEditingRecipe({ ...editingRecipe, name: e.target.value })
                    }
                    placeholder="Contoh: Kopi Susu Aren Spesial"
                    className="w-full mt-1 rounded-xl border border-slate-300 p-2 focus:border-slate-800 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="font-medium text-slate-700">Kategori Menu:</label>
                  <select
                    value={editingRecipe.category}
                    onChange={(e) =>
                      setEditingRecipe({
                        ...editingRecipe,
                        category: e.target.value as MenuItem['category'],
                      })
                    }
                    className="w-full mt-1 rounded-xl border border-slate-300 p-2 focus:border-slate-800 focus:outline-none"
                  >
                    <option value="Signature Coffee">Signature Coffee</option>
                    <option value="Classic Coffee">Classic Coffee</option>
                    <option value="Non-Coffee">Non-Coffee</option>
                    <option value="Snack">Snack</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-medium text-slate-700">Harga Jual (Rp):</label>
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
                    className="w-full mt-1 rounded-xl border border-slate-300 p-2 font-mono focus:border-slate-800 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-medium text-slate-700">Deskripsi Singkat:</label>
                  <input
                    type="text"
                    value={editingRecipe.description}
                    onChange={(e) =>
                      setEditingRecipe({
                        ...editingRecipe,
                        description: e.target.value,
                      })
                    }
                    placeholder="Deskripsi cita rasa..."
                    className="w-full mt-1 rounded-xl border border-slate-300 p-2 focus:border-slate-800 focus:outline-none"
                  />
                </div>
              </div>

              {/* Recipe Ingredients Builder */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-800">
                    Formula Komposisi Resep (BOM):
                  </label>
                  <button
                    type="button"
                    onClick={handleAddRecipeIngredient}
                    className="text-slate-900 font-semibold hover:underline flex items-center gap-1"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    + Tambah Komponen
                  </button>
                </div>

                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {editingRecipe.recipe.map((item, idx) => {
                    const ing = ingredients.find((i) => i.id === item.ingredientId);
                    return (
                      <div
                        key={idx}
                        className="flex items-center gap-2 rounded-xl bg-slate-50 p-2 border border-slate-200"
                      >
                        <select
                          value={item.ingredientId}
                          onChange={(e) =>
                            handleRecipeIngredientChange(idx, e.target.value)
                          }
                          className="flex-1 rounded-lg border border-slate-300 p-1.5 text-xs bg-white focus:outline-none"
                        >
                          {ingredients.map((ingItem) => (
                            <option key={ingItem.id} value={ingItem.id}>
                              {ingItem.name} ({ingItem.unit})
                            </option>
                          ))}
                        </select>

                        <div className="flex items-center gap-1 w-28">
                          <input
                            type="number"
                            min="0.1"
                            step="any"
                            required
                            value={item.amount}
                            onChange={(e) =>
                              handleRecipeAmountChange(idx, parseFloat(e.target.value) || 0)
                            }
                            className="w-full rounded-lg border border-slate-300 p-1.5 text-xs font-mono bg-white focus:outline-none"
                          />
                          <span className="text-slate-500 text-[11px] shrink-0 font-medium">
                            {ing?.unit || ''}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemoveRecipeIngredient(idx)}
                          className="text-slate-400 hover:text-rose-600 p-1"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Real-time Calculated HPP inside Modal */}
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-200 flex justify-between items-center text-xs">
                <span className="font-medium text-slate-700">
                  Estimasi Total HPP Hasil Formula Resep:
                </span>
                <span className="font-mono font-bold text-sm text-slate-900">
                  Rp {calculateMenuHPP(editingRecipe.recipe).toLocaleString('id-ID')}
                </span>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditModalOpen(false);
                    setIsAddMenuModalOpen(false);
                  }}
                  className="w-1/2 rounded-xl border border-slate-200 py-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="w-1/2 rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 shadow-2xs"
                >
                  Simpan Menu & Resep
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
