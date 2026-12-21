import { logger } from '../lib/logger';
import { DepositTaxRegime, TaxBracket, TaxBracketDetail } from '../types';
import { getOfficialTaxBrackets } from './constants';

export const getDepositTaxRegime = (year: number): DepositTaxRegime => {
  if (year <= 2024) return 'isolated_pre_2025';
  if (year <= 2026) return 'isolated_2025_2026';
  return 'unified_2027_plus';
};

export const calculateProgressiveTaxDetailed = (
  gross: number, 
  year: number, 
  taxBrackets?: Record<number, TaxBracket[]>,
  deduction: number = 0
) => {
  // gross here is the main taxable income base (salary, bonuses, etc.)
  // deduction reduces the taxable base; NDFL is rounded to whole rubles per п. 6 ст. 52 НК РФ
  const safeGross = Number.isFinite(gross) ? Math.max(0, gross) : 0;
  const safeDeduction = Number.isFinite(deduction) ? Math.max(0, deduction) : 0;
  const taxableBase = Math.max(0, safeGross - safeDeduction);
  let remaining = taxableBase;
  let cumRawTax = 0;
  let prevRoundedCumTax = 0;
  const brackets: TaxBracketDetail[] = [];
  const scale = taxBrackets?.[year] || taxBrackets?.[2025] || getOfficialTaxBrackets(year);

  let previousLimit = 0;

  for (let index = 0; index < scale.length; index++) {
    const bracket = scale[index];
    const actualLimit =
      bracket.limit === null || bracket.limit === undefined || !Number.isFinite(bracket.limit)
        ? Infinity
        : bracket.limit;
    const safeRate = Number.isFinite(bracket.rate) ? Math.max(0, bracket.rate) : 0;

    if (remaining > 0) {
      const bracketSize = actualLimit === Infinity ? Infinity : Math.max(0, actualLimit - previousLimit);
      if (bracketSize > 0) {
        const amountInBracket = Math.min(remaining, bracketSize);
        cumRawTax += amountInBracket * safeRate;
        const roundedCumTax = Math.round(cumRawTax);
        const bracketTax = Math.max(0, roundedCumTax - prevRoundedCumTax);
        prevRoundedCumTax = roundedCumTax;
        brackets.push({ rate: safeRate * 100, amount: amountInBracket, tax: bracketTax, label: bracket.label });
        remaining -= amountInBracket;
      }
    }
    previousLimit = Math.max(previousLimit, actualLimit === Infinity ? previousLimit : actualLimit);
  }

  return { tax: prevRoundedCumTax, brackets };
};

/**
 * Calculates NDFL on bank deposit interest as a separate passive income tax base (п. 1.1 ст. 224 НК РФ, 2024–2026):
 * - Does NOT combine with salary/bonuses and does NOT apply main-base deductions.
 * - 2025–2026: 13% up to 2,400,000 ₽ and 15% above 2,400,000 ₽ (<= 2024: threshold 5,000,000 ₽).
 * - If the user explicitly configured a higher base rate (e.g. 15% / 30%), it is respected.
 * - Result is rounded to whole rubles per п. 6 ст. 52 НК РФ.
 */
export const calculateDepositInterestTax = (
  taxableDepositIncome: number,
  year: number,
  configuredRatePercent: number = 13
): number => {
  const safeBase = Number.isFinite(taxableDepositIncome) ? Math.max(0, taxableDepositIncome) : 0;
  if (safeBase === 0) return 0;

  const threshold = year >= 2025 ? 2_400_000 : 5_000_000;
  const normalizedRate =
    Number.isFinite(configuredRatePercent) && configuredRatePercent > 0
      ? configuredRatePercent / 100
      : 0.13;
  const baseRate = normalizedRate;
  const upperRate = Math.max(0.15, baseRate);

  const lowerPart = Math.min(safeBase, threshold);
  const upperPart = Math.max(0, safeBase - threshold);

  return Math.round(lowerPart * baseRate + upperPart * upperRate);
};

export interface DepositInterestTaxDetailedResult {
  tax: number;
  effectiveRate: number;
  marginalBrackets: TaxBracketDetail[];
  regime: DepositTaxRegime;
}

/**
 * Year-aware detailed NDFL calculator for bank deposit interest:
 * - <= 2026: isolated passive base (13% / 15%) — backward compatible.
 * - >= 2027 (ФЗ № 363-ФЗ): taxable deposit interest is stacked on top of `mainTaxableBase`
 *   (salary net of deductions) inside the unified 5-tier progressive scale (13%–22%),
 *   guaranteeing `salaryTax + depositsTax === combinedTax` with whole-ruble rounding (п. 6 ст. 52 НК РФ).
 *   If `configuredRatePercent > 13` (e.g. 30% non-resident rate), respects the explicit flat rate.
 */
