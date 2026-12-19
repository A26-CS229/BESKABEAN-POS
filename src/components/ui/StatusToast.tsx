'use client';

import React from 'react';
import { useApp } from '@/context/AppContext';
import { CheckCircle2, AlertCircle, Loader2, Info, X } from 'lucide-react';

export default function StatusToast() {
  const { toasts, dismissToast } = useApp();

  return (
    <div
      aria-live="polite"
      className="fixed top-20 right-4 left-4 sm:left-auto sm:w-96 max-w-[calc(100vw-2rem)] z-[60] flex flex-col gap-2 pointer-events-none"
    >
      {toasts.map((toast) => {
        const styles = {
          processing: {
            wrapper: 'bg-status-warning-bg border-status-warning-border text-status-warning-text',
            badge: 'bg-accent-soft text-accent',
            label: 'Diproses',
            icon: <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />,
          },
          success: {
            wrapper: 'bg-status-success-bg border-status-success-border text-status-success-text',
            badge: 'bg-surface/90 text-status-success-text',
            label: 'Berhasil',
            icon: <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />,
          },
          error: {
            wrapper: 'bg-status-danger-bg border-status-danger-border text-status-danger-text',
            badge: 'bg-surface/90 text-status-danger-text',
            label: 'Gagal',
            icon: <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />,
          },
          info: {
            wrapper: 'bg-surface border-line text-ink',
            badge: 'bg-surface-muted text-ink-secondary',
            label: 'Info',
            icon: <Info className="h-4 w-4 text-accent shrink-0" aria-hidden="true" />,
          },
        }[toast.status];

        return (
          <div
            key={toast.id}
            role={toast.status === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto rounded-2xl border p-3.5 shadow-lg flex items-start gap-3 ${styles.wrapper}`}
          >
            <div className="mt-0.5">{styles.icon}</div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${styles.badge}`}>
                  {styles.label}
                </span>
                <p className="font-semibold text-xs truncate">{toast.title}</p>
              </div>
              {toast.message && (
                <p className="text-[11px] mt-1 leading-relaxed break-words">
                  {toast.message}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Tutup notifikasi"
              className="min-h-[44px] min-w-[44px] lg:min-h-[28px] lg:min-w-[28px] -mr-2 -mt-2 lg:mr-0 lg:mt-0 flex items-center justify-center opacity-75 hover:opacity-100 rounded-lg shrink-0 transition-opacity"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
