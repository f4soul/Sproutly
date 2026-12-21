import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateProgressiveTaxDetailed,
  calculateDepositInterestTax,
  calculateDepositInterestTaxDetailed,
  getDepositTaxRegime,
} from './taxCalculator';
import { TaxBracket } from '../types';

const mockBrackets: Record<number, TaxBracket[]> = {
  2025: [
    { limit: 5_000_000, rate: 0.13, label: '13%' },
    { limit: Infinity, rate: 0.15, label: '15%' }
  ],
  2026: [
    { limit: 2_400_000, rate: 0.13, label: '13%' },
    { limit: 5_000_000, rate: 0.15, label: '15%' },
    { limit: 20_000_000, rate: 0.18, label: '18%' },
    { limit: 50_000_000, rate: 0.20, label: '20%' },
    { limit: Infinity, rate: 0.22, label: '22%' }
  ]
};

test('calculateProgressiveTaxDetailed: simple 13% bracket in 2025', () => {
  const amount = 1_000_000;
  const result = calculateProgressiveTaxDetailed(amount, 2025, mockBrackets);
  
  assert.equal(result.tax, amount * 0.13);
  assert.equal(result.brackets.length, 1);
  assert.equal(result.brackets[0].rate, 13);
});

test('calculateProgressiveTaxDetailed: progressive jump in 2025 (above 5M)', () => {
  const amount = 6_000_000;
  // 5,000,000 * 0.13 = 650,000
  // 1,000,000 * 0.15 = 150,000
  // Total = 800,000
  const result = calculateProgressiveTaxDetailed(amount, 2025, mockBrackets);
  
  assert.equal(result.tax, 800_000);
  assert.equal(result.brackets.length, 2);
  assert.equal(result.brackets[1].rate, 15);
  assert.equal(result.brackets[1].tax, 150_000);
});

test('calculateProgressiveTaxDetailed: progressive scale in 2026', () => {
  const amount = 3_000_000;
  // 2,400,000 * 0.13 = 312,000
  // 600,000 * 0.15 = 90,000
  // Total = 402,000
  const result = calculateProgressiveTaxDetailed(amount, 2026, mockBrackets);
  
  assert.equal(result.tax, 402_000);
  assert.equal(result.brackets.length, 2);
  assert.equal(result.brackets[0].amount, 2_400_000);
  assert.equal(result.brackets[1].amount, 600_000);
});

test('calculateProgressiveTaxDetailed: applies deduction correctly', () => {
  const amount = 3_000_000;
  const deduction = 500_000;
  // Taxable base = 2,500_000
  // 2,400,000 * 0.13 = 312,000
  // 100,000 * 0.15 = 15,000
  // Total = 327,000
  const result = calculateProgressiveTaxDetailed(amount, 2026, mockBrackets, deduction);
  
  assert.equal(result.tax, 327_000);
});

test('calculateProgressiveTaxDetailed: treats null limit from JSON/Firestore as open-ended Infinity', () => {
  const serializedBrackets: Record<number, TaxBracket[]> = {
    2026: [
      { limit: 2_400_000, rate: 0.13, label: '13%' },
      { limit: null as unknown as number, rate: 0.15, label: '15%' }
    ]
  };
  const result = calculateProgressiveTaxDetailed(3_000_000, 2026, serializedBrackets);
  assert.equal(result.tax, 402_000);
  assert.equal(result.brackets.length, 2);
  assert.equal(result.brackets[1].amount, 600_000);
});

test('calculateProgressiveTaxDetailed: guards against non-monotonic limits, NaN, and negative inputs', () => {
  const disorderedBrackets: Record<number, TaxBracket[]> = {
    2026: [
      { limit: 5_000_000, rate: 0.13, label: '13%' },
      { limit: 3_000_000, rate: 0.15, label: '15%' },
      { limit: Infinity, rate: 0.18, label: '18%' }
    ]
  };
  const resDisordered = calculateProgressiveTaxDetailed(6_000_000, 2026, disorderedBrackets);
  // First bracket takes 5M at 13% = 650k; second bracket width clamped to 0; third takes remaining 1M at 18% = 180k
  assert.equal(resDisordered.tax, 830_000);

  assert.equal(calculateProgressiveTaxDetailed(Number.NaN, 2026, mockBrackets).tax, 0);
  assert.equal(calculateProgressiveTaxDetailed(-100_000, 2026, mockBrackets).tax, 0);
  assert.equal(calculateProgressiveTaxDetailed(1_000_000, 2026, mockBrackets, Number.NaN).tax, 130_000);
});

