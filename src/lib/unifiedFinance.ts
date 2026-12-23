import {
  BankTaxBreakdown,
  Deposit,
  DepositTaxBreakdown,
  SimulationState,
  TaxBracket,
  TaxBracketDetail,
  TaxYearSettings,
  YearData,
} from '../types';
import { calculateIncomeByYears, getDepositWithheldTaxForYear } from './depositCalculations';
import {
  calculateDepositInterestTaxDetailed,
  calculateProgressiveTaxDetailed,
  getDepositTaxRegime,
} from './taxCalculator';
import { calculateIncomeSchedule } from './incomeCalculations';
import { getDefaultDepositTaxSettings } from './constants';
import { convertToRub, CurrencyRates } from '../services/currency';

interface UnifiedFinanceInput {
  selectedYear: number;
  yearData?: YearData;
  deposits: Deposit[];
  taxSettings: TaxYearSettings[];
  taxBrackets: Record<number, TaxBracket[]>;
  simulation?: SimulationState;
  includeDeposits?: boolean;
  currencyRates?: CurrencyRates | null;
  referenceDate?: Date;
}

export interface UnifiedFinanceResult {
  salaryGross: number;
  salaryTax: number;
  salaryNet: number;
  depositsIncome: number;
  depositsTax: number;
  depositsNet: number;
  taxableDepositIncome: number;
  totalDeductions: number;
  totalGross: number;
  totalTax: number;
  totalNet: number;
  effectiveRate: number;
  depositLimit: number;
  brackets: TaxBracketDetail[];
  depositTaxBreakdown: DepositTaxBreakdown;
}

function toRubIncome(amount: number, currency: string | undefined, currencyRates?: CurrencyRates | null): number {
  const normalizedCurrency = !currency || currency === '₽' ? 'RUB' : currency;
  if (normalizedCurrency === 'RUB') return amount;
  if (!currencyRates) return amount;
  return convertToRub(amount, normalizedCurrency, currencyRates);
}

export function calculateUnifiedFinance({
  selectedYear,
  yearData,
  deposits,
  taxSettings,
  taxBrackets,
  simulation,
  includeDeposits = true,
  currencyRates = null,
  referenceDate,
}: UnifiedFinanceInput): UnifiedFinanceResult {
  const yearNum = Number(selectedYear);
  const currentYearSettings =
    taxSettings.find((s) => Number(s.year) === yearNum) || getDefaultDepositTaxSettings(yearNum);
  const regime = getDepositTaxRegime(yearNum);

  let depositsIncome = 0;
  const bankAccumulator = new Map<
    string,
    { incomeRub: number; actualWithheldSum: number; hasActualEntry: boolean }
  >();

  if (includeDeposits) {
    for (const deposit of deposits) {
      if (deposit.isArchived) continue;
      const yearIncomeRaw =
        calculateIncomeByYears(deposit, referenceDate).find((yi) => Number(yi.year) === yearNum)?.income || 0;
      const yearIncomeRub = toRubIncome(yearIncomeRaw, deposit.currency, currencyRates);
      const actualWithheld = getDepositWithheldTaxForYear(deposit, yearNum, referenceDate);

      if (yearIncomeRub > 0 || actualWithheld !== undefined) {
        depositsIncome += yearIncomeRub;
        const bankName = deposit.bank || 'Неизвестный банк';
        const existing = bankAccumulator.get(bankName) || {
          incomeRub: 0,
          actualWithheldSum: 0,
          hasActualEntry: false,
        };
        existing.incomeRub += yearIncomeRub;
        if (actualWithheld !== undefined) {
          existing.actualWithheldSum += actualWithheld;
          existing.hasActualEntry = true;
        }
        bankAccumulator.set(bankName, existing);
      }
    }
  }

  const taxableDepositIncome = Math.max(0, depositsIncome - currentYearSettings.limit);

  const schedule = calculateIncomeSchedule({
    year: yearNum,
    yearData,
    taxBrackets,
    simulation,
  });

  const salaryGross = schedule.totalSalaryGross;
  const totalDeductions = schedule.totalDeductions;
  const mainTaxableBase = Math.max(0, salaryGross - totalDeductions);

  const { tax: salaryTax, brackets: salaryBrackets } = calculateProgressiveTaxDetailed(
    salaryGross,
    yearNum,
    taxBrackets,
    totalDeductions
  );

  const depositTaxDetailed = includeDeposits
    ? calculateDepositInterestTaxDetailed(taxableDepositIncome, yearNum, {
        configuredRatePercent: currentYearSettings.ndflRate,
        mainTaxableBase,
        taxBrackets,
      })
    : {
        tax: 0,
        effectiveRate: 0,
        marginalBrackets: [],
        regime,
      };

  const depositsTax = depositTaxDetailed.tax;
  const totalTax = salaryTax + depositsTax;

  // For 2027+ combined progressive regime, expose unified brackets when deposits are included
  const brackets =
    includeDeposits && regime === 'unified_2027_plus' && taxableDepositIncome > 0 && currentYearSettings.ndflRate <= 13
      ? calculateProgressiveTaxDetailed(mainTaxableBase + taxableDepositIncome, yearNum, taxBrackets, 0).brackets
      : salaryBrackets;

  // Two-stage bank withholding vs FNS reconciliation (active for 2027+, zeroed for <= 2026)
  const bankAgentRate =
    currentYearSettings.ndflRate > 13 ? currentYearSettings.ndflRate / 100 : 0.13;
  const perBank: BankTaxBreakdown[] = [];
  let totalWithheldByBanks = 0;
  let estimatedWithheldByBanks = 0;
  let hasActualWithholding = false;

  if (includeDeposits) {
    for (const [bank, acc] of bankAccumulator.entries()) {
      const estimatedWithheld =
        regime === 'unified_2027_plus'
          ? Math.round(Math.max(0, acc.incomeRub - currentYearSettings.limit) * bankAgentRate)
          : 0;
      const actualWithheld =
        regime === 'unified_2027_plus' && acc.hasActualEntry
          ? Math.round(acc.actualWithheldSum)
          : null;
      const effectiveWithheld =
        regime === 'unified_2027_plus'
          ? actualWithheld !== null
            ? actualWithheld
            : estimatedWithheld
          : 0;

      if (actualWithheld !== null) {
        hasActualWithholding = true;
      }
      totalWithheldByBanks += effectiveWithheld;
      estimatedWithheldByBanks += estimatedWithheld;

      perBank.push({
        bank,
        incomeRub: acc.incomeRub,
        estimatedWithheld,
        actualWithheld,
        effectiveWithheld,
        isActual: actualWithheld !== null,
      });
    }
    perBank.sort((a, b) => b.incomeRub - a.incomeRub);
  }

  const fnsDelta = regime === 'unified_2027_plus' ? depositsTax - totalWithheldByBanks : depositsTax;

  const depositTaxBreakdown: DepositTaxBreakdown = {
    year: yearNum,
    regime,
    limit: currentYearSettings.limit,
    taxableDepositIncome,
    mainTaxableBase,
    totalDepositTaxFNS: depositsTax,
    effectiveDepositRate: depositTaxDetailed.effectiveRate,
    marginalBrackets: depositTaxDetailed.marginalBrackets,
    totalWithheldByBanks,
    estimatedWithheldByBanks,
    hasActualWithholding,
    fnsDelta,
    paymentDeadlineYear: yearNum + 1,
    perBank,
  };

  const salaryNet = salaryGross - salaryTax;
  const depositsNet = depositsIncome - depositsTax;
  const totalGross = salaryGross + depositsIncome;
  const totalNet = salaryNet + depositsNet;
  const effectiveRate = totalGross > 0 ? (totalTax / totalGross) * 100 : 0;

  return {
    salaryGross,
    salaryTax,
    salaryNet,
    depositsIncome,
    depositsTax,
    depositsNet,
    taxableDepositIncome,
    totalDeductions,
    totalGross,
    totalTax,
    totalNet,
    effectiveRate,
    depositLimit: currentYearSettings.limit,
    brackets,
    depositTaxBreakdown,
  };
}

