import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import {
  canAccessTab,
  canManageInventory,
  canManageRecipes,
  canResetDemoData,
  canUseChatbot,
  canUsePos,
  canViewForecast,
  canViewFullOwnerDashboard,
  ROLE_ALLOWED_TABS,
  ROLE_DEFAULT_TAB,
} from "@/lib/auth/roles";
import { signSessionToken, verifySessionToken } from "@/lib/auth/session";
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
});
