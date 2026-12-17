"use client";

import React, { useState, useRef, useEffect } from "react";
import { useApp } from "@/context/AppContext";
import { ChatMessage } from "@/types";
import {
  Sparkles,
  Send,
  Bot,
  User,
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
  const { pushToast } = useApp();
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "msg-1",
      sender: "assistant",
      text: "Halo Barista Anas & Tim BeskaBean!\nSaya Asisten AI Stock Opname & Analisis HPP BeskaBean.\n\nSilakan tanyakan seputar sisa stok bahan baku, rekomendasi pengiriman pasokan dari roastery pusat Palembang, atau kalkulasi HPP dan margin menu.",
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
      label: "Bahan Menipis?",
      text: "Bahan apa yang sedang menipis atau mau habis?",
    },
    {
      label: "Order Palembang?",
      text: "Berapa rekomendasi restock ke Palembang minggu ini?",
    },
    {
      label: "HPP Kopi Susu?",
      text: "Berapa rincian HPP Kopi Susu Beska Creamy?",
    },
    {
      label: "Uji Topik Luar (Evaluasi)",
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

  const copyText = (text: string, idx: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(idx);
    pushToast({ status: "success", title: "Jawaban Disalin" });
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  return (
    <div className="h-[calc(100dvh-168px)] md:h-[calc(100dvh-135px)] flex flex-col rounded-2xl border border-line bg-surface shadow-xs overflow-hidden">
      {/* Chat Header */}
      <div className="p-4 border-b border-line bg-surface-muted/60 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-brand text-highlight flex items-center justify-center shrink-0">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-bold text-sm text-ink">
                BeskaBean Smart AI Assistant
              </h2>
              {chatStatus === "processing" ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-status-warning-bg px-2 py-0.5 text-[10px] font-semibold text-status-warning-text border border-status-warning-border">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Diproses
                </span>
              ) : chatStatus === "error" ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-status-danger-bg px-2 py-0.5 text-[10px] font-semibold text-status-danger-text border border-status-danger-border">
                  <AlertCircle className="h-3 w-3" />
                  Gangguan
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-status-success-bg px-2 py-0.5 text-[10px] font-medium text-status-success-text border border-status-success-border">
                  <CheckCircle2 className="h-3 w-3" />
                  Siap
                </span>
              )}
            </div>
            <p className="text-[11px] text-ink-muted">
              Asisten Tanya-Jawab Stok, HPP, &amp; Order Palembang
            </p>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-1.5 text-xs text-ink-secondary font-medium bg-surface border border-line px-2.5 py-1 rounded-lg shrink-0">
          <ShieldCheck className="h-3.5 w-3.5 text-status-success-text" />
          <span>F&amp;B Context Filter Aktif</span>
        </div>
      </div>

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
        {messages.map((msg, idx) => {
          const isUser = msg.sender === "user";
          const isError = msg.status === "error";
          return (
            <div
              key={msg.id}
              className={`flex items-start gap-2.5 ${
                isUser ? "flex-row-reverse" : "flex-row"
              }`}
            >
              <div
                className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 text-xs ${
                  isUser
                    ? "bg-brand text-brand-text"
                    : isError
                    ? "bg-status-danger-bg text-status-danger-text border border-status-danger-border"
                    : "bg-accent-soft text-accent border border-accent-border"
                }`}
              >
                {isUser ? (
                  <User className="h-4 w-4" />
                ) : (
                  <Bot className="h-4 w-4" />
                )}
              </div>

              <div
                className={`group relative max-w-[85%] sm:max-w-[70%] rounded-2xl p-3.5 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                  isUser
                    ? "bg-brand text-brand-text rounded-tr-none"
                    : isError
                    ? "bg-status-danger-bg text-status-danger-text rounded-tl-none border border-status-danger-border"
                    : "bg-surface-muted text-ink rounded-tl-none border border-line"
                }`}
              >
                {msg.text}

                <div
                  className={`mt-1.5 flex items-center justify-between text-[10px] ${
                    isUser ? "text-brand-text/75" : "text-ink-muted"
                  }`}
                >
                  <span>{msg.timestamp}</span>
                  {!isUser && !isError && (
                    <button
                      type="button"
                      onClick={() => copyText(msg.text, idx)}
                      className="opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition text-ink-muted hover:text-ink flex items-center gap-1"
                    >
                      {copiedIndex === idx ? (
                        <>
                          <Check className="h-3 w-3 text-status-success-text" />
                          <span className="text-status-success-text">Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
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
          <div className="flex items-start gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-accent-soft text-accent flex items-center justify-center shrink-0 border border-accent-border">
              <Bot className="h-4 w-4" />
            </div>
            <div className="rounded-2xl rounded-tl-none bg-surface-muted p-3.5 border border-line text-xs text-ink-secondary flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
              <span className="font-medium">
                AI sedang menganalisis data stok &amp; resep...
              </span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Quick Prompts Bar */}
      <div className="px-4 py-2 bg-surface-muted/70 border-t border-line flex items-center gap-2 overflow-x-auto">
        <span className="text-[11px] font-medium text-ink-muted shrink-0">
          Contoh Prompt:
        </span>
        {quickPrompts.map((p, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => void handleSendMessage(p.text)}
            disabled={isLoading}
            className="rounded-lg bg-surface border border-line px-2.5 py-1.5 text-xs text-ink-secondary hover:bg-surface-hover transition shrink-0"
          >
            {p.label}
          </button>
        ))}
      </div>

      {inputError && (
        <div
          role="alert"
          className="px-4 py-2 bg-status-danger-bg border-t border-status-danger-border text-[11px] text-status-danger-text flex items-center gap-1.5"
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
        className="p-3 border-t border-line bg-surface flex items-center gap-2"
      >
        <input
          type="text"
          aria-label="Pertanyaan untuk asisten AI BeskaBean"
          value={inputText}
          onChange={(e) => {
            setInputText(e.target.value);
            if (inputError) setInputError(null);
          }}
          placeholder="Tanyakan status stok, HPP menu, atau saran order ke roastery Palembang..."
          className="flex-1 rounded-xl border border-line bg-surface-muted px-3.5 py-2.5 text-xs sm:text-sm text-ink placeholder:text-ink-muted focus:bg-surface focus:border-accent focus:outline-none"
        />
        <button
          type="submit"
          disabled={isLoading}
          aria-label="Kirim pesan"
          className="rounded-xl bg-brand px-4 min-h-[44px] text-brand-text hover:bg-brand-hover disabled:opacity-50 transition font-medium flex items-center gap-1.5 shrink-0"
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
