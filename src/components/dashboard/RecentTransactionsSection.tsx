'use client';

import React, { useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  ReceiptText,
  Search,
  ShoppingCart,
  X,
} from 'lucide-react';
import type { Order } from '@/types';
import { InfoTooltip } from './ChartPrimitives';
import {
  formatPercent,
  formatRupiah,
  PAYMENT_METHOD_LABELS,
  type RecentOrdersSummary,
} from './dashboardMetrics';

interface RecentTransactionsSectionProps {
  orders: Order[];
  summary: RecentOrdersSummary;
  paymentFilter: 'all' | Order['paymentMethod'];
  onChangePaymentFilter: (method: 'all' | Order['paymentMethod']) => void;
  onNavigate: (tab: string) => void;
}

export default function RecentTransactionsSection({
  orders,
  summary,
  paymentFilter,
  onChangePaymentFilter,
  onNavigate,
}: RecentTransactionsSectionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState<5 | 15 | 50>(5);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  const methodBadges: Record<Order['paymentMethod'], string> = {
    qris: 'bg-stone-900 text-white border-stone-900',
    cash: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    transfer: 'bg-amber-50 text-amber-800 border-amber-200',
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredOrders = orders.filter((order) => {
    const matchPayment =
      paymentFilter === 'all' || order.paymentMethod === paymentFilter;
    if (!matchPayment) return false;
    if (!normalizedQuery) return true;

    return (
      order.id.toLowerCase().includes(normalizedQuery) ||
      order.cashierName.toLowerCase().includes(normalizedQuery) ||
      order.items.some((i) => i.menuItemName.toLowerCase().includes(normalizedQuery))
    );
  });

  const visibleOrders = filteredOrders.slice(0, visibleLimit);
  const hasActiveFilters = paymentFilter !== 'all' || searchQuery.trim().length > 0;

  const toggleExpand = (orderId: string) => {
    setExpandedOrderId((prev) => (prev === orderId ? null : orderId));
  };

  return (
    <section
      aria-label="Daftar Transaksi Terbaru"
      className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-7 space-y-5"
    >
        <div className="flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-lg sm:text-xl font-bold text-stone-900 tracking-tight">
                  Daftar Transaksi Terbaru
                </h2>
                <span className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-semibold text-amber-800 tabular-nums">
                  {summary.sampleCount} Transaksi Terakhir
                </span>
              </div>
              <p className="text-sm sm:text-base text-stone-600 mt-1">
                Klik nomor transaksi untuk melihat rincian menu, modal per cup, dan untung kotornya.
              </p>
            </div>
            <InfoTooltip
              label="Penjelasan daftar transaksi terbaru"
              content="Menampilkan maksimal 50 transaksi terbaru dari data awal sistem. Status akhir pesanan (COMPLETED, PENDING, PAID_RESERVED, atau CANCELLED) belum dikirim dari data awal, sehingga kolom Modal Bahan hanya menandakan apakah biaya resep sudah tercatat atau masih nol."
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative w-full sm:w-64">
              <label htmlFor="dashboard-tx-search" className="sr-only">
                Cari nomor transaksi, menu, atau kasir
              </label>
              <Search
                className="h-4 w-4 text-stone-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="dashboard-tx-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nomor, menu, atau kasir..."
                className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white pl-10 pr-3.5 py-2 text-base sm:text-sm text-stone-900 placeholder:text-stone-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2">
                <label htmlFor="dashboard-tx-rows" className="text-sm font-medium text-stone-700">
                  Tampilkan
                </label>
                <select
                  id="dashboard-tx-rows"
                  value={visibleLimit}
                  onChange={(e) => setVisibleLimit(Number(e.target.value) as 5 | 15 | 50)}
                  className="min-h-[44px] cursor-pointer rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900"
                >
                  <option value={5}>5 baris</option>
                  <option value={15}>15 baris</option>
                  <option value={50}>Semua ({filteredOrders.length})</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => onNavigate('pos')}
                className="min-h-[44px] cursor-pointer inline-flex items-center gap-2 rounded-xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white hover:bg-stone-800 active:bg-stone-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 transition motion-reduce:transition-none"
              >
                <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                <span>Buka Kasir</span>
              </button>
            </div>
          </div>
        </div>

        {/* Active Cross-Filter Banner */}
        {hasActiveFilters && (
          <div className="flex flex-wrap items-center gap-2.5 text-sm">
            <span className="text-stone-600 font-medium">Saringan aktif:</span>
            {paymentFilter !== 'all' && (
              <button
                type="button"
                onClick={() => onChangePaymentFilter('all')}
                className="min-h-[44px] cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-stone-100 border border-stone-300 px-3.5 py-2 text-sm font-semibold text-stone-900 hover:bg-stone-200 active:bg-stone-300/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 transition motion-reduce:transition-none"
              >
                <span>Cara bayar: {PAYMENT_METHOD_LABELS[paymentFilter]}</span>
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            {searchQuery.trim() && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="min-h-[44px] cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-stone-100 border border-stone-300 px-3.5 py-2 text-sm font-semibold text-stone-900 hover:bg-stone-200 active:bg-stone-300/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 transition motion-reduce:transition-none"
              >
                <span>Kata kunci: &ldquo;{searchQuery.trim()}&rdquo;</span>
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <span className="text-sm text-stone-600 tabular-nums ml-auto">
              {filteredOrders.length} transaksi cocok
            </span>
          </div>
        )}

        {visibleOrders.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-300 py-12 px-4 text-center space-y-3">
            <ReceiptText className="h-8 w-8 text-stone-600 mx-auto" aria-hidden="true" />
            <p className="text-base font-semibold text-stone-800">
              {hasActiveFilters
                ? 'Tidak ada transaksi yang cocok dengan saringan atau pencarian Anda.'
                : 'Belum ada transaksi terbaru yang tercatat.'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  onChangePaymentFilter('all');
                  setSearchQuery('');
                }}
                className="min-h-[44px] cursor-pointer rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-900 hover:bg-stone-50 active:bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 transition motion-reduce:transition-none"
              >
                Hapus Semua Saringan
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto min-w-0">
              <table className="w-full table-auto text-left text-sm">
                <thead>
                  <tr className="border-b-2 border-stone-200 text-stone-600 font-bold text-xs uppercase tracking-wide">
                    <th className="py-3 pl-0 pr-2">No. Transaksi</th>
                    <th className="py-3 px-2">Waktu (WIB)</th>
                    <th className="py-3 px-2">Menu Dipesan</th>
                    <th className="py-3 px-2">Cara Bayar</th>
                    <th className="py-3 px-2 text-right whitespace-nowrap">Total</th>
                    <th className="py-3 px-2 text-right">Untung Kotor</th>
                    <th className="py-3 pl-2 pr-0 text-center">Modal Bahan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {visibleOrders.map((order) => {
                    const isExpanded = expandedOrderId === order.id;
                    const orderMargin = order.totalAmount - order.totalHPP;
                    const orderMarginPct =
                      order.totalAmount > 0 ? (orderMargin / order.totalAmount) * 100 : 0;
                    const isTight = orderMarginPct < 65;

                    return (
                      <React.Fragment key={order.id}>
                        <tr className="hover:bg-stone-50 transition motion-reduce:transition-none">
                          <td className="py-2.5 pl-0 pr-2 font-mono text-xs font-semibold text-stone-900 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => toggleExpand(order.id)}
                              aria-expanded={isExpanded}
                              className="min-h-[44px] cursor-pointer inline-flex items-center gap-1.5 hover:text-amber-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 rounded-lg px-1 -mx-1"
                            >
                              {isExpanded ? (
                                <ChevronUp className="h-4 w-4 text-stone-600 shrink-0" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="h-4 w-4 text-stone-600 shrink-0" aria-hidden="true" />
                              )}
                              <span>{order.id}</span>
                            </button>
                          </td>
                          <td className="py-2.5 px-2 whitespace-nowrap text-xs text-stone-700 tabular-nums">
                            {order.timestamp}
                          </td>
                          <td className="py-2.5 px-2">
                            <span className="font-medium text-stone-900 line-clamp-2 leading-snug">
                              {order.items
                                .map((i) => `${i.quantity}x ${i.menuItemName}`)
                                .join(', ')}
                            </span>
                          </td>
                          <td className="py-2.5 px-2 whitespace-nowrap">
                            <span
                              className={`inline-flex rounded-lg border px-2 py-1 font-semibold text-xs ${methodBadges[order.paymentMethod]}`}
                            >
                              {PAYMENT_METHOD_LABELS[order.paymentMethod]}
                            </span>
                          </td>
                          <td className="py-2.5 px-2 text-right font-bold text-stone-900 tabular-nums whitespace-nowrap">
                            {formatRupiah(order.totalAmount)}
                          </td>
                          <td className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <div className="w-14 h-2 rounded-full bg-stone-200 overflow-hidden hidden 2xl:block">
                                <div
                                  className={`h-full rounded-full ${
                                    isTight ? 'bg-amber-700' : 'bg-emerald-700'
                                  }`}
                                  style={{
                                    width: `${Math.min(100, Math.max(0, orderMarginPct))}%`,
                                  }}
                                />
                              </div>
                              <span
                                className={`font-bold ${
                                  isTight ? 'text-amber-800' : 'text-emerald-700'
                                }`}
                              >
                                {formatPercent(orderMarginPct)}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 pl-2 pr-0 text-center whitespace-nowrap">
                            {order.totalHPP > 0 ? (
                              <span className="inline-flex rounded-lg bg-stone-100 px-2 py-1 text-xs font-semibold text-stone-700 border border-stone-200">
                                Tercatat
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800 border border-amber-200">
                                <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                Rp 0
                              </span>
                            )}
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-stone-50">
                            <td colSpan={7} className="px-5 py-4">
                              <div className="rounded-xl border border-stone-200 bg-white p-4 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-stone-700 pb-2.5 border-b border-stone-200 tabular-nums">
                                  <span>
                                    Kasir:{' '}
                                    <strong className="text-stone-900">{order.cashierName}</strong>
                                  </span>
                                  <span>
                                    Modal bahan{' '}
                                    <strong className="text-amber-800">
                                      {formatRupiah(order.totalHPP)}
                                    </strong>{' '}
                                    &middot; Untung kotor{' '}
                                    <strong className="text-emerald-700">
                                      {formatRupiah(orderMargin)} ({formatPercent(orderMarginPct)})
                                    </strong>
                                  </span>
                                </div>
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                                  {order.items.map((item, idx) => {
                                    const itemGrossProfit =
                                      item.subtotal - item.hppPerUnit * item.quantity;
                                    return (
                                      <div
                                        key={`${order.id}-${item.menuItemId}-${idx}`}
                                        className="flex items-start justify-between gap-3 rounded-lg bg-stone-50 px-3.5 py-2.5 text-sm border border-stone-200/70 tabular-nums"
                                      >
                                        <div className="space-y-0.5">
                                          <p className="font-semibold text-stone-900">
                                            {item.quantity}x {item.menuItemName}
                                          </p>
                                          <p className="text-xs text-stone-600">
                                            Harga {formatRupiah(item.unitPrice)} &middot; Modal/cup{' '}
                                            {formatRupiah(item.hppPerUnit)} &middot; Untung kotor{' '}
                                            <strong className="text-emerald-700">
                                              {formatRupiah(itemGrossProfit)}
                                            </strong>
                                          </p>
                                        </div>
                                        <span className="font-bold text-stone-900 shrink-0">
                                          {formatRupiah(item.subtotal)}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {visibleOrders.map((order) => {
                const isExpanded = expandedOrderId === order.id;
                const orderMargin = order.totalAmount - order.totalHPP;
                const orderMarginPct =
                  order.totalAmount > 0 ? (orderMargin / order.totalAmount) * 100 : 0;
                const isTight = orderMarginPct < 65;

                return (
                  <div
                    key={order.id}
                    className="rounded-xl border border-stone-200 bg-stone-50 p-4 space-y-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => toggleExpand(order.id)}
                      aria-expanded={isExpanded}
                      className="min-h-[44px] w-full cursor-pointer text-left space-y-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 rounded-lg"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-bold text-stone-900 inline-flex items-center gap-1.5">
                          {isExpanded ? (
                            <ChevronUp className="h-4 w-4 text-stone-600" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-4 w-4 text-stone-600" aria-hidden="true" />
                          )}
                          {order.id}
                        </span>
                        <span
                          className={`rounded-lg border px-2.5 py-0.5 text-xs font-semibold ${methodBadges[order.paymentMethod]}`}
                        >
                          {PAYMENT_METHOD_LABELS[order.paymentMethod]}
                        </span>
                      </div>
                      <p className="text-xs text-stone-600 tabular-nums">
                        {order.timestamp} WIB &middot; Kasir {order.cashierName}
                      </p>
                      <p className="text-sm font-medium text-stone-900">
                        {order.items
                          .map((i) => `${i.quantity}x ${i.menuItemName}`)
                          .join(', ')}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-200 text-sm tabular-nums">
                        <strong className="text-stone-900">
                          {formatRupiah(order.totalAmount)}
                        </strong>
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-bold ${
                              isTight ? 'text-amber-800' : 'text-emerald-700'
                            }`}
                          >
                            Untung kotor {formatPercent(orderMarginPct)}
                          </span>
                          {order.totalHPP > 0 ? (
                            <span className="rounded-md bg-stone-200/80 px-2 py-0.5 text-xs font-semibold text-stone-700">
                              Tercatat
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-xs font-semibold text-amber-800">
                              <AlertCircle className="h-3 w-3" aria-hidden="true" />
                              Rp 0
                            </span>
                          )}
                        </div>
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="pt-2.5 border-t border-stone-200 space-y-2.5">
                        <p className="text-xs text-stone-700 tabular-nums">
                          Modal bahan{' '}
                          <strong className="text-amber-800">{formatRupiah(order.totalHPP)}</strong>{' '}
                          &middot; Untung kotor{' '}
                          <strong className="text-emerald-700">{formatRupiah(orderMargin)}</strong>
                        </p>
                        {order.items.map((item, idx) => {
                          const itemGrossProfit =
                            item.subtotal - item.hppPerUnit * item.quantity;
                          return (
                            <div
                              key={`${order.id}-mob-${item.menuItemId}-${idx}`}
                              className="rounded-lg bg-white px-3 py-2.5 text-xs border border-stone-200 tabular-nums space-y-1"
                            >
                              <div className="flex items-baseline justify-between gap-2">
                                <p className="font-semibold text-stone-900 text-sm">
                                  {item.quantity}x {item.menuItemName}
                                </p>
                                <span className="font-bold text-stone-900 shrink-0 text-sm">
                                  {formatRupiah(item.subtotal)}
                                </span>
                              </div>
                              <p className="text-stone-600 leading-relaxed">
                                Harga {formatRupiah(item.unitPrice)} &middot; Modal/cup{' '}
                                {formatRupiah(item.hppPerUnit)} &middot; Untung kotor{' '}
                                <strong className="text-emerald-700">
                                  {formatRupiah(itemGrossProfit)}
                                </strong>
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
    </section>
  );
}