export interface BankWithholdingPreview {
  bankIncomeRub: number;
  depositIncomeRub: number;
  limit: number;
  rate: number;
  estimatedWithheld: number;
  otherDepositsCount: number;
}

export function estimateBankWithholdingForYear(params: {
  deposits: Deposit[];
  draftDeposit: Partial<Deposit>;
  editingDepositId?: string | number;
  year: number;
  taxSettings: TaxYearSettings[];
  currencyRates?: CurrencyRates | null;
}): BankWithholdingPreview {
  const { deposits, draftDeposit, editingDepositId, year, taxSettings, currencyRates } = params;
  const yearNum = Number(year);
  const yearSettings =
    taxSettings.find((s) => Number(s.year) === yearNum) || getDefaultDepositTaxSettings(yearNum);
  const rate = yearSettings.ndflRate > 13 ? yearSettings.ndflRate / 100 : 0.13;
  const bankName = (draftDeposit.bank || '').trim();

  if (!bankName) {
    return {
      bankIncomeRub: 0,
      depositIncomeRub: 0,
      limit: yearSettings.limit,
      rate,
      estimatedWithheld: 0,
      otherDepositsCount: 0,
    };
  }

  const normalizedBank = bankName.toLowerCase();
  const computeDepositYearIncomeRub = (d: Partial<Deposit>): number => {
    if (!d.startDate) return 0;
    const rawIncome =
      calculateIncomeByYears(d as Deposit).find((yi) => Number(yi.year) === yearNum)?.income || 0;
    if (rawIncome <= 0) return 0;
    return toRubIncome(rawIncome, d.currency || 'RUB', currencyRates);
  };

  const draftIncomeRub = draftDeposit.isArchived ? 0 : computeDepositYearIncomeRub(draftDeposit);
  let otherIncomeRub = 0;
  let otherDepositsCount = 0;

  deposits.forEach((d) => {
    if (d.isArchived) return;
    if (editingDepositId !== undefined && d.id === editingDepositId) return;
    if ((d.bank || '').trim().toLowerCase() !== normalizedBank) return;

    const incRub = computeDepositYearIncomeRub(d);
    if (incRub > 0) {
      otherIncomeRub += incRub;
      otherDepositsCount += 1;
    }
  });

  const bankIncomeRub = draftIncomeRub + otherIncomeRub;
  const estimatedWithheld =
    yearNum >= 2027 ? Math.round(Math.max(0, bankIncomeRub - yearSettings.limit) * rate) : 0;

  return {
    bankIncomeRub,
    depositIncomeRub: draftIncomeRub,
    limit: yearSettings.limit,
    rate,
    estimatedWithheld,
    otherDepositsCount,
  };
}