export const calculateDepositInterestTaxDetailed = (
  taxableDepositIncome: number,
  year: number,
  options: {
    configuredRatePercent?: number;
    mainTaxableBase?: number;
    taxBrackets?: Record<number, TaxBracket[]>;
  } = {}
): DepositInterestTaxDetailedResult => {
  const regime = getDepositTaxRegime(year);
  const safeDepositBase = Number.isFinite(taxableDepositIncome) ? Math.max(0, taxableDepositIncome) : 0;
  const configuredRatePercent =
    options.configuredRatePercent !== undefined && Number.isFinite(options.configuredRatePercent) && options.configuredRatePercent > 0
      ? options.configuredRatePercent
      : 13;

  if (safeDepositBase === 0) {
    return {
      tax: 0,
      effectiveRate: 0,
      marginalBrackets: [],
      regime,
    };
  }

  // Legacy isolated regime (<= 2026)
  if (regime !== 'unified_2027_plus') {
    const threshold = year >= 2025 ? 2_400_000 : 5_000_000;
    const baseRate = configuredRatePercent / 100;
    const upperRate = Math.max(0.15, baseRate);
    const lowerPart = Math.min(safeDepositBase, threshold);
    const upperPart = Math.max(0, safeDepositBase - threshold);
    const totalTax = calculateDepositInterestTax(safeDepositBase, year, configuredRatePercent);

    const marginalBrackets: TaxBracketDetail[] = [];
    if (lowerPart > 0) {
      const lowerTax = upperPart > 0 ? Math.round(lowerPart * baseRate) : totalTax;
      marginalBrackets.push({
        rate: baseRate * 100,
        amount: lowerPart,
        tax: lowerTax,
        label: year >= 2025 ? 'До 2.4 млн ₽' : 'До 5 млн ₽',
      });
    }
    if (upperPart > 0) {
      const lowerTax = marginalBrackets[0]?.tax || 0;
      marginalBrackets.push({
        rate: upperRate * 100,
        amount: upperPart,
        tax: Math.max(0, totalTax - lowerTax),
        label: year >= 2025 ? 'Свыше 2.4 млн ₽' : 'Свыше 5 млн ₽',
      });
    }

    return {
      tax: totalTax,
      effectiveRate: (totalTax / safeDepositBase) * 100,
      marginalBrackets,
      regime,
    };
  }

  // 2027+ explicit flat rate override (e.g., 30% for non-residents)
  if (configuredRatePercent > 13) {
    const flatTax = Math.round(safeDepositBase * (configuredRatePercent / 100));
    return {
      tax: flatTax,
      effectiveRate: (flatTax / safeDepositBase) * 100,
      marginalBrackets: [
        {
          rate: configuredRatePercent,
          amount: safeDepositBase,
          tax: flatTax,
          label: `Ставка ${configuredRatePercent}%`,
        },
      ],
      regime,
    };
  }

  // 2027+ unified progressive scale (13%–22%) stacked on top of mainTaxableBase
  const safeMainBase = Number.isFinite(options.mainTaxableBase)
    ? Math.max(0, options.mainTaxableBase as number)
    : 0;
  const mainResult = calculateProgressiveTaxDetailed(safeMainBase, year, options.taxBrackets, 0);
  const combinedResult = calculateProgressiveTaxDetailed(
    safeMainBase + safeDepositBase,
    year,
    options.taxBrackets,
    0
  );

  const tax = Math.max(0, combinedResult.tax - mainResult.tax);
  const marginalBrackets: TaxBracketDetail[] = [];

  for (let i = 0; i < combinedResult.brackets.length; i++) {
    const combinedBracket = combinedResult.brackets[i];
    const mainBracket = mainResult.brackets[i];
    const marginalAmount = combinedBracket.amount - (mainBracket?.amount || 0);
    const marginalTax = combinedBracket.tax - (mainBracket?.tax || 0);
    if (marginalAmount > 0.005) {
      marginalBrackets.push({
        rate: combinedBracket.rate,
        amount: marginalAmount,
        tax: Math.max(0, marginalTax),
        label: combinedBracket.label,
      });
    }
  }

  return {
    tax,
    effectiveRate: (tax / safeDepositBase) * 100,
    marginalBrackets,
    regime,
  };
};

const formatterCache = new Map<string, Intl.NumberFormat>();

function getCurrencyFormatter(currency: string) {
  if (!formatterCache.has(currency)) {
    formatterCache.set(currency, new Intl.NumberFormat('ru-RU', {
      style: 'currency',
      currency: currency,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }));
  }
  return formatterCache.get(currency)!;
}

const numberFormatter = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const formatCurrency = (value: number, currencyCode: string = 'RUB') => {
  let validCurrency = currencyCode;
  
  if (validCurrency === '₽') {
    validCurrency = 'RUB'; // Map old stored values
  }

  try {
    return getCurrencyFormatter(validCurrency).format(value);
  } catch {
    logger.error('Invalid currency code:', validCurrency);
    // Fallback if the code is really invalid
    return getCurrencyFormatter('RUB').format(value);
  }
};

export const formatNumber = (value: number) => {
  return numberFormatter.format(value);
};
