import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "@/lib/auth/roles";

const persisted = vi.hoisted(() => ({
  sessions: [] as Array<Record<string, unknown>>,
  messages: [] as Array<Record<string, unknown>>,
  currentUser: {
    id: "USR-OWNER-A",
    username: "owner-a",
    fullName: "Owner A",
    role: "owner",
  } as AuthUser,
}));

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    connection: vi.fn(async () => undefined),
  };
});

vi.mock("@/lib/auth/guard", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/guard")>();
  return {
    ...actual,
    requireRole: vi.fn(async () => persisted.currentUser),
  };
});

vi.mock("@/lib/prisma", () => ({
  prisma: {
    chatSession: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        persisted.sessions.find((s) => s.id === where.id) ?? null
      ),
      upsert: vi.fn(async ({ create }: { create: Record<string, unknown> }) => {
        const existing = persisted.sessions.find((s) => s.id === create.id);
        if (existing) return existing;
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
      findMany: vi.fn(
        async (args?: {
          where?: { sessionId?: string };
          orderBy?: Array<Record<string, "asc" | "desc">>;
          take?: number;
        }) => {
          const sid = args?.where?.sessionId;
          const filtered = sid
            ? persisted.messages.filter((m) => m.sessionId === sid)
            : [...persisted.messages];
          const isDesc = args?.orderBy?.[0]?.createdAt === "desc";
          filtered.sort((a, b) => {
            const ta = (a.createdAt as Date)?.getTime?.() ?? 0;
            const tb = (b.createdAt as Date)?.getTime?.() ?? 0;
            if (ta !== tb) return isDesc ? tb - ta : ta - tb;
            const ia = String(a.id ?? "");
            const ib = String(b.id ?? "");
            return isDesc ? ib.localeCompare(ia) : ia.localeCompare(ib);
          });
          return typeof args?.take === "number"
            ? filtered.slice(0, args.take)
            : filtered;
        }
      ),
    },
  },
}));

import { ChatRole } from "@/generated/prisma/enums";
import {
  buildHeuristicReply,
  isPromptOutOfScope,
  normalizeGeminiContents,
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

  it("PRB-003: normalizes Gemini conversation turns to start with user and alternate cleanly", () => {
    const contents = normalizeGeminiContents(
      [
        { role: ChatRole.ASSISTANT, content: "Leading assistant message" },
        { role: ChatRole.USER, content: "Halo 1" },
        { role: ChatRole.USER, content: "Halo 2" },
        { role: ChatRole.ASSISTANT, content: "Balasan" },
      ],
      "Pertanyaan baru"
    );

    expect(contents[0].role).toBe("user");
    expect(contents[0].parts[0].text).toContain("Halo 1");
    expect(contents[0].parts[0].text).toContain("Halo 2");
    expect(contents[1].role).toBe("model");
    expect(contents[2].role).toBe("user");
    expect(contents[2].parts[0].text).toBe("Pertanyaan baru");
  });
});

