import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "@/lib/auth/roles";

const p1MockState = vi.hoisted(() => ({
  user: {
    id: "USR-OWNER-01",
    username: "owner",
    fullName: "Owner BeskaBean",
    role: "owner",
  } as AuthUser,
  importedOrdersByKey: new Map<string, string>(),
  importOrderSeq: 0,
}));

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

vi.mock("@/lib/auth/guard", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/guard")>();
  return {
    ...actual,
    requireRole: vi.fn(async () => p1MockState.user),
  };
});

vi.mock("@/lib/services/orderService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/services/orderService")>();
  return {
    ...actual,
    createOrderWithBomDeduction: vi.fn(
      async (input: {
        idempotencyKey?: string;
        items: Array<{ menuItemId: string; quantity: number }>;
        paymentMethod: "cash" | "qris" | "transfer";
      }) => {
        const key = input.idempotencyKey ?? "";
        const existingId = key
          ? p1MockState.importedOrdersByKey.get(key)
          : undefined;
        const isReplay = Boolean(existingId);
        const orderId = existingId ?? `ORD-IMP-${++p1MockState.importOrderSeq}`;
        if (key && !existingId) {
          p1MockState.importedOrdersByKey.set(key, orderId);
        }
        return {
          order: {
            id: orderId,
            timestamp: "2026-12-17 12:00:00",
            items: [],
            totalAmount: 24000,
            totalHPP: 7000,
            paymentMethod: input.paymentMethod,
            cashierName: "Owner BeskaBean (CSV Import)",
          },
          ingredients: [],
          lowStockAlerts: [],
          idempotentReplay: isReplay,
        };
      }
    ),
  };
});

vi.mock("@/lib/services/chatService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/services/chatService")>();
  return {
    ...actual,
    processChatMessage: vi.fn(async (input: { sessionId?: string }) => ({
      sessionId: input.sessionId ?? "11111111-1111-4111-8111-111111111111",
      reply: "Stok aman.",
      source: "fallback" as const,
      isOutOfScope: false,
    })),
  };
});

import {
  checkRateLimit,
  getClientIp,
  resetRateLimitBuckets,
} from "@/lib/api/rateLimit";
import { buildIdempotencyMarker } from "@/lib/services/orderService";
import {
  dashboardQuerySchema,
  ingredientLogsQuerySchema,
  ingredientUsageQuerySchema,
  listOrdersQuerySchema,
  menuProfitabilityQuerySchema,
  wasteSchema,
} from "@/lib/validation";

describe("P1 Validation Schemas (B2 waste, C6 logs, C11 orders, C13 analytics)", () => {
  it("validates wasteSchema strictly (rejects <=0 amount or empty reason)", () => {
    expect(
      wasteSchema.safeParse({ amount: 50, reason: "Susu basi di chiller" }).success
    ).toBe(true);
    expect(wasteSchema.safeParse({ amount: 0, reason: "Tumpah" }).success).toBe(
      false
    );
    expect(
      wasteSchema.safeParse({ amount: -10, reason: "Tumpah" }).success
    ).toBe(false);
    expect(wasteSchema.safeParse({ amount: 25, reason: "   " }).success).toBe(
      false
    );
  });

  it("validates ingredientLogsQuerySchema date bounds and pagination", () => {
    const okRes = ingredientLogsQuerySchema.safeParse({
      type: "WASTE",
      from: "2026-12-01",
      to: "2026-12-17",
      page: "2",
      limit: "25",
    });
    expect(okRes.success).toBe(true);
    if (okRes.success) {
      expect(okRes.data.page).toBe(2);
      expect(okRes.data.limit).toBe(25);
    }

    expect(
      ingredientLogsQuerySchema.safeParse({
        from: "2026-12-20",
        to: "2026-12-01",
      }).success
    ).toBe(false);
    expect(
      ingredientLogsQuerySchema.safeParse({ type: "INVALID_TYPE" }).success
    ).toBe(false);
  });

  it("validates listOrdersQuerySchema filters and date range", () => {
    expect(
      listOrdersQuerySchema.safeParse({
        channel: "Online Delivery",
        paymentMethod: "qris",
        from: "2026-12-01",
        to: "2026-12-17",
      }).success
    ).toBe(true);

    expect(
      listOrdersQuerySchema.safeParse({
        from: "2026-12-18",
        to: "2026-12-01",
      }).success
    ).toBe(false);
  });

  it("validates custom from/to in dashboardQuerySchema and analytics schemas", () => {
    expect(
      dashboardQuerySchema.safeParse({
        from: "2026-12-01",
        to: "2026-12-17",
      }).success
    ).toBe(true);
    // Only one of from/to must be rejected
    expect(
      dashboardQuerySchema.safeParse({ from: "2026-12-01" }).success
    ).toBe(false);
    expect(
      dashboardQuerySchema.safeParse({
        from: "2026-12-20",
        to: "2026-12-01",
      }).success
    ).toBe(false);

    expect(
      ingredientUsageQuerySchema.safeParse({
        ingredientId: "ING01",
        from: "2026-12-01",
        to: "2026-12-17",
      }).success
    ).toBe(true);
    expect(
      menuProfitabilityQuerySchema.safeParse({ year: "2025", semester: "H2" })
        .success
    ).toBe(true);
    expect(
      menuProfitabilityQuerySchema.safeParse({ year: "25", semester: "H3" })
        .success
    ).toBe(false);
  });
});

