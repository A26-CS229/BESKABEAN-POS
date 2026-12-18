import { expect, test, type Page } from "@playwright/test";

async function loginAs(page: Page, username: string, password: string) {
  await page.goto("/login", { waitUntil: "networkidle" });
  await page.getByLabel("Username", { exact: true }).fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: /Masuk( ke Sistem)?/i }).click();
  await expect(page).toHaveURL(/\/$/);
}

test.describe("POS Checkout, Idempotency & Core Operational Flows", () => {
  test("Kasir completes a POS checkout and receives Auto-BOM confirmation modal", async ({
    page,
  }) => {
    await loginAs(page, "kasir", process.env.SEED_KASIR_PASSWORD ?? "kasir123");

    await expect(page.getByPlaceholder(/Cari menu/i)).toBeVisible({
      timeout: 15_000,
    });

    // Click the first enabled menu card in POS grid
    const firstMenuButton = page
      .getByRole("region", { name: "Katalog menu" })
      .locator("button:not([disabled])")
      .filter({ hasText: /Rp\s/ })
      .first();
    await expect(firstMenuButton).toBeVisible();
    await firstMenuButton.click();

    // Charge order
    const chargeButton = page.getByRole("button", { name: /Bayar (QRIS|Tunai|Transfer)/i });
    await expect(chargeButton).toBeVisible();
    await chargeButton.click();

    await expect(
      page.getByRole("heading", { name: /Pembayaran diterima/i })
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: /Cetak Struk/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Salin WA/i })).toBeVisible();
    await page.getByRole("button", { name: /Pesanan Baru/i }).click();
  });

  test("POST /api/orders enforces Idempotency-Key replay and rejects excessive stock demand", async ({
    page,
  }) => {
    await loginAs(page, "developer", process.env.SEED_DEVELOPER_PASSWORD ?? "dev123");

    // 1. Idempotency replay test
    const idemKey = `e2e-idem-${Date.now()}`;
    const payload = {
      items: [{ menuItemId: "MN01", quantity: 1 }],
      paymentMethod: "qris",
      orderChannel: "Dine-in",
      discountAmount: 0,
    };

    const firstRes = await page.request.post("/api/orders", {
      headers: { "Idempotency-Key": idemKey },
      data: payload,
    });
    expect(firstRes.status()).toBe(201);
    const firstJson = (await firstRes.json()) as { order: { id: string } };

    const replayRes = await page.request.post("/api/orders", {
      headers: { "Idempotency-Key": idemKey },
      data: payload,
    });
    expect(replayRes.ok()).toBeTruthy();
    const replayJson = (await replayRes.json()) as {
      order: { id: string };
      idempotentReplay?: boolean;
    };
    expect(replayJson.order.id).toBe(firstJson.order.id);
    expect(replayJson.idempotentReplay).toBe(true);

    // 2. Insufficient stock guard test (within Zod max quantity 999)
    const hugeRes = await page.request.post("/api/orders", {
      data: {
        items: [{ menuItemId: "MN01", quantity: 999 }],
        paymentMethod: "cash",
        discountAmount: 0,
      },
    });
    expect(hugeRes.status()).toBe(400);
    const hugeJson = (await hugeRes.json()) as { error?: { code?: string } };
    expect(hugeJson.error?.code).toBe("INSUFFICIENT_STOCK");
  });

  test("Owner can inspect Forecast API and read-only Chatbot endpoint", async ({ page }) => {
    await loginAs(page, "owner", process.env.SEED_OWNER_PASSWORD ?? "owner123");

    const forecastRes = await page.request.get("/api/ai/forecast");
    expect(forecastRes.ok()).toBeTruthy();
    const forecastJson = (await forecastRes.json()) as { items?: unknown[] };
    expect(Array.isArray(forecastJson.items)).toBe(true);
    expect((forecastJson.items ?? []).length).toBeGreaterThan(0);

    const chatRes = await page.request.post("/api/ai/chat", {
      data: { message: "Bahan baku apa saja yang stoknya menipis?" },
    });
    expect(chatRes.ok()).toBeTruthy();
    const chatJson = (await chatRes.json()) as { reply?: string };
    expect(typeof chatJson.reply).toBe("string");
    expect((chatJson.reply ?? "").length).toBeGreaterThan(10);
  });
});
