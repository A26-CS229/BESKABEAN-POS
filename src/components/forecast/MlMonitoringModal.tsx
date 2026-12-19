'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ExternalLink,
  Maximize2,
  Minimize2,
  RefreshCw,
  X,
} from 'lucide-react';

interface MonitoringUrls {
  embedUrl: string;
  externalUrl: string;
}

interface MonitoringApiPayload {
  success?: boolean;
  configured?: boolean;
  embedUrl?: string | null;
  externalUrl?: string | null;
  error?: string | { message?: string };
  message?: string;
}

function extractErrorMessage(payload: MonitoringApiPayload | null, fallback: string): string {
  if (!payload) return fallback;
  if (typeof payload.error === 'string' && payload.error.trim()) {
    return payload.error;
  }
  if (
    payload.error &&
    typeof payload.error === 'object' &&
    typeof payload.error.message === 'string' &&
    payload.error.message.trim()
  ) {
    return payload.error.message;
  }
  if (typeof payload.message === 'string' && payload.message.trim()) {
    return payload.message;
  }
  return fallback;
}

interface MlMonitoringDialogProps {
  initialUrls: MonitoringUrls | null;
  onResolved: (urls: MonitoringUrls) => void;
  onClose: () => void;
}

function MlMonitoringDialog({
  initialUrls,
  onResolved,
  onClose,
}: MlMonitoringDialogProps) {
  const [urls, setUrls] = useState<MonitoringUrls | null>(initialUrls);
  const [isConfigured, setIsConfigured] = useState<boolean>(initialUrls !== null);
  const [isFetchingConfig, setIsFetchingConfig] = useState<boolean>(initialUrls === null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [fetchNonce, setFetchNonce] = useState<number>(0);

  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isIframeLoaded, setIsIframeLoaded] = useState<boolean>(false);
  const [iframeKey, setIframeKey] = useState<number>(0);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);
  const onResolvedRef = useRef(onResolved);

  useEffect(() => {
    onCloseRef.current = onClose;
    onResolvedRef.current = onResolved;
  }, [onClose, onResolved]);

  useEffect(() => {
    const previousActive = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key === 'Tab' && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey) {
          if (document.activeElement === first || !dialogRef.current.contains(document.activeElement)) {
            event.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !dialogRef.current.contains(document.activeElement)) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousActive?.focus?.();
    };
  }, []);

  useEffect(() => {
    if (urls !== null) return;
    const controller = new AbortController();

    async function loadConfig() {
      try {
        const res = await fetch('/api/ai/monitoring', {
          cache: 'no-store',
          signal: controller.signal,
        });
        let payload: MonitoringApiPayload | null = null;
        try {
          payload = (await res.json()) as MonitoringApiPayload;
        } catch {
          payload = null;
        }

        if (controller.signal.aborted) return;

        if (!res.ok) {
          setConfigError(
            extractErrorMessage(payload, 'Gagal mengambil konfigurasi Monitoring Model ML.')
          );
          setIsFetchingConfig(false);
          return;
        }

        if (payload?.configured && payload.embedUrl && payload.externalUrl) {
          const resolved: MonitoringUrls = {
            embedUrl: payload.embedUrl,
            externalUrl: payload.externalUrl,
          };
          setUrls(resolved);
          setIsConfigured(true);
          setConfigError(null);
          setIsFetchingConfig(false);
          onResolvedRef.current(resolved);
          return;
        }

        setIsConfigured(false);
        setConfigError(null);
        setIsFetchingConfig(false);
      } catch (err) {
        if (controller.signal.aborted) return;
        setConfigError(
          err instanceof Error && err.message
            ? 'Koneksi ke server gagal saat mengambil URL monitoring.'
            : 'Gagal mengambil konfigurasi Monitoring Model ML.'
        );
        setIsFetchingConfig(false);
      }
    }

    void loadConfig();
    return () => controller.abort();
  }, [urls, fetchNonce]);

  const handleRetry = () => {
    setUrls(null);
    setConfigError(null);
    setIsConfigured(false);
    setIsFetchingConfig(true);
    setIsIframeLoaded(false);
    setFetchNonce((prev) => prev + 1);
  };

  const handleReloadIframe = () => {
    setIsIframeLoaded(false);
    setIframeKey((prev) => prev + 1);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ml-monitoring-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={`fixed inset-0 z-50 flex items-center justify-center bg-[#3D2418]/40 backdrop-blur-[2px] ${
        isFullscreen ? 'p-0' : 'p-2 sm:p-4'
      }`}
    >
      <div
        ref={dialogRef}
        className={`flex flex-col overflow-hidden bg-surface shadow-xl ${
          isFullscreen
            ? 'h-dvh w-screen rounded-none border-0'
            : 'h-[min(90dvh,920px)] w-full max-w-[96vw] rounded-2xl border border-line'
        }`}
      >
        <div className="flex flex-wrap sm:flex-nowrap shrink-0 items-center justify-between gap-x-3 gap-y-2 border-b border-line bg-canvas px-3 py-2.5 sm:px-5 sm:py-3">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="hidden min-[360px]:flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-coffee-soft text-coffee">
              <Activity className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="ml-monitoring-modal-title"
                className="truncate font-display text-sm font-bold leading-tight text-coffee sm:text-base"
              >
                Monitoring Model ML
              </h2>
              <p className="truncate text-xs text-ink-muted">
                Evaluasi WAPE, kalibrasi P90, drift data, dan retraining (khusus Developer).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap shrink-0 items-center justify-end gap-1.5 sm:gap-2 ml-auto">
            {isConfigured && urls && (
              <button
                type="button"
                onClick={handleReloadIframe}
                aria-label="Muat Ulang dashboard Streamlit"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 text-xs font-medium text-ink-secondary transition hover:bg-surface-hover hover:text-coffee active:bg-line md:px-3"
              >
                <RefreshCw
                  className={`h-4 w-4 shrink-0 ${!isIframeLoaded ? 'animate-spin motion-reduce:animate-none' : ''}`}
                  aria-hidden="true"
                />
                <span className="hidden md:inline">Muat Ulang</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsFullscreen((prev) => !prev)}
              aria-label={isFullscreen ? 'Kecilkan dari layar penuh' : 'Layar Penuh'}
              aria-pressed={isFullscreen}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 text-xs font-medium text-ink-secondary transition hover:bg-surface-hover hover:text-coffee active:bg-line md:px-3"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="hidden md:inline">Kecilkan</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="hidden md:inline">Layar Penuh</span>
                </>
              )}
            </button>

            {isConfigured && urls && (
              <a
                href={urls.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Buka di Tab Baru"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl bg-brand px-2.5 text-xs font-semibold text-brand-text shadow-xs transition hover:bg-brand-hover active:opacity-90 sm:px-3.5"
              >
                <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Buka di Tab Baru</span>
              </a>
            )}

            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label="Tutup panel monitoring ML"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-line bg-surface text-ink-secondary transition hover:bg-surface-hover hover:text-ink active:bg-line"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="relative min-h-0 flex-1 w-full bg-surface">
          {isFetchingConfig && (
            <div
              role="status"
              className="flex h-full w-full flex-col items-center overflow-y-auto p-4 sm:p-6 text-center"
            >
              <div className="my-auto flex flex-col items-center gap-3">
                <div
                  className="h-7 w-7 animate-spin motion-reduce:animate-none rounded-full border-2 border-line-strong border-t-accent"
                  aria-hidden="true"
                />
                <p className="text-sm font-medium text-ink">
                  Mengambil konfigurasi Monitoring Model ML...
                </p>
              </div>
            </div>
          )}

          {!isFetchingConfig && configError && (
            <div
              role="alert"
              className="flex h-full w-full flex-col items-center overflow-y-auto p-4 sm:p-6 text-center"
            >
              <div className="my-auto flex flex-col items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-status-danger-border bg-status-danger-bg text-status-danger-text">
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="max-w-md space-y-1">
                  <h3 className="font-display text-base font-bold text-ink">
                    Dashboard Tidak Dapat Dimuat
                  </h3>
                  <p className="text-xs leading-relaxed text-ink-secondary sm:text-sm break-words">
                    {configError}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRetry}
                  className="mt-1 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-brand px-4 text-xs font-semibold text-brand-text shadow-xs transition hover:bg-brand-hover sm:text-sm"
                >
                  Coba Lagi
                </button>
              </div>
            </div>
          )}

          {!isFetchingConfig && !configError && (!isConfigured || !urls) && (
            <div className="flex h-full w-full flex-col items-center overflow-y-auto p-4 sm:p-6 text-center">
              <div className="my-auto flex flex-col items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-status-warning-border bg-status-warning-bg text-status-warning-text">
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="max-w-md space-y-1">
                  <h3 className="font-display text-base font-bold text-ink">
                    URL Monitoring Belum Diatur
                  </h3>
                  <p className="text-xs leading-relaxed text-ink-secondary sm:text-sm">
                    Tambahkan variabel server{' '}
                    <code className="break-all rounded bg-surface-muted px-1.5 py-0.5 font-mono text-xs text-ink">
                      STREAMLIT_MONITORING_URL
                    </code>{' '}
                    pada <code className="font-mono text-xs text-ink">.env.local</code> atau
                    Environment Variables Vercel, lalu klik Coba Lagi.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRetry}
                  className="mt-1 inline-flex min-h-[44px] items-center justify-center rounded-xl border border-line bg-surface px-4 text-xs font-semibold text-ink-secondary transition hover:bg-surface-hover hover:text-coffee sm:text-sm"
                >
                  Coba Lagi
                </button>
              </div>
            </div>
          )}

          {!isFetchingConfig && !configError && isConfigured && urls && (
            <>
              <iframe
                key={iframeKey}
                src={urls.embedUrl}
                title="Dashboard Monitoring Model ML BeskaBean"
                width={1280}
                height={720}
                loading="lazy"
                referrerPolicy="no-referrer"
                allow="clipboard-write"
                onLoad={() => setIsIframeLoaded(true)}
                className="block h-full w-full border-0 bg-surface"
              />

              {!isIframeLoaded && (
                <div
                  role="status"
                  className="absolute inset-0 flex flex-col items-center overflow-y-auto bg-surface/95 p-4 sm:p-6 text-center"
                >
                  <div className="my-auto flex flex-col items-center gap-3">
                    <div
                      className="h-7 w-7 animate-spin motion-reduce:animate-none rounded-full border-2 border-line-strong border-t-accent"
                      aria-hidden="true"
                    />
                    <div className="max-w-md space-y-1">
                      <p className="text-sm font-semibold text-ink">
                        Memuat dashboard Streamlit...
                      </p>
                      <p className="text-xs leading-relaxed text-ink-muted">
                        Jika aplikasi sedang tidak aktif, proses bangun awal di Streamlit Community
                        Cloud dapat memakan waktu sekitar 30 sampai 60 detik.
                      </p>
                    </div>
                    <a
                      href={urls.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-line bg-canvas px-4 text-xs font-semibold text-coffee transition hover:bg-surface-hover"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Buka di Tab Baru</span>
                    </a>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

interface MlMonitoringModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function MlMonitoringModal({ isOpen, onClose }: MlMonitoringModalProps) {
  const [cachedUrls, setCachedUrls] = useState<MonitoringUrls | null>(null);

  if (!isOpen) return null;

  return (
    <MlMonitoringDialog
      initialUrls={cachedUrls}
      onResolved={setCachedUrls}
      onClose={onClose}
    />
  );
}
