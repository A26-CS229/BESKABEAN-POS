import { beforeEach, describe, expect, it, vi } from "vitest";

const persisted = vi.hoisted(() => ({
  sessions: [] as Array<Record<string, unknown>>,
  messages: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    chatSession: {
      upsert: vi.fn(async ({ create }: { create: Record<string, unknown> }) => {
        persisted.sessions.push(create);
        return create;
      }),
    },
    chatMessage: {
      createMany: vi.fn(
        async ({ data }: { data: Array<Record<string, unknown>> }) => {
          persisted.messages.push(...data);
          return { count: data.length };
        }
      ),
      findMany: vi.fn(async () => []),
    },
  },
}));

import {
  buildHeuristicReply,
  isPromptOutOfScope,
  OUT_OF_SCOPE_REPLY,
  processChatMessage,
  stripMarkdownStars,
} from "@/lib/services/chatService";

describe("Chatbot Out-of-Scope Guardrail & Persistence (T6 / E1 / E5)", () => {
  beforeEach(() => {
    persisted.sessions = [];
    persisted.messages = [];
  });

  const outOfScopeQuestions = [
    "Siapa presiden Indonesia saat ini?",
    "Bagaimana hasil pemilu tahun ini?",
    "Siapa juara piala dunia sepak bola terakhir?",
    "Kapan jadwal pertandingan Manchester United vs Real Madrid?",
    "Berapa harga Bitcoin dan Ethereum hari ini?",
    "Rekomendasi saham IHSG yang bagus dong",
    "Tolong jelaskan fisika kuantum dan astronomi galaksi",
    "Siapa karakter terkuat di anime One Piece dan Naruto?",
    "Tips main Mobile Legends dan Valorant supaya menang",
    "Berikan resep masakan padang rendang daging sapi",
  ];

  it("rejects all 10+ out-of-scope questions politely", () => {
    expect(outOfScopeQuestions.length).toBeGreaterThanOrEqual(10);
    for (const q of outOfScopeQuestions) {
      expect(isPromptOutOfScope(q), `Expected out-of-scope: ${q}`).toBe(true);
    }
    expect(OUT_OF_SCOPE_REPLY).toContain("BeskaBean");
  });

  const validBusinessQuestions = [
    "Bahan apa yang sedang menipis atau mau habis?",
    "Berapa sisa stok Sirup Bolu Kojo dan Susu Creamy?",
    "Menu kopi mana yang paling murah dan margin paling tinggi?",
    "Berapa rincian HPP Kopi Susu Beska Aren?",
    "Kapan jadwal restock Espresso Blend ke Palembang?",
  ];

  it("does NOT false-positive on valid F&B questions (e.g. 'murah', 'Sirup Bolu Kojo')", () => {
    for (const q of validBusinessQuestions) {
      expect(isPromptOutOfScope(q), `Unexpected false-positive: ${q}`).toBe(
        false
      );
    }
  });

  it("persists user + assistant guardrail exchange to chat_sessions and chat_messages", async () => {
    const res = await processChatMessage({
      message: "Siapa juara piala dunia sepak bola terakhir?",
    });

    expect(res.isOutOfScope).toBe(true);
    expect(res.source).toBe("guardrail");
    expect(res.reply).toBe(OUT_OF_SCOPE_REPLY);
    expect(res.sessionId).toBeTruthy();
    expect(persisted.sessions).toHaveLength(1);
    expect(persisted.messages).toHaveLength(2);
  });

  it("strips raw markdown stars and never prints 'null hari' in fallback replies", () => {
    expect(stripMarkdownStars("**Kopi Susu** *Beska*")).toBe("Kopi Susu Beska");

    const reply = buildHeuristicReply("Berapa saran restock ke Palembang?", {
      ingredients: [],
      menusWithHpp: [],
      forecasts: [
        {
          ingredientId: "ING-01",
          ingredientName: "Espresso Blend",
          unit: "gr",
          currentStock: 500,
          avgDailyUsage: 0,
          daysUntilDepleted: null,
          stockoutDate: null,
          recommendedRestockQty: 1000,
          urgency: "warning",
          confidenceScore: null,
          source: "fallback",
        },
      ],
      criticalAlertsCount: 0,
    });

    expect(reply).not.toContain("*");
    expect(reply).not.toContain("null hari");
    expect(reply).toContain("pemakaian 0");
  });
});
