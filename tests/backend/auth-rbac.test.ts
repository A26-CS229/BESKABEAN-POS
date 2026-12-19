import { beforeEach, describe, expect, it, vi } from "vitest";
import { OrderChannel, PaymentMethod } from "@/generated/prisma/enums";
import type { AuthUser } from "@/lib/auth/roles";

const authMockState = vi.hoisted(() => ({
  sessionUser: null as AuthUser | null,
  userCount: 0,
  userFindUnique: null as {
    id: string;
    username: string;
    fullName: string;
    role: string;
    passwordHash: string;
    isActive: boolean;
  } | null,
  seedUpserts: 0,
  orders: [] as Array<Record<string, unknown>>,
  orderServiceResult: null as Record<string, unknown> | null,
  cancelOrderServiceResult: null as Record<string, unknown> | null,
  completeOrderServiceResult: null as Record<string, unknown> | null,
  resetCallOrder: [] as string[],
  resetInventoryLogDeleteArgs: null as Record<string, unknown> | null,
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
    getCurrentSessionUser: vi.fn(async () => authMockState.sessionUser),
    requireAuth: vi.fn(async () => {
      if (!authMockState.sessionUser) {
        const { AppError } = await import("@/lib/api/errors");
        throw new AppError("UNAUTHORIZED", "Unauthorized", 401);
      }
      return authMockState.sessionUser;
    }),
    requireRole: vi.fn(async (allowedRoles: readonly string[]) => {
      const { AppError } = await import("@/lib/api/errors");
      if (!authMockState.sessionUser) {
        throw new AppError("UNAUTHORIZED", "Unauthorized", 401);
      }
      if (!allowedRoles.includes(authMockState.sessionUser.role)) {
        throw new AppError("FORBIDDEN", "Forbidden", 403);
      }
      return authMockState.sessionUser;
    }),
  };
});

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      count: vi.fn(async () => authMockState.userCount),
      upsert: vi.fn(async () => {
        authMockState.seedUpserts += 1;
        return {};
      }),
      findUnique: vi.fn(async () => authMockState.userFindUnique),
    },
    order: {
      count: vi.fn(async () => authMockState.orders.length),
      findMany: vi.fn(async () => authMockState.orders),
    },
    $transaction: vi.fn(async (fn?: (tx: Record<string, unknown>) => Promise<unknown>) => {
      if (typeof fn !== "function") return undefined;
      const tx = {
        inventoryLog: {
          deleteMany: vi.fn(async (args: Record<string, unknown>) => {
            authMockState.resetCallOrder.push("inventoryLog.deleteMany");
            authMockState.resetInventoryLogDeleteArgs = args;
            return { count: 0 };
          }),
        },
        order: {
          deleteMany: vi.fn(async () => {
            authMockState.resetCallOrder.push("order.deleteMany");
            return { count: 0 };
          }),
        },
        recipe: {
          deleteMany: vi.fn(async () => ({ count: 0 })),
          upsert: vi.fn(async () => ({})),
        },
        menu: {
          deleteMany: vi.fn(async () => ({ count: 0 })),
          upsert: vi.fn(async () => ({})),
        },
        ingredient: {
          deleteMany: vi.fn(async () => ({ count: 0 })),
          upsert: vi.fn(async () => ({})),
        },
      };
      return fn(tx);
    }),
  },
}));

vi.mock("@/lib/services/orderService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/services/orderService")>();
  return {
    ...actual,
    createOrderWithBomDeduction: vi.fn(async () => authMockState.orderServiceResult),
    cancelOrderWithStockRestore: vi.fn(async () => authMockState.cancelOrderServiceResult),
    completeOrderInProgress: vi.fn(async () => authMockState.completeOrderServiceResult),
  };
});
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import {
  canAccessTab,
  canCancelOrders,
  canManageInventory,
  canManageRecipes,
  canResetDemoData,
  canUseChatbot,
  canUsePos,
  canViewForecast,
  canViewFullOwnerDashboard,
  canViewMlMonitoring,
  ROLE_ALLOWED_TABS,
  ROLE_DEFAULT_TAB,
} from "@/lib/auth/roles";
import { signSessionToken, verifySessionToken } from "@/lib/auth/session";
import { checkRateLimit, resetRateLimitBuckets } from "@/lib/api/rateLimit";
import { loginSchema } from "@/lib/validation";

