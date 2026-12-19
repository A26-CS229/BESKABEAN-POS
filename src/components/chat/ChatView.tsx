"use client";

import React, { useState, useRef, useEffect } from "react";
import { useApp } from "@/context/AppContext";
import { ChatMessage } from "@/types";
import {
  Send,
  ShieldCheck,
  Copy,
  Check,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Coffee,
} from "lucide-react";

function cleanDisplayText(text: string): string {
  return text.replace(/\*\*/g, "").replace(/\*/g, "");
}

export default function ChatView() {
  const { pushToast } = useApp();
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "msg-1",
      sender: "assistant",
      text: "Halo Tim BeskaBean! Saya siap membantu cek stok bahan menipis, perhitungan HPP menu, dan rekomendasi restock.\n\nPilih topik cepat di bawah atau ketik pertanyaan Anda.",
      timestamp: "Baru saja",
      status: "sent",
    },
  ]);
  const [inputText, setInputText] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [chatStatus, setChatStatus] = useState<"ready" | "processing" | "error">("ready");
  const [inputError, setInputError] = useState<string | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const nextMessageId = useRef(2);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    if (messages.length > 1 || isLoading) {
      scrollToBottom();
    }
  }, [messages, isLoading]);

  const quickPrompts = [
    {
      label: "Stok menipis sekarang",
      text: "Bahan apa yang sedang menipis atau mau habis?",
    },
    {
      label: "Saran restock minggu ini",
      text: "Berapa rekomendasi restock ke Palembang minggu ini?",
    },
    {
      label: "Cek HPP Kopi Susu",
      text: "Berapa rincian HPP Kopi Susu Beska Creamy?",
    },
    {
      label: "Uji filter F&B",
      text: "Siapa juara piala dunia sepak bola? (Tes pertanyaan di luar konteks F&B)",
    },
  ];

  const handleSendMessage = async (textToSend?: string) => {
    const text = textToSend !== undefined ? textToSend : inputText;
    if (isLoading) return;

    if (!text.trim()) {
      const msg = "Pertanyaan tidak boleh kosong.";
      setInputError(msg);
      pushToast({ status: "error", title: "Pesan Kosong Ditolak", message: msg });
      return;
    }

    setInputError(null);

    const userMsg: ChatMessage = {
      id: `msg-${nextMessageId.current++}`,
      sender: "user",
      text: text.trim(),
      timestamp: new Date().toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
      }),
      status: "sent",
    };

    setMessages((prev) => [...prev, userMsg]);
    if (textToSend === undefined) setInputText("");
    setIsLoading(true);
    setChatStatus("processing");

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text.trim(),
          ...(sessionId ? { sessionId } : {}),
        }),
      });

      const data = await res.json();
      if (typeof data.sessionId === "string" && data.sessionId) {
        setSessionId(data.sessionId);
      }

      const fallbackErr =
        typeof data.error === "string"
          ? data.error
          : data.error?.message || data.message;

      if (!res.ok) {
        throw new Error(fallbackErr || "Gagal memproses respon AI.");
      }

      const aiMsg: ChatMessage = {
        id: `msg-${nextMessageId.current++}`,
        sender: "assistant",
        text: cleanDisplayText(
          data.reply || fallbackErr || "Maaf, terjadi kendala saat merespon."
        ),
        timestamp: new Date().toLocaleTimeString("id-ID", {
          hour: "2-digit",
          minute: "2-digit",
        }),
        status: "sent",
      };

      setMessages((prev) => [...prev, aiMsg]);
      setChatStatus("ready");
    } catch (err) {
      setChatStatus("error");
      const msg = err instanceof Error ? err.message : "Maaf, gagal menghubungi asisten AI.";
      pushToast({ status: "error", title: "Chatbot Gangguan", message: msg });
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-${nextMessageId.current++}`,
          sender: "assistant",
          text: msg,
          timestamp: "Gagal",
          status: "error",
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const copyText = async (text: string, idx: number) => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopiedIndex(idx);
      pushToast({ status: "success", title: "Jawaban Disalin" });
      setTimeout(() => setCopiedIndex(null), 2000);
    } catch {
      pushToast({ status: "error", title: "Gagal Menyalin", message: "Clipboard tidak tersedia." });
    }
  };

  return (
    <div className="min-h-[360px] h-[calc(100dvh-168px)] md:h-[calc(100dvh-124px)] flex flex-col card-soft overflow-hidden">
      {/* Friendly Café Assistant Header */}
      <header className="shrink-0 px-3.5 sm:px-5 py-3 sm:py-4 border-b border-line bg-surface flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-coffee text-white shrink-0">
            <Coffee className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="font-display text-lg sm:text-xl font-bold text-coffee">
                Asisten Operasional
              </h1>
              {chatStatus === "processing" ? (
                <span className="inline-flex items-center gap-1 rounded-lg bg-status-warning-bg px-2.5 py-0.5 text-xs font-semibold text-status-warning-text border border-status-warning-border">
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  Diproses
                </span>
              ) : chatStatus === "error" ? (
                <span className="inline-flex items-center gap-1 rounded-lg bg-status-danger-bg px-2.5 py-0.5 text-xs font-semibold text-status-danger-text border border-status-danger-border">
                  <AlertCircle className="h-3 w-3" aria-hidden="true" />
                  Gangguan
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-lg bg-status-success-bg px-2.5 py-0.5 text-xs font-semibold text-status-success-text border border-status-success-border">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  Siap
                </span>
              )}
            </div>
            <p className="text-xs text-ink-muted mt-0.5 truncate">
              Tanya stok bahan, HPP menu, dan saran order restock.
            </p>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-1.5 text-xs text-ink-secondary font-medium border border-line bg-canvas px-3 py-1.5 rounded-xl shrink-0">
          <ShieldCheck className="h-4 w-4 text-accent" aria-hidden="true" />
          <span>Konteks F&amp;B Aktif</span>
        </div>
      </header>

      {/* Message Stream */}
      <div
        role="log"
        aria-live="polite"
        aria-label="Riwayat percakapan asisten"
        className="flex-1 min-h-0 overflow-y-auto px-3.5 sm:px-5 py-4 space-y-4 bg-canvas/35"
      >
        {messages.map((msg, idx) => {
          const isUser = msg.sender === "user";
          const isError = msg.status === "error";

          if (isUser) {
            return (
              <div key={msg.id} className="flex justify-end min-w-0">
                <div className="max-w-[85%] sm:max-w-[68%] min-w-0 rounded-2xl rounded-tr-sm bg-coffee px-4 py-3 text-sm text-white leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere] shadow-2xs">
                  {msg.text}
                  <p className="mt-1.5 text-[11px] font-mono text-white/75 text-right">
                    {msg.timestamp}
                  </p>
                </div>
              </div>
            );
          }

          return (
            <div key={msg.id} className="max-w-[92%] sm:max-w-[78%] min-w-0">
              <div
                className={`rounded-2xl rounded-tl-sm px-4 py-3.5 text-sm leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere] border ${
                  isError
                    ? "bg-status-danger-bg border-status-danger-border text-status-danger-text"
                    : "bg-surface border-line text-ink shadow-2xs"
                }`}
              >
                {msg.text}
                <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs font-mono text-ink-muted">
                  <span>{msg.timestamp}</span>
                  {!isError && (
                    <button
                      type="button"
                      onClick={() => void copyText(msg.text, idx)}
                      className="inline-flex items-center gap-1 rounded-md px-3 lg:px-2 min-h-[44px] lg:min-h-7 py-1 font-sans text-xs font-medium text-ink-secondary hover:bg-canvas hover:text-coffee transition"
                    >
                      {copiedIndex === idx ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                          <span className="text-accent font-semibold">Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Salin</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {isLoading && (
          <div className="inline-flex items-center gap-2 rounded-2xl bg-surface border border-line px-4 py-3 text-xs sm:text-sm text-ink-secondary shadow-2xs">
            <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
            <span>Menganalisis data stok dan resep...</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Quick Prompts */}
      <div className="shrink-0 px-3.5 sm:px-5 py-2 bg-canvas/70 border-t border-line flex items-center gap-2 overflow-x-auto">
        <span className="text-xs font-semibold text-ink-muted shrink-0">
          Topik cepat:
        </span>
        {quickPrompts.map((p, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => void handleSendMessage(p.text)}
            disabled={isLoading}
            className="rounded-xl bg-surface border border-line px-3.5 lg:px-3 min-h-[44px] lg:min-h-9 py-1.5 text-xs font-medium text-ink-secondary hover:border-highlight hover:text-coffee hover:bg-accent-soft/40 transition shrink-0"
          >
            {p.label}
          </button>
        ))}
      </div>

      {inputError && (
        <div
          role="alert"
          className="shrink-0 px-3.5 sm:px-5 py-2 bg-status-danger-bg border-t border-status-danger-border text-xs text-status-danger-text flex items-center gap-1.5"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">{inputError}</span>
        </div>
      )}

      {/* Input Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSendMessage();
        }}
        className="shrink-0 p-3 sm:p-3.5 border-t border-line bg-surface flex items-center gap-2.5"
      >
        <input
          type="text"
          aria-label="Pertanyaan untuk asisten operasional BeskaBean"
          value={inputText}
          onChange={(e) => {
            setInputText(e.target.value);
            if (inputError) setInputError(null);
          }}
          placeholder="Tanya sisa stok, HPP menu, atau saran restock..."
          className="flex-1 min-w-0 h-11 rounded-xl border border-line bg-canvas/55 px-4 text-sm text-ink placeholder:text-ink-muted focus:bg-surface focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition"
        />
        <button
          type="submit"
          disabled={isLoading}
          aria-label="Kirim pesan"
          className="rounded-xl bg-brand px-4 h-11 text-brand-text hover:bg-brand-hover disabled:opacity-50 transition font-semibold flex items-center gap-2 shrink-0"
        >
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="h-4 w-4" aria-hidden="true" />
          )}
          <span className="hidden sm:inline text-xs sm:text-sm">Kirim</span>
        </button>
      </form>
    </div>
  );
}
