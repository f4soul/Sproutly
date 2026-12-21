import React, { Fragment, useRef } from 'react';
import { Dialog } from '@headlessui/react';
import { motion, AnimatePresence } from 'motion/react';
import { X } from 'lucide-react';
import { BankTaxBreakdown, Deposit } from '../../types';
import { formatCurrency } from '../../lib/utils';
import { getBankDetails } from '../../lib/banks';
import { calculateIncomeByYears, getDepositWithheldTaxForYear } from '../../lib/depositCalculations';
import { useModalScrollLock } from '../../lib/useModalScrollLock';
import { BankLogo } from '../deposits/BankLogo';
import { PrivacyBlur } from '../ui/PrivacyBlur';

interface BankDetailsModalProps {
  selectedBank: string | null;
  selectedYear: number;
  onClose: () => void;
  bankData: { name: string; value: number }[];
  selectedBankDeposits: Deposit[];
  bankTaxBreakdown?: BankTaxBreakdown;
  isPrivate?: boolean;
}

export function BankDetailsModal({ 
  selectedBank, 
  selectedYear, 
  onClose, 
  bankData, 
  selectedBankDeposits,
  bankTaxBreakdown,
  isPrivate = false,
}: BankDetailsModalProps) {
  const modalBodyRef = useRef<HTMLDivElement>(null);
  useModalScrollLock(Boolean(selectedBank), modalBodyRef);

  const bankDetails = selectedBank ? getBankDetails(selectedBank) : null;
  const bankTotalIncome = bankData.find((b) => b.name === selectedBank)?.value || 0;
  const is2027Regime = Number(selectedYear) >= 2027;

  return (
    <AnimatePresence>
      {!!selectedBank && bankDetails && (
        <Dialog as="div" className="fixed inset-0 z-[110] pointer-events-none" open={true} onClose={onClose} static __demoMode>
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-y-0 right-0 left-0 md:left-68 bg-slate-950/60 dark:bg-slate-950/90 pointer-events-auto cursor-pointer"
            aria-hidden="true"
          />
          <div className="fixed inset-y-0 right-0 left-0 md:left-68 flex items-end pointer-fine:items-center justify-center p-0 pointer-fine:p-4 pointer-events-none z-10">
            <Dialog.Panel as={Fragment}>
              <motion.div 
                key={`bank-details-${selectedBank}-${selectedYear}`}
                initial={{ opacity: 0, y: 48, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 32, scale: 0.98, transition: { duration: 0.18, ease: 'easeInOut' } }}
                transition={{ type: 'spring', stiffness: 380, damping: 32, mass: 0.8 }}
                className="bg-white dark:bg-slate-950 w-full max-w-md rounded-t-[2rem] rounded-b-none pointer-fine:rounded-[2.5rem] shadow-2xl overflow-hidden border border-slate-200/60 dark:border-white/[0.08] flex flex-col h-auto max-h-[90dvh] pointer-fine:max-h-[85vh] pointer-events-auto transform-gpu will-change-[transform,opacity]"
              >
                {/* Header */}
                <div className="relative z-20 px-5 py-4 sm:px-7 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-white dark:bg-slate-950">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-9 h-9 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center overflow-hidden p-1.5 shadow-sm shrink-0"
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
                    <div className="min-w-0">
                      <Dialog.Title as="h3" className="text-lg sm:text-xl font-bold tracking-tight leading-tight text-slate-950 dark:text-white truncate">
                        {selectedBank}
                      </Dialog.Title>
                      <p className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 leading-tight mt-0.5 truncate">
                        Детализация за {selectedYear} год
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Закрыть"
                    onClick={onClose}
                    className="w-9 h-9 shrink-0 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/5 text-slate-500 rounded-full transition-colors cursor-pointer active:scale-90 relative z-20 after:content-[''] after:absolute after:-inset-1.5"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Body */}
                <div
                  ref={modalBodyRef}
                  className="p-4 sm:p-6 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] sm:pb-6 space-y-4 overflow-y-auto overscroll-contain shrink min-h-0 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
                >
                  <div className="p-4 rounded-2xl bg-deposit-50 dark:bg-deposit-500/10 border border-deposit-200/60 dark:border-deposit-500/20">
                    <div className="text-[10px] font-bold text-deposit-600 dark:text-deposit-400 uppercase tracking-widest mb-1">
                      Итоговый доход за {selectedYear} год
                    </div>
                    <div className="text-2xl font-bold text-deposit-700 dark:text-deposit-300 tabular-nums">
                      <PrivacyBlur isPrivate={isPrivate}>{formatCurrency(bankTotalIncome)}</PrivacyBlur>
                    </div>

                    {is2027Regime && bankTaxBreakdown && (
                      <div className="mt-3 pt-3 border-t border-deposit-200/60 dark:border-deposit-500/20 flex items-center justify-between gap-3">
                        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          Удержано банком ({bankTaxBreakdown.isActual ? 'факт' : 'прогноз 13%'})
                        </span>
                        <span className="text-sm font-bold text-rose-600 dark:text-rose-400 tabular-nums shrink-0">
                          <PrivacyBlur isPrivate={isPrivate}>
                            {formatCurrency(bankTaxBreakdown.effectiveWithheld)}
                          </PrivacyBlur>
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest px-1">
                      Учитываемые вклады ({selectedBankDeposits.length})
                    </h4>
                    <div className="space-y-2">
                      {selectedBankDeposits.map((d, i) => {
                        const yearIncome = calculateIncomeByYears(d).find((yi) => Number(yi.year) === Number(selectedYear))?.income || 0;
                        const actualWithheld = is2027Regime ? getDepositWithheldTaxForYear(d, selectedYear) : undefined;
                        return (
                          <div key={`bank-deposit-${d.id || i}-${i}`} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 space-y-2">
                            <div className="flex justify-between items-start gap-2">
                              <div className="text-xs font-bold text-slate-950 dark:text-white truncate">{d.sourceNote || 'Вклад без названия'}</div>
                              <div className="text-xs font-bold text-deposit-600 dark:text-deposit-400 tabular-nums shrink-0">
                                +<PrivacyBlur isPrivate={isPrivate}>{formatCurrency(yearIncome, d.currency || 'RUB')}</PrivacyBlur>
                              </div>
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                              <div className="flex flex-col">
                                <span className="text-[8px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">Сумма</span>
                                <span className="text-[11px] font-bold text-slate-950 dark:text-white tabular-nums">
                                  <PrivacyBlur isPrivate={isPrivate}>{formatCurrency(d.amount, d.currency || 'RUB')}</PrivacyBlur>
                                </span>
                              </div>
                              <div className="flex flex-col">
                                <span className="text-[8px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">Ставка</span>
                                <span className="text-[11px] font-bold text-slate-950 dark:text-white tabular-nums">{d.rate}%</span>
                              </div>
                              <div className="flex flex-col">
                                <span className="text-[8px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">Срок до</span>
                                <span className="text-[11px] font-bold text-slate-950 dark:text-white tabular-nums">
                                  {d.endDate && !isNaN(new Date(d.endDate).getTime()) ? new Date(d.endDate).toLocaleDateString('ru-RU') : 'Бессрочно'}
                                </span>
                              </div>
                            </div>
                            {actualWithheld !== undefined && (
                              <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between text-[11px]">
                                <span className="text-slate-500 dark:text-slate-400">Удержано банком (факт)</span>
                                <span className="font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                                  <PrivacyBlur isPrivate={isPrivate}>{formatCurrency(actualWithheld)}</PrivacyBlur>
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </motion.div>
            </Dialog.Panel>
          </div>
        </Dialog>
      )}
    </AnimatePresence>
  );
}
