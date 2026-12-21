import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateUnifiedFinance } from './unifiedFinance';
import { Deposit, TaxBracket, TaxYearSettings, YearData } from '../types';

const buildYearData = (): YearData => ({
  year: 2026,
  additionalIncome: 0,
  bonusBase: 100000,
  months: Array.from({ length: 12 }, () => ({
    normDays: 20,
    factDays: 20,
    salary: 100000
  })),
  quarters: Array.from({ length: 4 }, () => ({ bonusCoef: 0, bonusAmount: 0 })),
  annualBonusCoef: 0,
  annualBonusAmount: 0,
  extraBonusAmount: 0,
  deductions: { social: 0, property: 0, standard: 0 },
  iisContribution: 0
});

const deposit: Deposit = {
  bank: 'Test Bank',
  startDate: new Date('2026-01-01'),
  endDate: new Date('2026-12-31'),
  amount: 1_000_000,
  currency: '₽',
  rate: 10,
  formula: 'simple_days',
  isClosed: true,
  splitIncome: false
};

const taxBrackets: Record<number, TaxBracket[]> = {
  2026: [
    { limit: 1_000_000, rate: 0.1, label: '10%' },
    { limit: Infinity, rate: 0.2, label: '20%' }
  ]
};

const taxSettings: TaxYearSettings[] = [{ year: 2026, limit: 50_000, ndflRate: 13 }];

test('calculateUnifiedFinance: salary mode excludes deposits from totalGross', () => {
  const result = calculateUnifiedFinance({
    selectedYear: 2026,
    yearData: buildYearData(),
    deposits: [deposit],
    taxSettings,
    taxBrackets,
    includeDeposits: false
  });

  assert.equal(result.salaryGross, 1_200_000);
  assert.equal(result.depositsIncome, 0);
  assert.equal(result.totalGross, 1_200_000);
  assert.equal(result.taxableDepositIncome, 0);
});

test('calculateUnifiedFinance: combined mode includes deposit income and taxable base', () => {
  const result = calculateUnifiedFinance({
    selectedYear: 2026,
    yearData: buildYearData(),
    deposits: [deposit],
    taxSettings,
    taxBrackets,
    includeDeposits: true
  });

  assert.ok(result.depositsIncome > 0);
  assert.ok(result.totalGross > result.salaryGross);
  assert.ok(result.taxableDepositIncome > 0);
  assert.equal(result.depositLimit, 50_000);
});

test('calculateUnifiedFinance: deductions reduce total tax', () => {
  const base = calculateUnifiedFinance({
    selectedYear: 2026,
    yearData: buildYearData(),
    deposits: [],
    taxSettings,
    taxBrackets,
    includeDeposits: false
  });

  const withDeductions = calculateUnifiedFinance({
    selectedYear: 2026,
    yearData: {
      ...buildYearData(),
      iisContribution: 100_000,
      deductions: { social: 50_000, property: 0, standard: 0 }
    },
    deposits: [],
    taxSettings,
    taxBrackets,
    includeDeposits: false
  });

  assert.ok(withDeductions.totalTax < base.totalTax);
  assert.ok(withDeductions.totalNet > base.totalNet);
});

test('calculateUnifiedFinance: works safely when yearData is missing', () => {
  const result = calculateUnifiedFinance({
    selectedYear: 2026,
    yearData: undefined,
    deposits: [],
    taxSettings,
    taxBrackets,
    includeDeposits: false
  });

  assert.equal(result.salaryGross, 0);
  assert.equal(result.totalGross, 0);
  assert.equal(result.totalTax, 0);
  assert.equal(result.totalNet, 0);
});

