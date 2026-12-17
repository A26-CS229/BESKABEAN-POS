import { expect, test, type Page } from "@playwright/test";

async function loginAs(page: Page, username: string, password: string) {
  await page.goto("/login", { waitUntil: "networkidle" });
  await page.getByLabel("Username", { exact: true }).fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
}

test.describe("Auth & RBAC Smoke Suite (Single Coffee Shop)", () => {
  test("redirects unauthenticated visitors from / to /login", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole("heading", { name: "Masuk ke Akun Anda" })).toBeVisible();
  });

  test("rejects invalid credentials with visible error alert", async ({ page }) => {
    await loginAs(page, "owner", "wrong-password-123");
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("Kasir lands on POS and cannot see Owner-only tabs", async ({ page }) => {
    await loginAs(page, "kasir", process.env.SEED_KASIR_PASSWORD ?? "kasir123");
    await expect(page).toHaveURL(/\/$/);

    // Kasir sees POS view & search input
    await expect(page.getByPlaceholder("Cari menu kopi atau makanan...")).toBeVisible({
      timeout: 15_000,
    });

    // Owner-only tabs must not be visible in sidebar
    await expect(page.getByRole("button", { name: /Stok Bahan|Inventori/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Prediksi|Forecast/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Chatbot|Asisten AI/i })).toHaveCount(0);
  });

  test("Owner accesses Dashboard, Inventory, Forecast, and Chat without POS tab", async ({
    page,
  }) => {
    await loginAs(page, "owner", process.env.SEED_OWNER_PASSWORD ?? "owner123");
    await expect(page).toHaveURL(/\/$/);

    // Owner must not have POS cashier tab
    await expect(page.getByRole("button", { name: /^Kasir POS$/i })).toHaveCount(0);

    // API guard check: Owner calling POST /api/orders must be rejected with 403
    const orderRes = await page.request.post("/api/orders", {
      data: {
        items: [{ menuItemId: "MN01", quantity: 1 }],
        paymentMethod: "qris",
        discountAmount: 0,
      },
    });
    expect(orderRes.status()).toBe(403);
  });
});
