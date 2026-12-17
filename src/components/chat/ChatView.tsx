"use client";

import React, { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ChatMessage } from "@/types";
import {
  Sparkles,
  Send,
  Bot,
  User,
  ShieldCheck,
  Copy,
  Check,
} from "lucide-react";

function cleanDisplayText(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|$|[.,!?;:])/g, "$1$2")
    .replace(/^\s*\*\s+/gm, "- ");
}

export default function ChatView() {
  const router = useRouter();
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "msg-1",
      sender: "assistant",
      text: "Halo Tim BeskaBean.\nSilakan tanyakan sisa stok bahan baku, rencana restock ke roastery pusat, atau rincian HPP dan margin menu.",
      timestamp: "Baru saja",
    },
  ]);
  const [inputText, setInputText] = useState("");
  const [isLoading, setIsLoading] = useState(false);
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
      label: "Bahan Menipis",
      text: "Bahan apa yang sedang menipis atau mau habis?",
    },
    {
      label: "Rekomendasi Restock",
      text: "Berapa rekomendasi restock ke Palembang minggu ini?",
    },
    {
      label: "HPP Kopi Susu",
      text: "Berapa rincian HPP Kopi Susu Beska Creamy?",
    },
  ];

  const handleSendMessage = async (textToSend?: string) => {
    const text = textToSend || inputText;
    if (!text.trim() || isLoading) return;

    const userMsg: ChatMessage = {
      id: `msg-${nextMessageId.current++}`,
      sender: "user",
      text,
      timestamp: new Date().toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputText("");
    setIsLoading(true);

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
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
      };

      setMessages((prev) => [...prev, aiMsg]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-${nextMessageId.current++}`,
          sender: "assistant",
          text: "Maaf, gagal menghubungi server asisten AI. Silakan coba lagi.",
          timestamp: "Gagal",
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const copyText = async (text: string, idx: number) => {
    const cleaned = cleanDisplayText(text);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(cleaned);
      } else {
        const ta = document.createElement("textarea");
        ta.value = cleaned;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopiedIndex(idx);
      setTimeout(() => setCopiedIndex(null), 2000);
    } catch {
      alert("Gagal menyalin teks ke clipboard.");
    }
  };

  return (
    <div className="h-[calc(100vh-140px)] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shadow-xs shrink-0">
            <Sparkles className="h-5 w-5 text-amber-300" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-bold text-base text-slate-900">
              Asisten AI BeskaBean
            </h2>
            <p className="text-sm text-slate-600">
              Tanya stok bahan, resep, HPP, atau rencana restock (mode baca saja)
            </p>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-700 font-semibold bg-white border border-slate-200 px-3 py-1.5 rounded-lg shrink-0">
          <ShieldCheck className="h-4 w-4 text-slate-600" aria-hidden="true" />
          <span>Khusus Operasional Gerai</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
        {messages.map((msg, idx) => {
          const isUser = msg.sender === "user";
          const displayText = cleanDisplayText(msg.text);
          return (
            <div
              key={msg.id}
              className={`flex items-start gap-3 ${
                isUser ? "flex-row-reverse" : "flex-row"
              }`}
            >
              <div
                className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${
                  isUser
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-700 border border-slate-200"
                }`}
              >
                {isUser ? (
                  <User className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Bot className="h-4 w-4" aria-hidden="true" />
                )}
              </div>

              <div
                className={`max-w-[85%] sm:max-w-[72%] rounded-2xl p-4 text-sm sm:text-base leading-relaxed whitespace-pre-wrap ${
                  isUser
                    ? "bg-slate-900 text-white rounded-tr-none"
                    : "bg-slate-50 text-slate-900 rounded-tl-none border border-slate-200"
                }`}
              >
                {displayText}

                <div
                  className={`mt-2 flex items-center justify-between gap-3 text-xs ${
                    isUser ? "text-slate-300" : "text-slate-600"
                  }`}
                >
                  <span>{msg.timestamp}</span>
                  {!isUser && (
                    <button
                      type="button"
                      onClick={() => copyText(displayText, idx)}
                      className="text-slate-700 hover:text-slate-900 font-medium flex items-center gap-1"
                    >
                      {copiedIndex === idx ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                          <span className="text-emerald-700">Tersalin</span>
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
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0 border border-slate-200">
              <Bot className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="rounded-2xl rounded-tl-none bg-slate-50 p-4 border border-slate-200 text-sm text-slate-700 flex items-center gap-2">
              <div className="h-2 w-2 rounded-full bg-slate-600 animate-bounce" />
              <div className="h-2 w-2 rounded-full bg-slate-600 animate-bounce [animation-delay:0.2s]" />
              <div className="h-2 w-2 rounded-full bg-slate-600 animate-bounce [animation-delay:0.4s]" />
              <span className="ml-1 font-medium text-slate-700">
                Sedang mengecek data stok & resep...
              </span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center gap-2 overflow-x-auto">
        <span className="text-xs font-semibold text-slate-600 shrink-0">
          Pertanyaan Cepat:
        </span>
        {quickPrompts.map((p, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => handleSendMessage(p.text)}
            disabled={isLoading}
            className="min-h-[38px] rounded-xl bg-white border border-slate-300 px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-800 hover:bg-slate-100 transition shrink-0"
          >
            {p.label}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSendMessage();
        }}
        className="p-3.5 border-t border-slate-200 bg-white flex items-center gap-2.5"
      >
        <input
          type="text"
          aria-label="Pertanyaan untuk Asisten AI"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder="Tanyakan status stok, HPP menu, atau saran restock..."
          className="flex-1 min-h-[46px] rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm sm:text-base text-slate-900 placeholder:text-slate-500 focus:bg-white focus:border-slate-900 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!inputText.trim() || isLoading}
          className="min-h-[46px] rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 transition flex items-center gap-2"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">Kirim</span>
        </button>
      </form>
    </div>
  );
}
