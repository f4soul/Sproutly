import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDepositDensity,
  calculateIncome,
  calculateIncomeByYears,
  calculateDailyIncome,
  applySavingsAccountSnapshot,
} from './depositCalculations';
import { Deposit } from '../types';

const mockDeposit = (overrides: Partial<Deposit> = {}): Deposit => ({
  bank: 'Test Bank',
  startDate: new Date('2026-01-01'),
  endDate: new Date('2026-12-31'),
  amount: 1_000_000,
  currency: '₽',
  rate: 10,
  formula: 'simple_days',
  isClosed: false,
  isArchived: false,
  splitIncome: false,
  ...overrides
});

test('calculateDepositDensity: correctly calculates amount and counters', () => {
  const deposits = [
    mockDeposit({ 
      startDate: new Date('2026-06-01'), 
      endDate: new Date('2026-06-05'),
      amount: 500_000 
    })
  ];
  
  const result = calculateDepositDensity(deposits, 2026);
  
  // Test max amount
  assert.equal(result.maxAmount, 500_000);
  
  // Test specific days
  const day1 = result.days['2026-06-01'];
  assert.equal(day1.amount, 500_000);
  assert.equal(day1.openingCount, 1);
  assert.equal(day1.maturingCount, 0);
  
  const day5 = result.days['2026-06-05'];
  assert.equal(day5.amount, 500_000);
  assert.equal(day5.openingCount, 0);
  assert.equal(day5.maturingCount, 1);
  
  const dayOut = result.days['2026-05-31'];
  assert.equal(dayOut.amount, 0);
});

test('calculateIncome: simple interest', () => {
  const deposit = mockDeposit({
    startDate: new Date('2026-01-01'),
    endDate: new Date('2026-01-31'), // 30 days
    amount: 100_000,
    rate: 10,
    formula: 'simple_days'
  });
  
  const income = calculateIncome(deposit);
  const expected = (100_000 * (10 / 100) * 30) / 365;
  assert.equal(income, expected);
});

test('calculateIncome: compound interest', () => {
  const deposit = mockDeposit({
    startDate: new Date('2026-01-01'),
    endDate: new Date('2026-02-01'), // 31 days
    amount: 100_000,
    rate: 10,
    formula: 'compound_monthly'
  });
  
  const income = calculateIncome(deposit);
  
  // New exact logic: it iterates monthly. 
  // Jan 1 to Feb 1 is exactly 1 month. 
  // Days difference = 31.
  // Period interest = (100000 * (10 / 100) * 31) / 365
  const periodInterest = (100_000 * (10 / 100) * 31) / 365;
  const expected = periodInterest; // only 1 period since we end exactly on the 1st next month
  
  assert.ok(Math.abs(income - expected) < 0.001);
});

test('calculateIncomeByYears: handles splitIncome correctly', () => {
  const deposit = mockDeposit({
    startDate: new Date('2025-12-01'),
    endDate: new Date('2026-01-31'),
    amount: 100_000,
    rate: 12,
    splitIncome: true
  });
  
  const results = calculateIncomeByYears(deposit);
  assert.equal(results.length, 2);
  assert.equal(results[0].year, 2025);
  assert.equal(results[1].year, 2026);
  
  const total = results[0].income + results[1].income;
  assert.ok(Math.abs(total - calculateIncome(deposit)) < 0.01);
});

test('calculateDailyIncome: calculates approx daily interest', () => {
  const deposit = mockDeposit({
    amount: 1_000_000,
    rate: 18.25,
  });
  const daily = calculateDailyIncome(deposit);
  const currentYear = new Date().getFullYear();
  const daysInYear = ((currentYear % 4 === 0 && currentYear % 100 !== 0) || currentYear % 400 === 0) ? 366 : 365;
  const expected = (1_000_000 * (18.25 / 100)) / daysInYear;
  assert.equal(daily, expected);
});

