'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Eye,
  EyeOff,
  AlertCircle,
  LogIn,
  Loader2,
  User,
  Lock,
  ShieldCheck,
  ShoppingCart,
  Terminal,
  Coffee,
} from 'lucide-react';

const DEMO_ACCOUNTS = [
  {
    username: 'owner',
    password: 'owner123',
    label: 'Owner / PIC',
    scope: 'Dashboard, Stok, Resep & HPP, Prediksi, AI',
    icon: ShieldCheck,
  },
  {
    username: 'kasir',
    password: 'kasir123',
    label: 'Kasir',
    scope: 'Kasir POS (Auto-BOM) & Overview shift',
    icon: ShoppingCart,
  },
  {
    username: 'developer',
    password: 'developer123',
    label: 'Developer',
    scope: 'Akses penuh seluruh modul & reset data',
    icon: Terminal,
  },
] as const;

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const showDemoAccounts =
    process.env.NODE_ENV === 'production'
      ? process.env.NEXT_PUBLIC_ENABLE_DEMO_ACCOUNTS === 'true'
      : process.env.NEXT_PUBLIC_ENABLE_DEMO_ACCOUNTS !== 'false';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });

      const data = (await res.json()) as {
        success?: boolean;
        error?: string | { message?: string };
        message?: string;
      };

      if (!res.ok || !data.success) {
        const msg =
          typeof data.error === 'string'
            ? data.error
            : data.error?.message || data.message || 'Login gagal. Periksa kredensial Anda.';
        setErrorMessage(msg);
        return;
      }

      router.replace('/');
      router.refresh();
    } catch {
      setErrorMessage('Tidak dapat terhubung ke server autentikasi. Silakan coba lagi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-canvas lg:grid lg:grid-cols-12">
      {/* Left: Bright Warm Cream & Coffee Brown Editorial Roastery Showcase (Zero Black) */}
      <section
        aria-label="Identitas BeskaBean"
        className="relative hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-between bg-coffee text-white overflow-hidden"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/hero-roastery.jpg"
          alt="BeskaBean Coffee Roasters"
          className="absolute inset-0 h-full w-full object-cover object-center opacity-90"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#6B422F] via-[#6B422F]/35 to-[#6B422F]/10"
          aria-hidden="true"
        />

        <div className="relative z-10 p-10">
          <span className="inline-flex items-center gap-2 rounded-xl bg-surface/95 px-3.5 py-2 text-xs font-semibold tracking-wide text-coffee shadow-sm">
            <Coffee className="h-4 w-4 text-accent" aria-hidden="true" />
            Outlet UPN Veteran Jakarta
          </span>
        </div>

        <div className="relative z-10 p-10 xl:p-12 max-w-xl space-y-3">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-highlight/95 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-ink">
            Fresh Coffee Shop POS
          </span>
          <h2 className="font-display text-4xl xl:text-5xl font-bold tracking-tight text-white leading-[1.1]">
            BeskaBean Coffee Roastery
          </h2>
          <p className="text-sm text-white/90 leading-relaxed">
            Sistem kasir modern yang ramah digunakan, terintegrasi pemotongan bahan baku otomatis (BOM),
            stock opname, analisis HPP, dan prediksi restock.
          </p>
        </div>
      </section>

      {/* Right: Bright Pure White Sign-In Panel */}
      <section className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center px-4 py-6 sm:px-12 sm:py-10 bg-surface min-h-screen lg:border-l border-line">
        <div className="w-full max-w-sm mx-auto space-y-6">
            {/* Mobile compact brand header */}
            <div className="lg:hidden flex items-center gap-3 pb-4 border-b border-line/70">
              <div className="h-11 w-11 rounded-2xl overflow-hidden bg-surface-muted shrink-0 border border-line">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/hero-roastery.jpg"
                  alt="BeskaBean"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <p className="font-display text-lg font-semibold text-ink leading-tight truncate">
                  BeskaBean POS
                </p>
                <p className="text-[11px] text-ink-muted truncate">Outlet UPN Veteran Jakarta</p>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                Portal Operasional
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-ink">
                Selamat Datang
              </h1>
              <p className="text-xs sm:text-sm text-ink-muted">
                Masuk untuk mengakses kasir, stok bahan baku, resep HPP, dan analitik outlet.
              </p>
            </div>

            {errorMessage && (
              <div
                id="login-error"
                role="alert"
                className="rounded-xl border border-status-danger-border bg-status-danger-bg px-3.5 py-2.5 text-xs text-status-danger-text flex items-start gap-2"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span className="min-w-0 break-words">{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="username"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Username
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" aria-hidden="true" />
                  <input
                    id="username"
                    type="text"
                    autoComplete="username"
                    required
                    aria-invalid={Boolean(errorMessage)}
                    aria-describedby={errorMessage ? 'login-error' : undefined}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="owner / kasir / developer"
                    className="w-full h-11 rounded-xl border border-line bg-surface-muted/50 pl-10 pr-3.5 text-sm text-ink placeholder:text-ink-muted/70 focus:border-accent focus:bg-surface focus:outline-none transition"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="password"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" aria-hidden="true" />
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    aria-invalid={Boolean(errorMessage)}
                    aria-describedby={errorMessage ? 'login-error' : undefined}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password"
                    className="w-full h-11 rounded-xl border border-line bg-surface-muted/50 pl-10 pr-12 text-sm text-ink placeholder:text-ink-muted/70 focus:border-accent focus:bg-surface focus:outline-none transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    aria-pressed={showPassword}
                    className="absolute right-0 top-1/2 -translate-y-1/2 h-11 w-11 flex items-center justify-center rounded-xl text-ink-muted hover:text-ink hover:bg-surface-muted transition"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </div>
              </div>

            <button
              type="submit"
              disabled={isSubmitting || !username.trim() || !password}
              className="w-full h-12 rounded-xl bg-brand text-sm font-bold text-brand-text shadow-xs hover:bg-brand-hover active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed transition flex items-center justify-center gap-2"
            >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Memverifikasi...</span>
                  </>
                ) : (
                  <>
                    <LogIn className="h-4 w-4" aria-hidden="true" />
                    <span>Masuk ke Sistem</span>
                  </>
                )}
              </button>
            </form>

            {showDemoAccounts && (
              <div className="pt-4 border-t border-line/70 space-y-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Pilih Akun Demo
                </p>
                <div className="space-y-2">
                  {DEMO_ACCOUNTS.map((acc) => {
                    const Icon = acc.icon;
                    const isSelected = username === acc.username;
                    return (
                      <button
                        key={acc.username}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => {
                          setUsername(acc.username);
                          setPassword(acc.password);
                          setErrorMessage(null);
                        }}
                        className={`w-full text-left rounded-xl px-3.5 py-2.5 min-h-[44px] transition-all flex items-center justify-between gap-3 border ${
                          isSelected
                            ? 'bg-accent-soft/60 border-accent shadow-2xs'
                            : 'bg-surface-muted/45 border-line/80 hover:bg-surface-muted hover:border-line-strong'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`flex h-8 w-8 items-center justify-center rounded-lg shrink-0 ${
                              isSelected
                                ? 'bg-accent text-white'
                                : 'bg-surface text-ink-secondary border border-line'
                            }`}
                          >
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-ink">{acc.label}</p>
                            <p className="text-[11px] text-ink-muted truncate">{acc.scope}</p>
                          </div>
                        </div>
                        <span className="rounded-full bg-surface border border-line px-2.5 py-0.5 font-mono text-[10px] font-semibold text-accent shrink-0">
                          {acc.username}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
        </div>
      </section>
    </main>
  );
}
