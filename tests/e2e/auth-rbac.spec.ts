import { expect, test, type Page } from "@playwright/test";

async function loginAs(page: Page, username: string, password: string) {
  await page.goto("/login", { waitUntil: "networkidle" });
  await page.getByLabel("Username", { exact: true }).fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: /Masuk( ke Sistem)?/i }).click();
}

test.describe("Auth & RBAC Smoke Suite (Single Coffee Shop)", () => {
  test("redirects unauthenticated visitors from / to /login", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole("heading", { name: /Selamat Datang|Masuk ke Akun Anda/i })).toBeVisible();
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
    await expect(page.getByPlaceholder(/Cari menu/i)).toBeVisible({
      timeout: 15_000,
    });

    // Owner-only tabs must not be visible in sidebar
    await expect(page.getByRole("button", { name: /Stok|Inventori/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Prediksi|Forecast/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Chatbot|Asisten/i })).toHaveCount(0);
  });

  test("Owner accesses Dashboard, Inventory, Forecast, and Chat without POS tab", async ({
    page,
  }) => {
    await loginAs(page, "owner", process.env.SEED_OWNER_PASSWORD ?? "owner123");
    await expect(page).toHaveURL(/\/$/);

    // Owner must not have POS cashier tab
    await expect(page.getByRole("button", { name: /^Kasir( POS)?$/i })).toHaveCount(0);

    // API guard check: Owner calling POST /api/orders must be rejected with 403
    const orderRes = await page.request.post("/api/orders", {
      data: {
        items: [{ menuItemId: "MN01", quantity: 1 }],
        paymentMethod: "qris",
        discountAmount: 0,
      },
    });
    expect(orderRes.status()).toBe(403);

    // API guard check: Owner calling POST /api/orders/[id]/cancel must be rejected with 403
    const cancelRes = await page.request.post("/api/orders/ORD-RBAC-CHECK/cancel", {
      data: { reason: "Direct owner attempt" },
    });
    expect(cancelRes.status()).toBe(403);
    const cancelBody = (await cancelRes.json()) as { error?: { code?: string } };
    expect(cancelBody.error?.code).toBe("FORBIDDEN");

    // UI guard check: Owner can inspect Daftar Transaksi Terbaru & reprint, but never sees Batalkan Transaksi
    const txSection = page.getByRole("region", { name: "Daftar Transaksi Terbaru" });
    await expect(txSection).toBeVisible({ timeout: 15_000 });
    const firstOrderToggle = txSection.locator("tbody tr button").first();
    await expect(firstOrderToggle).toBeVisible();
    await firstOrderToggle.click();
    await expect(txSection.getByRole("button", { name: /Cetak Ulang/i })).toBeVisible();
    await expect(txSection.getByRole("button", { name: /Batalkan Transaksi/i })).toHaveCount(0);
  });
});