test('calculateUnifiedFinance: splitIncome deposit allocates income by selected year', () => {
  const splitDeposit: Deposit = {
    ...deposit,
    startDate: new Date('2026-10-01'),
    endDate: new Date('2027-04-01'),
    splitIncome: true
  };

  const result2026 = calculateUnifiedFinance({
    selectedYear: 2026,
    yearData: buildYearData(),
    deposits: [splitDeposit],
    taxSettings,
    taxBrackets,
    includeDeposits: true
  });

  const result2027 = calculateUnifiedFinance({
    selectedYear: 2027,
    yearData: {
      ...buildYearData(),
      year: 2027
    },
    deposits: [splitDeposit],
    taxSettings: [{ year: 2027, limit: 50_000, ndflRate: 13 }],
    taxBrackets: {
      ...taxBrackets,
      2027: taxBrackets[2026]
    },
    includeDeposits: true
  });

  assert.ok(result2026.depositsIncome > 0);
  assert.ok(result2027.depositsIncome > 0);
  assert.ok(Math.abs((result2026.depositsIncome + result2027.depositsIncome) - (calculateUnifiedFinance({
    selectedYear: 2027,
    yearData: undefined,
    deposits: [{ ...splitDeposit, splitIncome: false }],
    taxSettings: [{ year: 2027, limit: 50_000, ndflRate: 13 }],
    taxBrackets: { 2027: taxBrackets[2026] },
    includeDeposits: true
  }).depositsIncome)) < 2);
});

test('calculateUnifiedFinance: taxes deposit interest separately from salary progressive brackets (Art. 224.1.1 NK RF)', () => {
  const highSalaryYearData: YearData = {
    ...buildYearData(),
    months: Array.from({ length: 12 }, () => ({
      normDays: 20,
      factDays: 20,
      salary: 500_000 // 6_000_000/yr -> well into 18% salary bracket
    }))
  };
  const brackets2026: Record<number, TaxBracket[]> = {
    2026: [
      { limit: 2_400_000, rate: 0.13, label: '13%' },
      { limit: 5_000_000, rate: 0.15, label: '15%' },
      { limit: 20_000_000, rate: 0.18, label: '18%' },
      { limit: Infinity, rate: 0.22, label: '22%' }
    ]
  };
  const salaryOnly = calculateUnifiedFinance({
    selectedYear: 2026,
    yearData: highSalaryYearData,
    deposits: [deposit],
    taxSettings: [{ year: 2026, limit: 50_000, ndflRate: 13 }],
    taxBrackets: brackets2026,
    includeDeposits: false
  });
  const combined = calculateUnifiedFinance({
    selectedYear: 2026,
    yearData: highSalaryYearData,
    deposits: [deposit],
    taxSettings: [{ year: 2026, limit: 50_000, ndflRate: 13 }],
    taxBrackets: brackets2026,
    includeDeposits: true
  });

  // Deposit interest (~100k - 50k limit = ~50k taxable) must be taxed at 13%, NOT pushed to 18% by 6M salary
  const addedDepositTax = combined.totalTax - salaryOnly.totalTax;
  assert.equal(addedDepositTax, Math.round(combined.taxableDepositIncome * 0.13));

  // Salary deductions must NOT reduce deposit interest tax
  const withHugeDeduction = calculateUnifiedFinance({
    selectedYear: 2026,
    yearData: {
      ...buildYearData(),
      months: Array.from({ length: 12 }, () => ({ normDays: 20, factDays: 20, salary: 10_000 })), // 120k salary
      iisContribution: 400_000 // exceeds salary, leaves 0 salary tax
    },
    deposits: [deposit],
    taxSettings: [{ year: 2026, limit: 50_000, ndflRate: 13 }],
    taxBrackets: brackets2026,
    includeDeposits: true
  });
  assert.equal(withHugeDeduction.totalTax, Math.round(withHugeDeduction.taxableDepositIncome * 0.13));

  // Large deposit interest (> 2.4M taxable on its own) triggers 15% on passive excess independently of salary
  const hugeDeposit: Deposit = {
    ...deposit,
    amount: 31_000_000,
    rate: 10 // ~3.1M interest
  };
  const hugeCombined = calculateUnifiedFinance({
    selectedYear: 2026,
    yearData: undefined,
    deposits: [hugeDeposit],
    taxSettings: [{ year: 2026, limit: 100_000, ndflRate: 13 }],
    taxBrackets: brackets2026,
    includeDeposits: true
  });
  const excessOver24M = hugeCombined.taxableDepositIncome - 2_400_000;
  assert.ok(excessOver24M > 0);
  assert.equal(hugeCombined.totalTax, Math.round(2_400_000 * 0.13 + excessOver24M * 0.15));
});

