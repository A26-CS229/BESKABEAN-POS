'use client';

import React, { useEffect, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { Ingredient, IngredientCategory } from '@/types';
import {
  Boxes,
  Plus,
  ClipboardCheck,
  AlertTriangle,
  Search,
  CheckCircle2,
  History,
  PackagePlus,
} from 'lucide-react';

export default function InventoryView() {
  const {
    currentUser,
    ingredients,
    opnameRecords,
    performStockOpname,
    addIngredient,
    restockIngredient,
    lowStockAlerts,
  } = useApp();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const [activeSubTab, setActiveSubTab] = useState<'inventory' | 'history'>('inventory');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  // Modal states
  const [opnameTarget, setOpnameTarget] = useState<Ingredient | null>(null);
  const [physicalCount, setPhysicalCount] = useState<string>('');
  const [opnameNotes, setOpnameNotes] = useState<string>('');

  const [restockTarget, setRestockTarget] = useState<Ingredient | null>(null);
  const [restockAmount, setRestockAmount] = useState<string>('');

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newIngredient, setNewIngredient] = useState({
    name: '',
    category: 'coffee' as IngredientCategory,
    stock: 0,
    unit: 'gr' as 'gr' | 'ml' | 'pcs',
    minStock: 0,
    costPerUnit: 0,
  });

  // Quick reason suggestions for Opname
  const quickReasons = [
    'Sesuai hitungan fisik',
    'Kalibrasi grinder pagi',
    'Tumpah saat foaming',
    'Penyusutan alami',
    'Basi / Expired',
  ];

  // Filtered ingredients
  const filteredIngredients = ingredients.filter((ing) => {
    const matchesSearch = ing.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCat = selectedCategory === 'all' || ing.category === selectedCategory;
    return matchesSearch && matchesCat;
  });

  const handleOpenOpname = (ing: Ingredient) => {
    setModalError(null);
    setOpnameTarget(ing);
    setPhysicalCount(ing.stock.toString());
    setOpnameNotes('Sesuai hitungan fisik');
  };

  const closeOpnameModal = () => {
    if (isSubmitting) return;
    setOpnameTarget(null);
    setModalError(null);
  };

  const closeRestockModal = () => {
    if (isSubmitting) return;
    setRestockTarget(null);
    setModalError(null);
  };

  const closeAddModal = () => {
    if (isSubmitting) return;
    setIsAddModalOpen(false);
    setModalError(null);
  };

  const hasActiveModal = Boolean(opnameTarget || restockTarget || isAddModalOpen);
  useEffect(() => {
    if (!hasActiveModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        setOpnameTarget(null);
        setRestockTarget(null);
        setIsAddModalOpen(false);
        setModalError(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasActiveModal, isSubmitting]);

  const handleSaveOpname = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!opnameTarget || isSubmitting) return;

    const count = parseFloat(physicalCount);
    if (isNaN(count) || count < 0) {
      setModalError('Kuantitas fisik harus berupa angka positif!');
      return;
    }

    setModalError(null);
    setIsSubmitting(true);
    try {
      await performStockOpname(
        opnameTarget.id,
        count,
        opnameNotes,
        currentUser?.fullName || 'Barista / PIC Cabang'
      );
      setOpnameTarget(null);
      setModalError(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Gagal menyimpan stock opname.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget || isSubmitting) return;

    const amount = parseFloat(restockAmount);
    if (isNaN(amount) || amount <= 0) {
      setModalError('Jumlah restock harus lebih dari 0!');
      return;
    }

    setModalError(null);
    setIsSubmitting(true);
    try {
      await restockIngredient(restockTarget.id, amount);
      setRestockTarget(null);
      setRestockAmount('');
      setModalError(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Gagal melakukan restock.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newIngredient.name.trim() || isSubmitting) return;

    const wibToday = new Date(Date.now() + 7 * 3600_000).toISOString().split('T')[0];
    setModalError(null);
    setIsSubmitting(true);
    try {
      await addIngredient({
        ...newIngredient,
        lastRestockDate: wibToday,
      });
      setIsAddModalOpen(false);
      setModalError(null);
      setNewIngredient({
        name: '',
        category: 'coffee',
        stock: 0,
        unit: 'gr',
        minStock: 0,
        costPerUnit: 0,
      });
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Gagal menambah bahan baku.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const opnamePhysicalNum = parseFloat(physicalCount);
  const opnameDifference =
    opnameTarget && !isNaN(opnamePhysicalNum) ? opnamePhysicalNum - opnameTarget.stock : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
            Stok Bahan Baku & Opname
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Pantau stok tersedia, catat pengiriman masuk, dan sesuaikan hasil cek fisik.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setModalError(null);
            setIsAddModalOpen(true);
          }}
          className="min-h-[44px] flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition shadow-2xs shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Tambah Bahan Baku</span>
        </button>
      </div>

      {/* Tabs: Daftar Stok vs Riwayat Opname */}
      <div className="flex items-center gap-3 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveSubTab('inventory')}
          className={`min-h-[44px] flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            activeSubTab === 'inventory'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Boxes className="h-4 w-4" aria-hidden="true" />
          <span>Daftar Stok Bahan ({ingredients.length})</span>
          {lowStockAlerts.length > 0 && (
            <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-800 border border-rose-200 tabular-nums">
              {lowStockAlerts.length} Menipis
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('history')}
          className={`min-h-[44px] flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            activeSubTab === 'history'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <History className="h-4 w-4" aria-hidden="true" />
          <span>Riwayat Opname ({opnameRecords.length})</span>
        </button>
      </div>

      {/* SUBTAB 1: INVENTORY TABLE */}
      {activeSubTab === 'inventory' && (
        <div className="space-y-4">
          {/* Search & Filter Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-slate-500" aria-hidden="true" />
              <input
                type="text"
                aria-label="Cari nama bahan baku"
                placeholder="Cari nama bahan baku..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
              {['all', 'coffee', 'dairy', 'sweetener', 'flavor', 'packaging', 'other'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[40px] rounded-xl px-3.5 py-2 text-sm font-medium capitalize transition shrink-0 ${
                    selectedCategory === cat
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {cat === 'all' ? 'Semua' : cat}
                </button>
              ))}
            </div>
          </div>

          {/* Table Container */}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold text-xs uppercase tracking-wider">
                    <th className="py-3.5 px-4">Nama Bahan</th>
                    <th className="py-3.5 px-4">Kategori</th>
                    <th className="py-3.5 px-4">Stok Sistem</th>
                    <th className="py-3.5 px-4">Batas Min</th>
                    <th className="py-3.5 px-4">Harga / Satuan</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredIngredients.map((ing) => {
                    const isLow = (ing.availableStock ?? ing.stock) <= ing.minStock;

                    return (
                      <tr key={ing.id} className="hover:bg-slate-50 transition">
                        <td className="py-4 px-4">
                          <p className="font-semibold text-slate-900 text-sm">{ing.name}</p>
                          <p className="text-xs text-slate-600 mt-0.5">
                            Restock terakhir: {ing.lastRestockDate}
                          </p>
                        </td>
                        <td className="py-4 px-4 capitalize">
                          <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-800">
                            {ing.category}
                          </span>
                        </td>
                        <td className="py-4 px-4 font-mono font-semibold text-sm tabular-nums">
                          <span className={isLow ? 'text-rose-700 font-bold' : 'text-slate-900'}>
                            {ing.stock.toLocaleString('id-ID')}
                          </span>{' '}
                          <span className="text-xs font-normal text-slate-600">
                            {ing.unit}
                          </span>
                        </td>
                        <td className="py-4 px-4 text-slate-700 font-mono tabular-nums">
                          {ing.minStock.toLocaleString('id-ID')} {ing.unit}
                        </td>
                        <td className="py-4 px-4 font-medium text-slate-800 font-mono tabular-nums">
                          Rp {ing.costPerUnit.toLocaleString('id-ID')} /{ing.unit}
                        </td>
                        <td className="py-4 px-4">
                          {isLow ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800 border border-rose-200">
                              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                              Menipis
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 border border-emerald-200">
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Aman
                            </span>
                          )}
                        </td>
                        <td className="py-4 px-4 text-center">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleOpenOpname(ing)}
                              className="min-h-[38px] rounded-lg bg-slate-100 border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-200 transition flex items-center gap-1.5"
                              title="Stock Opname Fisik"
                            >
                              <ClipboardCheck className="h-4 w-4 text-slate-700" aria-hidden="true" />
                              <span>Opname</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setModalError(null);
                                setRestockTarget(ing);
                                setRestockAmount('');
                              }}
                              className="min-h-[38px] rounded-lg bg-white border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition flex items-center gap-1.5"
                              title="Catat Kiriman Stok Masuk"
                            >
                              <PackagePlus className="h-4 w-4 text-slate-600" aria-hidden="true" />
                              <span>+ Restock</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 2: STOCK OPNAME HISTORY */}
      {activeSubTab === 'history' && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-base text-slate-900">
                Riwayat Pengecekan Fisik (Stock Opname)
              </h3>
              <p className="text-sm text-slate-600 mt-0.5">
                Perbandingan stok sistem dengan hitungan fisik untuk memantau selisih bahan.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-700 font-semibold text-xs uppercase tracking-wider bg-white">
                  <th className="py-3 px-4">ID</th>
                  <th className="py-3 px-4">Waktu</th>
                  <th className="py-3 px-4">Bahan Baku</th>
                  <th className="py-3 px-4">Stok Sistem</th>
                  <th className="py-3 px-4">Hitungan Fisik</th>
                  <th className="py-3 px-4">Selisih</th>
                  <th className="py-3 px-4">Catatan</th>
                  <th className="py-3 px-4">Petugas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {opnameRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50 transition">
                    <td className="py-3.5 px-4 font-mono text-xs font-semibold text-slate-800">
                      {rec.id}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 tabular-nums">{rec.date}</td>
                    <td className="py-3.5 px-4 font-semibold text-slate-900">
                      {rec.ingredientName}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 font-mono tabular-nums">
                      {rec.systemStock.toLocaleString('id-ID')} {rec.unit}
                    </td>
                    <td className="py-3.5 px-4 font-bold text-slate-900 font-mono tabular-nums">
                      {rec.physicalStock.toLocaleString('id-ID')} {rec.unit}
                    </td>
                    <td className="py-3.5 px-4">
                      {rec.difference === 0 ? (
                        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 border border-emerald-200">
                          Sesuai (0)
                        </span>
                      ) : rec.difference < 0 ? (
                        <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-800 border border-rose-200">
                          {rec.difference} {rec.unit} (Susut)
                        </span>
                      ) : (
                        <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-800 border border-blue-200">
                          +{rec.difference} {rec.unit} (Lebih)
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 max-w-xs truncate">
                      {rec.notes}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700">
                      {rec.performedBy}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL 1: STOCK OPNAME SEDERHANA */}
      {opnameTarget && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="rounded-lg bg-slate-100 p-2 text-slate-800">
                  <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">
                    Stock Opname Fisik
                  </h3>
                  <p className="text-xs text-slate-600">Sesuaikan stok sistem dengan hasil hitung</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Tutup modal"
                disabled={isSubmitting}
                onClick={closeOpnameModal}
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

            <form onSubmit={handleSaveOpname} className="space-y-4">
              <div className="rounded-xl bg-slate-50 p-3.5 border border-slate-200 space-y-1">
                <p className="text-xs text-slate-600 uppercase font-semibold">
                  Bahan Baku
                </p>
                <p className="font-bold text-base text-slate-900">{opnameTarget.name}</p>
                <p className="text-sm text-slate-700">
                  Stok di sistem:{' '}
                  <strong className="text-slate-900 font-mono tabular-nums">
                    {opnameTarget.stock.toLocaleString('id-ID')} {opnameTarget.unit}
                  </strong>
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-slate-800">
                  Hasil Hitungan Fisik ({opnameTarget.unit})
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={physicalCount}
                  onChange={(e) => setPhysicalCount(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2.5 text-base font-mono font-bold text-slate-900 focus:border-slate-900 focus:outline-none"
                  placeholder={`Masukkan angka riil (${opnameTarget.unit})`}
                />
              </div>

              {/* Instant Difference Card */}
              <div
                className={`rounded-xl p-3.5 border text-sm flex items-center justify-between ${
                  opnameDifference === 0
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : opnameDifference < 0
                    ? 'bg-rose-50 border-rose-200 text-rose-900'
                    : 'bg-blue-50 border-blue-200 text-blue-900'
                }`}
              >
                <span className="font-semibold">Selisih:</span>
                <strong className="text-base font-mono font-bold tabular-nums">
                  {opnameDifference > 0 ? `+${opnameDifference}` : opnameDifference}{' '}
                  {opnameTarget.unit}{' '}
                  <span className="text-xs font-medium">
                    {opnameDifference === 0
                      ? '(Cocok)'
                      : opnameDifference < 0
                      ? '(Susut)'
                      : '(Lebih)'}
                  </span>
                </strong>
              </div>

              {/* Quick Reason Chips */}
              <div className="space-y-2">
                <label className="block text-sm font-semibold text-slate-800">
                  Alasan Penyesuaian
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {quickReasons.map((reason) => (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setOpnameNotes(reason)}
                      className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs transition ${
                        opnameNotes === reason
                          ? 'bg-slate-900 text-white font-semibold'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200 font-medium'
                      }`}
                    >
                      {reason}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <input
                  type="text"
                  aria-label="Catatan opname"
                  value={opnameNotes}
                  onChange={(e) => setOpnameNotes(e.target.value)}
                  placeholder="Atau ketik catatan manual..."
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={closeOpnameModal}
                  className="w-1/2 min-h-[46px] rounded-xl border border-slate-300 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-1/2 min-h-[46px] rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition shadow-2xs"
                >
                  {isSubmitting ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: RESTOCK */}
      {restockTarget && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="rounded-lg bg-emerald-50 p-2 text-emerald-700">
                  <PackagePlus className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3 className="font-bold text-base text-slate-900">
                  Catat Stok Masuk (Restock)
                </h3>
              </div>
              <button
                type="button"
                aria-label="Tutup modal"
                disabled={isSubmitting}
                onClick={closeRestockModal}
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

            <form onSubmit={handleSaveRestock} className="space-y-4">
              <div className="text-sm text-slate-700 bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-1">
                <p>
                  Bahan: <strong className="text-slate-900">{restockTarget.name}</strong>
                </p>
                <p className="tabular-nums">
                  Stok saat ini: <strong>{restockTarget.stock.toLocaleString('id-ID')} {restockTarget.unit}</strong>
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-slate-800">
                  Jumlah Pasokan Masuk ({restockTarget.unit})
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={restockAmount}
                  onChange={(e) => setRestockAmount(e.target.value)}
                  placeholder={`Contoh: 2000 ${restockTarget.unit}`}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2.5 text-base font-mono font-bold text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={closeRestockModal}
                  className="w-1/2 min-h-[46px] rounded-xl border border-slate-300 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-1/2 min-h-[46px] rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 shadow-2xs"
                >
                  {isSubmitting ? 'Menyimpan...' : 'Tambahkan Stok'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: TAMBAH BAHAN BAKU BARU */}
      {isAddModalOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3.5">
              <h3 className="font-bold text-base text-slate-900">
                Tambah Bahan Baku Baru
              </h3>
              <button
                type="button"
                aria-label="Tutup modal"
                disabled={isSubmitting}
                onClick={closeAddModal}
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

            <form onSubmit={handleCreateIngredient} className="space-y-4 text-sm">
              <div>
                <label className="block font-semibold text-slate-800">Nama Bahan Baku</label>
                <input
                  type="text"
                  required
                  value={newIngredient.name}
                  onChange={(e) =>
                    setNewIngredient({ ...newIngredient, name: e.target.value })
                  }
                  placeholder="Misal: Sirup Hazelnut 1 Liter"
                  className="w-full min-h-[44px] mt-1.5 rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-800">Kategori</label>
                  <select
                    value={newIngredient.category}
                    onChange={(e) =>
                      setNewIngredient({
                        ...newIngredient,
                        category: e.target.value as IngredientCategory,
                      })
                    }
                    className="w-full min-h-[44px] mt-1.5 rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none capitalize"
                  >
                    <option value="coffee">Coffee</option>
                    <option value="dairy">Dairy</option>
                    <option value="sweetener">Sweetener</option>
                    <option value="flavor">Flavor</option>
                    <option value="packaging">Packaging</option>
                    <option value="other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-800">Satuan</label>
                  <select
                    value={newIngredient.unit}
                    onChange={(e) =>
                      setNewIngredient({
                        ...newIngredient,
                        unit: e.target.value as 'gr' | 'ml' | 'pcs',
                      })
                    }
                    className="w-full min-h-[44px] mt-1.5 rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                  >
                    <option value="gr">Gram (gr)</option>
                    <option value="ml">Mililiter (ml)</option>
                    <option value="pcs">Pieces (pcs)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-800">Stok Awal</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={newIngredient.stock}
                    onChange={(e) =>
                      setNewIngredient({
                        ...newIngredient,
                        stock: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full min-h-[44px] mt-1.5 rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-800">Batas Min</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={newIngredient.minStock}
                    onChange={(e) =>
                      setNewIngredient({
                        ...newIngredient,
                        minStock: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full min-h-[44px] mt-1.5 rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-800">Harga / Unit</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={newIngredient.costPerUnit}
                    onChange={(e) =>
                      setNewIngredient({
                        ...newIngredient,
                        costPerUnit: parseFloat(e.target.value) || 0,
                      })
                    }
                    placeholder="Rp"
                    className="w-full min-h-[44px] mt-1.5 rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={closeAddModal}
                  className="w-1/2 min-h-[46px] rounded-xl border border-slate-300 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-1/2 min-h-[46px] rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 shadow-2xs"
                >
                  {isSubmitting ? 'Menyimpan...' : 'Simpan Bahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
