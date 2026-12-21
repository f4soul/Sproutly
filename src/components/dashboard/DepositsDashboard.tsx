import React, { useMemo, useState } from 'react';
import { calculateIncomeByYears } from '../../lib/depositCalculations';
import { calculateUnifiedFinance } from '../../lib/unifiedFinance';
import { getDefaultDepositTaxSettings } from '../../lib/constants';
import { getBankDetails } from '../../lib/banks';
import { getPlural } from '../../lib/helpers';
import { Deposit, TaxYearSettings, AppSettings, BankTaxBreakdown } from '../../types';
import { formatCurrency, cn } from '../../lib/utils';
import { getExchangeRates, getCachedExchangeRates, convertToRub, CurrencyRates } from '../../services/currency';
import { AnimatedCurrency } from '../ui/AnimatedCurrency';
import { HandCoins, ShieldAlert, ReceiptRussianRuble, Landmark, Info, ArrowUpRight, CheckCircle2 } from 'lucide-react';

import { motion, AnimatePresence } from 'motion/react';
import { StatCard } from './StatCard';
import { BankDetailsModal } from './BankDetailsModal';
import { BankLogo } from '../deposits/BankLogo';
import { PrivacyBlur } from '../ui/PrivacyBlur';
import { useIncome } from '../../context/IncomeContext';

interface DashboardProps {
  deposits: Deposit[];
  taxSettings: TaxYearSettings[];
  selectedYear: number;
  onYearChange: (year: number) => void;
  appSettings: AppSettings;
  isPrivate?: boolean;
  onShowTaxInfo?: () => void;
}

interface BankSummary {
  name: string;
  income: number;
  totalAmount: number;
  depositCount: number;
}