describe("Password Hashing (scrypt)", () => {
  it("hashes passwords with unique salts and verifies correctly", () => {
    const h1 = hashPassword("owner123");
    const h2 = hashPassword("owner123");

    expect(h1).not.toBe(h2);
    expect(h1.startsWith("scrypt$")).toBe(true);
    expect(verifyPassword("owner123", h1)).toBe(true);
    expect(verifyPassword("wrong-pass", h1)).toBe(false);
    expect(verifyPassword("owner123", "invalid-format")).toBe(false);
  });
});

describe("Signed Session Token (HMAC-SHA256 Web Crypto)", () => {
  it("signs and verifies a valid user session", async () => {
    const token = await signSessionToken({
      id: "USR-OWNER-01",
      username: "owner",
      fullName: "Anas Gilang Pratama",
      role: "owner",
    });

    const verified = await verifySessionToken(token);
    expect(verified).toEqual({
      id: "USR-OWNER-01",
      username: "owner",
      fullName: "Anas Gilang Pratama",
      role: "owner",
    });
  });

  it("rejects tampered tokens and expired tokens", async () => {
    const token = await signSessionToken({
      id: "USR-KASIR-01",
      username: "kasir",
      fullName: "Staf Kasir",
      role: "kasir",
    });

    const [payload, sig] = token.split(".");
    const tamperedPayload = btoa(
      JSON.stringify({
        sub: "USR-KASIR-01",
        username: "kasir",
        fullName: "Staf Kasir",
        role: "developer",
        exp: Math.floor(Date.now() / 1000) + 3600,
      })
    )
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

    expect(await verifySessionToken(`${tamperedPayload}.${sig}`)).toBeNull();
    expect(await verifySessionToken(`${payload}.invalidsig`)).toBeNull();

    const expiredToken = await signSessionToken(
      {
        id: "USR-DEV-01",
        username: "developer",
        fullName: "Dev",
        role: "developer",
      },
      -10
    );
    expect(await verifySessionToken(expiredToken)).toBeNull();
  });
});

