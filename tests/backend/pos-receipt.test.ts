import { describe, expect, it } from "vitest";
import {
  buildReceiptHtml,
  extractCustomerNameFromNotes,
  formatReceiptWhatsApp,
} from "@/lib/pos-receipt";
import type { Order } from "@/types";

const sampleOrder: Order = {
  id: "ORD-TEST-001",
  timestamp: "18/12/2026 09:15",
  items: [
    {
      menuItemId: "MN01",
      menuItemName: "Kopi Susu Beska",
      quantity: 2,
      unitPrice: 24000,
      subtotal: 48000,
      hppPerUnit: 7500,
    },
  ],
  totalAmount: 48000,
  totalHPP: 15000,
  paymentMethod: "cash",
  cashierName: "Staf Kasir BeskaBean",
  notes: "Pelanggan: Budi Santoso [idem:abc-123]",
};

describe("POS Receipt Formatter & Thermal Print HTML", () => {
  it("extracts customer name from notes while stripping internal idempotency markers", () => {
    expect(extractCustomerNameFromNotes("Pelanggan: Budi Santoso [idem:abc-123]")).toBe(
      "Budi Santoso"
    );
    expect(extractCustomerNameFromNotes("[idem:only-key]")).toBeUndefined();
    expect(extractCustomerNameFromNotes(undefined)).toBeUndefined();
  });

  it("formats WhatsApp e-receipt text with payment details and cash change", () => {
    const text = formatReceiptWhatsApp({
      order: sampleOrder,
      orderType: "Dine In",
      cashGiven: 50000,
      cashChange: 2000,
    });

    expect(text).toContain("*BESKABEAN COFFEE ROASTERY*");
    expect(text).toContain("No. Order : ORD-TEST-001");
    expect(text).toContain("Pelanggan : Budi Santoso");
    expect(text).toContain("2x Kopi Susu Beska");
    expect(text).toContain("Metode Bayar : Tunai");
    expect(text).toContain("Tunai        : Rp 50.000");
    expect(text).toContain("Kembalian    : Rp 2.000");
    expect(text).not.toContain("[idem:");
  });

  it("builds XSS-safe 58mm and 80mm thermal HTML with reprint marker when requested", () => {
    const xssOrder: Order = {
      ...sampleOrder,
      cashierName: '<script>alert("xss")</script>',
    };
    const html58 = buildReceiptHtml(
      {
        order: xssOrder,
        customerName: "<b>Ani</b>",
        isReprint: true,
      },
      "58mm"
    );
    const html80 = buildReceiptHtml({ order: sampleOrder }, "80mm");

    expect(html58).toContain("size: 58mm auto;");
    expect(html58).toContain("*** CETAK ULANG ***");
    expect(html58).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
    expect(html58).toContain("&lt;b&gt;Ani&lt;/b&gt;");
    expect(html58).not.toContain("<script>");

    expect(html80).toContain("size: 80mm auto;");
    expect(html80).not.toContain("*** CETAK ULANG ***");
  });
});