export function DepositsDashboard({
  deposits,
  taxSettings,
  selectedYear,
  isPrivate = false,
  onShowTaxInfo,
}: DashboardProps) {
  const { state: incomeState } = useIncome();
  const [selectedBank, setSelectedBank] = useState<string | null>(null);
  const [rates, setRates] = useState<CurrencyRates | null>(() => getCachedExchangeRates());

  React.useEffect(() => {
    getExchangeRates().then(setRates);
  }, []);

  const formatVal = (val: number, currency: string = 'RUB') => (
    <span className="tabular-nums">
      <PrivacyBlur isPrivate={isPrivate}>{formatCurrency(val, currency)}</PrivacyBlur>
    </span>
  );

  const currentYearSettings = useMemo(
    () =>
      taxSettings.find((s) => Number(s.year) === Number(selectedYear)) ||
      getDefaultDepositTaxSettings(selectedYear),
    [taxSettings, selectedYear]
  );

  const is2027Regime = Number(selectedYear) >= 2027;

  const stats = useMemo(() => {
    const unified = calculateUnifiedFinance({
      selectedYear,
      yearData: incomeState.years[selectedYear],
      deposits,
      taxSettings,
      taxBrackets: incomeState.taxBrackets,
      includeDeposits: true,
      currencyRates: rates,
    });

    const bankMap: Record<string, BankSummary> = {};
    const yearDeposits: { deposit: Deposit; yearIncomeRaw: number; yearIncomeRub: number }[] = [];

    deposits.forEach((d) => {
      if (d.isArchived) return;

      const yearIncomes = calculateIncomeByYears(d);
      const yearIncomeRaw = yearIncomes.find((yi) => Number(yi.year) === Number(selectedYear))?.income || 0;
      const yearIncomeRub = convertToRub(yearIncomeRaw, d.currency || 'RUB', rates);

      if (yearIncomeRaw > 0) {
        yearDeposits.push({ deposit: d, yearIncomeRaw, yearIncomeRub });

        const amountRub = convertToRub(d.amount || 0, d.currency || 'RUB', rates);
        if (!bankMap[d.bank]) {
          bankMap[d.bank] = {
            name: d.bank,
            income: 0,
            totalAmount: 0,
            depositCount: 0,
          };
        }
        bankMap[d.bank].income += yearIncomeRub;
        bankMap[d.bank].totalAmount += amountRub;
        bankMap[d.bank].depositCount += 1;
      }
    });

    const totalIncome = unified.depositsIncome;
    const taxableBase = unified.taxableDepositIncome;
    const tax = unified.depositsTax;
    const breakdown = unified.depositTaxBreakdown;

    const bankTaxMap = new Map<string, BankTaxBreakdown>();
    breakdown.perBank.forEach((b) => bankTaxMap.set(b.bank, b));

    const chartData = [
      { name: 'Льготный доход', value: Math.min(totalIncome, currentYearSettings.limit), color: '#14b8a6' },
      { name: 'Облагаемый доход', value: taxableBase, color: '#f43f5e' },
    ];

    const bankSummaries = Object.values(bankMap).sort((a, b) => b.income - a.income);
    const bankData = bankSummaries.map((b) => ({ name: b.name, value: b.income }));

    return {
      totalIncome,
      taxableBase,
      tax,
      breakdown,
      bankTaxMap,
      chartData,
      bankData,
      bankSummaries,
      yearDeposits,
    };
  }, [deposits, selectedYear, currentYearSettings, taxSettings, incomeState.years, incomeState.taxBrackets, rates]);

  const selectedBankDeposits = useMemo(() => {
    if (!selectedBank) return [];
    return stats.yearDeposits
      .filter((item) => item.deposit.bank === selectedBank)
      .sort((a, b) => b.yearIncomeRub - a.yearIncomeRub)
      .map((item) => item.deposit);
  }, [stats.yearDeposits, selectedBank]);

  const selectedBankTax = selectedBank ? stats.bankTaxMap.get(selectedBank) : undefined;
  const limitUsagePercent =
    currentYearSettings.limit > 0
      ? Math.min(100, (stats.totalIncome / currentYearSettings.limit) * 100)
      : stats.totalIncome > 0
        ? 100
        : 0;

  const taxRateSubtitle = useMemo(() => {
    if (!is2027Regime) {
      return `${currentYearSettings.ndflRate}% от базы`;
    }
    const { marginalBrackets, effectiveDepositRate } = stats.breakdown;
    if (marginalBrackets.length === 0) {
      return currentYearSettings.ndflRate > 13
        ? `Ставка ${currentYearSettings.ndflRate}%`
        : 'Шкала 13%–22% (с доходами)';
    }
    if (marginalBrackets.length === 1) {
      return `${Math.round(marginalBrackets[0].rate)}% · с учётом доходов`;
    }
    const minRate = Math.round(marginalBrackets[0].rate);
    const maxRate = Math.round(marginalBrackets[marginalBrackets.length - 1].rate);
    return `${minRate}%–${maxRate}% (эфф. ${effectiveDepositRate.toFixed(1)}%)`;
  }, [is2027Regime, currentYearSettings.ndflRate, stats.breakdown]);

  const withholdingSourceLabel = useMemo(() => {
    const { perBank, hasActualWithholding } = stats.breakdown;
    if (!hasActualWithholding) return 'Автопрогноз 13% по банкам';
    const allActual = perBank.length > 0 && perBank.every((b) => b.isActual);
    return allActual ? 'По выпискам банков (факт)' : 'Факт + автопрогноз 13%';
  }, [stats.breakdown]);

  return (
    <div 
      className="space-y-4 md:space-y-6 max-w-6xl mx-auto" 
      id="dashboard-content"
    >
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 md:gap-4">
        <div>
          <StatCard 
            index={0}
            title="Общий доход" 
            value={<PrivacyBlur isPrivate={isPrivate}><AnimatedCurrency value={stats.totalIncome} /></PrivacyBlur>} 
            icon={<HandCoins className="w-4 h-4 text-deposit-600" />}
            description={`Проценты за ${selectedYear}`}
            tooltip="Включает валютные вклады, конвертированные по курсу ЦБ РФ на сегодня."
          />
        </div>
        <div>
          <StatCard 
            index={1}
            title="Лимит" 
            value={<PrivacyBlur isPrivate={isPrivate}><AnimatedCurrency value={currentYearSettings.limit} /></PrivacyBlur>} 
            icon={<ShieldAlert className="w-4 h-4 text-amber-600" />}
            description={is2027Regime ? `По ставке ЦБ за ${selectedYear - 1}` : 'Необлагаемая сумма'}
          />
        </div>
        <div>
          <StatCard 
            index={2}
            title="Налоговая база" 
            value={<PrivacyBlur isPrivate={isPrivate}><AnimatedCurrency value={stats.taxableBase} /></PrivacyBlur>} 
            icon={<Landmark className="w-4 h-4 text-deposit-600" />}
            description="Сверх лимита"
          />
        </div>
        <div>
          <StatCard 
            index={3}
            title={is2027Regime ? 'Итоговый налог' : 'Налог к уплате'}
            value={<PrivacyBlur isPrivate={isPrivate}><AnimatedCurrency value={stats.tax} /></PrivacyBlur>} 
            icon={<ReceiptRussianRuble className="w-4 h-4 text-rose-600" />}
            description={taxRateSubtitle}
            tooltip={
              is2027Regime
                ? 'С 2027 года (ФЗ № 363-ФЗ) облагаемые проценты сверх лимита складываются с доходами из раздела «Доходы» в единую прогрессивную шкалу НДФЛ 13%–22%.'
                : undefined
            }
            highlight={stats.tax > 0}
          />
        </div>
      </div>

      {/* Сверка с банками и ФНС — режим 2027+ (ФЗ № 363-ФЗ) */}
      {is2027Regime && (
        <motion.div
          whileHover={{ y: -4 }}
          className="apple-card p-4 sm:p-6 md:p-8 hover:shadow-xl transition-shadow duration-300"
        >
          <div className="flex items-center justify-between gap-3 mb-5">
            <div className="min-w-0">
              <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest truncate">
                Сверка с банками и ФНС · {selectedYear}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
                Банки удерживают 13% изолированно · ФНС сводит вклады и зарплату по шкале 13%–22%
              </p>
            </div>
            {onShowTaxInfo && (
              <button
                type="button"
                onClick={onShowTaxInfo}
                className="inline-flex items-center gap-1.5 text-[11px] font-bold text-primary-600 dark:text-primary-400 hover:text-primary-700 dark:hover:text-primary-300 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Info className="w-3.5 h-3.5 shrink-0" />
                <span>Правила {selectedYear} и ЕНС</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* Этап 1: Удержано банками */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-2">
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                Удержано банками
              </div>
              <div className="text-lg sm:text-xl font-black text-slate-950 dark:text-white tracking-tight tabular-nums">
                {formatVal(stats.breakdown.totalWithheldByBanks)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                {withholdingSourceLabel}
              </div>
            </div>

            {/* Этап 2: Итоговый налог ФНС */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-2">
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                Итоговый налог ФНС
              </div>
              <div className="text-lg sm:text-xl font-black text-slate-950 dark:text-white tracking-tight tabular-nums">
                {formatVal(stats.breakdown.totalDepositTaxFNS)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                {stats.breakdown.mainTaxableBase > 0 ? (
                  <>
                    База доходов: {formatVal(stats.breakdown.mainTaxableBase)}
                  </>
                ) : (
                  'Без учёта зарплаты (0 ₽ в «Доходах»)'
                )}
              </div>
            </div>

            {/* Этап 3: Итог сверки (Доплата / Переплата на ЕНС / Сверено) */}
            <div
              className={cn(
                'p-4 rounded-2xl border flex flex-col justify-between gap-2',
                stats.breakdown.fnsDelta > 0
                  ? 'bg-rose-50/70 dark:bg-rose-500/10 border-rose-200/70 dark:border-rose-500/20'
                  : stats.breakdown.fnsDelta < 0
                    ? 'bg-deposit-50/70 dark:bg-deposit-500/10 border-deposit-200/70 dark:border-deposit-500/20'
                    : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800'
              )}
            >
              <div
                className={cn(
                  'text-[10px] font-bold uppercase tracking-widest flex items-center gap-1.5',
                  stats.breakdown.fnsDelta > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : stats.breakdown.fnsDelta < 0
                      ? 'text-deposit-600 dark:text-deposit-400'
                      : 'text-slate-500 dark:text-slate-400'
                )}
              >
                {stats.breakdown.fnsDelta === 0 && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                <span>
                  {stats.breakdown.fnsDelta > 0
                    ? 'Доплата в ФНС'
                    : stats.breakdown.fnsDelta < 0
                      ? 'Переплата на ЕНС'
                      : 'Сверено с ФНС'}
                </span>
              </div>
              <div
                className={cn(
                  'text-lg sm:text-xl font-black tracking-tight tabular-nums',
                  stats.breakdown.fnsDelta > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : stats.breakdown.fnsDelta < 0
                      ? 'text-deposit-600 dark:text-deposit-400'
                      : 'text-slate-950 dark:text-white'
                )}
              >
                {formatVal(Math.abs(stats.breakdown.fnsDelta))}
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] leading-snug">
                {stats.breakdown.fnsDelta > 0 ? (
                  <span className="text-rose-700/80 dark:text-rose-300/80">
                    Оплата через ЕНС до 1 дек. {stats.breakdown.paymentDeadlineYear}
                  </span>
                ) : stats.breakdown.fnsDelta < 0 ? (
                  <>
                    <span className="text-deposit-700/90 dark:text-deposit-300/90">
                      Возврат по форме КНД 1112542
                    </span>
                    {onShowTaxInfo && (
                      <button
                        type="button"
                        onClick={onShowTaxInfo}
                        className="inline-flex items-center gap-0.5 font-bold text-deposit-700 dark:text-deposit-300 hover:underline cursor-pointer shrink-0 whitespace-nowrap"
                      >
                        Как вернуть
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    )}
                  </>
                ) : (
                  <span className="text-slate-500 dark:text-slate-400">
                    Доплат и переплат не ожидается
                  </span>
                )}
              </div>
            </div>
          </div>

          {stats.breakdown.marginalBrackets.length > 0 && (
            <div className="mt-4 pt-4 border-t border-slate-200/70 dark:border-slate-800/80 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-600 dark:text-slate-400">
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                Ступени налога на вклады:
              </span>
              {stats.breakdown.marginalBrackets.map((b, idx) => (
                <span key={`dep-bracket-${b.rate}-${idx}`} className="inline-flex items-center gap-1.5 tabular-nums">
                  <strong className="text-slate-900 dark:text-white">{Math.round(b.rate)}%</strong>
                  <span>с {formatVal(b.amount)}</span>
                  <span aria-hidden="true">→</span>
                  <span className="font-bold text-rose-600 dark:text-rose-400">{formatVal(b.tax)}</span>
                </span>
              ))}
            </div>
          )}
        </motion.div>
      )}

      {/* Доход по банкам — сводка для сверки с ФНС */}
      <motion.div whileHover={{ y: -4 }} className="apple-card p-4 sm:p-6 md:p-8 hover:shadow-xl transition-shadow duration-300">
        <div className="flex items-center justify-between gap-3 mb-6">
          <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest truncate">
            Доход по банкам · {selectedYear}
          </h3>
          {stats.bankSummaries.length > 0 && (
            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest tabular-nums shrink-0">
              {stats.bankSummaries.length} {getPlural(stats.bankSummaries.length, 'банк', 'банка', 'банков')}
            </span>
          )}
        </div>

        {stats.bankSummaries.length > 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-2">
            {stats.bankSummaries.map((bank) => {
              const bankDetails = getBankDetails(bank.name);
              const bankTax = stats.bankTaxMap.get(bank.name);
              return (
                <button
                  key={`bank-summary-${bank.name}`}
                  type="button"
                  onClick={() => setSelectedBank(bank.name)}
                  className="w-full text-left flex items-center px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100/80 dark:hover:bg-slate-800/80 border border-slate-200 dark:border-slate-800 hover:border-deposit-500/30 dark:hover:border-deposit-500/30 gap-3 transition-all active:scale-[0.99] cursor-pointer"
                >
                  <div
                    className="w-8 h-8 rounded-lg bg-white dark:bg-slate-950 flex items-center justify-center overflow-hidden shrink-0 border border-slate-200 dark:border-slate-800 p-1 shadow-sm"
                    style={{ backgroundColor: !bankDetails.logoUrl ? `${bankDetails.color}15` : undefined }}
                  >
                    {bankDetails.logoUrl ? (
                      <BankLogo
                        logoUrl={bankDetails.logoUrl}
                        alt=""
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <span className="font-black text-[10px]" style={{ color: bankDetails.color }}>
                        {bankDetails.logoText}
                      </span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-3 mb-0.5">
                      <span className="font-bold text-xs text-slate-950 dark:text-white truncate">{bank.name}</span>
                      <span className="text-[11px] font-bold text-deposit-500 dark:text-deposit-400 shrink-0 tabular-nums">
                        +{formatVal(bank.income)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center gap-3 text-[10px] text-slate-500 dark:text-slate-400">
                      <span className="truncate">
                        {formatVal(bank.totalAmount)} • {bank.depositCount} вкл.
                      </span>
                      {is2027Regime && bankTax ? (
                        bankTax.effectiveWithheld > 0 ? (
                          <span className="shrink-0 font-semibold text-rose-500 dark:text-rose-400 tabular-nums">
                            НДФЛ {bankTax.isActual ? '' : '≈'}{formatVal(bankTax.effectiveWithheld)}
                          </span>
                        ) : (
                          <span className="shrink-0">
                            {bankTax.isActual ? 'НДФЛ 0 ₽' : 'В лимите'}
                          </span>
                        )
                      ) : (
                        <span className="shrink-0">Доход</span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-slate-500 dark:text-slate-400 italic text-xs w-full text-center py-4">
            Нет данных за {selectedYear} год
          </p>
        )}
      </motion.div>

      <div 
        className="grid grid-cols-1 xl:grid-cols-8 gap-4 md:gap-6 items-start xl:items-stretch"
      >
        <motion.div whileHover={{ y: -4 }} className="xl:col-span-5 apple-card p-4 sm:p-6 md:p-8 flex flex-col h-auto xl:h-full overflow-hidden hover:shadow-xl transition-shadow duration-300">
          <div className="flex items-center justify-between min-h-6 mb-8 shrink-0">
            <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest truncate">
              Использование лимита · {selectedYear}
            </h3>
            <span className={cn(
              "px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest shrink-0",
              limitUsagePercent >= 100 ? "bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400" : "bg-deposit-50 text-deposit-600 dark:bg-deposit-500/10 dark:text-deposit-400"
            )}>
              {limitUsagePercent.toFixed(1)}%
            </span>
          </div>
          
          <div className="space-y-6 flex flex-col min-h-0">
            <div className="relative h-2 bg-slate-50 dark:bg-slate-800/50 rounded-full shrink-0">
              <motion.div 
                initial={{ width: 0 }}
                animate={{ width: `${limitUsagePercent}%` }}
                transition={{ duration: 1, ease: "easeOut" }}
                className={cn(
                  "h-full rounded-full transition-all duration-1000 ease-out",
                  limitUsagePercent >= 100 ? "bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.6)]" : "bg-deposit-600 shadow-[0_0_8px_rgba(37,99,235,0.6)]"
                )}
              />
            </div>
            
            <div className="flex justify-between text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400 shrink-0">
              <span className="tabular-nums">0 ₽</span>
              <span>{formatVal(currentYearSettings.limit)}</span>
            </div>

            <div className="pt-8 border-t border-slate-200 dark:border-slate-800 flex flex-col min-h-0">
              <div className="flex items-center justify-between mb-4 shrink-0">
                <h4 className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest flex items-center gap-2">
                  <div className="w-1 h-3 bg-deposit-500 rounded-full" />
                  Вклады, учитываемые в {selectedYear} году
                </h4>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 overflow-y-auto -mr-2 pr-2 custom-scrollbar max-h-[236px] min-h-0 content-start">
                <AnimatePresence mode="popLayout">
                  {stats.yearDeposits.length > 0 ? stats.yearDeposits.map(({ deposit, yearIncomeRaw }, idx) => {
                    const bankDetails = getBankDetails(deposit.bank);
                    return (
                      <div 
                        key={`dashboard-dep-${deposit.id || idx}-${idx}`}
                        className="flex items-center px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 gap-3"
                      >
                        <div 
                          className="w-8 h-8 rounded-lg bg-white dark:bg-slate-950 flex items-center justify-center overflow-hidden shrink-0 border border-slate-200 dark:border-slate-800 p-1 shadow-sm"
                          style={{ backgroundColor: !bankDetails.logoUrl ? `${bankDetails.color}15` : undefined }}
                        >
                          {bankDetails.logoUrl ? (
                            <BankLogo
                              logoUrl={bankDetails.logoUrl}
                              alt=""
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <span className="font-black text-[10px]" style={{ color: bankDetails.color }}>
                              {bankDetails.logoText}
                            </span>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-3 mb-0.5">
                            <span className="font-bold text-xs text-slate-950 dark:text-white truncate">{deposit.bank}</span>
                            <span className="text-[11px] font-bold text-deposit-500 dark:text-deposit-400 shrink-0">
                              +{formatVal(yearIncomeRaw, deposit.currency || 'RUB')}
                            </span>
                          </div>
                          <div className="flex justify-between items-center text-[10px] text-slate-500 dark:text-slate-400">
                            <span>{deposit.amount ? formatVal(deposit.amount, deposit.currency || 'RUB') : formatVal(0, deposit.currency || 'RUB')} • {deposit.rate}%</span>
                            {deposit.endDate && <span>до {new Date(deposit.endDate).toLocaleDateString('ru-RU')}</span>}
                          </div>
                        </div>
                      </div>
                    );
                  }) : (
                    <p className="text-slate-500 dark:text-slate-400 italic text-xs w-full text-center py-4 col-span-full">Нет данных</p>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </motion.div>

        <motion.div whileHover={{ y: -4 }} className="xl:col-span-3 apple-card p-4 sm:p-6 md:p-8 gap-6 flex flex-col h-auto xl:h-full hover:shadow-xl transition-shadow duration-300">
          <div className="flex items-center justify-between min-h-6 shrink-0">
            <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest truncate">
              Структура дохода · {selectedYear}
            </h3>
          </div>
          
          {/* Desktop Neon Rings Chart */}
          <div className="hidden xl:flex my-auto items-center justify-center h-56 w-full relative shrink-0">
            {(() => {
              const total = stats.chartData.reduce((sum, item) => sum + item.value, 0);
              if (total === 0) return (
                <div className="flex w-full h-full items-center justify-center opacity-50 text-slate-400 text-xs font-bold uppercase tracking-widest text-center">
                  Нет данных
                </div>
              );
              
              const maxRings = 6;
              const displayData = stats.chartData.slice(0, maxRings);
              
              return (
                <svg className="w-full h-full max-w-[220px] max-h-[220px] -rotate-90 overflow-visible" viewBox="0 0 200 200">
                  {displayData.map((item, idx) => {
                    const radius = 95 - (idx * 20);
                    const circumference = 2 * Math.PI * radius;
                    const percent = total > 0 ? item.value / total : 0;
                    const strokeDashoffset = Math.max(0, circumference - percent * circumference);
                    
                    return (
                      <g key={`income-ring-${item.name}-${idx}`}>
                        <circle
                          cx="100"
                          cy="100"
                          r={radius}
                          fill="none"
                          stroke={item.color}
                          strokeWidth="15"
                          className="opacity-[0.08] dark:opacity-[0.15]"
                        />
                        {percent > 0 && (
                          <motion.circle
                            cx="100"
                            cy="100"
                            r={radius}
                            fill="none"
                            stroke={item.color}
                            strokeWidth="15"
                            strokeLinecap="round"
                            strokeDasharray={circumference}
                            initial={{ strokeDashoffset: circumference }}
                            animate={{ strokeDashoffset }}
                            transition={{ duration: 1.5, ease: "easeOut", delay: idx * 0.15 }}
                            style={{ filter: `drop-shadow(0 0 8px ${item.color}90)` }}
                          />
                        )}
                      </g>
                    );
                  })}
                </svg>
              );
            })()}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-center pointer-events-none flex flex-col justify-center items-center">
              <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-[0.2em] mb-1 z-10">Всего</div>
              <div className="text-[clamp(0.9rem,1vw,1.1rem)] font-bold text-slate-950 dark:text-white leading-tight break-words z-10">
                {formatVal(stats.totalIncome)}
              </div>
            </div>
          </div>

          <div className="xl:hidden space-y-4">
            <div className="relative h-2 bg-slate-50 dark:bg-slate-800/50 rounded-full">
              <div className="flex w-full h-full rounded-full">
                {stats.chartData.map((item, idx) => (
                  <motion.div
                    key={item.name}
                    initial={{ width: 0 }}
                    animate={{ width: `${stats.totalIncome > 0 ? (item.value / stats.totalIncome) * 100 : 0}%` }}
                    transition={{ duration: 1, delay: idx * 0.2 }}
                    style={{ 
                      backgroundColor: item.color,
                      boxShadow: `0 0 8px ${item.color}90`
                    }}
                    className="h-full first:rounded-l-full last:rounded-r-full relative z-10"
                  />
                ))}
              </div>
            </div>
            <div className="flex justify-between text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
              <span className="tabular-nums">0 ₽</span>
              <span>{formatVal(stats.totalIncome)}</span>
            </div>
          </div>

          <div className="space-y-3 overflow-y-auto custom-scrollbar min-h-0 shrink-0">
            {stats.chartData.map(item => (
              <div key={item.name} className="flex items-center justify-between p-2 sm:p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-transparent hover:border-slate-200 dark:hover:border-slate-700 transition-all">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                  <div className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full shrink-0 self-center" style={{ backgroundColor: item.color }} />
                  <span className="text-[9px] sm:text-[10px] lg:text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-tight sm:tracking-wide truncate leading-none">{item.name}</span>
                </div>
                <span className="font-bold text-[10px] sm:text-[11px] lg:text-xs text-slate-950 dark:text-white shrink-0 ml-1 sm:ml-2 leading-none">{formatVal(item.value)}</span>
              </div>
            ))}
          </div>
        </motion.div>
      </div>

      <BankDetailsModal 
        selectedBank={selectedBank}
        selectedYear={selectedYear}
        onClose={() => setSelectedBank(null)}
        bankData={stats.bankData}
        selectedBankDeposits={selectedBankDeposits}
        bankTaxBreakdown={selectedBankTax}
        isPrivate={isPrivate}
      />
    </div>
  );
}

