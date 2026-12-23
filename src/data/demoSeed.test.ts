import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoSeedBundle } from './demoSeed';
import { DEMO_SEED_VERSION, DEMO_USER_ID } from '../config/db/mode';
import { calculateUnifiedFinance, estimateBankWithholdingForYear } from '../lib/unifiedFinance';
import { BANKS, DEFAULT_BANK_ICON, resolveBankDetails as getBankDetails } from '../lib/banksCatalog';

describe('buildDemoSeedBundle', () => {
  const fixedRefDate = new Date(2026, 11, 21); // 2026-12-21

  it('builds a complete, consistent 2024–2027 dataset using only real built-in banks', () => {
    const bundle = buildDemoSeedBundle({ referenceDate: fixedRefDate, theme: 'dark' });

    assert.equal(bundle.appSettings.userId, DEMO_USER_ID);
    assert.equal(bundle.appSettings.theme, 'dark');
    assert.equal(bundle.appSettings.demoSeedVersion, DEMO_SEED_VERSION);
    assert.equal(bundle.appSettings.tourCompleted, true);
    assert.equal(bundle.appSettings.tourCompletedAssets, true);
    assert.equal(bundle.appSettings.tourCompletedIncome, true);

    assert.equal(bundle.banks.length, 0, 'Demo seed should not define fictional custom banks');
    const builtInNames = new Set(BANKS.map((b) => b.name));
    for (const d of bundle.deposits) {
      assert.ok(builtInNames.has(d.bank), `Expected real built-in bank, got: ${d.bank}`);
    }

    assert.ok(bundle.deposits.length >= 20, `Expected enriched dataset >= 20 deposits, got ${bundle.deposits.length}`);
    const archived = bundle.deposits.filter((d) => d.isArchived === 1);
    assert.equal(archived.length, 2);
    assert.ok(archived.some((d) => d.bank === 'МКБ'));

    const formulas = new Set(bundle.deposits.map((d) => d.formula));
    assert.deepEqual(
      formulas,
      new Set(['compound_monthly', 'simple_days', 'simple_months', 'daily_balance', 'min_balance'])
    );

    const dayMs = 24 * 60 * 60 * 1000;
    const diffs = bundle.deposits
      .filter((d) => !d.isClosed && d.endDate)
      .map((d) => Math.round(((d.endDate as Date).getTime() - fixedRefDate.getTime()) / dayMs));
    assert.ok(diffs.includes(5), 'Expected an active deposit maturing in +5 days');
    assert.ok(diffs.includes(14), 'Expected an active deposit maturing in +14 days');

    assert.ok(bundle.deposits.some((d) => d.currency === 'CNY'));
    assert.ok(bundle.deposits.some((d) => d.currency === 'USD'));

    assert.equal(bundle.cashAssets.length, 4);
    assert.deepEqual(
      new Set(bundle.cashAssets.map((c) => c.currency)),
      new Set(['RUB', 'USD', 'EUR'])
    );

    assert.equal(bundle.investmentAssets.length, 3);
    assert.ok(bundle.investmentAssets.some((inv) => inv.type === 'iis' && inv.iisType === '3'));

    assert.equal(bundle.cryptoAssets.length, 5);
    assert.equal(bundle.cryptoAssets.filter((c) => c.ticker === 'BTC').length, 2);

    assert.deepEqual(Object.keys(bundle.incomeState.years).map(Number).sort(), [2024, 2025, 2026, 2027]);
    assert.deepEqual(Object.keys(bundle.incomeState.taxBrackets).map(Number).sort(), [2024, 2025, 2026, 2027]);
    assert.deepEqual(bundle.taxYearSettings.map((t) => t.year).sort(), [2024, 2025, 2026, 2027]);
    assert.deepEqual(bundle.calendarData.map((c) => c.year).sort(), [2024, 2025, 2026, 2027]);
  });

  it('produces authentic 2024/2026 historical taxes and 2027 ФЗ № 363-ФЗ unified progressive + FNS delta results', () => {
    const bundle = buildDemoSeedBundle({ referenceDate: fixedRefDate, theme: 'light' });

    const finance2024 = calculateUnifiedFinance({
      selectedYear: 2024,
      yearData: bundle.incomeState.years[2024],
      deposits: bundle.deposits,
      taxSettings: bundle.taxYearSettings,
      taxBrackets: bundle.incomeState.taxBrackets,
      includeDeposits: true,
      referenceDate: fixedRefDate,
    });
    assert.ok(finance2024.depositsIncome > 210_000, `Expected 2024 depositsIncome > 210k, got ${finance2024.depositsIncome}`);
    assert.ok(finance2024.depositsTax > 0, 'Expected positive 2024 deposit tax');

    const finance2026 = calculateUnifiedFinance({
      selectedYear: 2026,
      yearData: bundle.incomeState.years[2026],
      deposits: bundle.deposits,
      taxSettings: bundle.taxYearSettings,
      taxBrackets: bundle.incomeState.taxBrackets,
      includeDeposits: true,
      referenceDate: fixedRefDate,
    });

    assert.equal(finance2026.depositTaxBreakdown.regime, 'isolated_2025_2026');
    assert.ok(
      finance2026.depositsIncome > 160_000,
      `Expected 2026 depositsIncome > 160k, got ${finance2026.depositsIncome}`
    );
    assert.ok(finance2026.depositsTax > 0, 'Expected positive 2026 deposit tax');
    assert.equal(finance2026.depositTaxBreakdown.totalWithheldByBanks, 0);

    const finance2027 = calculateUnifiedFinance({
      selectedYear: 2027,
      yearData: bundle.incomeState.years[2027],
      deposits: bundle.deposits,
      taxSettings: bundle.taxYearSettings,
      taxBrackets: bundle.incomeState.taxBrackets,
      includeDeposits: true,
      referenceDate: fixedRefDate,
    });

    assert.equal(finance2027.depositTaxBreakdown.regime, 'unified_2027_plus');
    assert.ok(
      finance2027.salaryGross > 2_400_000,
      `Expected 2027 salaryGross > 2.4M to cross into 15% bracket, got ${finance2027.salaryGross}`
    );
    assert.ok(
      finance2027.depositsIncome > 160_000,
      `Expected 2027 depositsIncome > 160k, got ${finance2027.depositsIncome}`
    );
    assert.ok(
      finance2027.depositTaxBreakdown.marginalBrackets.some((b) => Math.abs(b.rate - 15) < 1e-6),
      'Expected 2027 deposit interest to hit 15% marginal bracket under unified progressive base'
    );
    assert.ok(
      finance2027.depositTaxBreakdown.totalWithheldByBanks > 0,
      'Expected positive bank-withheld tax in 2027'
    );
    assert.equal(
      finance2027.depositTaxBreakdown.hasActualWithholding,
      true,
      'Expected actual bank withholding entry (Т-Банк) in 2027'
    );
    assert.notEqual(
      finance2027.depositTaxBreakdown.fnsDelta,
      0,
      'Expected non-zero FNS reconciliation delta in 2027'
    );
  });

  it('uses DEFAULT_BANK_ICON fallback for unknown custom banks and computes live 2027 bank withholding preview', () => {
    const unknown = getBankDetails('Неизвестный Тестовый Банк', BANKS);
    assert.equal(unknown.logoUrl, DEFAULT_BANK_ICON);

    const bundle = buildDemoSeedBundle({ referenceDate: fixedRefDate, theme: 'dark' });
    const depositsWithIds = bundle.deposits.map((d, idx) => ({ ...d, id: `dep-${idx}` }));
    const tBank2027 = depositsWithIds.find((d) => d.bank === 'Т-Банк' && d.factIncome === 312_000);
    assert.ok(tBank2027, 'Expected 2027 Т-Банк deposit with factIncome 312k');

    const preview = estimateBankWithholdingForYear({
      deposits: depositsWithIds,
      draftDeposit: tBank2027,
      editingDepositId: tBank2027.id,
      year: 2027,
      taxSettings: bundle.taxYearSettings,
    });
    assert.equal(preview.estimatedWithheld, Math.round((312_000 - 160_000) * 0.13));
    assert.equal(preview.otherDepositsCount, 0);

    // Adding a new 2027 deposit in Т-Банк should aggregate with the existing 312k deposit
    const newTBankPreview = estimateBankWithholdingForYear({
      deposits: depositsWithIds,
      draftDeposit: {
        bank: 'Т-Банк',
        startDate: new Date(2027, 0, 10),
        endDate: new Date(2027, 6, 10),
        amount: 500_000,
        rate: 20,
        formula: 'simple_days',
        factIncome: 50_000,
        currency: 'RUB',
      },
      year: 2027,
      taxSettings: bundle.taxYearSettings,
    });
    assert.equal(newTBankPreview.otherDepositsCount, 1);
    assert.equal(newTBankPreview.estimatedWithheld, Math.round((362_000 - 160_000) * 0.13));

    const vtb2027 = depositsWithIds.find((d) => d.bank === 'ВТБ' && d.endDate && d.endDate.getFullYear() === 2027);
    assert.ok(vtb2027, 'Expected 2027 ВТБ deposit');
    const vtbPreview = estimateBankWithholdingForYear({
      deposits: depositsWithIds,
      draftDeposit: vtb2027,
      editingDepositId: vtb2027.id,
      year: 2027,
      taxSettings: bundle.taxYearSettings,
    });
    assert.equal(vtbPreview.estimatedWithheld, 0, 'VTB 2027 income below 160k should preview 0 ₽ withheld');
  });
});

