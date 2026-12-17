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
    process.env.NEXT_PUBLIC_ENABLE_DEMO_ACCOUNTS !== 'false';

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
      <div className="w-full max-w-md space-y-5">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-amber-400 shadow-sm">
            <Coffee className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              BeskaBean POS
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Outlet UPN Veteran Jakarta &bull; Sistem Stok, HPP &amp; Prediksi AI
            </p>
          </div>
        </div>

        {/* Login Form Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
          <div>
            <h2 className="text-base font-bold text-slate-900">Masuk ke Akun Anda</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Hak akses halaman disesuaikan otomatis dengan peran akun (Owner, Kasir, atau Developer).
            </p>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 flex items-start gap-2"
            >
              <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="username"
                className="block text-xs font-semibold text-slate-700"
              >
                Username
              </label>
              <div className="relative">
                <User className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  id="username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="owner / kasir / developer"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="password"
                className="block text-xs font-semibold text-slate-700"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || !username.trim() || !password}
              className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition flex items-center justify-center gap-2 shadow-2xs"
            >
              <LogIn className="h-4 w-4" />
              <span>{isSubmitting ? 'Memverifikasi...' : 'Masuk'}</span>
            </button>
          </form>
        </div>

        {/* Demo Role Quick-Fill Card */}
        {showDemoAccounts && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Akun Demo Capstone (Klik untuk isi cepat)
            </p>
            <div className="space-y-2">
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
                    className="w-full text-left rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-slate-100 px-3 py-2.5 transition flex items-start gap-2.5"
                  >
                    <Icon className="h-4 w-4 text-slate-600 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          {acc.label}
                        </span>
                        <span
                          className={`rounded-md border px-1.5 py-0.5 text-[10px] font-mono font-semibold ${acc.badgeClass}`}
                        >
                          {acc.username} / {acc.password}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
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