test('calculateProgressiveTaxDetailed: rounds NDFL to whole rubles per Art. 52.6 NK RF without bracket drift', () => {
  // 100_003 * 0.13 = 13_000.39 -> rounds down to 13_000
  assert.equal(calculateProgressiveTaxDetailed(100_003, 2026, mockBrackets).tax, 13_000);
  // 100_004 * 0.13 = 13_000.52 -> rounds up to 13_001
  assert.equal(calculateProgressiveTaxDetailed(100_004, 2026, mockBrackets).tax, 13_001);

  // Multi-bracket fractional base: 2_400_003.33 -> 2_400_000 * 0.13 (312_000) + 3.33 * 0.15 (0.4995 -> 0)
  const resLow = calculateProgressiveTaxDetailed(2_400_003.33, 2026, mockBrackets);
  assert.equal(resLow.tax, 312_000);
  assert.ok(resLow.brackets.every((b) => Number.isInteger(b.tax)));
  assert.equal(resLow.brackets.reduce((s, b) => s + b.tax, 0), resLow.tax);

  // Multi-bracket fractional base crossing >= 0.50: 2_400_004 * 0.15 excess = 0.60 -> +1 ruble
  const resHigh = calculateProgressiveTaxDetailed(2_400_004, 2026, mockBrackets);
  assert.equal(resHigh.tax, 312_001);
  assert.ok(resHigh.brackets.every((b) => Number.isInteger(b.tax)));
  assert.equal(resHigh.brackets.reduce((s, b) => s + b.tax, 0), resHigh.tax);
});

test('calculateDepositInterestTax: applies separate passive scale (2.4M in 2025+, 5M in <=2024) and whole-ruble rounding', () => {
  // 2025+ below 2.4M threshold -> 13%
  assert.equal(calculateDepositInterestTax(500_000, 2026, 13), 65_000);
  // 2025+ above 2.4M threshold -> 13% up to 2.4M (312_000) + 15% on 600k excess (90_000) = 402_000
  assert.equal(calculateDepositInterestTax(3_000_000, 2026, 13), 402_000);
  // <=2024 threshold is 5M -> 3M taxed purely at 13% (390_000); 6M -> 5M*13% + 1M*15% = 800_000
  assert.equal(calculateDepositInterestTax(3_000_000, 2024, 13), 390_000);
  assert.equal(calculateDepositInterestTax(6_000_000, 2024, 13), 800_000);
  // Explicit configured rate >= 15% is respected (never lowered)
  assert.equal(calculateDepositInterestTax(1_000_000, 2026, 15), 150_000);
  // Whole-ruble rounding on fractional deposit interest
  assert.equal(calculateDepositInterestTax(100_004, 2026, 13), 13_001);
  // Non-positive and NaN guards
  assert.equal(calculateDepositInterestTax(0, 2026, 13), 0);
  assert.equal(calculateDepositInterestTax(-50_000, 2026, 13), 0);
  assert.equal(calculateDepositInterestTax(Number.NaN, 2026, 13), 0);
});

test('getDepositTaxRegime: classifies years into <=2024, 2025-2026, and 2027+', () => {
  assert.equal(getDepositTaxRegime(2024), 'isolated_pre_2025');
  assert.equal(getDepositTaxRegime(2025), 'isolated_2025_2026');
  assert.equal(getDepositTaxRegime(2026), 'isolated_2025_2026');
  assert.equal(getDepositTaxRegime(2027), 'unified_2027_plus');
  assert.equal(getDepositTaxRegime(2028), 'unified_2027_plus');
});

test('calculateDepositInterestTaxDetailed (2027+): stacks on mainTaxableBase across 13-22% scale and supports flat >13% override', () => {
  // Salary base 2.2M + 300k taxable deposit -> 200k @ 13% (26k) + 100k @ 15% (15k) = 41_000
  const crossed = calculateDepositInterestTaxDetailed(300_000, 2027, {
    configuredRatePercent: 13,
    mainTaxableBase: 2_200_000,
  });
  assert.equal(crossed.regime, 'unified_2027_plus');
  assert.equal(crossed.tax, 41_000);
  assert.equal(crossed.marginalBrackets.length, 2);
  assert.equal(crossed.marginalBrackets[0].rate, 13);
  assert.equal(crossed.marginalBrackets[0].amount, 200_000);
  assert.equal(crossed.marginalBrackets[1].rate, 15);
  assert.equal(crossed.marginalBrackets[1].amount, 100_000);

  // High salary base 5.5M (inside 18% bracket) + 500k deposit -> taxed at 18% = 90_000
  const highTier = calculateDepositInterestTaxDetailed(500_000, 2027, {
    configuredRatePercent: 13,
    mainTaxableBase: 5_500_000,
  });
  assert.equal(highTier.tax, 90_000);
  assert.equal(highTier.marginalBrackets.length, 1);
  assert.equal(highTier.marginalBrackets[0].rate, 18);

  // Non-resident explicit flat rate (30%) bypasses resident progressive scale
  const nonResident = calculateDepositInterestTaxDetailed(500_000, 2027, {
    configuredRatePercent: 30,
    mainTaxableBase: 5_500_000,
  });
  assert.equal(nonResident.tax, 150_000);
  assert.equal(nonResident.marginalBrackets[0].rate, 30);

  // Legacy 2026 ignores mainTaxableBase completely
  const legacy2026 = calculateDepositInterestTaxDetailed(500_000, 2026, {
    configuredRatePercent: 13,
    mainTaxableBase: 5_500_000,
  });
  assert.equal(legacy2026.regime, 'isolated_2025_2026');
  assert.equal(legacy2026.tax, 65_000);
});