test('calculateUnifiedFinance (2027, 363-FZ): stacks deposit interest on top of salary and reconciles bank withholding vs FNS', () => {
  const brackets2027: Record<number, TaxBracket[]> = {
    2027: [
      { limit: 2_400_000, rate: 0.13, label: 'До 2.4 млн ₽' },
      { limit: 5_000_000, rate: 0.15, label: '2.4–5 млн ₽' },
      { limit: 20_000_000, rate: 0.18, label: '5–20 млн ₽' },
      { limit: 50_000_000, rate: 0.20, label: '20–50 млн ₽' },
      { limit: Infinity, rate: 0.22, label: 'Свыше 50 млн ₽' },
    ],
  };

  // Salary = 2_200_000, 1 bank interest = 460_000, limit = 160_000 -> taxable deposit = 300_000
  // 200_000 fits in 13% (26_000), 100_000 crosses into 15% (15_000) -> FNS deposit tax = 41_000
  // Bank withholds 13% of 300_000 = 39_000 -> FNS surcharge = 2_000
  const salary22M: YearData = {
    ...buildYearData(),
    year: 2027,
    months: Array.from({ length: 12 }, (_, idx) => ({
      normDays: 20,
      factDays: 20,
      salary: idx === 0 ? 2_200_000 : 0,
    })),
  };

  const singleBank2027: Deposit = {
    ...deposit,
    bank: 'Сбербанк',
    startDate: new Date('2027-01-01'),
    endDate: new Date('2027-12-31'),
    factIncome: 460_000,
  };

  const res = calculateUnifiedFinance({
    selectedYear: 2027,
    yearData: salary22M,
    deposits: [singleBank2027],
    taxSettings: [{ year: 2027, limit: 160_000, ndflRate: 13 }],
    taxBrackets: brackets2027,
    includeDeposits: true,
  });

  assert.equal(res.depositTaxBreakdown.regime, 'unified_2027_plus');
  assert.equal(res.taxableDepositIncome, 300_000);
  assert.equal(res.depositsTax, 41_000);
  assert.equal(res.salaryTax + res.depositsTax, res.totalTax);
  assert.equal(res.depositTaxBreakdown.totalWithheldByBanks, 39_000);
  assert.equal(res.depositTaxBreakdown.fnsDelta, 2_000);
  assert.equal(res.depositTaxBreakdown.paymentDeadlineYear, 2028);
  assert.equal(res.depositTaxBreakdown.marginalBrackets.length, 2);
  assert.equal(res.depositTaxBreakdown.marginalBrackets[0].rate, 13);
  assert.equal(res.depositTaxBreakdown.marginalBrackets[1].rate, 15);
});

test('calculateUnifiedFinance (2027, 363-FZ): multi-bank split below 160k each results in 0 bank withholding and full FNS surcharge', () => {
  const depA: Deposit = {
    ...deposit,
    bank: 'Банк А',
    startDate: new Date('2027-01-01'),
    endDate: new Date('2027-12-31'),
    factIncome: 120_000,
  };
  const depB: Deposit = {
    ...deposit,
    bank: 'Банк Б',
    startDate: new Date('2027-01-01'),
    endDate: new Date('2027-12-31'),
    factIncome: 120_000,
  };

  const res = calculateUnifiedFinance({
    selectedYear: 2027,
    yearData: { ...buildYearData(), year: 2027 }, // 1.2M salary
    deposits: [depA, depB],
    taxSettings: [{ year: 2027, limit: 160_000, ndflRate: 13 }],
    taxBrackets: {},
    includeDeposits: true,
  });

  assert.equal(res.depositsIncome, 240_000);
  assert.equal(res.taxableDepositIncome, 80_000);
  assert.equal(res.depositsTax, 10_400);
  assert.equal(res.depositTaxBreakdown.totalWithheldByBanks, 0);
  assert.equal(res.depositTaxBreakdown.fnsDelta, 10_400);
});