describe("Chat History Ordering, Timestamps & Session Ownership Regression (FND-005)", () => {
  beforeEach(() => {
    persisted.sessions = [];
    persisted.messages = [];
    persisted.currentUser = {
      id: "USR-OWNER-A",
      username: "owner-a",
      fullName: "Owner A",
      role: "owner",
    };
  });

  it("sets ASSISTANT createdAt > USER createdAt in persistChatExchange", async () => {
    const res = await processChatMessage({
      message: "Siapa juara piala dunia sepak bola terakhir?",
      userId: "USR-OWNER-A",
    });

    expect(res.sessionId).toBeTruthy();
    expect(persisted.messages).toHaveLength(2);
    const [userMsg, assistantMsg] = persisted.messages;
    expect(userMsg.role).toBe(ChatRole.USER);
    expect(assistantMsg.role).toBe(ChatRole.ASSISTANT);
    expect((assistantMsg.createdAt as Date).getTime()).toBeGreaterThan(
      (userMsg.createdAt as Date).getTime()
    );
  });

  it("GET /api/ai/chat/history returns newest limit messages in chronological order", async () => {
    const sessionId = "11111111-1111-4111-8111-111111111111";
    persisted.sessions.push({
      id: sessionId,
      userLabel: "PIC / Staf Cabang [uid:USR-OWNER-A]",
    });
    const base = new Date("2026-12-17T10:00:00.000Z").getTime();
    persisted.messages.push(
      {
        id: "MSG-1",
        sessionId,
        role: ChatRole.USER,
        content: "Pesan 1",
        isOutOfScope: false,
        source: null,
        latencyMs: null,
        createdAt: new Date(base + 1000),
      },
      {
        id: "MSG-2",
        sessionId,
        role: ChatRole.ASSISTANT,
        content: "Balasan 1",
        isOutOfScope: false,
        source: "FALLBACK",
        latencyMs: 5,
        createdAt: new Date(base + 2000),
      },
      {
        id: "MSG-3",
        sessionId,
        role: ChatRole.USER,
        content: "Pesan 2",
        isOutOfScope: false,
        source: null,
        latencyMs: null,
        createdAt: new Date(base + 3000),
      },
      {
        id: "MSG-4",
        sessionId,
        role: ChatRole.ASSISTANT,
        content: "Balasan 2",
        isOutOfScope: false,
        source: "FALLBACK",
        latencyMs: 5,
        createdAt: new Date(base + 4000),
      }
    );

    const { GET } = await import("@/app/api/ai/chat/history/route");
    const res = await GET(
      new Request(`http://localhost/api/ai/chat/history?sessionId=${sessionId}&limit=2`)
    );
    const body = (await res.json()) as {
      success: boolean;
      messages: Array<{ id: string; content: string }>;
    };

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.messages.map((m) => m.id)).toEqual(["MSG-3", "MSG-4"]);
  });

  it("blocks cross-user sessionId access with 403 FORBIDDEN on history and out-of-scope chat POST", async () => {
    const sessionId = "22222222-2222-4222-8222-222222222222";
    await processChatMessage({
      sessionId,
      message: "Siapa presiden Indonesia saat ini?",
      userId: "USR-OWNER-A",
    });
    const countAfterOwnerA = persisted.messages.length;

    persisted.currentUser = {
      id: "USR-OWNER-B",
      username: "owner-b",
      fullName: "Owner B",
      role: "owner",
    };

    const { GET } = await import("@/app/api/ai/chat/history/route");
    const histRes = await GET(
      new Request(`http://localhost/api/ai/chat/history?sessionId=${sessionId}`)
    );
    const histBody = (await histRes.json()) as {
      success: boolean;
      error: { code: string };
    };
    expect(histRes.status).toBe(403);
    expect(histBody.success).toBe(false);
    expect(histBody.error.code).toBe("FORBIDDEN");

    const { POST } = await import("@/app/api/ai/chat/route");
    const postRes = await POST(
      new Request("http://localhost/api/ai/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          sessionId,
          message: "Siapa juara piala dunia sepak bola terakhir?",
        }),
      })
    );
    const postBody = (await postRes.json()) as {
      success: boolean;
      error: { code: string };
    };
    expect(postRes.status).toBe(403);
    expect(postBody.success).toBe(false);
    expect(postBody.error.code).toBe("FORBIDDEN");
    expect(persisted.messages).toHaveLength(countAfterOwnerA);
  });

  it("fails closed with 403 FORBIDDEN on legacy unowned chat sessions (userId null, no [uid:] tag)", async () => {
    const legacySessionId = "33333333-3333-4333-8333-333333333333";
    persisted.sessions.push({
      id: legacySessionId,
      userId: null,
      userLabel: "PIC / Staf Cabang",
    });

    const { GET } = await import("@/app/api/ai/chat/history/route");
    const histRes = await GET(
      new Request(`http://localhost/api/ai/chat/history?sessionId=${legacySessionId}`)
    );
    const histBody = (await histRes.json()) as {
      success: boolean;
      error: { code: string };
    };
    expect(histRes.status).toBe(403);
    expect(histBody.success).toBe(false);
    expect(histBody.error.code).toBe("FORBIDDEN");
  });
});
