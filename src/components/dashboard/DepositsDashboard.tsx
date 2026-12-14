import React, { useMemo, useState } from 'react';
import { calculateIncomeByYears, calculateTax } from '../../lib/depositCalculations';
import { getBankDetails } from '../../lib/banks';
import { getPlural } from '../../lib/helpers';
import { Deposit, TaxYearSettings, AppSettings } from '../../types';
import { formatCurrency, cn } from '../../lib/utils';
import { getExchangeRates, convertToRub, CurrencyRates } from '../../services/currency';
import { AnimatedCurrency } from '../ui/AnimatedCurrency';
import { HandCoins, ShieldAlert, ReceiptRussianRuble, Landmark } from 'lucide-react';

import { motion, AnimatePresence } from 'motion/react';
import { StatCard } from './StatCard';
import { BankDetailsModal } from './BankDetailsModal';
import { BankLogo } from '../deposits/BankLogo';
import { PrivacyBlur } from '../ui/PrivacyBlur';

interface DashboardProps {
  deposits: Deposit[];
  taxSettings: TaxYearSettings[];
  selectedYear: number;
  onYearChange: (year: number) => void;
  appSettings: AppSettings;
  isPrivate?: boolean;
}

interface BankSummary {
  name: string;
  income: number;
  totalAmount: number;
  depositCount: number;
}

export function DepositsDashboard({ deposits, taxSettings, selectedYear, isPrivate = false }: DashboardProps) {
  const [selectedBank, setSelectedBank] = useState<string | null>(null);
  const [rates, setRates] = useState<CurrencyRates | null>(null);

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
      taxSettings.find((s) => Number(s.year) === Number(selectedYear)) || {
        year: Number(selectedYear),
        limit: 210000,
        ndflRate: 13,
      },
    [taxSettings, selectedYear]
  );

  const stats = useMemo(() => {
    let totalIncome = 0;
    const bankMap: Record<string, BankSummary> = {};
    const yearDeposits: { deposit: Deposit; yearIncomeRaw: number; yearIncomeRub: number }[] = [];

    deposits.forEach((d) => {
      if (d.isArchived) return;

      const yearIncomes = calculateIncomeByYears(d);
      const yearIncomeRaw = yearIncomes.find((yi) => Number(yi.year) === Number(selectedYear))?.income || 0;
      const yearIncomeRub = convertToRub(yearIncomeRaw, d.currency || 'RUB', rates);

      if (yearIncomeRaw > 0) {
        totalIncome += yearIncomeRub;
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

    const taxableBase = Math.max(0, totalIncome - currentYearSettings.limit);
    const tax = calculateTax(totalIncome, currentYearSettings.limit, currentYearSettings.ndflRate, selectedYear);

    const chartData = [
      { name: 'Льготный доход', value: Math.min(totalIncome, currentYearSettings.limit), color: '#14b8a6' },
      { name: 'Облагаемый доход', value: taxableBase, color: '#f43f5e' },
    ];

    const bankSummaries = Object.values(bankMap).sort((a, b) => b.income - a.income);
    const bankData = bankSummaries.map((b) => ({ name: b.name, value: b.income }));

    return { totalIncome, taxableBase, tax, chartData, bankData, bankSummaries, yearDeposits };
  }, [deposits, selectedYear, currentYearSettings, rates]);

  const selectedBankDeposits = useMemo(() => {
    if (!selectedBank) return [];
    return stats.yearDeposits
      .filter((item) => item.deposit.bank === selectedBank)
      .sort((a, b) => b.yearIncomeRub - a.yearIncomeRub)
      .map((item) => item.deposit);
  }, [stats.yearDeposits, selectedBank]);

  const limitUsagePercent = Math.min(100, (stats.totalIncome / currentYearSettings.limit) * 100);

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
            description="Необлагаемая сумма"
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
            title="Налог к уплате" 
            value={<PrivacyBlur isPrivate={isPrivate}><AnimatedCurrency value={stats.tax} /></PrivacyBlur>} 
            icon={<ReceiptRussianRuble className="w-4 h-4 text-rose-600" />}
            description={`${currentYearSettings.ndflRate}% от базы`}
            highlight={stats.tax > 0}
          />
        </div>
      </div>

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
                      <span className="shrink-0">Доход</span>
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
        isPrivate={isPrivate}
      />
    </div>
  );
}

