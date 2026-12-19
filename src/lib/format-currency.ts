export const MAX_CASH_DIGITS = 10;

export function formatRibuan(value: number | string): string {
  let safe: number;
  if (typeof value === 'string') {
    const isNegative = value.trim().startsWith('-');
    const digits = value.replace(/\D/g, '');
    if (!digits) return '0';
    const parsed = Number(digits);
    if (!Number.isFinite(parsed)) return '0';
    safe = isNegative ? -Math.round(parsed) : Math.round(parsed);
  } else {
    safe = Number.isFinite(value) ? Math.round(value) : 0;
  }

  const sign = safe < 0 ? '-' : '';
  return `${sign}${String(Math.abs(safe)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}

export function parseRibuanDigits(rawInput: string): {
  value: number;
  normalizedDigits: string;
  leadingZerosRemoved: number;
} {
  const rawDigits = rawInput.replace(/\D/g, '');
  const withoutLeadingZeros = rawDigits.replace(/^0+/, '');
  const leadingZerosRemoved = rawDigits.length - withoutLeadingZeros.length;
  const normalizedDigits = withoutLeadingZeros.slice(0, MAX_CASH_DIGITS);
  const value = normalizedDigits ? Number(normalizedDigits) : 0;

  return { value, normalizedDigits, leadingZerosRemoved };
}

export function getCursorPosForDigits(
  formatted: string,
  targetDigitsBeforeCursor: number
): number {
  if (targetDigitsBeforeCursor <= 0 || !formatted) {
    return 0;
  }

  let seen = 0;
  for (let i = 0; i < formatted.length; i += 1) {
    if (/\d/.test(formatted[i])) {
      seen += 1;
      if (seen === targetDigitsBeforeCursor) {
        return i + 1;
      }
    }
  }

  return formatted.length;
}