describe("Security & Reliability Helpers (F4 rate limit, F6 idempotency)", () => {
  beforeEach(() => {
    resetRateLimitBuckets();
  });

  it("enforces sliding-window rate limit and resets after window passes", () => {
    const cfg = { maxRequests: 3, windowMs: 60_000 };
    const t0 = 1_000_000;

    expect(checkRateLimit("user:1", cfg, t0).allowed).toBe(true);
    expect(checkRateLimit("user:1", cfg, t0 + 1000).allowed).toBe(true);
    expect(checkRateLimit("user:1", cfg, t0 + 2000).allowed).toBe(true);

    const blocked = checkRateLimit("user:1", cfg, t0 + 3000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(57);

    // Different key is unaffected
    expect(checkRateLimit("user:2", cfg, t0 + 3000).allowed).toBe(true);

    // After window expires, requests are allowed again
    expect(checkRateLimit("user:1", cfg, t0 + 61_000).allowed).toBe(true);
  });

  it("extracts client IP safely from proxy headers", () => {
    const req = new Request("http://localhost/api/ai/chat", {
      headers: { "x-forwarded-for": "203.0.113.10, 10.0.0.1" },
    });
    expect(getClientIp(req)).toBe("203.0.113.10");
  });

  it("formats idempotency marker cleanly without bracket injection", () => {
    expect(buildIdempotencyMarker("order-key-123")).toBe("[idem:order-key-123]");
    expect(buildIdempotencyMarker("  [bad]key  ")).toBe("[idem:badkey]");
  });
});

describe("CSV Order Import Validation & Idempotency Regression (BH-017 / FND-004)", () => {
  beforeEach(() => {
    p1MockState.user = {
      id: "USR-OWNER-01",
      username: "owner",
      fullName: "Owner BeskaBean",
      role: "owner",
    };
    p1MockState.importedOrdersByKey.clear();
    p1MockState.importOrderSeq = 0;
  });

  it("rejects invalid calendar dates (2026-02-31, 2026-99-99) and partial integer '5abc', returning { success: false } on 400 when succeeded === 0", async () => {
    const { POST } = await import("@/app/api/orders/import/route");
    const csv = [
      "date,menu_id,qty,channel,payment_method",
      "2026-02-31,MN01,2,Dine In,cash",
      "2026-99-99,MN01,1,Dine In,qris",
      "2026-12-10,MN01,5abc,Take Away,cash",
    ].join("\n");

    const res = await POST(
      new Request("http://localhost/api/orders/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ csv }),
      })
    );
    const body = (await res.json()) as {
      success: boolean;
      error: { code: string; details?: Array<{ field: string; message: string }> };
    };

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.details).toHaveLength(3);
  });

  it("deduplicates identical CSV re-uploads via deterministic idempotencyKey and returns replayed count with 200 on full replay", async () => {
    const { POST } = await import("@/app/api/orders/import/route");
    const csv = [
      "date,menu_id,qty,channel,payment_method",
      "2026-12-10,MN01,2,Dine In,cash",
      "2026-12-10,MN02,1,Take Away,qris",
    ].join("\n");

    const firstRes = await POST(
      new Request("http://localhost/api/orders/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ csv }),
      })
    );
    const firstBody = (await firstRes.json()) as {
      success: boolean;
      summary: { totalRows: number; succeeded: number; failed: number; replayed: number };
      results: Array<{ orderId?: string; idempotentReplay?: boolean }>;
    };

    expect(firstRes.status).toBe(201);
    expect(firstBody.success).toBe(true);
    expect(firstBody.summary).toEqual({
      totalRows: 2,
      succeeded: 2,
      failed: 0,
      replayed: 0,
    });

    const replayRes = await POST(
      new Request("http://localhost/api/orders/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ csv: `\uFEFF${csv.replace(/\n/g, "\r\n")}` }),
      })
    );
    const replayBody = (await replayRes.json()) as {
      success: boolean;
      summary: { totalRows: number; succeeded: number; failed: number; replayed: number };
      results: Array<{ orderId?: string; idempotentReplay?: boolean }>;
    };

    expect(replayRes.status).toBe(200);
    expect(replayBody.success).toBe(true);
    expect(replayBody.summary).toEqual({
      totalRows: 2,
      succeeded: 2,
      failed: 0,
      replayed: 2,
    });
    expect(replayBody.results.every((r) => r.idempotentReplay === true)).toBe(true);
    expect(replayBody.results.map((r) => r.orderId)).toEqual(
      firstBody.results.map((r) => r.orderId)
    );
  });
});

