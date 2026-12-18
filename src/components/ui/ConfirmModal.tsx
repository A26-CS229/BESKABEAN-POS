'use client';

import React, { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary';
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ConfirmModal({
  isOpen,
  title,
  description,
  confirmLabel = 'Ya, Lanjutkan',
  cancelLabel = 'Batal',
  variant = 'danger',
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
    >
      <div className="w-full max-w-sm rounded-2xl bg-surface p-5 shadow-xl border border-line space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 border ${
                variant === 'danger'
                  ? 'bg-status-danger-bg text-status-danger-text border-status-danger-border'
                  : 'bg-accent-soft text-accent border-accent-border'
              }`}
            >
              <AlertTriangle className="h-4 w-4" />
            </div>
            <h3 id="confirm-modal-title" className="font-bold text-sm text-ink">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="text-ink-muted hover:text-ink p-1.5 rounded-lg"
            aria-label="Tutup dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs text-ink-secondary leading-relaxed">{description}</p>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="w-1/2 rounded-xl border border-line py-2.5 min-h-[44px] text-xs font-medium text-ink-secondary hover:bg-surface-hover transition"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`w-1/2 rounded-xl py-2.5 min-h-[44px] text-xs font-semibold transition shadow-xs ${
              variant === 'danger'
                ? 'bg-status-danger-text text-brand-text hover:opacity-90'
                : 'bg-brand text-brand-text hover:bg-brand-hover'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
