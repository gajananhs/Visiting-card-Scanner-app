/**
 * Formats a deal value for display. Falls back to a plain number when the
 * currency code is empty or the platform does not know it.
 */
export function formatDeal(value: number | null, currency: string): string {
  if (value === null || !Number.isFinite(value)) return '';
  const code = currency.trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(code)) {
    try {
      return new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency: code,
        maximumFractionDigits: value % 1 === 0 ? 0 : 2,
      }).format(value);
    } catch {
      // Unknown currency code: fall through to the plain format.
    }
  }
  const plain = value.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return code ? `${plain} ${code}` : plain;
}

/**
 * Parses what a person types as a deal amount: "1,50,000", "1 500.50", "2500".
 * Returns null for an empty field, NaN for anything that is not a usable amount.
 */
export function parseDealInput(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  const cleaned = t.replace(/[\s,_]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return Number.NaN;
  const n = Number(cleaned);
  return n <= 999_999_999_999 ? n : Number.NaN;
}

/** Sum of deal values per currency, for pipeline totals. Rows without a value are skipped. */
export function sumDeals(items: { dealValue: number | null; dealCurrency: string }[]): { currency: string; total: number }[] {
  const by = new Map<string, number>();
  for (const i of items) {
    if (i.dealValue === null) continue;
    const k = i.dealCurrency.toUpperCase();
    by.set(k, (by.get(k) ?? 0) + i.dealValue);
  }
  return [...by.entries()].map(([currency, total]) => ({ currency, total })).sort((a, b) => b.total - a.total);
}