test('applySavingsAccountSnapshot: indefinite daily_balance freezes accrued income instead of recalculating past days', () => {
  const dec18 = new Date(2026, 11, 18); // 18.12.2026
  const dec19 = new Date(2026, 11, 19); // 19.12.2026

  const original = mockDeposit({
    bank: 'ОТП Банк',
    startDate: new Date(2026, 5, 19), // 19.06.2026
    endDate: null, // indefinite savings account
    amount: 366_121.18,
    rate: 11.5,
    formula: 'daily_balance',
  });

  const beforeTopUp = calculateIncome(original, dec18);
  assert.ok(Math.abs(beforeTopUp - 20_994.29) < 0.02);

  // User tops up to 433 788.06 on 18.12.2026
  const updated = applySavingsAccountSnapshot(
    original,
    { ...original, amount: 433_788.06 },
    dec18
  );

  // Same day after top-up: accrued income MUST remain ~20 994.29 (zero retroactive jump!)
  const sameDayAfterTopUp = calculateIncome(updated, dec18);
  assert.ok(Math.abs(sameDayAfterTopUp - beforeTopUp) < 0.001);

  // Next day (19.12.2026): adds exactly 1 day at new balance (~136.67 ₽)
  const nextDayIncome = calculateIncome(updated, dec19);
  const expectedOneDayNew = (433_788.06 * 0.115) / 365;
  assert.ok(Math.abs(nextDayIncome - (beforeTopUp + expectedOneDayNew)) < 0.001);

  // Editing again on the SAME day is idempotent
  const editedAgainSameDay = applySavingsAccountSnapshot(
    updated,
    { ...updated, amount: 440_000 },
    dec18
  );
  assert.ok(Math.abs(calculateIncome(editedAgainSameDay, dec18) - beforeTopUp) < 0.001);
});

test('applySavingsAccountSnapshot: preserves accrued income when withdrawing balance to zero and clears snapshot when switching away from savings formula', () => {
  const dec18 = new Date(2026, 11, 18);
  const original = mockDeposit({
    startDate: new Date(2026, 5, 19),
    endDate: null,
    amount: 300_000,
    rate: 12,
    formula: 'daily_balance',
  });

  const earned = calculateIncome(original, dec18);
  const zeroed = applySavingsAccountSnapshot(original, { ...original, amount: 0 }, dec18);
  assert.ok(Math.abs(calculateIncome(zeroed, new Date(2026, 11, 25)) - earned) < 0.001);

  const switchedToFixed = applySavingsAccountSnapshot(
    zeroed,
    { ...zeroed, amount: 300_000, formula: 'simple_days', endDate: new Date(2026, 11, 31) },
    dec18
  );
  assert.equal(switchedToFixed.historicalIncome, undefined);
  assert.equal(switchedToFixed.lastAmountUpdate, undefined);
});

test('calculateIncomeByYears: splits snapshotted savings account cleanly across year boundary without bleeding new balance into prior year', () => {
  const jan1_2027 = new Date(2027, 0, 1);
  const jan31_2027 = new Date(2027, 0, 31);

  const original = mockDeposit({
    startDate: new Date(2026, 11, 1), // 01.12.2026 -> 31 days in 2026
    endDate: null,
    amount: 100_000,
    rate: 12,
    formula: 'daily_balance',
    splitIncome: true,
  });

  const earned2026 = (100_000 * 0.12 * 31) / 365;
  const toppedUpJan1 = applySavingsAccountSnapshot(
    original,
    { ...original, amount: 1_000_000 },
    jan1_2027
  );

  const byYear = calculateIncomeByYears(toppedUpJan1, jan31_2027);
  assert.equal(byYear.length, 2);
  assert.equal(byYear[0].year, 2026);
  assert.equal(byYear[1].year, 2027);

  // 2026 MUST reflect only the 100k balance earned in 2026, NOT the 1M top-up in 2027
  const expected2027 = (1_000_000 * 0.12 * 30) / 365;
  assert.ok(Math.abs(byYear[0].income - earned2026) < 0.01);
  assert.ok(Math.abs(byYear[1].income - expected2027) < 0.01);
});
