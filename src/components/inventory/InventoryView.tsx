'use client';

import React, { useState, useEffect } from 'react';
import { useApp } from '@/context/AppContext';
import type { Ingredient, IngredientCategory } from '@/types';
import ConfirmModal from '@/components/ui/ConfirmModal';
import {
  Boxes,
  Plus,
  ClipboardCheck,
  AlertTriangle,
  Search,
  CheckCircle2,
  History,
  PackagePlus,
  Trash2,
  Pencil,
  AlertCircle,
  Loader2,
} from 'lucide-react';

export default function InventoryView() {
  const {
    currentUser,
    ingredients,
    opnameRecords,
    performStockOpname,
    addIngredient,
    updateIngredient,
    deleteIngredient,
    restockIngredient,
    lowStockAlerts,
    pushToast,
    updateToast,
  } = useApp();

  const [activeSubTab, setActiveSubTab] = useState<'inventory' | 'history'>('inventory');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'critical' | 'low' | 'safe'>('all');

  // Opname modal states
  const [opnameTarget, setOpnameTarget] = useState<Ingredient | null>(null);
  const [physicalCount, setPhysicalCount] = useState<string>('');
  const [opnameNotes, setOpnameNotes] = useState<string>('');
  const [opnameError, setOpnameError] = useState<string | null>(null);
  const [isOpnameSaving, setIsOpnameSaving] = useState(false);

  // Restock modal states
  const [restockTarget, setRestockTarget] = useState<Ingredient | null>(null);
  const [restockAmount, setRestockAmount] = useState<string>('');
  const [restockUnitCost, setRestockUnitCost] = useState<string>('');
  const [restockError, setRestockError] = useState<string | null>(null);
  const [isRestockSaving, setIsRestockSaving] = useState(false);

  // Add / Edit Ingredient modal states
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isFormSaving, setIsFormSaving] = useState(false);
  const [ingredientForm, setIngredientForm] = useState({
    name: '',
    category: 'coffee' as IngredientCategory,
    stock: '0',
    unit: 'gr' as 'gr' | 'ml' | 'pcs',
    minStock: '0',
    costPerUnit: '0',
  });

  // Delete confirm modal
  const [deleteTarget, setDeleteTarget] = useState<Ingredient | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (opnameTarget && !isOpnameSaving) setOpnameTarget(null);
      if (restockTarget && !isRestockSaving) setRestockTarget(null);
      if (isFormModalOpen && !isFormSaving) setIsFormModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [opnameTarget, restockTarget, isFormModalOpen, isOpnameSaving, isRestockSaving, isFormSaving]);

  const quickReasons = [
    'Sesuai hitungan fisik',
    'Kalibrasi grinder pagi',
    'Tumpah saat foaming',
    'Penyusutan alami',
    'Basi / Expired',
  ];

  const criticalCount = ingredients.filter((ing) => {
    const avail = ing.availableStock ?? ing.stock;
    return ing.minStock > 0 && avail <= ing.minStock * 0.5;
  }).length;
  const lowOnlyCount = ingredients.filter((ing) => {
    const avail = ing.availableStock ?? ing.stock;
    return avail <= ing.minStock && !(ing.minStock > 0 && avail <= ing.minStock * 0.5);
  }).length;
  const safeCount = ingredients.filter(
    (ing) => (ing.availableStock ?? ing.stock) > ing.minStock
  ).length;

  const filteredIngredients = ingredients.filter((ing) => {
    const avail = ing.availableStock ?? ing.stock;
    const matchesSearch = ing.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCat = selectedCategory === 'all' || ing.category === selectedCategory;
    const isCritical = ing.minStock > 0 && avail <= ing.minStock * 0.5;
    const isLow = avail <= ing.minStock;
    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'critical' && isCritical) ||
      (statusFilter === 'low' && isLow && !isCritical) ||
      (statusFilter === 'safe' && !isLow);
    return matchesSearch && matchesCat && matchesStatus;
  });

  const handleOpenOpname = (ing: Ingredient) => {
    setOpnameTarget(ing);
    setPhysicalCount(ing.stock.toString());
    setOpnameNotes('Sesuai hitungan fisik');
    setOpnameError(null);
  };

  const handleSaveOpname = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!opnameTarget || isOpnameSaving) return;
    setOpnameError(null);

    const trimmed = physicalCount.trim();
    if (!trimmed || !/^-?\d+(\.\d+)?$/.test(trimmed)) {
      const msg = 'Masukkan angka hitungan fisik yang valid (bukan huruf atau kosong).';
      setOpnameError(msg);
      pushToast({ status: 'error', title: 'Validasi Opname Gagal', message: msg });
      return;
    }

    const count = Number(trimmed);
    if (count < 0) {
      const msg = 'Kuantitas fisik tidak boleh bernilai negatif.';
      setOpnameError(msg);
      pushToast({ status: 'error', title: 'Validasi Opname Gagal', message: msg });
      return;
    }

    setIsOpnameSaving(true);
    const toastId = pushToast({
      status: 'processing',
      title: 'Menyimpan Stock Opname...',
      message: `Menyesuaikan stok ${opnameTarget.name}.`,
    });

    try {
      await performStockOpname(
        opnameTarget.id,
        count,
        opnameNotes,
        currentUser?.fullName || 'Barista Anas (PIC)'
      );
      updateToast(toastId, {
        status: 'success',
        title: 'Stock Opname Tersimpan',
        message: `Stok "${opnameTarget.name}" disesuaikan menjadi ${count.toLocaleString('id-ID')} ${opnameTarget.unit}.`,
      });
      setOpnameTarget(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan stock opname.';
      setOpnameError(msg);
      updateToast(toastId, {
        status: 'error',
        title: 'Stock Opname Gagal',
        message: msg,
      });
    } finally {
      setIsOpnameSaving(false);
    }
  };

  const handleSaveRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget || isRestockSaving) return;
    setRestockError(null);

    const trimmed = restockAmount.trim();
    if (!trimmed || !/^-?\d+(\.\d+)?$/.test(trimmed)) {
      const msg = 'Masukkan jumlah angka yang valid (bukan huruf atau kosong).';
      setRestockError(msg);
      pushToast({ status: 'error', title: 'Restock Gagal', message: msg });
      return;
    }

    const amount = Number(trimmed);
    if (amount <= 0) {
      const msg = 'Jumlah restock harus lebih dari 0.';
      setRestockError(msg);
      pushToast({ status: 'error', title: 'Restock Gagal', message: msg });
      return;
    }

    const trimmedCost = restockUnitCost.trim();
    let parsedUnitCost: number | undefined;
    if (trimmedCost.length > 0) {
      if (!/^\d+(\.\d+)?$/.test(trimmedCost)) {
        const msg = 'Harga beli baru harus berupa angka valid (>= 0).';
        setRestockError(msg);
        pushToast({ status: 'error', title: 'Restock Gagal', message: msg });
        return;
      }
      const val = Number(trimmedCost);
      if (!Number.isFinite(val) || val < 0) {
        const msg = 'Harga beli baru tidak boleh negatif.';
        setRestockError(msg);
        pushToast({ status: 'error', title: 'Restock Gagal', message: msg });
        return;
      }
      parsedUnitCost = val;
    }

    setIsRestockSaving(true);
    const toastId = pushToast({
      status: 'processing',
      title: 'Menambahkan Stok Masuk...',
      message: `Mencatat +${amount.toLocaleString('id-ID')} ${restockTarget.unit} untuk ${restockTarget.name}.`,
    });

    try {
      await restockIngredient(restockTarget.id, amount, parsedUnitCost);
      updateToast(toastId, {
        status: 'success',
        title: 'Stok Masuk Berhasil',
        message: `Stok ${restockTarget.name} bertambah +${amount.toLocaleString('id-ID')} ${restockTarget.unit}.`,
      });
      setRestockTarget(null);
      setRestockAmount('');
      setRestockUnitCost('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menambah stok bahan.';
      setRestockError(msg);
      updateToast(toastId, {
        status: 'error',
        title: 'Restock Gagal',
        message: msg,
      });
    } finally {
      setIsRestockSaving(false);
    }
  };

  const openCreateModal = () => {
    setEditingId(null);
    setFormError(null);
    setIngredientForm({
      name: '',
      category: 'coffee',
      stock: '0',
      unit: 'gr',
      minStock: '0',
      costPerUnit: '0',
    });
    setIsFormModalOpen(true);
  };

  const openEditModal = (ing: Ingredient) => {
    setEditingId(ing.id);
    setFormError(null);
    setIngredientForm({
      name: ing.name,
      category: ing.category,
      stock: ing.stock.toString(),
      unit: ing.unit,
      minStock: ing.minStock.toString(),
      costPerUnit: ing.costPerUnit.toString(),
    });
    setIsFormModalOpen(true);
  };

  const handleSaveIngredientForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isFormSaving) return;
    setFormError(null);

    if (!ingredientForm.name.trim()) {
      const msg = 'Nama bahan baku tidak boleh kosong.';
      setFormError(msg);
      pushToast({ status: 'error', title: 'Validasi Gagal', message: msg });
      return;
    }

    const stockNum = Number(ingredientForm.stock);
    const minStockNum = Number(ingredientForm.minStock);
    const costNum = Number(ingredientForm.costPerUnit);

    if (
      isNaN(stockNum) ||
      isNaN(minStockNum) ||
      isNaN(costNum) ||
      stockNum < 0 ||
      minStockNum < 0 ||
      costNum < 0
    ) {
      const msg = 'Stok, batas minimum, dan biaya per satuan tidak boleh negatif atau huruf.';
      setFormError(msg);
      pushToast({ status: 'error', title: 'Validasi Gagal', message: msg });
      return;
    }

    setIsFormSaving(true);
    const toastId = pushToast({
      status: 'processing',
      title: editingId ? 'Memperbarui Bahan Baku...' : 'Menambahkan Bahan Baku...',
    });

    try {
      if (editingId) {
        await updateIngredient(editingId, {
          name: ingredientForm.name.trim(),
          category: ingredientForm.category,
          unit: ingredientForm.unit,
          minStock: minStockNum,
          costPerUnit: costNum,
        });
        updateToast(toastId, {
          status: 'success',
          title: 'Bahan Baku Diperbarui',
          message: `"${ingredientForm.name.trim()}" berhasil disimpan.`,
        });
      } else {
        await addIngredient({
          name: ingredientForm.name.trim(),
          category: ingredientForm.category,
          stock: stockNum,
          unit: ingredientForm.unit,
          minStock: minStockNum,
          costPerUnit: costNum,
          lastRestockDate: new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Jakarta',
          }).format(new Date()),
        });
        updateToast(toastId, {
          status: 'success',
          title: 'Bahan Baku Ditambahkan',
          message: `"${ingredientForm.name.trim()}" siap digunakan di resep menu.`,
        });
      }
      setIsFormModalOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan data bahan baku.';
      setFormError(msg);
      updateToast(toastId, {
        status: 'error',
        title: 'Gagal Menyimpan Bahan',
        message: msg,
      });
    } finally {
      setIsFormSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    const toastId = pushToast({
      status: 'processing',
      title: 'Menghapus Bahan Baku...',
      message: `Memeriksa keterkaitan resep dan riwayat untuk "${target.name}".`,
    });
    try {
      await deleteIngredient(target.id);
      updateToast(toastId, {
        status: 'success',
        title: 'Bahan Dihapus',
        message: `"${target.name}" berhasil dihapus dari inventori.`,
      });
    } catch (err) {
      updateToast(toastId, {
        status: 'error',
        title: 'Penghapusan Ditolak',
        message: err instanceof Error ? err.message : 'Bahan baku gagal dihapus.',
      });
    }
  };

  const isPhysicalValid = /^-?\d+(\.\d+)?$/.test(physicalCount.trim());
  const opnamePhysicalNum = isPhysicalValid ? Number(physicalCount.trim()) : NaN;
  const opnameDifference =
    opnameTarget && !isNaN(opnamePhysicalNum)
      ? Number((opnamePhysicalNum - opnameTarget.stock).toFixed(2))
      : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-line pb-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-widest text-accent font-semibold">
            Inventori Outlet
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-ink tracking-tight mt-0.5">
            Stok Bahan &amp; Stock Opname
          </h2>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="flex items-center justify-center gap-1.5 rounded-md bg-brand px-4 min-h-[42px] text-xs font-semibold text-brand-text hover:bg-brand-hover transition w-full sm:w-auto"
        >
          <Plus className="h-4 w-4 text-highlight" />
          <span>Tambah Bahan Baku</span>
        </button>
      </div>

      {/* Status Strip (clickable filters) */}
      <div
        role="group"
        aria-label="Ringkasan status stok"
        className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-line border border-line rounded-lg bg-surface overflow-hidden"
      >
        {[
          { id: 'all' as const, label: 'Total SKU', count: ingredients.length, tone: 'text-ink' },
          { id: 'critical' as const, label: 'Kritis (<=50%)', count: criticalCount, tone: 'text-status-danger-text' },
          { id: 'low' as const, label: 'Menipis', count: lowOnlyCount, tone: 'text-status-warning-text' },
          { id: 'safe' as const, label: 'Stok Aman', count: safeCount, tone: 'text-olive' },
        ].map((item) => {
          const active = statusFilter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveSubTab('inventory');
                setStatusFilter(item.id);
              }}
              aria-pressed={active}
              className={`px-4 py-3 text-left transition-colors ${
                active ? 'bg-surface-muted/80' : 'hover:bg-surface-muted/40'
              }`}
            >
              <span className="block text-[11px] font-medium text-ink-muted">{item.label}</span>
              <span className={`mt-0.5 block font-mono text-2xl font-bold tabular-nums ${item.tone}`}>
                {item.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-3 border-b border-line overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveSubTab('inventory')}
          className={`flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition shrink-0 ${
            activeSubTab === 'inventory'
              ? 'border-brand text-ink'
              : 'border-transparent text-ink-muted hover:text-ink'
          }`}
        >
          <Boxes className="h-4 w-4" />
          <span>Daftar Stok Bahan ({ingredients.length})</span>
          {lowStockAlerts.length > 0 && (
            <span className="rounded-full bg-status-danger-bg px-2 py-0.5 text-[10px] font-semibold text-status-danger-text border border-status-danger-border">
              {lowStockAlerts.length} Menipis
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('history')}
          className={`flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition shrink-0 ${
            activeSubTab === 'history'
              ? 'border-brand text-ink'
              : 'border-transparent text-ink-muted hover:text-ink'
          }`}
        >
          <History className="h-4 w-4" />
          <span>Riwayat Pengecekan Fisik ({opnameRecords.length})</span>
        </button>
      </div>

      {/* SUBTAB 1: INVENTORY */}
      {activeSubTab === 'inventory' && (
        <div className="space-y-4">
          {/* Search & Filter */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-3 top-3 h-4 w-4 text-ink-muted" />
              <input
                type="text"
                aria-label="Cari nama bahan baku"
                placeholder="Cari nama bahan baku..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface py-2.5 pl-9 pr-3 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
              {['all', 'coffee', 'dairy', 'sweetener', 'flavor', 'packaging', 'other'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`rounded-lg px-3 py-1.5 min-h-[36px] text-xs font-medium capitalize transition shrink-0 ${
                    selectedCategory === cat
                      ? 'bg-brand text-brand-text'
                      : 'bg-surface border border-line text-ink-secondary hover:bg-surface-hover'
                  }`}
                >
                  {cat === 'all' ? 'Semua Bahan' : cat}
                </button>
              ))}
            </div>
          </div>

          {filteredIngredients.length === 0 ? (
            <div className="card-soft rounded-2xl py-12 px-4 text-center space-y-1.5">
              <Boxes className="h-8 w-8 mx-auto text-ink-muted" />
              <p className="text-xs font-semibold text-ink">Bahan baku tidak ditemukan</p>
              <p className="text-[11px] text-ink-muted">
                Ubah kata kunci pencarian atau tambah bahan baku baru.
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block rounded-lg border border-line bg-surface overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-surface-muted/70 border-b border-line text-ink-muted font-semibold uppercase tracking-wider">
                        <th className="py-3 px-4">Bahan Baku</th>
                        <th className="py-3 px-4">Kategori</th>
                        <th className="py-3 px-4 w-52">Level Stok</th>
                        <th className="py-3 px-4 text-right">Batas Min</th>
                        <th className="py-3 px-4 text-right">Harga / Unit</th>
                        <th className="py-3 px-4 text-center">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {filteredIngredients.map((ing) => {
                        const avail = ing.availableStock ?? ing.stock;
                        const isLow = avail <= ing.minStock;
                        const isCritical = ing.minStock > 0 && avail <= ing.minStock * 0.5;
                        const ratioPct =
                          ing.minStock > 0
                            ? Math.min(100, Math.round((avail / (ing.minStock * 2)) * 100))
                            : 100;

                        return (
                          <tr key={ing.id} className="hover:bg-surface-muted/40 transition-colors">
                            <td className="py-3 px-4">
                              <p className="font-semibold text-ink text-sm">{ing.name}</p>
                              <p className="text-[11px] text-ink-muted">
                                Restock: {ing.lastRestockDate}
                              </p>
                            </td>
                            <td className="py-3 px-4 capitalize">
                              <span className="rounded-sm bg-surface-muted border border-line px-2 py-0.5 text-[10px] font-medium text-ink-secondary">
                                {ing.category}
                              </span>
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
                                <span
                                  className={`text-sm font-bold ${
                                    isCritical
                                      ? 'text-status-danger-text'
                                      : isLow
                                      ? 'text-status-warning-text'
                                      : 'text-ink'
                                  }`}
                                >
                                  {ing.stock.toLocaleString('id-ID')} {ing.unit}
                                </span>
                                <span
                                  className={`text-[10px] font-semibold uppercase ${
                                    isCritical
                                      ? 'text-status-danger-text'
                                      : isLow
                                      ? 'text-status-warning-text'
                                      : 'text-olive'
                                  }`}
                                >
                                  {isCritical ? 'Kritis' : isLow ? 'Menipis' : 'Aman'}
                                </span>
                              </div>
                              <div className="mt-1.5 h-1.5 w-full rounded-full bg-surface-muted overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    isCritical
                                      ? 'bg-status-danger-text'
                                      : isLow
                                      ? 'bg-status-warning-text'
                                      : 'bg-olive'
                                  }`}
                                  style={{ width: `${ratioPct}%` }}
                                />
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right text-ink-muted font-mono tabular-nums">
                              {ing.minStock.toLocaleString('id-ID')} {ing.unit}
                            </td>
                            <td className="py-3 px-4 text-right font-medium text-ink-secondary font-mono tabular-nums">
                              Rp {ing.costPerUnit.toLocaleString('id-ID')}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleOpenOpname(ing)}
                                  className="rounded-md bg-accent-soft border border-accent-border px-2.5 py-1.5 text-[11px] font-semibold text-accent hover:opacity-90 transition flex items-center gap-1"
                                  title="Stock Opname Fisik"
                                >
                                  <ClipboardCheck className="h-3.5 w-3.5" />
                                  <span>Opname</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRestockTarget(ing);
                                    setRestockAmount('');
                                    setRestockUnitCost('');
                                    setRestockError(null);
                                  }}
                                  className="rounded-md bg-surface border border-line-strong px-2.5 py-1.5 text-[11px] font-medium text-ink-secondary hover:bg-surface-hover transition flex items-center gap-1"
                                  title="Terima Kiriman Stok dari Roastery Palembang"
                                >
                                  <PackagePlus className="h-3.5 w-3.5 text-ink-muted" />
                                  <span>+ Stok</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(ing)}
                                  aria-label={`Edit ${ing.name}`}
                                  title="Edit Bahan Baku"
                                  className="rounded-md border border-line p-1.5 text-ink-muted hover:text-ink hover:bg-surface-hover transition"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(ing)}
                                  aria-label={`Hapus ${ing.name}`}
                                  title="Hapus Bahan Baku"
                                  className="rounded-md border border-line p-1.5 text-ink-muted hover:text-status-danger-text hover:bg-status-danger-bg hover:border-status-danger-border transition"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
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

              {/* Mobile Card View */}
              <div className="md:hidden space-y-3">
                {filteredIngredients.map((ing) => {
                  const avail = ing.availableStock ?? ing.stock;
                  const isLow = avail <= ing.minStock;
                  return (
                    <div key={ing.id} className="card-soft rounded-2xl p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="rounded bg-surface-muted border border-line px-2 py-0.5 text-[10px] font-medium text-ink-secondary capitalize">
                            {ing.category}
                          </span>
                          <h3 className="font-bold text-sm text-ink mt-1">{ing.name}</h3>
                        </div>
                        {isLow ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-status-danger-bg px-2 py-0.5 text-[10px] font-semibold text-status-danger-text border border-status-danger-border shrink-0">
                            <AlertTriangle className="h-3 w-3" />
                            Menipis
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-status-success-bg px-2 py-0.5 text-[10px] font-medium text-status-success-text border border-status-success-border shrink-0">
                            <CheckCircle2 className="h-3 w-3" />
                            Aman
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-2 rounded-xl bg-surface-muted p-2.5 text-xs border border-line">
                        <div>
                          <span className="text-[10px] text-ink-muted block">Stok Sistem</span>
                          <strong className={`font-mono ${isLow ? 'text-status-danger-text' : 'text-ink'}`}>
                            {ing.stock.toLocaleString('id-ID')} {ing.unit}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-ink-muted block">Batas Min</span>
                          <span className="font-mono text-ink-secondary">
                            {ing.minStock.toLocaleString('id-ID')} {ing.unit}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-ink-muted block">Harga/{ing.unit}</span>
                          <span className="font-mono text-ink-secondary">
                            Rp {ing.costPerUnit.toLocaleString('id-ID')}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleOpenOpname(ing)}
                          className="flex-1 min-h-[44px] rounded-xl bg-accent-soft border border-accent-border text-xs font-semibold text-accent flex items-center justify-center gap-1"
                        >
                          <ClipboardCheck className="h-3.5 w-3.5" />
                          Opname
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRestockTarget(ing);
                            setRestockAmount('');
                            setRestockUnitCost('');
                            setRestockError(null);
                          }}
                          className="flex-1 min-h-[44px] rounded-xl bg-brand text-xs font-semibold text-brand-text flex items-center justify-center gap-1"
                        >
                          <PackagePlus className="h-3.5 w-3.5" />
                          + Stok
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(ing)}
                          aria-label={`Edit ${ing.name}`}
                          className="min-h-[44px] min-w-[44px] rounded-xl border border-line flex items-center justify-center text-ink-secondary"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(ing)}
                          aria-label={`Hapus ${ing.name}`}
                          className="min-h-[44px] min-w-[44px] rounded-xl border border-status-danger-border bg-status-danger-bg flex items-center justify-center text-status-danger-text"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* SUBTAB 2: STOCK OPNAME HISTORY */}
      {activeSubTab === 'history' && (
        <div className="rounded-2xl border border-line bg-surface shadow-xs overflow-hidden">
          <div className="p-4 border-b border-line bg-surface-muted flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-sm text-ink">
                Riwayat Pengecekan Fisik (Stock Opname)
              </h3>
              <p className="text-xs text-ink-muted">
                Mencatat perbandingan stok sistem vs hitungan fisik untuk mengevaluasi susut kalibrasi.
              </p>
            </div>
          </div>

          {opnameRecords.length === 0 ? (
            <div className="p-10 text-center text-xs text-ink-muted">
              Belum ada riwayat pengecekan fisik (Stock Opname).
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-line text-ink-muted font-semibold uppercase tracking-wider">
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
                  <tbody className="divide-y divide-line">
                    {opnameRecords.map((rec) => (
                      <tr key={rec.id} className="hover:bg-surface-hover/60 transition">
                        <td className="py-3 px-4 font-mono font-medium text-ink">{rec.id}</td>
                        <td className="py-3 px-4 text-ink-muted">{rec.date}</td>
                        <td className="py-3 px-4 font-semibold text-ink">{rec.ingredientName}</td>
                        <td className="py-3 px-4 text-ink-secondary font-mono">
                          {rec.systemStock.toLocaleString('id-ID')} {rec.unit}
                        </td>
                        <td className="py-3 px-4 font-bold text-ink font-mono">
                          {rec.physicalStock.toLocaleString('id-ID')} {rec.unit}
                        </td>
                        <td className="py-3 px-4">
                          {rec.difference === 0 ? (
                            <span className="rounded-full bg-status-success-bg px-2 py-0.5 text-[10px] font-medium text-status-success-text border border-status-success-border">
                              Sesuai (0)
                            </span>
                          ) : rec.difference < 0 ? (
                            <span className="rounded-full bg-status-danger-bg px-2 py-0.5 text-[10px] font-medium text-status-danger-text border border-status-danger-border">
                              {rec.difference} {rec.unit} (Susut)
                            </span>
                          ) : (
                            <span className="rounded-full bg-status-warning-bg px-2 py-0.5 text-[10px] font-medium text-status-warning-text border border-status-warning-border">
                              +{rec.difference} {rec.unit} (Lebih)
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-ink-secondary max-w-xs truncate">{rec.notes}</td>
                        <td className="py-3 px-4 text-ink-muted">{rec.performedBy}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden divide-y divide-line">
                {opnameRecords.map((rec) => (
                  <div key={rec.id} className="p-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-ink-secondary">{rec.id}</span>
                      <span className="text-[11px] text-ink-muted">{rec.date}</span>
                    </div>
                    <p className="font-bold text-ink">{rec.ingredientName}</p>
                    <div className="flex items-center justify-between text-[11px] bg-surface-muted p-2 rounded-lg border border-line">
                      <span>Sistem: {rec.systemStock} {rec.unit}</span>
                      <span>Fisik: <strong>{rec.physicalStock} {rec.unit}</strong></span>
                      <span className={rec.difference < 0 ? 'text-status-danger-text font-bold' : 'text-status-success-text font-bold'}>
                        {rec.difference > 0 ? `+${rec.difference}` : rec.difference} {rec.unit}
                      </span>
                    </div>
                    <p className="text-[11px] text-ink-muted">Catatan: {rec.notes}</p>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* MODAL 1: STOCK OPNAME SEDERHANA */}
      {opnameTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="opname-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-xl border border-line space-y-4">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div className="flex items-center gap-2">
                <div className="rounded-lg bg-accent-soft p-1.5 text-accent">
                  <ClipboardCheck className="h-4 w-4" />
                </div>
                <div>
                  <h3 id="opname-modal-title" className="font-bold text-sm text-ink">
                    Stock Opname Sederhana
                  </h3>
                  <p className="text-[11px] text-ink-muted">Pencatatan cepat tanpa rumus</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpnameTarget(null)}
                aria-label="Tutup dialog opname"
                className="text-ink-muted hover:text-ink p-1.5 rounded-lg text-lg leading-none font-bold"
              >
                &times;
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveOpname(e)} className="space-y-4">
              {opnameError && (
                <div
                  role="alert"
                  className="rounded-xl bg-status-danger-bg border border-status-danger-border p-2.5 text-xs text-status-danger-text flex items-start gap-2"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{opnameError}</span>
                </div>
              )}

              <div className="rounded-xl bg-surface-muted p-3 border border-line space-y-1">
                <p className="text-[10px] text-ink-muted uppercase font-semibold">Bahan Baku Dipilih:</p>
                <p className="font-semibold text-sm text-ink">{opnameTarget.name}</p>
                <p className="text-xs text-ink-secondary">
                  Stok Menurut Catatan Sistem:{' '}
                  <strong className="text-ink font-mono">
                    {opnameTarget.stock.toLocaleString('id-ID')} {opnameTarget.unit}
                  </strong>
                </p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="opname-physical" className="text-xs font-semibold text-ink">
                  Masukkan Hasil Hitungan Fisik Riil ({opnameTarget.unit}):
                </label>
                <input
                  id="opname-physical"
                  type="text"
                  inputMode="decimal"
                  value={physicalCount}
                  onChange={(e) => {
                    setPhysicalCount(e.target.value);
                    setOpnameError(null);
                  }}
                  className="w-full rounded-xl border border-line-strong bg-surface p-2.5 text-sm font-mono font-bold text-ink focus:border-accent focus:outline-none"
                  placeholder={`Masukkan angka riil (${opnameTarget.unit})`}
                />
              </div>

              <div
                className={`rounded-xl p-3 border text-xs flex items-center justify-between ${
                  !isPhysicalValid || opnamePhysicalNum < 0
                    ? 'bg-status-danger-bg border-status-danger-border text-status-danger-text'
                    : opnameDifference === 0
                    ? 'bg-status-success-bg border-status-success-border text-status-success-text'
                    : 'bg-status-warning-bg border-status-warning-border text-status-warning-text'
                }`}
              >
                <span className="font-medium">Otomatis Hitung Selisih:</span>
                {!isPhysicalValid || opnamePhysicalNum < 0 ? (
                  <strong className="text-xs font-semibold">Angka tidak valid</strong>
                ) : (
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
                )}
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-medium text-ink-secondary block">
                  Pilih Alasan Cepat:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {quickReasons.map((reason) => (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setOpnameNotes(reason)}
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] transition ${
                        opnameNotes === reason
                          ? 'bg-brand text-brand-text font-medium'
                          : 'bg-surface-muted text-ink-secondary hover:bg-line'
                      }`}
                    >
                      {reason}
                    </button>
                  ))}
                </div>
              </div>

              <input
                type="text"
                aria-label="Catatan opname"
                value={opnameNotes}
                onChange={(e) => setOpnameNotes(e.target.value)}
                placeholder="Atau ketik catatan manual..."
                className="w-full rounded-xl border border-line bg-surface p-2.5 text-xs text-ink focus:border-accent focus:outline-none"
              />

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOpnameTarget(null)}
                  className="w-1/2 min-h-[44px] rounded-xl border border-line py-2.5 text-xs font-medium text-ink-secondary hover:bg-surface-hover transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isOpnameSaving}
                  className="w-1/2 min-h-[44px] rounded-xl bg-brand py-2.5 text-xs font-semibold text-brand-text hover:bg-brand-hover transition shadow-2xs flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  {isOpnameSaving ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <span>Simpan Penyesuaian</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: RESTOCK */}
      {restockTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="restock-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-surface p-6 shadow-xl border border-line space-y-4">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div className="flex items-center gap-2">
                <div className="rounded-lg bg-status-success-bg p-1.5 text-status-success-text">
                  <PackagePlus className="h-4 w-4" />
                </div>
                <h3 id="restock-modal-title" className="font-bold text-sm text-ink">
                  Terima Kiriman Stok Masuk
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                aria-label="Tutup dialog restock"
                className="text-ink-muted hover:text-ink p-1.5 rounded-lg text-base font-bold"
              >
                &times;
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveRestock(e)} className="space-y-4">
              {restockError && (
                <div
                  role="alert"
                  className="rounded-xl bg-status-danger-bg border border-status-danger-border p-2.5 text-xs text-status-danger-text flex items-start gap-2"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{restockError}</span>
                </div>
              )}

              <div className="text-xs text-ink-secondary bg-surface-muted p-3 rounded-xl border border-line">
                Bahan: <strong className="text-ink">{restockTarget.name}</strong>
                <br />
                Stok saat ini: {restockTarget.stock.toLocaleString('id-ID')} {restockTarget.unit}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="restock-amount" className="text-xs font-semibold text-ink">
                  Jumlah Pasokan Masuk ({restockTarget.unit}):
                </label>
                <input
                  id="restock-amount"
                  type="text"
                  inputMode="decimal"
                  value={restockAmount}
                  onChange={(e) => {
                    setRestockAmount(e.target.value);
                    setRestockError(null);
                  }}
                  placeholder={`Contoh: 2000 ${restockTarget.unit}`}
                  className="w-full rounded-xl border border-line-strong bg-surface p-2.5 text-sm font-mono font-bold text-ink focus:border-accent focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="restock-unit-cost" className="text-xs font-semibold text-ink">
                  Harga Beli Baru per {restockTarget.unit} (Opsional):
                </label>
                <input
                  id="restock-unit-cost"
                  type="text"
                  inputMode="decimal"
                  value={restockUnitCost}
                  onChange={(e) => {
                    setRestockUnitCost(e.target.value);
                    setRestockError(null);
                  }}
                  placeholder={`Saat ini Rp ${restockTarget.costPerUnit.toLocaleString('id-ID')}`}
                  className="w-full rounded-xl border border-line-strong bg-surface p-2.5 text-sm font-mono font-bold text-ink focus:border-accent focus:outline-none"
                />
                <p className="text-[11px] text-ink-muted">
                  Jika diisi, harga modal diperbarui otomatis dengan rata-rata tertimbang (WMA). Kosongkan untuk memakai harga saat ini.
                </p>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRestockTarget(null)}
                  className="w-1/2 min-h-[44px] rounded-xl border border-line py-2.5 text-xs font-medium text-ink-secondary hover:bg-surface-hover"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isRestockSaving}
                  className="w-1/2 min-h-[44px] rounded-xl bg-brand py-2.5 text-xs font-semibold text-brand-text hover:bg-brand-hover shadow-2xs flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  {isRestockSaving ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Diproses...</span>
                    </>
                  ) : (
                    <span>Tambahkan Stok</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: TAMBAH / EDIT BAHAN BAKU */}
      {isFormModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ingredient-form-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-xl border border-line space-y-4">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h3 id="ingredient-form-title" className="font-bold text-sm text-ink">
                {editingId ? 'Edit Data Bahan Baku' : 'Tambah Bahan Baku Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setIsFormModalOpen(false)}
                aria-label="Tutup dialog bahan baku"
                className="text-ink-muted hover:text-ink p-1.5 rounded-lg text-base font-bold"
              >
                &times;
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveIngredientForm(e)} className="space-y-3 text-xs">
              {formError && (
                <div
                  role="alert"
                  className="rounded-xl bg-status-danger-bg border border-status-danger-border p-2.5 text-xs text-status-danger-text flex items-start gap-2"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label htmlFor="ing-name" className="font-medium text-ink-secondary">
                  Nama Bahan Baku:
                </label>
                <input
                  id="ing-name"
                  type="text"
                  value={ingredientForm.name}
                  onChange={(e) => {
                    setIngredientForm({ ...ingredientForm, name: e.target.value });
                    setFormError(null);
                  }}
                  placeholder="Misal: Sirup Hazelnut 1 Liter"
                  className="w-full mt-1 rounded-xl border border-line-strong bg-surface p-2.5 text-ink focus:border-accent focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ing-category" className="font-medium text-ink-secondary">
                    Kategori:
                  </label>
                  <select
                    id="ing-category"
                    value={ingredientForm.category}
                    onChange={(e) =>
                      setIngredientForm({
                        ...ingredientForm,
                        category: e.target.value as IngredientCategory,
                      })
                    }
                    className="w-full mt-1 rounded-xl border border-line-strong bg-surface p-2.5 text-ink focus:border-accent focus:outline-none capitalize"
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
                  <label htmlFor="ing-unit" className="font-medium text-ink-secondary">
                    Satuan Ukur:
                  </label>
                  <select
                    id="ing-unit"
                    value={ingredientForm.unit}
                    onChange={(e) =>
                      setIngredientForm({
                        ...ingredientForm,
                        unit: e.target.value as 'gr' | 'ml' | 'pcs',
                      })
                    }
                    className="w-full mt-1 rounded-xl border border-line-strong bg-surface p-2.5 text-ink focus:border-accent focus:outline-none"
                  >
                    <option value="gr">Gram (gr)</option>
                    <option value="ml">Mililiter (ml)</option>
                    <option value="pcs">Pieces (pcs)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label htmlFor="ing-stock" className="font-medium text-ink-secondary">
                    {editingId ? 'Stok (Opname):' : 'Stok Awal:'}
                  </label>
                  <input
                    id="ing-stock"
                    type="text"
                    inputMode="decimal"
                    disabled={Boolean(editingId)}
                    value={ingredientForm.stock}
                    onChange={(e) =>
                      setIngredientForm({ ...ingredientForm, stock: e.target.value })
                    }
                    className="w-full mt-1 rounded-xl border border-line-strong bg-surface p-2.5 text-ink focus:border-accent focus:outline-none font-mono disabled:bg-surface-muted disabled:text-ink-muted"
                  />
                </div>

                <div>
                  <label htmlFor="ing-min" className="font-medium text-ink-secondary">
                    Batas Min:
                  </label>
                  <input
                    id="ing-min"
                    type="text"
                    inputMode="decimal"
                    value={ingredientForm.minStock}
                    onChange={(e) =>
                      setIngredientForm({ ...ingredientForm, minStock: e.target.value })
                    }
                    className="w-full mt-1 rounded-xl border border-line-strong bg-surface p-2.5 text-ink focus:border-accent focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label htmlFor="ing-cost" className="font-medium text-ink-secondary">
                    Biaya / Satuan:
                  </label>
                  <input
                    id="ing-cost"
                    type="text"
                    inputMode="decimal"
                    value={ingredientForm.costPerUnit}
                    onChange={(e) =>
                      setIngredientForm({ ...ingredientForm, costPerUnit: e.target.value })
                    }
                    placeholder="Rp"
                    className="w-full mt-1 rounded-xl border border-line-strong bg-surface p-2.5 text-ink focus:border-accent focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setIsFormModalOpen(false)}
                  className="w-1/2 min-h-[44px] rounded-xl border border-line py-2.5 text-xs font-medium text-ink-secondary hover:bg-surface-hover"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isFormSaving}
                  className="w-1/2 min-h-[44px] rounded-xl bg-brand py-2.5 text-xs font-semibold text-brand-text hover:bg-brand-hover shadow-2xs flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  {isFormSaving ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <span>{editingId ? 'Simpan Perubahan' : 'Simpan Bahan'}</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: KONFIRMASI HAPUS BAHAN BAKU */}
      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Bahan Baku?"
        description={
          deleteTarget
            ? `Anda yakin ingin menghapus "${deleteTarget.name}" dari daftar stok? Bahan yang masih dipakai di resep atau riwayat mutasi tidak dapat dihapus permanen.`
            : ''
        }
        confirmLabel="Ya, Hapus Bahan"
        variant="danger"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