describe("RBAC Access Matrix (Owner, Kasir, Developer)", () => {
  it("Owner: full access EXCEPT POS and Demo Reset", () => {
    expect(ROLE_DEFAULT_TAB.owner).toBe("dashboard");
    expect(ROLE_ALLOWED_TABS.owner).toEqual([
      "dashboard",
      "inventory",
      "recipes",
      "forecast",
      "chat",
    ]);
    expect(canAccessTab("owner", "pos")).toBe(false);
    expect(canUsePos("owner")).toBe(false);
    expect(canCancelOrders("owner")).toBe(false);
    expect(canViewFullOwnerDashboard("owner")).toBe(true);
    expect(canManageInventory("owner")).toBe(true);
    expect(canManageRecipes("owner")).toBe(true);
    expect(canViewForecast("owner")).toBe(true);
    expect(canUseChatbot("owner")).toBe(true);
    expect(canResetDemoData("owner")).toBe(false);
  });

  it("Kasir: POS + limited Dashboard Overview only", () => {
    expect(ROLE_DEFAULT_TAB.kasir).toBe("pos");
    expect(ROLE_ALLOWED_TABS.kasir).toEqual(["pos", "dashboard"]);
    expect(canAccessTab("kasir", "pos")).toBe(true);
    expect(canAccessTab("kasir", "dashboard")).toBe(true);
    expect(canAccessTab("kasir", "inventory")).toBe(false);
    expect(canAccessTab("kasir", "recipes")).toBe(false);
    expect(canAccessTab("kasir", "forecast")).toBe(false);
    expect(canAccessTab("kasir", "chat")).toBe(false);
    expect(canUsePos("kasir")).toBe(true);
    expect(canCancelOrders("kasir")).toBe(true);
    expect(canViewFullOwnerDashboard("kasir")).toBe(false);
    expect(canManageInventory("kasir")).toBe(false);
    expect(canManageRecipes("kasir")).toBe(false);
    expect(canViewForecast("kasir")).toBe(false);
    expect(canUseChatbot("kasir")).toBe(false);
    expect(canResetDemoData("kasir")).toBe(false);
  });

  it("Developer: full access to every tab and action", () => {
    expect(ROLE_DEFAULT_TAB.developer).toBe("dashboard");
    expect(ROLE_ALLOWED_TABS.developer).toEqual([
      "dashboard",
      "pos",
      "inventory",
      "recipes",
      "forecast",
      "chat",
    ]);
    expect(canUsePos("developer")).toBe(true);
    expect(canCancelOrders("developer")).toBe(true);
    expect(canViewFullOwnerDashboard("developer")).toBe(true);
    expect(canManageInventory("developer")).toBe(true);
    expect(canManageRecipes("developer")).toBe(true);
    expect(canViewForecast("developer")).toBe(true);
    expect(canUseChatbot("developer")).toBe(true);
    expect(canResetDemoData("developer")).toBe(true);
  });

  it("validates login payload with Zod", () => {
    expect(
      loginSchema.safeParse({ username: "owner", password: "owner123" }).success
    ).toBe(true);
    expect(
      loginSchema.safeParse({ username: "  ", password: "owner123" }).success
    ).toBe(false);
    expect(
      loginSchema.safeParse({ username: "owner", password: "" }).success
    ).toBe(false);
  });

  it("enforces login rate limiting after repeated attempts", () => {
    resetRateLimitBuckets();
    const cfg = { maxRequests: 15, windowMs: 60_000 };
    const key = "login:127.0.0.1:owner";
    for (let i = 0; i < 15; i++) {
      expect(checkRateLimit(key, cfg, 1_000 + i).allowed).toBe(true);
    }
    const blocked = checkRateLimit(key, cfg, 2_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    resetRateLimitBuckets();
  });

  it("fails closed in production when AUTH_SESSION_SECRET is missing or short (BH-001)", async () => {
    const prevEnv = process.env.NODE_ENV;
    const prevSecret = process.env.AUTH_SESSION_SECRET;
    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = "production";
      delete process.env.AUTH_SESSION_SECRET;
      await expect(
        signSessionToken({
          id: "USR-DEV-01",
          username: "developer",
          fullName: "Dev",
          role: "developer",
        })
      ).rejects.toThrow(/AUTH_SESSION_SECRET/);

      process.env.AUTH_SESSION_SECRET = "short-secret";
      expect(await verifySessionToken("abc.def")).toBeNull();
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv;
      if (prevSecret === undefined) {
        delete process.env.AUTH_SESSION_SECRET;
      } else {
        process.env.AUTH_SESSION_SECRET = prevSecret;
      }
    }
  });
});

