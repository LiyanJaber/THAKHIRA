export interface CurrencyConfig {
  code: string;
  symbol: string;
  name: string;
  nameAr: string;
  locale: string;
  rateFromUSD: number;
}

// Reference rates snapshot (European Central Bank & Reference Rates · 2026-12-01)
export const EXCHANGE_RATE_SOURCE = 'Reference Exchange Rates Snapshot (2026-12-01)';

export const SUPPORTED_CURRENCIES: CurrencyConfig[] = [
  { code: 'GBP', symbol: '£', name: 'British Pound', nameAr: 'جنيه إسترليني', locale: 'en-GB', rateFromUSD: 0.79 },
  { code: 'USD', symbol: '$', name: 'US Dollar', nameAr: 'دولار أمريكي', locale: 'en-US', rateFromUSD: 1.0 },
  { code: 'EUR', symbol: '€', name: 'Euro', nameAr: 'يورو', locale: 'de-DE', rateFromUSD: 0.92 },
  { code: 'AED', symbol: 'AED', name: 'UAE Dirham', nameAr: 'درهم إماراتي', locale: 'en-AE', rateFromUSD: 3.67 },
  { code: 'SAR', symbol: 'SAR', name: 'Saudi Riyal', nameAr: 'ريال سعودي', locale: 'en-SA', rateFromUSD: 3.75 },
  { code: 'CAD', symbol: 'CA$', name: 'Canadian Dollar', nameAr: 'دولار كندي', locale: 'en-CA', rateFromUSD: 1.38 },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', nameAr: 'دولار أسترالي', locale: 'en-AU', rateFromUSD: 1.52 },
  { code: 'CHF', symbol: 'CHF', name: 'Swiss Franc', nameAr: 'فرنك سويسري', locale: 'de-CH', rateFromUSD: 0.88 },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen', nameAr: 'ين ياباني', locale: 'ja-JP', rateFromUSD: 151.0 },
];

export const SUPPORTED_COUNTRIES = [
  { name: 'United Kingdom', nameAr: 'المملكة المتحدة', defaultCurrency: 'GBP' },
  { name: 'United States', nameAr: 'الولايات المتحدة', defaultCurrency: 'USD' },
  { name: 'Germany', nameAr: 'ألمانيا', defaultCurrency: 'EUR' },
  { name: 'France', nameAr: 'فرنسا', defaultCurrency: 'EUR' },
  { name: 'Netherlands', nameAr: 'هولندا', defaultCurrency: 'EUR' },
  { name: 'United Arab Emirates', nameAr: 'الإمارات العربية المتحدة', defaultCurrency: 'AED' },
  { name: 'Saudi Arabia', nameAr: 'المملكة العربية السعودية', defaultCurrency: 'SAR' },
  { name: 'Canada', nameAr: 'كندا', defaultCurrency: 'CAD' },
  { name: 'Australia', nameAr: 'أستراليا', defaultCurrency: 'AUD' },
  { name: 'Switzerland', nameAr: 'سويسرا', defaultCurrency: 'CHF' },
  { name: 'Japan', nameAr: 'اليابان', defaultCurrency: 'JPY' },
  { name: 'Other', nameAr: 'دولة أخرى', defaultCurrency: 'USD' },
];

export const TRANSACTION_CATEGORIES = [
  'Housing',
  'Utilities',
  'Groceries',
  'Dining & Restaurants',
  'Transportation',
  'Shopping',
  'Entertainment',
  'Healthcare',
  'Subscriptions',
  'Education',
  'Travel',
  'Debt & Installments',
  'Savings & Goals',
  'Salary & Income',
  'Other',
] as const;

export function getCurrencyConfig(code: string): CurrencyConfig {
  return (
    SUPPORTED_CURRENCIES.find((c) => c.code === code) ?? {
      code: 'GBP',
      symbol: '£',
      name: 'British Pound',
      nameAr: 'جنيه إسترليني',
      locale: 'en-GB',
      rateFromUSD: 0.79,
    }
  );
}

export function convertCurrency(amount: number, fromCode: string, toCode: string): number {
  if (fromCode === toCode) return amount;
  const from = getCurrencyConfig(fromCode);
  const to = getCurrencyConfig(toCode);
  const inUsd = amount / from.rateFromUSD;
  return Math.round(inUsd * to.rateFromUSD * 100) / 100;
}

export function formatMoney(
  amount: number | string,
  currencyCode = 'GBP',
  lang: 'en' | 'ar' = 'en'
): string {
  const num = typeof amount === 'string' ? Number.parseFloat(amount) : amount;
  const safeNum = Number.isFinite(num) ? num : 0;
  const cfg = getCurrencyConfig(currencyCode);
  const locale = lang === 'ar' ? 'ar-SA-u-nu-latn' : cfg.locale;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: cfg.code,
      minimumFractionDigits: cfg.code === 'JPY' ? 0 : 2,
      maximumFractionDigits: cfg.code === 'JPY' ? 0 : 2,
    }).format(safeNum);
  } catch {
    return `${cfg.symbol}${safeNum.toFixed(2)}`;
  }
}

export function formatDateLocalized(dateStr: string, lang: 'en' | 'ar' = 'en'): string {
  if (!dateStr) return '';
  const d = new Date(`${dateStr.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  try {
    return d.toLocaleDateString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

export function formatMonthYearLocalized(date: Date, lang: 'en' | 'ar' = 'en'): string {
  try {
    return date.toLocaleDateString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', {
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return date.toISOString().slice(0, 7);
  }
}
