import { formatDeal, parseDealInput, sumDeals } from '../format';

describe('parseDealInput', () => {
  it('accepts Indian and international grouping', () => {
    expect(parseDealInput('1,50,000')).toBe(150000);
    expect(parseDealInput('1 500.50')).toBe(1500.5);
    expect(parseDealInput('2500')).toBe(2500);
  });
  it('treats an empty field as no value', () => {
    expect(parseDealInput('  ')).toBeNull();
  });
  it('rejects negatives, text and too many decimals', () => {
    expect(parseDealInput('-5')).toBeNaN();
    expect(parseDealInput('abc')).toBeNaN();
    expect(parseDealInput('1.234')).toBeNaN();
    expect(parseDealInput('9999999999999')).toBeNaN();
  });
});

describe('formatDeal', () => {
  it('is empty without a value', () => {
    expect(formatDeal(null, 'INR')).toBe('');
  });
  it('includes the amount and currency', () => {
    const s = formatDeal(1500, 'USD');
    expect(s).toMatch(/1,?500/);
    expect(s).toMatch(/\$|USD/);
  });
  it('falls back to a plain number for odd codes', () => {
    expect(formatDeal(12, '')).toBe('12');
    expect(formatDeal(12, 'XX')).toBe('12 XX');
  });
});

describe('sumDeals', () => {
  it('totals per currency and skips empty values', () => {
    expect(
      sumDeals([
        { dealValue: 100, dealCurrency: 'inr' },
        { dealValue: 50, dealCurrency: 'INR' },
        { dealValue: null, dealCurrency: 'INR' },
        { dealValue: 10, dealCurrency: 'USD' },
      ]),
    ).toEqual([
      { currency: 'INR', total: 150 },
      { currency: 'USD', total: 10 },
    ]);
  });
});
