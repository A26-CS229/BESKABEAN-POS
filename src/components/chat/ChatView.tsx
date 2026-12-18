"use client";

import React, { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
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
} from "lucide-react";

function cleanDisplayText(text: string): string {
  return text.replace(/\*\*/g, "").replace(/\*/g, "");
}

export default function ChatView() {
  const router = useRouter();
  const { pushToast } = useApp();
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "msg-1",
      sender: "assistant",
      text: "Halo Tim BeskaBean.\nSaya Asisten Operasional untuk memantau sisa stok bahan baku, rekomendasi pengiriman pasokan dari roastery Palembang, serta evaluasi HPP dan margin menu.\n\nPilih salah satu pertanyaan cepat di bawah atau ketik pertanyaan Anda.",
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
    scrollToBottom();
  }, [messages, isLoading]);

  const quickPrompts = [
    {
      label: "Bahan kritis sekarang",
      text: "Bahan apa yang sedang menipis atau mau habis?",
    },
    {
      label: "Rekomendasi restock Palembang",
      text: "Berapa rekomendasi restock ke Palembang minggu ini?",
    },
    {
      label: "Rincian HPP Kopi Susu",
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
      const msg = "Pesan pertanyaan tidak boleh kosong. Ketik pertanyaan seputar stok, HPP, atau restock.";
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

      if (res.status === 401) {
        router.replace("/login");
        return;
      }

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
      const msg = err instanceof Error ? err.message : "Maaf, gagal menghubungi server asisten AI.";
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
    <div className="h-[calc(100dvh-168px)] md:h-[calc(100dvh-120px)] flex flex-col rounded-lg border border-line bg-surface overflow-hidden">
      {/* Header */}
      <header className="px-5 py-3.5 border-b border-line bg-surface-muted/40 flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="font-display text-xl font-semibold text-ink">
              Asisten Operasional
            </h2>
            {chatStatus === "processing" ? (
              <span className="inline-flex items-center gap-1 rounded-sm bg-status-warning-bg px-2 py-0.5 text-[10px] font-semibold text-status-warning-text border border-status-warning-border">
                <Loader2 className="h-3 w-3 animate-spin" />
                Diproses
              </span>
            ) : chatStatus === "error" ? (
              <span className="inline-flex items-center gap-1 rounded-sm bg-status-danger-bg px-2 py-0.5 text-[10px] font-semibold text-status-danger-text border border-status-danger-border">
                <AlertCircle className="h-3 w-3" />
                Gangguan
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-sm bg-olive-soft px-2 py-0.5 text-[10px] font-semibold text-olive border border-olive-border">
                <CheckCircle2 className="h-3 w-3" />
                Siap
              </span>
            )}
          </div>
          <p className="text-xs text-ink-muted mt-0.5">
            Tanya status stok bahan, kalkulasi HPP, dan rekomendasi order Palembang
          </p>
        </div>

        <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-ink-secondary font-medium border border-line bg-surface px-2.5 py-1 rounded-md shrink-0">
          <ShieldCheck className="h-3.5 w-3.5 text-olive" />
          <span>Konteks F&amp;B Aktif</span>
        </div>
      </header>

      {/* Editorial Message Stream */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
        {messages.map((msg, idx) => {
          const isUser = msg.sender === "user";
          const isError = msg.status === "error";

          if (isUser) {
            return (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[85%] sm:max-w-[68%] rounded-md bg-brand px-4 py-3 text-xs sm:text-sm text-brand-text leading-relaxed whitespace-pre-wrap">
                  {msg.text}
                  <p className="mt-1.5 text-[10px] font-mono text-brand-text/70 text-right">
                    {msg.timestamp}
                  </p>
                </div>
              </div>
            );
          }

          return (
            <div key={msg.id} className="group max-w-[92%] sm:max-w-[78%]">
              <div
                className={`border-l-2 pl-4 py-1 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                  isError
                    ? "border-status-danger-text text-status-danger-text"
                    : "border-accent text-ink"
                }`}
              >
                {msg.text}
                <div className="mt-2 flex items-center gap-3 text-[10px] font-mono text-ink-muted">
                  <span>{msg.timestamp}</span>
                  {!isError && (
                    <button
                      type="button"
                      onClick={() => copyText(msg.text, idx)}
                      className="inline-flex items-center gap-1 text-ink-muted hover:text-ink transition"
                    >
                      {copiedIndex === idx ? (
                        <>
                          <Check className="h-3 w-3 text-olive" />
                          <span className="text-olive font-sans font-semibold">Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span className="font-sans">Salin</span>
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
          <div className="border-l-2 border-accent pl-4 py-1 text-xs text-ink-secondary flex items-center gap-2">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
            <span>Menganalisis data stok dan resep BeskaBean...</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Contextual Quick Prompts */}
      <div className="px-5 py-2.5 bg-surface-muted/50 border-t border-line flex items-center gap-2 overflow-x-auto">
        <span className="text-[11px] font-semibold text-ink-muted shrink-0">
          Pertanyaan cepat:
        </span>
        {quickPrompts.map((p, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => void handleSendMessage(p.text)}
            disabled={isLoading}
            className="rounded-md bg-surface border border-line-strong px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink transition shrink-0"
          >
            {p.label}
          </button>
        ))}
      </div>

      {inputError && (
        <div
          role="alert"
          className="px-5 py-2 bg-status-danger-bg border-t border-status-danger-border text-[11px] text-status-danger-text flex items-center gap-1.5"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{inputError}</span>
        </div>
      )}

      {/* Input Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSendMessage();
        }}
        className="p-3.5 border-t border-line bg-surface flex items-center gap-2"
      >
        <input
          type="text"
          aria-label="Pertanyaan untuk asisten operasional BeskaBean"
          value={inputText}
          onChange={(e) => {
            setInputText(e.target.value);
            if (inputError) setInputError(null);
          }}
          placeholder="Tanyakan status stok, HPP menu, atau saran order ke Palembang..."
          className="flex-1 h-11 rounded-md border border-line-strong bg-canvas/40 px-3.5 text-xs sm:text-sm text-ink placeholder:text-ink-muted focus:bg-surface focus:border-accent focus:outline-none"
        />
        <button
          type="submit"
          disabled={isLoading}
          aria-label="Kirim pesan"
          className="rounded-md bg-brand px-4 h-11 text-brand-text hover:bg-brand-hover disabled:opacity-50 transition font-semibold flex items-center gap-1.5 shrink-0"
        >
          {isLoading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Send className="h-3.5 w-3.5" />
          )}
          <span className="hidden sm:inline text-xs">Kirim</span>
        </button>
      </form>
    </div>
  );
}
