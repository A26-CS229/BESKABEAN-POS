'use client';

import React, { useState } from 'react';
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
    ingredients,
    opnameRecords,
    performStockOpname,
    addIngredient,
    restockIngredient,
    lowStockAlerts,
  } = useApp();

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
    setOpnameTarget(ing);
    setPhysicalCount(ing.stock.toString());
    setOpnameNotes('Sesuai hitungan fisik');
  };

  const handleSaveOpname = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!opnameTarget) return;

    const count = parseFloat(physicalCount);
    if (isNaN(count) || count < 0) {
      alert('Kuantitas fisik harus berupa angka positif!');
      return;
    }

    try {
      await performStockOpname(opnameTarget.id, count, opnameNotes, 'Barista Anas (PIC)');
      setOpnameTarget(null);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Gagal menyimpan stock opname.');
    }
  };

  const handleSaveRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget) return;

    const amount = parseFloat(restockAmount);
    if (isNaN(amount) || amount <= 0) {
      alert('Jumlah restock harus lebih dari 0!');
      return;
    }

    try {
      await restockIngredient(restockTarget.id, amount);
      setRestockTarget(null);
      setRestockAmount('');
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Gagal melakukan restock.');
    }
  };

  const handleCreateIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newIngredient.name.trim()) return;

    try {
      await addIngredient({
        ...newIngredient,
        lastRestockDate: new Date().toISOString().split('T')[0],
      });
      setIsAddModalOpen(false);
      setNewIngredient({
        name: '',
        category: 'coffee',
        stock: 0,
        unit: 'gr',
        minStock: 0,
        costPerUnit: 0,
      });
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Gagal menambah bahan baku.');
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
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">
            Manajemen Bahan Baku & Stock Opname Sederhana
          </h2>
          <p className="text-xs text-slate-500">
            Pencatatan persediaan ramah pengguna tanpa rumus rumit, terhubung langsung dengan kalkulasi HPP dan pengurangan otomatis.
          </p>
        </div>

        <button
          onClick={() => setIsAddModalOpen(true)}
          className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition shadow-2xs"
        >
          <Plus className="h-4 w-4" />
          <span>Tambah Bahan Baku</span>
        </button>
      </div>

      {/* Tabs: Daftar Stok vs Riwayat Opname */}
      <div className="flex items-center gap-3 border-b border-slate-200">
        <button
          onClick={() => setActiveSubTab('inventory')}
          className={`flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition ${
            activeSubTab === 'inventory'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Boxes className="h-4 w-4" />
          <span>Daftar Stok Bahan ({ingredients.length})</span>
          {lowStockAlerts.length > 0 && (
            <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 border border-rose-200">
              {lowStockAlerts.length} Menipis
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveSubTab('history')}
          className={`flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition ${
            activeSubTab === 'history'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <History className="h-4 w-4" />
          <span>Riwayat Pengecekan Fisik ({opnameRecords.length})</span>
        </button>
      </div>

      {/* SUBTAB 1: INVENTORY TABLE */}
      {activeSubTab === 'inventory' && (
        <div className="space-y-4">
          {/* Search & Filter Bar */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                placeholder="Cari nama bahan baku..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs focus:border-slate-800 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
              {['all', 'coffee', 'dairy', 'sweetener', 'flavor', 'packaging'].map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
                    selectedCategory === cat
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {cat === 'all' ? 'Semua Bahan' : cat}
                </button>
              ))}
            </div>
          </div>

          {/* Table Container */}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider">
                    <th className="py-3 px-4">Nama Bahan</th>
                    <th className="py-3 px-4">Kategori</th>
                    <th className="py-3 px-4">Stok Riil Sistem</th>
                    <th className="py-3 px-4">Batas Aman (Min)</th>
                    <th className="py-3 px-4">Harga / Satuan</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-center">Aksi Cepat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredIngredients.map((ing) => {
                    const isLow = ing.stock <= ing.minStock;

                    return (
                      <tr key={ing.id} className="hover:bg-slate-50 transition">
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-slate-900 text-xs sm:text-sm">{ing.name}</p>
                          <p className="text-[10px] text-slate-400">
                            Restock terakhir: {ing.lastRestockDate}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 capitalize">
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                            {ing.category}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-mono font-semibold text-xs sm:text-sm">
                          <span className={isLow ? 'text-rose-600 font-bold' : 'text-slate-900'}>
                            {ing.stock.toLocaleString('id-ID')}
                          </span>{' '}
                          <span className="text-xs font-normal text-slate-500">
                            {ing.unit}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-slate-500">
                          {ing.minStock.toLocaleString('id-ID')} {ing.unit}
                        </td>
                        <td className="py-3.5 px-4 font-medium text-slate-700">
                          Rp {ing.costPerUnit.toLocaleString('id-ID')} /{ing.unit}
                        </td>
                        <td className="py-3.5 px-4">
                          {isLow ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 border border-rose-200">
                              <AlertTriangle className="h-3 w-3" />
                              Menipis
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 border border-emerald-200">
                              <CheckCircle2 className="h-3 w-3" />
                              Aman
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              onClick={() => handleOpenOpname(ing)}
                              className="rounded-lg bg-slate-100 border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-200 transition flex items-center gap-1"
                              title="Stock Opname Fisik"
                            >
                              <ClipboardCheck className="h-3.5 w-3.5 text-slate-600" />
                              <span>Opname</span>
                            </button>
                            <button
                              onClick={() => {
                                setRestockTarget(ing);
                                setRestockAmount('');
                              }}
                              className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 transition flex items-center gap-1"
                              title="Terima Kiriman Stok dari Roastery Palembang"
                            >
                              <PackagePlus className="h-3.5 w-3.5 text-slate-500" />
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
          <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-sm text-slate-900">
                Riwayat Pengecekan Fisik (Stock Opname)
              </h3>
              <p className="text-xs text-slate-500">
                Mencatat perbandingan stok sistem vs hitungan fisik untuk mengevaluasi susut kalibrasi.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-400 font-semibold uppercase tracking-wider">
                  <th className="py-2.5 px-4">ID Opname</th>
                  <th className="py-2.5 px-4">Waktu Pengecekan</th>
                  <th className="py-2.5 px-4">Bahan Baku</th>
                  <th className="py-2.5 px-4">Stok Sistem</th>
                  <th className="py-2.5 px-4">Hitungan Fisik</th>
                  <th className="py-2.5 px-4">Selisih</th>
                  <th className="py-2.5 px-4">Catatan Alasan</th>
                  <th className="py-2.5 px-4">Petugas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {opnameRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50 transition">
                    <td className="py-3 px-4 font-mono font-medium text-slate-800">
                      {rec.id}
                    </td>
                    <td className="py-3 px-4 text-slate-500">{rec.date}</td>
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {rec.ingredientName}
                    </td>
                    <td className="py-3 px-4 text-slate-600 font-mono">
                      {rec.systemStock.toLocaleString('id-ID')} {rec.unit}
                    </td>
                    <td className="py-3 px-4 font-bold text-slate-900 font-mono">
                      {rec.physicalStock.toLocaleString('id-ID')} {rec.unit}
                    </td>
                    <td className="py-3 px-4">
                      {rec.difference === 0 ? (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 border border-emerald-200">
                          Sesuai (0)
                        </span>
                      ) : rec.difference < 0 ? (
                        <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-medium text-rose-700 border border-rose-200">
                          {rec.difference} {rec.unit} (Susut)
                        </span>
                      ) : (
                        <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700 border border-blue-200">
                          +{rec.difference} {rec.unit} (Lebih)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-600 max-w-xs truncate">
                      {rec.notes}
                    </td>
                    <td className="py-3 px-4 text-slate-500">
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-2xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="rounded-lg bg-slate-100 p-1.5 text-slate-800">
                  <ClipboardCheck className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900">
                    Stock Opname Sederhana
                  </h3>
                  <p className="text-[10px] text-slate-400">Pencatatan cepat tanpa rumus</p>
                </div>
              </div>
              <button
                onClick={() => setOpnameTarget(null)}
                className="text-slate-400 hover:text-slate-700 text-lg font-bold"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSaveOpname} className="space-y-4">
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-100 space-y-1">
                <p className="text-[10px] text-slate-400 uppercase font-semibold">
                  Bahan Baku Dipilih:
                </p>
                <p className="font-semibold text-sm text-slate-900">{opnameTarget.name}</p>
                <p className="text-xs text-slate-600">
                  Stok Menurut Catatan Sistem:{' '}
                  <strong className="text-slate-900 font-mono">
                    {opnameTarget.stock.toLocaleString('id-ID')} {opnameTarget.unit}
                  </strong>
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-800">
                  Masukkan Hasil Hitungan Fisik Riil ({opnameTarget.unit}):
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={physicalCount}
                  onChange={(e) => setPhysicalCount(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-sm font-mono font-bold focus:border-slate-800 focus:outline-none"
                  placeholder={`Masukkan angka riil (${opnameTarget.unit})`}
                />
              </div>

              {/* Instant Difference Card */}
              <div
                className={`rounded-xl p-3 border text-xs flex items-center justify-between ${
                  opnameDifference === 0
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : opnameDifference < 0
                    ? 'bg-rose-50 border-rose-200 text-rose-800'
                    : 'bg-blue-50 border-blue-200 text-blue-800'
                }`}
              >
                <span className="font-medium">Otomatis Hitung Selisih:</span>
                <strong className="text-sm font-mono font-bold">
                  {opnameDifference > 0 ? `+${opnameDifference}` : opnameDifference}{' '}
                  {opnameTarget.unit}{' '}
                  <span className="text-[10px] font-normal">
                    {opnameDifference === 0
                      ? '(Cocok)'
                      : opnameDifference < 0
                      ? '(Susut)'
                      : '(Lebih)'}
                  </span>
                </strong>
              </div>

              {/* Quick Reason Chips */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700">
                  Pilih Alasan Cepat:
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {quickReasons.map((reason) => (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setOpnameNotes(reason)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] transition ${
                        opnameNotes === reason
                          ? 'bg-slate-900 text-white font-medium'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {reason}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <input
                  type="text"
                  value={opnameNotes}
                  onChange={(e) => setOpnameNotes(e.target.value)}
                  placeholder="Atau ketik catatan manual..."
                  className="w-full rounded-xl border border-slate-200 p-2 text-xs focus:border-slate-800 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOpnameTarget(null)}
                  className="w-1/2 rounded-xl border border-slate-200 py-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="w-1/2 rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition shadow-2xs"
                >
                  Simpan Penyesuaian
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: RESTOCK DARI PUSAT */}
      {restockTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-2xs">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="rounded-lg bg-emerald-50 p-1.5 text-emerald-700">
                  <PackagePlus className="h-4 w-4" />
                </div>
                <h3 className="font-bold text-sm text-slate-900">
                  Terima Kiriman Stok Masuk
                </h3>
              </div>
              <button
                onClick={() => setRestockTarget(null)}
                className="text-slate-400 hover:text-slate-700 text-base font-bold"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSaveRestock} className="space-y-4">
              <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-100">
                Bahan: <strong className="text-slate-900">{restockTarget.name}</strong>
                <br />
                Stok saat ini: {restockTarget.stock.toLocaleString('id-ID')}{' '}
                {restockTarget.unit}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-800">
                  Jumlah Pasokan Masuk ({restockTarget.unit}):
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={restockAmount}
                  onChange={(e) => setRestockAmount(e.target.value)}
                  placeholder={`Contoh: 2000 ${restockTarget.unit}`}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-sm font-mono font-bold focus:border-slate-800 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRestockTarget(null)}
                  className="w-1/2 rounded-xl border border-slate-200 py-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="w-1/2 rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 shadow-2xs"
                >
                  Tambahkan Stok
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: TAMBAH BAHAN BAKU BARU */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-2xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-sm text-slate-900">
                Tambah Bahan Baku Baru
              </h3>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 text-base font-bold"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleCreateIngredient} className="space-y-3 text-xs">
              <div>
                <label className="font-medium text-slate-700">Nama Bahan Baku:</label>
                <input
                  type="text"
                  required
                  value={newIngredient.name}
                  onChange={(e) =>
                    setNewIngredient({ ...newIngredient, name: e.target.value })
                  }
                  placeholder="Misal: Sirup Hazelnut 1 Liter"
                  className="w-full mt-1 rounded-xl border border-slate-300 p-2 focus:border-slate-800 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-medium text-slate-700">Kategori:</label>
                  <select
                    value={newIngredient.category}
                    onChange={(e) =>
                      setNewIngredient({
                        ...newIngredient,
                        category: e.target.value as IngredientCategory,
                      })
                    }
                    className="w-full mt-1 rounded-xl border border-slate-300 p-2 focus:border-slate-800 focus:outline-none capitalize"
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
                  <label className="font-medium text-slate-700">Satuan Ukur:</label>
                  <select
                    value={newIngredient.unit}
                    onChange={(e) =>
                      setNewIngredient({
                        ...newIngredient,
                        unit: e.target.value as 'gr' | 'ml' | 'pcs',
                      })
                    }
                    className="w-full mt-1 rounded-xl border border-slate-300 p-2 focus:border-slate-800 focus:outline-none"
                  >
                    <option value="gr">Gram (gr)</option>
                    <option value="ml">Mililiter (ml)</option>
                    <option value="pcs">Pieces (pcs)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="font-medium text-slate-700">Stok Awal:</label>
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
                    className="w-full mt-1 rounded-xl border border-slate-300 p-2 focus:border-slate-800 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="font-medium text-slate-700">Batas Min:</label>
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
                    className="w-full mt-1 rounded-xl border border-slate-300 p-2 focus:border-slate-800 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="font-medium text-slate-700">Biaya / Satuan:</label>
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
                    className="w-full mt-1 rounded-xl border border-slate-300 p-2 focus:border-slate-800 focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="w-1/2 rounded-xl border border-slate-200 py-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="w-1/2 rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 shadow-2xs"
                >
                  Simpan Bahan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
