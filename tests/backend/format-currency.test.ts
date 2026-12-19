import { describe, expect, it } from "vitest";
import {
  formatRibuan,
  getCursorPosForDigits,
  MAX_CASH_DIGITS,
  parseRibuanDigits,
} from "@/lib/format-currency";

describe("format-currency helpers", () => {
  it("formats IDR integers with dot thousands separators", () => {
    expect(formatRibuan(0)).toBe("0");
    expect(formatRibuan(999)).toBe("999");
    expect(formatRibuan(1000)).toBe("1.000");
    expect(formatRibuan(20000)).toBe("20.000");
    expect(formatRibuan(111111)).toBe("111.111");
    expect(formatRibuan(1250000)).toBe("1.250.000");
    expect(formatRibuan(-50000)).toBe("-50.000");
    expect(formatRibuan(Number.NaN)).toBe("0");
    expect(formatRibuan(Number.POSITIVE_INFINITY)).toBe("0");
    expect(formatRibuan("111.111")).toBe("111.111");
    expect(formatRibuan("Rp 20.000abc")).toBe("20.000");
    expect(formatRibuan("")).toBe("0");
  });

  it("parses formatted or noisy inputs into raw integers with leading zeros stripped and 10-digit cap", () => {
    expect(parseRibuanDigits("111.111")).toEqual({
      value: 111111,
      normalizedDigits: "111111",
      leadingZerosRemoved: 0,
    });
    expect(parseRibuanDigits("abc")).toEqual({
      value: 0,
      normalizedDigits: "",
      leadingZerosRemoved: 0,
    });
    expect(parseRibuanDigits("-12e3")).toEqual({
      value: 123,
      normalizedDigits: "123",
      leadingZerosRemoved: 0,
    });
    expect(parseRibuanDigits("12ab3")).toEqual({
      value: 123,
      normalizedDigits: "123",
      leadingZerosRemoved: 0,
    });
    expect(formatRibuan(parseRibuanDigits("12ab3").value)).toBe("123");
    expect(parseRibuanDigits("Rp 1.250.000")).toEqual({
      value: 1250000,
      normalizedDigits: "1250000",
      leadingZerosRemoved: 0,
    });
    expect(formatRibuan(parseRibuanDigits("Rp 1.250.000").value)).toBe("1.250.000");
    expect(parseRibuanDigits("Rp 20.000abc")).toEqual({
      value: 20000,
      normalizedDigits: "20000",
      leadingZerosRemoved: 0,
    });
    expect(parseRibuanDigits("007")).toEqual({
      value: 7,
      normalizedDigits: "7",
      leadingZerosRemoved: 2,
    });
    expect(parseRibuanDigits("000")).toEqual({
      value: 0,
      normalizedDigits: "",
      leadingZerosRemoved: 3,
    });
    expect(parseRibuanDigits("00025000")).toEqual({
      value: 25000,
      normalizedDigits: "25000",
      leadingZerosRemoved: 3,
    });
    expect(parseRibuanDigits("")).toEqual({
      value: 0,
      normalizedDigits: "",
      leadingZerosRemoved: 0,
    });

    expect(MAX_CASH_DIGITS).toBe(10);
    expect(formatRibuan(9999999999)).toBe("9.999.999.999");

    const overCap = "123456789012345";
    const parsedCap = parseRibuanDigits(overCap);
    expect(parsedCap.normalizedDigits).toHaveLength(10);
    expect(parsedCap.value).toBe(1234567890);
    expect(formatRibuan(parsedCap.value)).toBe("1.234.567.890");
  });

  it("calculates cursor position by digit count across separator shifts", () => {
    // Inserting '5' in "11|1.111" -> raw "1151.111" (3 digits before cursor) -> "1.15|1.111" (index 4)
    expect(getCursorPosForDigits("1.151.111", 3)).toBe(4);
    // Inserting at start: "1|111.111" -> "1.|111.111" (1 digit before cursor -> index 1)
    expect(getCursorPosForDigits("1.111.111", 1)).toBe(1);
    // Deleting in middle: "11|.111" (2 digits before cursor -> index 2)
    expect(getCursorPosForDigits("11.111", 2)).toBe(2);
    // Deleting after a dot: "11.1|11" (3 digits before cursor -> index 4)
    expect(getCursorPosForDigits("11.111", 3)).toBe(4);
    // Boundary cases
    expect(getCursorPosForDigits("111.111", 0)).toBe(0);
    expect(getCursorPosForDigits("", 2)).toBe(0);
    expect(getCursorPosForDigits("111.111", 10)).toBe(7);
  });

  it("keeps Kembali and Kurang calculations identical using raw integer state", () => {
    const totalAmount = 48000;

    const exact = parseRibuanDigits("48.000").value;
    expect(Math.max(0, exact - totalAmount)).toBe(0);
    expect(formatRibuan(Math.max(0, exact - totalAmount))).toBe("0");

    const overpaid = parseRibuanDigits("111.111").value;
    expect(overpaid).toBe(111111);
    expect(Math.max(0, overpaid - totalAmount)).toBe(63111);
    expect(formatRibuan(Math.max(0, overpaid - totalAmount))).toBe("63.111");

    const underpaid = parseRibuanDigits("20.000").value;
    expect(underpaid < totalAmount).toBe(true);
    expect(totalAmount - underpaid).toBe(28000);
    expect(formatRibuan(totalAmount - underpaid)).toBe("28.000");
  });
});
