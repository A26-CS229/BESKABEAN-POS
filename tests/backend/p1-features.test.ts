import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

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
