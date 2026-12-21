import { differenceInDays, startOfYear, endOfYear, getYear, min, max, eachDayOfInterval } from 'date-fns';
import { Deposit, HeatmapData, DayDensity } from '../types';
import { calculateDepositInterestTax } from './taxCalculator';

export function calculateDepositDensity(deposits: Deposit[], year: number): HeatmapData {
  const startDate = startOfYear(new Date(year, 0, 1));
  const endDate = endOfYear(new Date(year, 0, 1));
  
  const days = eachDayOfInterval({ start: startDate, end: endDate });
  const heatmap: Record<string, DayDensity> = {};
  
  let globalMax = 0;
  let globalMin = Infinity;

  // Pre-parse dates and filter
  const parsedDeposits = deposits
    .filter(d => !d.isArchived)
    .map(d => {
      const dStart = new Date(d.startDate);
      dStart.setHours(0, 0, 0, 0);
      
      const dEnd = d.endDate ? new Date(d.endDate) : null;
      if (dEnd) dEnd.setHours(0, 0, 0, 0);
      
      const calcEnd = dEnd || new Date(year + 10, 0, 1);
      
      return {
        ...d,
        startTime: dStart.getTime(),
        endTime: dEnd ? dEnd.getTime() : null,
        calcEndTime: calcEnd.getTime()
      };
    })
    .filter(d => d.startTime <= endDate.getTime() && d.calcEndTime >= startDate.getTime());

  days.forEach(day => {
    const dateKey = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
    const dayTime = day.getTime();
    
    let totalAmount = 0;
    let activeCount = 0;
    let maturingCount = 0;
    let openingCount = 0;
    const maturingNames: { bank: string; amount: number }[] = [];
    const openingNames: { bank: string; amount: number }[] = [];

    parsedDeposits.forEach(d => {
      // Opening today
      if (dayTime === d.startTime) {
        openingCount++;
        openingNames.push({ bank: d.bank, amount: d.amount });
      }

      // Maturing today
      if (d.endTime && dayTime === d.endTime) {
        maturingCount++;
        maturingNames.push({ bank: d.bank, amount: d.amount });
      }

      // Is deposit active today?
      const isActive = d.endTime 
        ? dayTime >= d.startTime && dayTime <= d.endTime
        : dayTime >= d.startTime;

      if (isActive) {
        totalAmount += d.amount;
        activeCount++;
      }
    });

    heatmap[dateKey] = {
      date: dateKey,
      amount: totalAmount,
      count: activeCount,
      maturingCount,
      openingCount,
      maturingNames,
      openingNames
    };

    if (totalAmount > globalMax) globalMax = totalAmount;
    if (totalAmount > 0 && totalAmount < globalMin) globalMin = totalAmount;
  });

  return {
    days: heatmap,
    maxAmount: globalMax,
    minAmount: globalMin === Infinity ? 0 : globalMin
  };
}

export function isDepositClosed(deposit: Deposit): boolean {
  if (deposit.isClosed) return true;
  if (!deposit.endDate) return false;
  
  const end = new Date(deposit.endDate);
  end.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  return today >= end;
}

export function calculateDailyIncome(deposit: Deposit | { amount: number; rate: number }): number {
  if (!deposit.amount || !deposit.rate) return 0;
  const currentYear = new Date().getFullYear();
  const daysInYear = ((currentYear % 4 === 0 && currentYear % 100 !== 0) || currentYear % 400 === 0) ? 366 : 365;
  return (deposit.amount * (deposit.rate / 100)) / daysInYear;
}

function getDaysInYear(year: number) {
  return ((year % 4 === 0 && year % 100 !== 0) || year % 400 === 0) ? 366 : 365;
}

