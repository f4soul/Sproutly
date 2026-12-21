import { TaxBracket, TaxYearSettings } from '../types';

export const MONTH_NAMES = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'
];

export const QUARTERS = [
  { name: 'I Квартал', months: [0, 1, 2] },
  { name: 'II Квартал', months: [3, 4, 5] },
  { name: 'III Квартал', months: [6, 7, 8] },
  { name: 'IV Квартал', months: [9, 10, 11] }
];

export const DEFAULT_NORMS: Record<number, number[]> = {
  2024: [17, 20, 20, 21, 20, 19, 23, 22, 21, 23, 21, 21],
  2025: [17, 20, 21, 22, 18, 20, 23, 21, 22, 23, 19, 22],
  2026: [15, 19, 21, 22, 19, 21, 23, 21, 22, 22, 20, 22],
  2027: [15, 19, 22, 22, 19, 21, 22, 22, 22, 21, 20, 22],
};

export const DEFAULT_DEPOSIT_TAX_LIMITS: Record<number, number> = {
  2024: 210_000, // 1 000 000 ₽ × 21% (максимальная ключевая ставка ЦБ в 2024 году)
  2025: 210_000, // 1 000 000 ₽ × 21% (максимальная ключевая ставка ЦБ в 2025 году)
  2026: 160_000, // 1 000 000 ₽ × 16% (максимальная ключевая ставка ЦБ в 2026 году)
  2027: 160_000, // 1 000 000 ₽ × 16% (максимальная ключевая ставка ЦБ за 2026 год по ФЗ № 363-ФЗ)
};

export function getDefaultDepositTaxLimit(year: number): number {
  if (DEFAULT_DEPOSIT_TAX_LIMITS[year] !== undefined) {
    return DEFAULT_DEPOSIT_TAX_LIMITS[year];
  }
  if (year <= 2023) return 150_000;
  if (year <= 2025) return 210_000;
  return 160_000;
}

export function getDefaultDepositTaxSettings(year: number): TaxYearSettings {
  return {
    year: Number(year),
    limit: getDefaultDepositTaxLimit(Number(year)),
    ndflRate: 13,
  };
}

export const DEFAULT_TAX_BRACKETS: Record<number, TaxBracket[]> = {
  2024: [
    { limit: 5000000, rate: 0.13, label: 'До 5 млн ₽' },
    { limit: Infinity, rate: 0.15, label: 'Свыше 5 млн ₽' }
  ],
  2025: [
    { limit: 2400000, rate: 0.13, label: 'До 2.4 млн ₽' },
    { limit: 5000000, rate: 0.15, label: '2.4 млн – 5 млн ₽' },
    { limit: 20000000, rate: 0.18, label: '5 млн – 20 млн ₽' },
    { limit: 50000000, rate: 0.20, label: '20 млн – 50 млн ₽' },
    { limit: Infinity, rate: 0.22, label: 'Свыше 50 млн ₽' }
  ],
  2026: [
    { limit: 2400000, rate: 0.13, label: 'До 2.4 млн ₽' },
    { limit: 5000000, rate: 0.15, label: '2.4 млн – 5 млн ₽' },
    { limit: 20000000, rate: 0.18, label: '5 млн – 20 млн ₽' },
    { limit: 50000000, rate: 0.20, label: '20 млн – 50 млн ₽' },
    { limit: Infinity, rate: 0.22, label: 'Свыше 50 млн ₽' }
  ],
  2027: [
    { limit: 2400000, rate: 0.13, label: 'До 2.4 млн ₽' },
    { limit: 5000000, rate: 0.15, label: '2.4 млн – 5 млн ₽' },
    { limit: 20000000, rate: 0.18, label: '5 млн – 20 млн ₽' },
    { limit: 50000000, rate: 0.20, label: '20 млн – 50 млн ₽' },
    { limit: Infinity, rate: 0.22, label: 'Свыше 50 млн ₽' }
  ]
};

/**
 * Returns a fresh copy of the official statutory RF NDFL progressive scale (ст. 224 НК РФ) for a given year.
 * - <= 2024: 2-tier scale (13% up to 5M, 15% above 5M)
 * - >= 2025: 5-tier scale (13% / 15% / 18% / 20% / 22%)
 */
export function getOfficialTaxBrackets(year: number): TaxBracket[] {
  const source = year <= 2024 ? DEFAULT_TAX_BRACKETS[2024] : (DEFAULT_TAX_BRACKETS[year] || DEFAULT_TAX_BRACKETS[2027]);
  return source.map((b) => ({ ...b }));
}

export type AssetTabId = 'cash' | 'investments' | 'crypto';

export const DEFAULT_ASSET_TAB_ORDER: AssetTabId[] = ['cash', 'investments', 'crypto'];

export function getAssetTabOrder(stored?: AssetTabId[]): AssetTabId[] {
  if (!stored || stored.length === 0) return DEFAULT_ASSET_TAB_ORDER;
  const valid = Array.from(
    new Set(stored.filter((t): t is AssetTabId => DEFAULT_ASSET_TAB_ORDER.includes(t)))
  );
  const missing = DEFAULT_ASSET_TAB_ORDER.filter(t => !valid.includes(t));
  return [...valid, ...missing];
}

export function toggleAssetTabVisibility(
  tab: AssetTabId,
  hiddenTabs: AssetTabId[],
  hasActiveAssets: boolean
): AssetTabId[] | null {
  const isCurrentlyHidden = hiddenTabs.includes(tab);
  if (!isCurrentlyHidden && hasActiveAssets) {
    return null;
  }
  if (isCurrentlyHidden) {
    return hiddenTabs.filter((t) => t !== tab);
  }
  return [...hiddenTabs, tab];
}