describe("Production Hardening & Financial Redaction Regression (BH-008 / BH-002)", () => {
  beforeEach(() => {
    authMockState.sessionUser = null;
    authMockState.userCount = 0;
    authMockState.userFindUnique = null;
    authMockState.seedUpserts = 0;
    authMockState.orders = [];
    authMockState.orderServiceResult = null;
    authMockState.cancelOrderServiceResult = null;
    authMockState.completeOrderServiceResult = null;
    authMockState.resetCallOrder = [];
    authMockState.resetInventoryLogDeleteArgs = null;
  });

  it("BH-008: blocks POST /api/pos/reset with 403 FORBIDDEN for developer in production when ENABLE_DEMO_RESET is unset", async () => {
    const prevEnv = process.env.NODE_ENV;
    const prevReset = process.env.ENABLE_DEMO_RESET;
    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = "production";
      delete process.env.ENABLE_DEMO_RESET;
      authMockState.sessionUser = {
        id: "USR-DEV-01",
        username: "developer",
        fullName: "Developer Tim",
        role: "developer",
      };

      const { POST } = await import("@/app/api/pos/reset/route");
      const req = new Request("http://localhost/api/pos/reset", { method: "POST" });
      const res = await POST(req);
      const body = (await res.json()) as {
        success: boolean;
        error: { code: string };
      };

      expect(res.status).toBe(403);
      expect(body.success).toBe(false);
      expect(body.error.code).toBe("FORBIDDEN");
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv;
      if (prevReset === undefined) {
        delete process.env.ENABLE_DEMO_RESET;
      } else {
        process.env.ENABLE_DEMO_RESET = prevReset;
      }
    }
  });

  it("BH-008: authenticateUser() returns null without auto-seeding in production when users table is empty and SEED_*_PASSWORD is missing", async () => {
    const prevEnv = process.env.NODE_ENV;
    const prevOwnerPw = process.env.SEED_OWNER_PASSWORD;
    const prevKasirPw = process.env.SEED_KASIR_PASSWORD;
    const prevDevPw = process.env.SEED_DEVELOPER_PASSWORD;
    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = "production";
      delete process.env.SEED_OWNER_PASSWORD;
      delete process.env.SEED_KASIR_PASSWORD;
      delete process.env.SEED_DEVELOPER_PASSWORD;
      authMockState.userCount = 0;

      const { authenticateUser } = await import("@/lib/auth/defaultUsers");
      const result = await authenticateUser("owner", "owner123");

      expect(result).toBeNull();
      expect(authMockState.seedUpserts).toBe(0);
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv;
      if (prevOwnerPw === undefined) delete process.env.SEED_OWNER_PASSWORD;
      else process.env.SEED_OWNER_PASSWORD = prevOwnerPw;
      if (prevKasirPw === undefined) delete process.env.SEED_KASIR_PASSWORD;
      else process.env.SEED_KASIR_PASSWORD = prevKasirPw;
      if (prevDevPw === undefined) delete process.env.SEED_DEVELOPER_PASSWORD;
      else process.env.SEED_DEVELOPER_PASSWORD = prevDevPw;
    }
  });

  it("BH-002: redacts totalHPP, items[].hppPerUnit, and ingredients[].costPerUnit to 0 for kasir on GET and POST /api/orders", async () => {
    const now = new Date("2026-12-17T05:00:00.000Z");
    authMockState.sessionUser = {
      id: "USR-KASIR-01",
      username: "kasir",
      fullName: "Staf Kasir",
      role: "kasir",
    };
    authMockState.orders = [
      {
        id: "ORD-TEST-01",
        createdAt: now,
        orderChannel: OrderChannel.DINE_IN,
        paymentMethod: PaymentMethod.QRIS,
        cashierName: "Staf Kasir",
        discountAmount: 0,
        totalAmount: 24000,
        totalHpp: 7127.6,
        notes: null,
        items: [
          {
            id: "ITM-TEST-01",
            orderId: "ORD-TEST-01",
            menuId: "MN01",
            menuName: "Kopi Susu Beska",
            qty: 1,
            unitPrice: 24000,
            subtotal: 24000,
            hppPerUnit: 7127.6,
          },
        ],
      },
    ];
    authMockState.orderServiceResult = {
      order: {
        id: "ORD-TEST-02",
        timestamp: "2026-12-17 12:00:00",
        items: [
          {
            menuItemId: "MN01",
            menuItemName: "Kopi Susu Beska",
            quantity: 1,
            unitPrice: 24000,
            subtotal: 24000,
            hppPerUnit: 7127.6,
          },
        ],
        totalAmount: 24000,
        totalHPP: 7127.6,
        paymentMethod: "qris",
        cashierName: "Staf Kasir",
      },
      ingredients: [
        {
          id: "ING01",
          name: "Espresso Blend Beska",
          category: "coffee",
          stock: 982,
          reservedStock: 0,
          availableStock: 982,
          status: "AMAN",
          unit: "gr",
          minStock: 900,
          costPerUnit: 233.2,
          supplierLeadTimeDays: 3,
          lastRestockDate: "2026-12-17",
        },
      ],
      lowStockAlerts: [],
      idempotentReplay: false,
    };

    const { GET, POST } = await import("@/app/api/orders/route");

    const getRes = await GET(new Request("http://localhost/api/orders"));
    const getBody = (await getRes.json()) as {
      success: boolean;
      orders: Array<{
        totalHPP: number;
        items: Array<{ hppPerUnit: number }>;
      }>;
    };
    expect(getRes.status).toBe(200);
    expect(getBody.orders[0].totalHPP).toBe(0);
    expect(getBody.orders[0].items[0].hppPerUnit).toBe(0);

    const postRes = await POST(
      new Request("http://localhost/api/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          items: [{ menuItemId: "MN01", quantity: 1 }],
          paymentMethod: "qris",
        }),
      })
    );
    const postBody = (await postRes.json()) as {
      success: boolean;
      order: {
        totalHPP: number;
        items: Array<{ hppPerUnit: number }>;
      };
      ingredients: Array<{ costPerUnit: number }>;
    };
    expect(postRes.status).toBe(201);
    expect(postBody.order.totalHPP).toBe(0);
    expect(postBody.order.items[0].hppPerUnit).toBe(0);
    expect(postBody.ingredients[0].costPerUnit).toBe(0);
  });

  it("enforces server-side RBAC on POST /api/orders/[id]/cancel: allows only kasir and developer, rejects owner (403) and unauthenticated (401)", async () => {
    const cancelResultFixture = {
      order: {
        id: "ORD-VOID-01",
        status: "CANCELLED",
        timestamp: "2026-12-18 10:00:00",
        items: [
          {
            menuItemId: "MN01",
            menuItemName: "Kopi Susu Beska",
            quantity: 1,
            unitPrice: 24000,
            subtotal: 24000,
            hppPerUnit: 7127.6,
          },
        ],
        totalAmount: 24000,
        totalHPP: 7127.6,
        paymentMethod: "qris",
        cashierName: "Staf Kasir",
      },
      ingredients: [
        {
          id: "ING01",
          name: "Espresso Blend Beska",
          category: "coffee",
          stock: 1000,
          reservedStock: 0,
          availableStock: 1000,
          status: "AMAN",
          unit: "gr",
          minStock: 900,
          costPerUnit: 233.2,
          supplierLeadTimeDays: 3,
          lastRestockDate: "2026-12-18",
        },
      ],
      lowStockAlerts: [],
      restoredItems: [
        {
          ingredientId: "ING01",
          ingredientName: "Espresso Blend Beska",
          restoredQty: 18,
          unit: "gr",
        },
      ],
    };
    authMockState.cancelOrderServiceResult = cancelResultFixture;

    const { POST } = await import("@/app/api/orders/[id]/cancel/route");
    const makeCancelReq = () =>
      POST(
        new Request("http://localhost/api/orders/ORD-VOID-01/cancel", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ reason: "Salah input" }),
        }),
        { params: Promise.resolve({ id: "ORD-VOID-01" }) }
      );

    // 1. Unauthenticated -> 401
    authMockState.sessionUser = null;
    const unauthRes = await makeCancelReq();
    expect(unauthRes.status).toBe(401);

    // 2. Owner -> 403 FORBIDDEN (even via direct API call)
    authMockState.sessionUser = {
      id: "USR-OWNER-01",
      username: "owner",
      fullName: "Owner BeskaBean",
      role: "owner",
    };
    const ownerRes = await makeCancelReq();
    const ownerBody = (await ownerRes.json()) as {
      success: boolean;
      error: { code: string };
    };
    expect(ownerRes.status).toBe(403);
    expect(ownerBody.success).toBe(false);
    expect(ownerBody.error.code).toBe("FORBIDDEN");

    // 3. Kasir -> 200 OK (with HPP & costPerUnit redacted to 0)
    authMockState.sessionUser = {
      id: "USR-KASIR-01",
      username: "kasir",
      fullName: "Staf Kasir",
      role: "kasir",
    };
    const kasirRes = await makeCancelReq();
    const kasirBody = (await kasirRes.json()) as {
      success: boolean;
      order: { status: string; totalHPP: number; items: Array<{ hppPerUnit: number }> };
      ingredients: Array<{ costPerUnit: number }>;
    };
    expect(kasirRes.status).toBe(200);
    expect(kasirBody.success).toBe(true);
    expect(kasirBody.order.status).toBe("CANCELLED");
    expect(kasirBody.order.totalHPP).toBe(0);
    expect(kasirBody.order.items[0].hppPerUnit).toBe(0);
    expect(kasirBody.ingredients[0].costPerUnit).toBe(0);

    // 4. Developer -> 200 OK (full HPP & costPerUnit preserved)
    authMockState.sessionUser = {
      id: "USR-DEV-01",
      username: "developer",
      fullName: "Developer Tim",
      role: "developer",
    };
    const devRes = await makeCancelReq();
    const devBody = (await devRes.json()) as {
      success: boolean;
      order: { status: string; totalHPP: number; items: Array<{ hppPerUnit: number }> };
      ingredients: Array<{ costPerUnit: number }>;
    };
    expect(devRes.status).toBe(200);
    expect(devBody.success).toBe(true);
    expect(devBody.order.status).toBe("CANCELLED");
    expect(devBody.order.totalHPP).toBe(7127.6);
    expect(devBody.order.items[0].hppPerUnit).toBe(7127.6);
    expect(devBody.ingredients[0].costPerUnit).toBe(233.2);
  });

  it("POST /api/auth/login blocks brute-force against the same username even when X-Forwarded-For rotates", async () => {
    resetRateLimitBuckets();
    authMockState.userCount = 1;
    authMockState.userFindUnique = null;

    const { POST } = await import("@/app/api/auth/login/route");

    for (let i = 0; i < 20; i++) {
      const res = await POST(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-forwarded-for": `198.51.100.${i + 1}`,
          },
          body: JSON.stringify({ username: "owner", password: "wrong-password" }),
        })
      );
      expect(res.status).toBe(401);
    }

    const blockedRes = await POST(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.254",
        },
        body: JSON.stringify({ username: "owner", password: "wrong-password" }),
      })
    );
    const blockedBody = (await blockedRes.json()) as {
      success: boolean;
      error: { code: string };
    };
    expect(blockedRes.status).toBe(429);
    expect(blockedBody.success).toBe(false);
    expect(blockedBody.error.code).toBe("RATE_LIMITED");
    resetRateLimitBuckets();
  });

  it("enforces server-side RBAC and financial redaction on POST /api/orders/[id]/complete", async () => {
    authMockState.completeOrderServiceResult = {
      order: {
        id: "ORD-QUEUE-01",
        status: "COMPLETED",
        orderChannel: "Takeaway",
        discountAmount: 0,
        timestamp: "2026-12-18 10:00:00",
        items: [
          {
            menuItemId: "MN01",
            menuItemName: "Kopi Susu Beska",
            quantity: 1,
            unitPrice: 24000,
            subtotal: 24000,
            hppPerUnit: 7127.6,
          },
        ],
        totalAmount: 24000,
        totalHPP: 7127.6,
        paymentMethod: "qris",
        cashierName: "Staf Kasir",
      },
      ingredients: [
        {
          id: "ING01",
          name: "Espresso Blend Beska",
          category: "coffee",
          stock: 982,
          reservedStock: 0,
          availableStock: 982,
          status: "AMAN",
          unit: "gr",
          minStock: 900,
          costPerUnit: 233.2,
          supplierLeadTimeDays: 3,
          lastRestockDate: "2026-12-18",
        },
      ],
      lowStockAlerts: [],
      deductedItems: [
        {
          ingredientId: "ING01",
          ingredientName: "Espresso Blend Beska",
          deductedQty: 18,
          unit: "gr",
        },
      ],
      alreadyDeducted: false,
    };

    const { POST } = await import("@/app/api/orders/[id]/complete/route");
    const makeCompleteReq = () =>
      POST(
        new Request("http://localhost/api/orders/ORD-QUEUE-01/complete", {
          method: "POST",
        }),
        { params: Promise.resolve({ id: "ORD-QUEUE-01" }) }
      );

    // 1. Unauthenticated -> 401
    authMockState.sessionUser = null;
    expect((await makeCompleteReq()).status).toBe(401);

    // 2. Owner -> 403 FORBIDDEN
    authMockState.sessionUser = {
      id: "USR-OWNER-01",
      username: "owner",
      fullName: "Owner BeskaBean",
      role: "owner",
    };
    const ownerRes = await makeCompleteReq();
    expect(ownerRes.status).toBe(403);

    // 3. Kasir -> 200 OK with redacted HPP & costPerUnit
    authMockState.sessionUser = {
      id: "USR-KASIR-01",
      username: "kasir",
      fullName: "Staf Kasir",
      role: "kasir",
    };
    const kasirRes = await makeCompleteReq();
    const kasirBody = (await kasirRes.json()) as {
      success: boolean;
      order: { status: string; totalHPP: number; items: Array<{ hppPerUnit: number }> };
      ingredients: Array<{ costPerUnit: number }>;
    };
    expect(kasirRes.status).toBe(200);
    expect(kasirBody.success).toBe(true);
    expect(kasirBody.order.status).toBe("COMPLETED");
    expect(kasirBody.order.totalHPP).toBe(0);
    expect(kasirBody.order.items[0].hppPerUnit).toBe(0);
    expect(kasirBody.ingredients[0].costPerUnit).toBe(0);

    // 4. Developer -> 200 OK with full financials
    authMockState.sessionUser = {
      id: "USR-DEV-01",
      username: "developer",
      fullName: "Developer Tim",
      role: "developer",
    };
    const devRes = await makeCompleteReq();
    const devBody = (await devRes.json()) as {
      success: boolean;
      order: { totalHPP: number; items: Array<{ hppPerUnit: number }> };
      ingredients: Array<{ costPerUnit: number }>;
    };
    expect(devRes.status).toBe(200);
    expect(devBody.order.totalHPP).toBe(7127.6);
    expect(devBody.order.items[0].hppPerUnit).toBe(7127.6);
    expect(devBody.ingredients[0].costPerUnit).toBe(233.2);
  });

  it("POST /api/pos/reset deletes inventory_logs linked to non-baseline orders BEFORE deleting orders (ON DELETE RESTRICT safety)", async () => {
    const prevEnv = process.env.NODE_ENV;
    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = "test";
      authMockState.sessionUser = {
        id: "USR-DEV-01",
        username: "developer",
        fullName: "Developer Tim",
        role: "developer",
      };

      const { POST } = await import("@/app/api/pos/reset/route");
      const res = await POST(
        new Request("http://localhost/api/pos/reset", { method: "POST" })
      );
      expect(res.status).toBe(200);
      expect(authMockState.resetCallOrder).toEqual([
        "inventoryLog.deleteMany",
        "order.deleteMany",
      ]);

      const where = (authMockState.resetInventoryLogDeleteArgs as {
        where?: { OR?: Array<Record<string, unknown>> };
      })?.where;
      const hasReferenceOrderCleanup = Boolean(
        where?.OR?.some(
          (clause) =>
            typeof clause === "object" &&
            clause !== null &&
            "referenceOrder" in clause
        )
      );
      expect(hasReferenceOrderCleanup).toBe(true);
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv;
    }
  });
});