function calculateExactSimpleInterest(amount: number, rate: number, startDate: Date, endDate: Date): number {
  let interest = 0;
  let current = new Date(startDate);
  current.setHours(0, 0, 0, 0);

  const end = new Date(endDate);
  end.setHours(0, 0, 0, 0);

  while (current < end) {
    const year = current.getFullYear();
    const daysInYr = getDaysInYear(year);
    
    const nextYear = new Date(year + 1, 0, 1);
    const next = nextYear < end ? nextYear : end;
    
    const daysOverlapping = differenceInDays(next, current);
    interest += (amount * (rate / 100) * daysOverlapping) / daysInYr;
    
    current = next;
  }
  
  return interest;
}

function calculateExactCompoundInterest(amount: number, rate: number, startDate: Date, endDate: Date): number {
  let balance = amount;
  let current = new Date(startDate);
  current.setHours(0, 0, 0, 0);
  
  const end = new Date(endDate);
  end.setHours(0, 0, 0, 0);

  // Capitalization is usually scheduled monthly.
  while (current < end) {
    let nextMonth = new Date(current.getFullYear(), current.getMonth() + 1, current.getDate());
    
    // Some months don't have the same day (e.g. going from Jan 31 to Feb 31 -> auto rolls over to Mar 2 or 3 in JS)
    // To handle this strictly, usually banks cap at the last day of the target month.
    // But `new Date(year, month + 1, 0)` is the last day of that month.
    const expectedMonth = (current.getMonth() + 1) % 12;
    if (nextMonth.getMonth() !== expectedMonth) {
      nextMonth = new Date(current.getFullYear(), current.getMonth() + 2, 0); // last day of next month
    }
    
    if (nextMonth > end) {
      nextMonth = end;
    }

    const year = current.getFullYear();
    const nextYear = nextMonth.getFullYear();

    let periodInterest = 0;
    if (year === nextYear) {
      const days = differenceInDays(nextMonth, current);
      periodInterest = (balance * (rate / 100) * days) / getDaysInYear(year);
    } else {
      const nextYearStart = new Date(nextYear, 0, 1);
      const daysY1 = differenceInDays(nextYearStart, current);
      const daysY2 = differenceInDays(nextMonth, nextYearStart);
      periodInterest = (balance * (rate / 100) * daysY1) / getDaysInYear(year) +
                       (balance * (rate / 100) * daysY2) / getDaysInYear(nextYear);
    }

    balance += periodInterest;
    current = nextMonth;
  }

  return balance - amount;
}

export function isSavingsFormula(formula?: Deposit['formula']): boolean {
  return formula === 'daily_balance' || formula === 'min_balance';
}

function normalizeStartOfDay(date: Date | number | string): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function calculateIncome(deposit: Deposit, referenceDate: Date = new Date()): number {
  if (deposit.factIncome !== undefined && deposit.factIncome !== null) {
    return deposit.factIncome;
  }
  
  if (!deposit.startDate) return 0;
  
  const originalStartDate = normalizeStartOfDay(deposit.startDate);

  let calcStartDate = deposit.lastAmountUpdate
    ? normalizeStartOfDay(deposit.lastAmountUpdate)
    : originalStartDate;
  if (calcStartDate < originalStartDate) {
    calcStartDate = originalStartDate;
  }

  const endDate = deposit.endDate
    ? normalizeStartOfDay(deposit.endDate)
    : normalizeStartOfDay(referenceDate);
  
  const historical = deposit.historicalIncome || 0;

  if (isNaN(calcStartDate.getTime()) || isNaN(endDate.getTime())) return historical;
  
  const days = differenceInDays(endDate, calcStartDate);
  if (days <= 0) return historical;
  
  let currentIncome = 0;
  switch (deposit.formula) {
    case 'simple_days':
    case 'simple_months':
    case 'daily_balance':
    case 'min_balance':
      currentIncome = calculateExactSimpleInterest(deposit.amount, deposit.rate, calcStartDate, endDate);
      break;
    case 'compound_monthly':
      currentIncome = calculateExactCompoundInterest(deposit.amount, deposit.rate, calcStartDate, endDate);
      break;
    case '':
    default:
      currentIncome = 0;
  }
  return historical + currentIncome;
}

