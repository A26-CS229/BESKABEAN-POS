"use client";

import React, { useState, useRef, useEffect } from "react";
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
  return text.replace(/\*\*/g, "").replace(/\*/g, "");
}

export default function ChatView() {
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "msg-1",
      sender: "assistant",
      text: "Halo Barista Anas & Tim BeskaBean! 👋\nSaya Asisten AI Stock Opname & Analisis HPP BeskaBean.\n\nSilakan tanyakan seputar sisa stok bahan baku, rekomendasi pengiriman pasokan dari roastery pusat Palembang, atau kalkulasi HPP dan margin menu.",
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
      label: "⚠️ Bahan Menipis?",
      text: "Bahan apa yang sedang menipis atau mau habis?",
    },
    {
      label: "📦 Order Palembang?",
      text: "Berapa rekomendasi restock ke Palembang minggu ini?",
    },
    {
      label: "💰 HPP Kopi Susu?",
      text: "Berapa rincian HPP Kopi Susu Beska Creamy?",
    },
    {
      label: "⚽ Uji Topik Luar (Evaluasi)",
      text: "Siapa juara piala dunia sepak bola? (Tes pertanyaan di luar konteks F&B)",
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

  const copyText = (text: string, idx: number) => {
    navigator.clipboard.writeText(cleanDisplayText(text));
    setCopiedIndex(idx);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  return (
    <div className="h-[calc(100vh-140px)] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      <div className="p-4 sm:p-4.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shadow-xs">
            <Sparkles className="h-4 w-4 text-amber-300" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-sm text-slate-900">
                BeskaBean Smart AI Assistant
              </h3>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 border border-emerald-200">
                Live Model
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Didukung Google Gemini & Model AI Capstone Tim A26-CS229
            </p>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-600 font-medium bg-white border border-slate-200 px-2.5 py-1 rounded-lg">
          <ShieldCheck className="h-3.5 w-3.5 text-slate-500" />
          <span>F&B Context Filter Aktif</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
        {messages.map((msg, idx) => {
          const isUser = msg.sender === "user";
          const displayText = cleanDisplayText(msg.text);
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
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-700 border border-slate-200"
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
                    ? "bg-slate-900 text-white rounded-tr-none"
                    : "bg-slate-50 text-slate-800 rounded-tl-none border border-slate-200"
                }`}
              >
                {displayText}

                <div
                  className={`mt-1.5 flex items-center justify-between text-[10px] ${
                    isUser ? "text-slate-300" : "text-slate-400"
                  }`}
                >
                  <span>{msg.timestamp}</span>
                  {!isUser && (
                    <button
                      onClick={() => copyText(displayText, idx)}
                      className="opacity-0 group-hover:opacity-100 transition text-slate-400 hover:text-slate-700 flex items-center gap-1"
                    >
                      {copiedIndex === idx ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-600" />
                          <span className="text-emerald-600">Tersalin</span>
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
            <div className="h-8 w-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0 border border-slate-200">
              <Bot className="h-4 w-4" />
            </div>
            <div className="rounded-2xl rounded-tl-none bg-slate-50 p-3.5 border border-slate-200 text-xs text-slate-500 flex items-center gap-2">
              <div className="h-2 w-2 rounded-full bg-slate-600 animate-bounce" />
              <div className="h-2 w-2 rounded-full bg-slate-600 animate-bounce [animation-delay:0.2s]" />
              <div className="h-2 w-2 rounded-full bg-slate-600 animate-bounce [animation-delay:0.4s]" />
              <span className="ml-1 font-medium text-slate-600">
                AI sedang menganalisis data stok & resep...
              </span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      <div className="px-4 py-2 bg-slate-50 border-t border-slate-100 flex items-center gap-2 overflow-x-auto">
        <span className="text-[11px] font-medium text-slate-400 shrink-0">
          Contoh Prompt:
        </span>
        {quickPrompts.map((p, idx) => (
          <button
            key={idx}
            onClick={() => handleSendMessage(p.text)}
            disabled={isLoading}
            className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50 transition shrink-0"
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
        className="p-3 border-t border-slate-200 bg-white flex items-center gap-2"
      >
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder="Tanyakan status stok, HPP menu, atau saran order ke roastery Palembang..."
          className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs sm:text-sm focus:bg-white focus:border-slate-800 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!inputText.trim() || isLoading}
          className="rounded-xl bg-slate-900 px-4 py-2 text-white hover:bg-slate-800 disabled:bg-slate-100 disabled:text-slate-400 transition font-medium flex items-center gap-1.5"
        >
          <Send className="h-3.5 w-3.5" />
          <span className="hidden sm:inline text-xs">Kirim</span>
        </button>
      </form>
    </div>
  );
}
