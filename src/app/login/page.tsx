'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Coffee,
  Lock,
  User,
  Eye,
  EyeOff,
  AlertCircle,
  ShieldCheck,
  ShoppingCart,
  Terminal,
  LogIn,
} from 'lucide-react';

const DEMO_ACCOUNTS = [
  {
    username: 'owner',
    password: 'owner123',
    label: 'Owner / PIC',
    scope: 'Dashboard penuh, Stok & Opname, Resep & HPP, Forecast AI, Chatbot (tanpa POS)',
    icon: ShieldCheck,
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    username: 'kasir',
    password: 'kasir123',
    label: 'Kasir',
    scope: 'Kasir POS (Auto-BOM) + Ringkasan Operasional Dashboard terbatas',
    icon: ShoppingCart,
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  {
    username: 'developer',
    password: 'dev123',
    label: 'Developer',
    scope: 'Full Access seluruh modul termasuk POS, Analitik, AI, dan Reset Demo',
    icon: Terminal,
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-200',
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
    <div className="min-h-screen bg-stone-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-2.5">
          <div className="mx-auto flex h-13 w-13 items-center justify-center rounded-2xl bg-slate-900 text-amber-400 shadow-sm">
            <Coffee className="h-7 w-7" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              BeskaBean POS
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Outlet UPN Veteran Jakarta
            </p>
          </div>
        </div>

        {/* Login Form Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-xs space-y-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Masuk ke Akun Anda</h2>
            <p className="text-sm text-slate-600 mt-1">
              Menu yang tampil disesuaikan dengan peran akun Anda.
            </p>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 flex items-start gap-2.5"
            >
              <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="username"
                className="block text-sm font-semibold text-slate-800"
              >
                Username
              </label>
              <div className="relative">
                <User className="absolute left-3.5 top-3.5 h-4 w-4 text-slate-500" aria-hidden="true" />
                <input
                  id="username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="owner / kasir / developer"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-base text-slate-900 placeholder:text-slate-500 focus:border-slate-900 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="password"
                className="block text-sm font-semibold text-slate-800"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-3.5 h-4 w-4 text-slate-500" aria-hidden="true" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-12 text-base text-slate-900 placeholder:text-slate-500 focus:border-slate-900 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || !username.trim() || !password}
              className="w-full min-h-[48px] rounded-xl bg-slate-900 py-3 text-base font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition flex items-center justify-center gap-2 shadow-2xs"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>{isSubmitting ? 'Memverifikasi...' : 'Masuk'}</span>
            </button>
          </form>
        </div>

        {/* Demo Role Quick-Fill Card */}
        {showDemoAccounts && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
              Akun Demo (Klik untuk isi otomatis)
            </p>
            <div className="space-y-2.5">
              {DEMO_ACCOUNTS.map((acc) => {
                const Icon = acc.icon;
                return (
                  <button
                    key={acc.username}
                    type="button"
                    onClick={() => {
                      setUsername(acc.username);
                      setPassword(acc.password);
                      setErrorMessage(null);
                    }}
                    className="w-full min-h-[56px] text-left rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-slate-100 px-3.5 py-3 transition flex items-start gap-3"
                  >
                    <Icon className="h-4 w-4 text-slate-700 shrink-0 mt-1" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          {acc.label}
                        </span>
                        <span
                          className={`rounded-md border px-2 py-0.5 text-xs font-mono font-semibold ${acc.badgeClass}`}
                        >
                          {acc.username} / {acc.password}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                        {acc.scope}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