/**
 * Applies "bank-style" balance/rate snapshot when editing a savings account
 * (`daily_balance` or `min_balance`), freezing accrued interest up to `referenceDate`
 * so changing the balance or rate never recalculates past days retroactively.
 * Works for both indefinite (`endDate == null`) and fixed-term savings accounts.
 */
export function applySavingsAccountSnapshot(
  previousDeposit: Deposit,
  nextDeposit: Deposit,
  referenceDate: Date = new Date()
): Deposit {
  const wasSavings = isSavingsFormula(previousDeposit.formula);
  const isNowSavings = isSavingsFormula(nextDeposit.formula);

  // If formula is not a savings account or just switched to savings from a fixed deposit, clear stale snapshots
  if (!isNowSavings || !wasSavings) {
    return {
      ...nextDeposit,
      historicalIncome: undefined,
      lastAmountUpdate: undefined,
    };
  }

  const result: Deposit = { ...nextDeposit };
  const today = normalizeStartOfDay(referenceDate);
  const prevStart = previousDeposit.startDate ? normalizeStartOfDay(previousDeposit.startDate) : null;
  const nextStart = nextDeposit.startDate ? normalizeStartOfDay(nextDeposit.startDate) : null;

  // If user moved startDate past an existing snapshot, clear the invalid snapshot
  if (
    nextStart &&
    !isNaN(nextStart.getTime()) &&
    result.lastAmountUpdate &&
    nextStart.getTime() > result.lastAmountUpdate
  ) {
    result.historicalIncome = undefined;
    result.lastAmountUpdate = undefined;
  }

  const amountOrRateChanged =
    previousDeposit.amount !== nextDeposit.amount || previousDeposit.rate !== nextDeposit.rate;

  if (!amountOrRateChanged) {
    return result;
  }

  // If user explicitly edited startDate together with amount/rate, don't freeze against the old startDate
  const startDateUnchanged =
    prevStart !== null &&
    nextStart !== null &&
    !isNaN(prevStart.getTime()) &&
    !isNaN(nextStart.getTime()) &&
    prevStart.getTime() === nextStart.getTime();

  if (!startDateUnchanged || previousDeposit.isClosed) {
    return result;
  }

  const prevEnd = previousDeposit.endDate ? normalizeStartOfDay(previousDeposit.endDate) : null;
  const isIndefinite = prevEnd === null || isNaN(prevEnd.getTime());
  const isBeforeMaturation = isIndefinite || today < prevEnd;
  const hasStarted = today >= prevStart;
  const nextAmountValid = Number.isFinite(Number(nextDeposit.amount)) && Number(nextDeposit.amount) >= 0;

  if (isBeforeMaturation && hasStarted && nextAmountValid) {
    const originalIncomeUpToToday = calculateIncome(
      {
        ...previousDeposit,
        endDate: today,
        factIncome: undefined,
      },
      today
    );

    result.historicalIncome = originalIncomeUpToToday;
    result.lastAmountUpdate = today.getTime();
  }

  return result;
}

export interface YearIncome {
  year: number;
  income: number;
}

function addSegmentIncomeByYear(
  yearMap: Map<number, number>,
  segmentStart: Date,
  segmentEnd: Date,
  segmentIncome: number
): void {
  if (segmentIncome === 0) return;
  const segmentDays = differenceInDays(segmentEnd, segmentStart);
  if (segmentDays <= 0) {
    const fallbackYear = getYear(segmentEnd);
    yearMap.set(fallbackYear, (yearMap.get(fallbackYear) || 0) + segmentIncome);
    return;
  }

  const startYear = getYear(segmentStart);
  const endYear = getYear(segmentEnd);
  for (let year = startYear; year <= endYear; year++) {
    const yearStart = new Date(year, 0, 1);
    const nextYearStart = new Date(year + 1, 0, 1);
    const overlapStart = max([segmentStart, yearStart]);
    const overlapEnd = min([segmentEnd, nextYearStart]);
    const overlapDays = differenceInDays(overlapEnd, overlapStart);
    if (overlapDays > 0) {
      const share = (overlapDays / segmentDays) * segmentIncome;
      yearMap.set(year, (yearMap.get(year) || 0) + share);
    }
  }
}

