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
    await loginAs(page, "developer", process.env.SEED_DEVELOPER_PASSWORD ?? "developer123");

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

  test("Kasir customizes drink modifiers via Takaran modal and checks out with adjusted price and label", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await loginAs(page, "kasir", process.env.SEED_KASIR_PASSWORD ?? "kasir123");

    await expect(page.getByPlaceholder(/Cari menu/i)).toBeVisible({
      timeout: 15_000,
    });

    // Add Kopi Beska Aren (Rp 25.000, has Espresso 18gr + Susu Creamy 120ml + Gula Aren 20ml)
    const arenButton = page
      .getByRole("region", { name: "Katalog menu" })
      .locator("button:not([disabled])")
      .filter({ hasText: /Kopi Beska Aren/i })
      .first();
    await expect(arenButton).toBeVisible();
    await arenButton.click();

    const orderDock = page.getByRole("complementary", { name: "Ringkasan pesanan" });
    const takaranButton = orderDock.getByRole("button", {
      name: /Atur takaran Kopi Beska Aren/i,
    });
    await expect(takaranButton).toBeVisible();
    await takaranButton.click();

    // Verify dialog opens and Escape closes it cleanly (keyboard a11y)
    const modifierDialog = page.getByRole("dialog", { name: /Takaran: Kopi Beska Aren/i });
    await expect(modifierDialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(modifierDialog).toHaveCount(0);

    // Reopen and pick Less Sugar (25%) + Extra Shot (+50%)
    await takaranButton.click();
    await expect(modifierDialog).toBeVisible();

    const lessSugarRadio = modifierDialog.getByRole("radio", {
      name: /Less Sugar \(25%\)/i,
    });
    await expect(lessSugarRadio).toContainText(/5\s*ml/i);
    await lessSugarRadio.click();
    await expect(lessSugarRadio).toHaveAttribute("aria-checked", "true");

    const extraShotRadio = modifierDialog.getByRole("radio", {
      name: /Extra Shot \(\+50%\)/i,
    });
    await expect(extraShotRadio).toContainText(/27\s*gr/i);
    await expect(extraShotRadio).toContainText(/\+Rp 5\.000/i);
    await extraShotRadio.click();
    await expect(extraShotRadio).toHaveAttribute("aria-checked", "true");

    // Live unit price updates from Rp 25.000 -> Rp 30.000
    await expect(modifierDialog).toContainText("Rp 30.000");
    await modifierDialog.getByRole("button", { name: /Simpan Takaran/i }).click();
    await expect(modifierDialog).toHaveCount(0);

    // Verify cart shows modifier label, adjusted price, and button changed to Ubah
    await expect(orderDock).toContainText("Less Sugar 25%, Extra Shot +50%");
    await expect(orderDock).toContainText("Rp 30.000");
    await expect(orderDock.getByRole("button", { name: /Atur takaran Kopi Beska Aren/i })).toContainText(
      "Ubah"
    );

    // Checkout via QRIS
    const chargeButton = page.getByRole("button", { name: /Bayar QRIS/i });
    await expect(chargeButton).toContainText("Rp 30.000");
    await chargeButton.click();

    const receiptDialog = page.getByRole("dialog", { name: /Pembayaran diterima/i });
    await expect(receiptDialog).toBeVisible({ timeout: 15_000 });
    await expect(receiptDialog).toContainText(
      "Kopi Beska Aren (Less Sugar 25%, Extra Shot +50%)"
    );
    await expect(receiptDialog).toContainText("Rp 30.000");
    await receiptDialog.getByRole("button", { name: /Pesanan Baru/i }).click();
    await expect(receiptDialog).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
  });

  test("Dashboard Daftar Transaksi Terbaru voids order atomically, prevents 409 double-void, and restores exact modified stock", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await loginAs(page, "developer", process.env.SEED_DEVELOPER_PASSWORD ?? "developer123");

    // 1. Snapshot stock before order
    type BootstrapPayload = {
      ingredients: Array<{ id: string; stock: number }>;
    };
    const beforeRes = await page.request.get("/api/pos/bootstrap");
    expect(beforeRes.ok()).toBeTruthy();
    const beforeJson = (await beforeRes.json()) as BootstrapPayload;
    const beforeCoffee = beforeJson.ingredients.find((i) => i.id === "ING01")?.stock;
    const beforeAren = beforeJson.ingredients.find((i) => i.id === "ING04")?.stock;
    expect(typeof beforeCoffee).toBe("number");
    expect(typeof beforeAren).toBe("number");

    // 2. Create a modified drink order (MN02 Kopi Beska Aren: Less Sugar 25% -> 5ml Gula Aren, Extra Shot -> 27gr Kopi)
    const orderRes = await page.request.post("/api/orders", {
      headers: { "Idempotency-Key": `e2e-void-${Date.now()}` },
      data: {
        items: [
          {
            menuItemId: "MN02",
            quantity: 1,
            modifiers: { sweetness: "less", coffee: "extra_shot" },
          },
        ],
        paymentMethod: "qris",
        orderType: "Dine In",
        notes: "Pelanggan: E2E Void Check",
      },
    });
    expect(orderRes.status()).toBe(201);
    const createdJson = (await orderRes.json()) as {
      order: {
        id: string;
        status?: string;
        totalAmount: number;
        items: Array<{ menuItemName: string }>;
      };
    };
    const orderId = createdJson.order.id;
    expect(createdJson.order.status).toBe("COMPLETED");
    expect(createdJson.order.totalAmount).toBe(30000);
    expect(createdJson.order.items[0]?.menuItemName).toContain(
      "Less Sugar 25%, Extra Shot +50%"
    );

    // Confirm exact modified BOM deduction before voiding
    const afterOrderRes = await page.request.get("/api/pos/bootstrap");
    expect(afterOrderRes.ok()).toBeTruthy();
    const afterOrderJson = (await afterOrderRes.json()) as BootstrapPayload;
    const afterOrderCoffee = afterOrderJson.ingredients.find((i) => i.id === "ING01")?.stock ?? 0;
    const afterOrderAren = afterOrderJson.ingredients.find((i) => i.id === "ING04")?.stock ?? 0;
    expect(afterOrderCoffee).toBeCloseTo((beforeCoffee as number) - 27, 2);
    expect(afterOrderAren).toBeCloseTo((beforeAren as number) - 5, 2);

    // 3. Open Dashboard -> Daftar Transaksi Terbaru
    await page.goto("/", { waitUntil: "networkidle" });
    const txSection = page.getByRole("region", { name: "Daftar Transaksi Terbaru" });
    await expect(txSection).toBeVisible({ timeout: 15_000 });

    const orderRow = txSection.locator("tbody tr").filter({ hasText: orderId }).first();
    await expect(orderRow).toBeVisible();
    await expect(orderRow).toContainText("Selesai");

    // 4. Expand the newly created order and open Cancel modal
    await orderRow.getByRole("button", { name: orderId }).click();
    const cancelBtn = txSection.getByRole("button", { name: /Batalkan Transaksi/i });
    await expect(cancelBtn).toBeVisible();
    await cancelBtn.click();

    // Verify Escape closes modal cleanly
    const cancelDialog = page.getByRole("dialog", { name: /Batalkan Transaksi/i });
    await expect(cancelDialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(cancelDialog).toHaveCount(0);

    // 5. Reopen, fill reason, confirm cancellation
    await cancelBtn.click();
    await expect(cancelDialog).toBeVisible();
    await cancelDialog
      .getByLabel(/Alasan pembatalan/i)
      .fill("E2E batal oleh pelanggan");
    await cancelDialog
      .getByRole("button", { name: /Ya, Batalkan & Kembalikan Stok/i })
      .click();
    await expect(cancelDialog).toHaveCount(0, { timeout: 15_000 });

    // 6. Verify row status badge changes to Dibatalkan, cancel button hidden, and audit banner shown
    await expect(orderRow).toContainText("Dibatalkan");
    await expect(orderRow).toContainText("Rp 0");
    await expect(txSection.getByRole("button", { name: /Batalkan Transaksi/i })).toHaveCount(0);
    await expect(txSection).toContainText("E2E batal oleh pelanggan");

    // Verify Status filter works for Dibatalkan / Selesai / Semua
    const statusFilterGroup = txSection.getByRole("group", { name: "Saring status transaksi" });
    await statusFilterGroup.getByRole("button", { name: "Dibatalkan" }).click();
    await expect(txSection.locator("tbody tr").filter({ hasText: orderId }).first()).toBeVisible();
    await statusFilterGroup.getByRole("button", { name: "Selesai" }).click();
    await expect(txSection.locator("tbody tr").filter({ hasText: orderId })).toHaveCount(0);
    await statusFilterGroup.getByRole("button", { name: "Semua" }).click();

    // 7. Replay cancel API must return 409 CONFLICT (double-void prevented)
    const replayCancelRes = await page.request.post(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      data: { reason: "Replay attempt" },
    });
    expect(replayCancelRes.status()).toBe(409);
    const replayCancelJson = (await replayCancelRes.json()) as { error?: { code?: string } };
    expect(replayCancelJson.error?.code).toBe("CONFLICT");

    // 8. Verify ingredient stock was restored to exact pre-order levels
    const restoredRes = await page.request.get("/api/pos/bootstrap");
    expect(restoredRes.ok()).toBeTruthy();
    const restoredJson = (await restoredRes.json()) as BootstrapPayload;
    const restoredCoffee = restoredJson.ingredients.find((i) => i.id === "ING01")?.stock ?? 0;
    const restoredAren = restoredJson.ingredients.find((i) => i.id === "ING04")?.stock ?? 0;
    expect(restoredCoffee).toBeCloseTo(beforeCoffee as number, 2);
    expect(restoredAren).toBeCloseTo(beforeAren as number, 2);

    // 9. Verify zero horizontal overflow on mobile viewport (375px) for Dashboard & POS
    await page.setViewportSize({ width: 375, height: 812 });
    const dashOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(dashOverflow).toBeLessThanOrEqual(1);

    await page.getByRole("button", { name: /Buka Kasir/i }).first().click();
    await expect(page.getByPlaceholder(/Cari menu/i)).toBeVisible({ timeout: 10_000 });
    const posOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(posOverflow).toBeLessThanOrEqual(1);

    expect(consoleErrors).toEqual([]);
  });
});