test('calculateUnifiedFinance (2027, 363-FZ): actual bank-withheld tax override detects ENS overpayment (negative fnsDelta) and supports per-year map', () => {
  const overWithheldDeposit: Deposit = {
    ...deposit,
    bank: 'Т-Банк',
    startDate: new Date('2027-01-01'),
    endDate: new Date('2028-12-31'),
    splitIncome: true,
    factIncome: 480_000, // ~240k per year
    withheldTaxByYear: {
      2027: 25_000, // bank over-withheld compared to ~10_400 FNS tax
      2028: 5_000,
    },
  };

  const res2027 = calculateUnifiedFinance({
    selectedYear: 2027,
    yearData: undefined,
    deposits: [overWithheldDeposit],
    taxSettings: [{ year: 2027, limit: 160_000, ndflRate: 13 }],
    taxBrackets: {},
    includeDeposits: true,
  });

  assert.equal(res2027.depositTaxBreakdown.hasActualWithholding, true);
  assert.equal(res2027.depositTaxBreakdown.totalWithheldByBanks, 25_000);
  assert.ok(res2027.depositTaxBreakdown.fnsDelta < 0);
  assert.equal(
    res2027.depositTaxBreakdown.fnsDelta,
    res2027.depositsTax - 25_000
  );

  const res2028 = calculateUnifiedFinance({
    selectedYear: 2028,
    yearData: undefined,
    deposits: [overWithheldDeposit],
    taxSettings: [{ year: 2028, limit: 160_000, ndflRate: 13 }],
    taxBrackets: {},
    includeDeposits: true,
  });
  assert.equal(res2028.depositTaxBreakdown.totalWithheldByBanks, 5_000);
});

test('calculateUnifiedFinance (2027, 363-FZ): salary deductions lower main base threshold for deposit interest without directly offsetting deposits', () => {
  const baseSalary26M: YearData = {
    ...buildYearData(),
    year: 2027,
    months: Array.from({ length: 12 }, (_, idx) => ({
      normDays: 20,
      factDays: 20,
      salary: idx === 0 ? 2_600_000 : 0,
    })),
  };

  const dep2027: Deposit = {
    ...deposit,
    startDate: new Date('2027-01-01'),
    endDate: new Date('2027-12-31'),
    factIncome: 360_000, // taxable 200_000
  };

  // Without deductions: salary 2.6M already exceeds 2.4M -> all 200k deposit base taxed at 15% = 30_000
  const noDed = calculateUnifiedFinance({
    selectedYear: 2027,
    yearData: baseSalary26M,
    deposits: [dep2027],
    taxSettings: [{ year: 2027, limit: 160_000, ndflRate: 13 }],
    taxBrackets: {},
    includeDeposits: true,
  });
  assert.equal(noDed.depositsTax, 30_000);

  // With 400k IIS deduction: main base drops to 2.2M -> all 200k deposit base fits into 13% = 26_000
  const withDed = calculateUnifiedFinance({
    selectedYear: 2027,
    yearData: { ...baseSalary26M, iisContribution: 400_000 },
    deposits: [dep2027],
    taxSettings: [{ year: 2027, limit: 160_000, ndflRate: 13 }],
    taxBrackets: {},
    includeDeposits: true,
  });
  assert.equal(withDed.depositsTax, 26_000);
});