export function calculateIncomeByYears(deposit: Deposit, referenceDate: Date = new Date()): YearIncome[] {
  if (!deposit.startDate) return [];
  
  const startDate = normalizeStartOfDay(deposit.startDate);
  const endDate = deposit.endDate
    ? normalizeStartOfDay(deposit.endDate)
    : normalizeStartOfDay(referenceDate);
  
  if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) return [];
  
  const totalIncome = calculateIncome(deposit, referenceDate);
  if (!deposit.splitIncome) {
    // All income belongs to the year of closing (or current year for indefinite accounts)
    return [{ year: getYear(endDate), income: totalIncome }];
  }

  const totalDays = differenceInDays(endDate, startDate);
  if (totalDays <= 0) {
    return totalIncome > 0 ? [{ year: getYear(endDate), income: totalIncome }] : [];
  }

  const yearMap = new Map<number, number>();
  const hasSnapshot =
    (deposit.factIncome === undefined || deposit.factIncome === null) &&
    Boolean(deposit.lastAmountUpdate);

  if (hasSnapshot && deposit.lastAmountUpdate) {
    const updateDate = normalizeStartOfDay(deposit.lastAmountUpdate);
    const clampedUpdate = updateDate < startDate ? startDate : updateDate > endDate ? endDate : updateDate;
    const historical = deposit.historicalIncome || 0;
    const currentPortion = totalIncome - historical;

    if (historical > 0) {
      addSegmentIncomeByYear(yearMap, startDate, clampedUpdate, historical);
    }
    if (currentPortion !== 0) {
      addSegmentIncomeByYear(yearMap, clampedUpdate, endDate, currentPortion);
    }
  } else {
    addSegmentIncomeByYear(yearMap, startDate, endDate, totalIncome);
  }

  return Array.from(yearMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([year, income]) => ({ year, income }));
}

/**
 * Returns user-entered actual NDFL withheld by the bank for a specific calendar year (2027+).
 * - Prefers `withheldTaxByYear[year]` if present.
 * - Falls back to single-value `withheldTax` only on the deposit's primary payout year
 *   (or final year of income for multi-year deposits) so it is never double-counted across years.
 */
export function getDepositWithheldTaxForYear(
  deposit: Deposit,
  year: number,
  referenceDate: Date = new Date()
): number | undefined {
  const targetYear = Number(year);
  if (!Number.isFinite(targetYear)) return undefined;

  const byYearVal = deposit.withheldTaxByYear?.[targetYear];
  if (byYearVal !== undefined && byYearVal !== null && Number.isFinite(byYearVal) && byYearVal >= 0) {
    return byYearVal;
  }

  if (
    deposit.withheldTax !== undefined &&
    deposit.withheldTax !== null &&
    Number.isFinite(deposit.withheldTax) &&
    deposit.withheldTax >= 0
  ) {
    const incomes = calculateIncomeByYears(deposit, referenceDate);
    if (incomes.length > 0) {
      const primaryYear = incomes[incomes.length - 1].year;
      if (Number(primaryYear) === targetYear) {
        return deposit.withheldTax;
      }
    } else {
      const fallbackDate = deposit.endDate ? normalizeStartOfDay(deposit.endDate) : normalizeStartOfDay(referenceDate);
      if (!isNaN(fallbackDate.getTime()) && getYear(fallbackDate) === targetYear) {
        return deposit.withheldTax;
      }
    }
  }

  return undefined;
}

export function calculateTax(
  totalIncome: number,
  limit: number,
  rate: number,
  year: number = 2025
): number {
  const taxableBase = Math.max(0, totalIncome - limit);
  return calculateDepositInterestTax(taxableBase, year, rate);
}
