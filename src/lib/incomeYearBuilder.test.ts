import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildNewIncomeYear } from './helpers';
import { calculateIncomeSchedule } from './incomeCalculations';
import { YearData } from '../types';

function makeTemplateYear(overrides: Partial<YearData> = {}): YearData {
  return {
    year: 2026,
    additionalIncome: 25_000,
    bonusBase: 250_000,
    baseSalary: 250_000,
    iisContribution: 400_000,
    deductions: { social: 150_000, property: 0, standard: 16_800 },
    months: Array.from({ length: 12 }, () => ({
      normDays: 20,
      factDays: 19,
      salary: 250_000,
    })),
    quarters: [
      { bonusCoef: 0.3, bonusAmount: 75_000 },
      { bonusCoef: 0.3, bonusAmount: 75_000 },
      { bonusCoef: 0.3, bonusAmount: 75_000 },
      { bonusCoef: 0.3, bonusAmount: 75_000 },
    ],
    annualBonusCoef: 1.5,
    annualBonusAmount: 375_000,
    extraBonusAmount: 100_000,
    v2: {
      columns: [
        { id: 'c_allowance', name: 'Надбавка', type: 'rub', group: 'allowance' },
        { id: 'c_kpi', name: 'KPI', type: 'percent_base', group: 'bonus' },
      ],
      settings: {
        showMonthly: true,
        showQuarterly: true,
        showAnnual: true,
        showExtraAnnual: false,
        mainCalcType: 'percent',
        quarterCalcType: 'coef',
        annualCalcType: 'percent_annual',
        extraAnnualCalcType: 'rub',
      },
      months: Array.from({ length: 12 }, () => ({
        normDays: 20,
        factDays: 19,
        salary: 250_000,
        values: {
          system_main_bonus: 15,
          c_allowance: 20_000,
          c_kpi: 10,
        },
      })),
    },
    ...overrides,
  };
}

describe('buildNewIncomeYear', () => {
  it('inherits columns, bonus settings, and bonusBase while zeroing all amounts and applying target year calendar', () => {
    const template = makeTemplateYear();
    const norms2027 = [15, 19, 22, 22, 19, 21, 22, 22, 22, 21, 20, 22];

    const created = buildNewIncomeYear(2027, {
      customNorms: norms2027,
      templateYear: template,
    });

    assert.equal(created.year, 2027);
    assert.equal(created.bonusBase, 250_000);
    assert.equal(created.baseSalary, 250_000);

    // Structural settings & columns are deep-cloned
    assert.deepEqual(created.v2?.columns, template.v2?.columns);
    assert.notEqual(created.v2?.columns, template.v2?.columns);
    assert.notEqual(created.v2?.columns[0], template.v2?.columns[0]);
    assert.deepEqual(created.v2?.settings, template.v2?.settings);
    assert.notEqual(created.v2?.settings, template.v2?.settings);

    // Working-day norms match 2027 and monthly inputs are cleanly zeroed
    assert.deepEqual(
      created.months.map((m) => m.normDays),
      norms2027
    );
    assert.deepEqual(
      created.months.map((m) => m.factDays),
      norms2027
    );
    assert.ok(created.months.every((m) => m.salary === 0));
    assert.ok(created.v2!.months.every((m) => m.salary === 0 && Object.keys(m.values).length === 0));
    assert.deepEqual(
      created.v2!.months.map((m) => m.normDays),
      norms2027
    );

    // Bonuses, extra income, and deductions are strictly 0
    assert.equal(created.additionalIncome, 0);
    assert.equal(created.annualBonusCoef, 0);
    assert.equal(created.annualBonusAmount, 0);
    assert.equal(created.extraBonusAmount, 0);
    assert.equal(created.iisContribution, 0);
    assert.deepEqual(created.deductions, { social: 0, property: 0, standard: 0 });
    assert.ok(created.quarters.every((q) => q.bonusCoef === 0 && q.bonusAmount === 0));

    // Inherited bonusBase does NOT create phantom income in calculations
    const schedule = calculateIncomeSchedule({
      year: 2027,
      yearData: created,
      taxBrackets: {},
    });
    assert.equal(schedule.totalSalaryGross, 0);
    assert.equal(schedule.annualBonusGross, 0);
    assert.equal(schedule.extraAnnualBonusGross, 0);
  });

  it('falls back to latest non-zero monthly salary (Dec -> Jan) when template bonusBase is 0', () => {
    const months = Array.from({ length: 12 }, (_, i) => ({
      normDays: 20,
      factDays: 20,
      salary: i < 6 ? 180_000 : i < 10 ? 210_000 : 0, // latest non-zero is October (210k)
    }));
    const template = makeTemplateYear({ bonusBase: 0, baseSalary: 0, months });

    const created = buildNewIncomeYear(2027, { templateYear: template });
    assert.equal(created.bonusBase, 210_000);
    assert.equal(created.baseSalary, 210_000);
  });

  it('creates clean default structure when templateYear is missing or legacy (no v2)', () => {
    const fresh = buildNewIncomeYear(2027);
    assert.equal(fresh.year, 2027);
    assert.equal(fresh.bonusBase, 0);
    assert.deepEqual(fresh.v2?.columns, []);
    assert.deepEqual(fresh.v2?.settings, {
      showQuarterly: false,
      showAnnual: false,
      showMonthly: false,
      showExtraAnnual: false,
    });
    assert.equal(
      fresh.months.reduce((sum, m) => sum + m.normDays, 0),
      247
    );
  });
});