describe("ML Monitoring URL endpoint RBAC (GET /api/ai/monitoring)", () => {
  beforeEach(() => {
    authMockState.sessionUser = null;
  });

  it("restricts canViewMlMonitoring helper strictly to developer role", () => {
    expect(canViewMlMonitoring("developer")).toBe(true);
    expect(canViewMlMonitoring("owner")).toBe(false);
    expect(canViewMlMonitoring("kasir")).toBe(false);
  });

  it("blocks unauthenticated, kasir, and owner callers", async () => {
    const { GET } = await import("@/app/api/ai/monitoring/route");

    const unauthRes = await GET();
    expect(unauthRes.status).toBe(401);

    authMockState.sessionUser = {
      id: "USR-KASIR-01",
      username: "kasir",
      fullName: "Kasir",
      role: "kasir",
    };
    const kasirRes = await GET();
    expect(kasirRes.status).toBe(403);

    authMockState.sessionUser = {
      id: "USR-OWNER-01",
      username: "owner",
      fullName: "Owner",
      role: "owner",
    };
    const ownerRes = await GET();
    expect(ownerRes.status).toBe(403);
  });

  it("returns configured: false with private no-store header when STREAMLIT_MONITORING_URL is unset", async () => {
    const prevUrl = process.env.STREAMLIT_MONITORING_URL;
    try {
      delete process.env.STREAMLIT_MONITORING_URL;
      authMockState.sessionUser = {
        id: "USR-DEV-01",
        username: "developer",
        fullName: "Developer",
        role: "developer",
      };

      const { GET } = await import("@/app/api/ai/monitoring/route");
      const res = await GET();
      const body = (await res.json()) as {
        success: boolean;
        configured: boolean;
        embedUrl: string | null;
        externalUrl: string | null;
      };

      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(body.configured).toBe(false);
      expect(body.embedUrl).toBeNull();
      expect(body.externalUrl).toBeNull();
    } finally {
      if (prevUrl === undefined) delete process.env.STREAMLIT_MONITORING_URL;
      else process.env.STREAMLIT_MONITORING_URL = prevUrl;
    }
  });

  it("normalizes HTTPS and localhost URLs, strips credentials, and builds embed params", async () => {
    const prevUrl = process.env.STREAMLIT_MONITORING_URL;
    try {
      authMockState.sessionUser = {
        id: "USR-DEV-01",
        username: "developer",
        fullName: "Developer",
        role: "developer",
      };
      const { GET } = await import("@/app/api/ai/monitoring/route");

      process.env.STREAMLIT_MONITORING_URL =
        "https://user:secret@example-app.streamlit.app/?embed=true&sidebar=expanded";
      const res = await GET();
      const body = (await res.json()) as {
        configured: boolean;
        embedUrl: string;
        externalUrl: string;
      };
      expect(res.status).toBe(200);
      expect(body.configured).toBe(true);
      expect(body.externalUrl).toBe("https://example-app.streamlit.app/");
      expect(body.embedUrl).not.toContain("secret");

      const embedParsed = new URL(body.embedUrl);
      expect(embedParsed.searchParams.get("embed")).toBe("true");
      expect(embedParsed.searchParams.get("embedded")).toBeNull();
      expect(embedParsed.searchParams.get("sidebar")).toBe("collapsed");
      expect(embedParsed.searchParams.getAll("embed_options")).toEqual([
        "light_theme",
        "show_padding",
      ]);

      process.env.STREAMLIT_MONITORING_URL = "http://localhost:8501";
      const localRes = await GET();
      expect(localRes.status).toBe(200);
    } finally {
      if (prevUrl === undefined) delete process.env.STREAMLIT_MONITORING_URL;
      else process.env.STREAMLIT_MONITORING_URL = prevUrl;
    }
  });

  it("rejects non-HTTPS non-local or malformed URLs with 503", async () => {
    const prevUrl = process.env.STREAMLIT_MONITORING_URL;
    try {
      authMockState.sessionUser = {
        id: "USR-DEV-01",
        username: "developer",
        fullName: "Developer",
        role: "developer",
      };
      const { GET } = await import("@/app/api/ai/monitoring/route");

      for (const badUrl of [
        "not-a-url",
        "javascript:alert(1)",
        "http://evil.example.com",
      ]) {
        process.env.STREAMLIT_MONITORING_URL = badUrl;
        const res = await GET();
        expect(res.status).toBe(503);
      }
    } finally {
      if (prevUrl === undefined) delete process.env.STREAMLIT_MONITORING_URL;
      else process.env.STREAMLIT_MONITORING_URL = prevUrl;
    }
  });
});