describe("Rate Limit Pruning & User-Scoped Chat Limiter Regression (BH-018)", () => {
  beforeEach(() => {
    resetRateLimitBuckets();
    p1MockState.user = {
      id: "USR-OWNER-01",
      username: "owner",
      fullName: "Owner BeskaBean",
      role: "owner",
    };
  });

  it("preserves per-bucket windowMs when pruning >= 500 buckets", () => {
    const t0 = 10_000;
    expect(
      checkRateLimit("long-bucket", { maxRequests: 1, windowMs: 120_000 }, t0).allowed
    ).toBe(true);

    for (let i = 0; i < 500; i++) {
      checkRateLimit(`short-${i}`, { maxRequests: 1, windowMs: 1_000 }, t0);
    }

    expect(
      checkRateLimit("short-0", { maxRequests: 1, windowMs: 1_000 }, t0 + 5_000).allowed
    ).toBe(true);
    expect(
      checkRateLimit("long-bucket", { maxRequests: 1, windowMs: 120_000 }, t0 + 5_000)
        .allowed
    ).toBe(false);
  });

  it("POST /api/ai/chat rate-limits strictly by user.id regardless of rotating X-Forwarded-For", async () => {
    const { POST } = await import("@/app/api/ai/chat/route");
    p1MockState.user = {
      id: "USR-OWNER-RATELIMIT",
      username: "owner",
      fullName: "Owner Rate",
      role: "owner",
    };

    for (let i = 0; i < 10; i++) {
      const res = await POST(
        new Request("http://localhost/api/ai/chat", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-forwarded-for": `198.51.100.${i + 1}`,
          },
          body: JSON.stringify({ message: "Stok kopi bagaimana?" }),
        })
      );
      expect(res.status).toBe(200);
    }

    const blockedRes = await POST(
      new Request("http://localhost/api/ai/chat", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.250",
        },
        body: JSON.stringify({ message: "Stok kopi bagaimana?" }),
      })
    );
    const blockedBody = (await blockedRes.json()) as {
      success: boolean;
      error: { code: string };
    };
    expect(blockedRes.status).toBe(429);
    expect(blockedBody.success).toBe(false);
    expect(blockedBody.error.code).toBe("RATE_LIMITED");
  });

  it("POST /api/orders/import rejects unknown channel strings and payloads larger than 1 MB", async () => {
    const { POST } = await import("@/app/api/orders/import/route");

    const badChannelCsv = [
      "date,menu_id,qty,channel,payment_method",
      "2026-12-10,MN01,1,GrabFood,cash",
    ].join("\n");

    const badChannelRes = await POST(
      new Request("http://localhost/api/orders/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ csv: badChannelCsv }),
      })
    );
    const badChannelBody = (await badChannelRes.json()) as {
      success: boolean;
      error: { code: string; details?: Array<{ message: string }> };
    };
    expect(badChannelRes.status).toBe(400);
    expect(badChannelBody.success).toBe(false);
    expect(badChannelBody.error.code).toBe("VALIDATION_ERROR");

    const hugeCsv = `date,menu_id,qty,channel,payment_method\n${"2026-12-10,MN01,1,Dine-in,cash\n".repeat(40_000)}`;
    const hugeRes = await POST(
      new Request("http://localhost/api/orders/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ csv: hugeCsv }),
      })
    );
    const hugeBody = (await hugeRes.json()) as {
      success: boolean;
      error: { code: string };
    };
    expect(hugeRes.status).toBe(400);
    expect(hugeBody.success).toBe(false);
    expect(hugeBody.error.code).toBe("VALIDATION_ERROR");
  });

  it("POST /api/orders/import supports RFC-4180 quoted CSV, rejects truncated rows & malformed multipart with 400", async () => {
    const { POST } = await import("@/app/api/orders/import/route");

    const quotedCsv = [
      '"date","menu_id","qty","channel","payment_method"',
      "",
      '"2026-12-10","MN01","2","Dine-in","qris"',
      "2026-12-10,MN01,1",
    ].join("\n");

    const res = await POST(
      new Request("http://localhost/api/orders/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ csv: quotedCsv }),
      })
    );
    const body = (await res.json()) as {
      success: boolean;
      summary: { succeeded: number; failed: number };
      results: Array<{ rowNumber: number; status: string }>;
    };
    expect(res.status).toBe(201);
    expect(body.summary.succeeded).toBe(1);
    expect(body.summary.failed).toBe(1);
    // Line 3 is the valid quoted row (line 2 was blank), line 4 is the truncated row
    expect(body.results[0]).toMatchObject({ rowNumber: 3, status: "success" });
    expect(body.results[1]).toMatchObject({ rowNumber: 4, status: "failed" });

    const badMultipartRes = await POST(
      new Request("http://localhost/api/orders/import", {
        method: "POST",
        headers: { "content-type": "multipart/form-data" },
        body: "not-a-valid-multipart-body",
      })
    );
    const badMultipartBody = (await badMultipartRes.json()) as {
      success: boolean;
      error: { code: string };
    };
    expect(badMultipartRes.status).toBe(400);
    expect(badMultipartBody.success).toBe(false);
    expect(badMultipartBody.error.code).toBe("VALIDATION_ERROR");
  });
});
