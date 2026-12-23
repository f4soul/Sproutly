import React, { Fragment, useRef, useMemo } from 'react';
import { Dialog } from '@headlessui/react';
import { motion, AnimatePresence } from 'motion/react';
import { Info, X, Check } from 'lucide-react';
import { TaxBracket } from '../../types';
import { formatNumber, calculateProgressiveTaxDetailed } from '../../lib/taxCalculator';
import { useModalScrollLock } from '../../lib/useModalScrollLock';

export const TaxReferenceModal = ({
  isOpen,
  onClose,
  year,
  brackets
}: {
  isOpen: boolean;
  onClose: () => void;
  year: number;
  brackets: TaxBracket[];
}) => {
  const modalBodyRef = useRef<HTMLDivElement>(null);
  useModalScrollLock(isOpen, modalBodyRef);

  const exampleCalculation = useMemo(() => {
    const firstFiniteLimit = brackets.find(
      (b) => b.limit !== null && b.limit !== Infinity && Number.isFinite(b.limit) && b.limit > 0
    )?.limit;

    const sampleIncome =
      firstFiniteLimit && firstFiniteLimit >= 5_000_000 ? 6_000_000 : 3_000_000;

    const { tax: totalTax, brackets: steps } = calculateProgressiveTaxDetailed(sampleIncome, year, {
      [year]: brackets,
    });
    const effectiveRate = sampleIncome > 0 ? (totalTax / sampleIncome) * 100 : 0;

    return {
      sampleIncome,
      totalTax,
      effectiveRate,
      breakdown: steps.filter((b) => b.amount > 0),
    };
  }, [brackets, year]);

  return (
    <AnimatePresence>
      {isOpen && (
        <Dialog
          key="tax-reference-dialog"
          as="div"
          className="fixed inset-0 z-[110] md:left-68"
          open={true}
          onClose={onClose}
          static
          __demoMode
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 md:left-68 bg-slate-950/60 dark:bg-slate-950/90 pointer-events-auto cursor-pointer"
            aria-hidden="true"
            onClick={onClose}
          />
          <div className="fixed inset-0 md:left-68 flex items-end sm:items-center justify-center p-0 sm:p-4 pointer-events-none z-10">
            <Dialog.Panel as={Fragment}>
              <motion.div
                initial={{ opacity: 0, y: 48, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{
                  opacity: 0,
                  y: 32,
                  scale: 0.98,
                  transition: { duration: 0.18, ease: 'easeInOut' }
                }}
                transition={{ type: 'spring', stiffness: 380, damping: 32, mass: 0.8 }}
                className="relative bg-white dark:bg-slate-950 w-full max-w-lg rounded-t-[32px] sm:rounded-[32px] shadow-2xl overflow-hidden border border-slate-200 dark:border-slate-800/50 flex flex-col h-auto max-h-[90dvh] sm:max-h-[90vh] pointer-events-auto transform-gpu will-change-[transform,opacity]"
              >
                {/* Header — Assets reference anatomy */}
                <div className="px-5 py-4 sm:px-7 sm:py-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-white dark:bg-slate-950">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-primary-100 dark:bg-primary-500/15 flex items-center justify-center text-primary-600 dark:text-primary-400 shrink-0">
                      <Info className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2px]" />
                    </div>
                    <div className="flex flex-col justify-center min-w-0">
                      <Dialog.Title
                        as="h3"
                        className="text-lg sm:text-xl font-bold tracking-tight text-slate-950 dark:text-white leading-tight truncate"
                      >
                        Шкала НДФЛ за {year} год
                      </Dialog.Title>
                      <p className="text-slate-500 dark:text-slate-400 text-[11px] sm:text-xs font-medium leading-tight mt-0.5 truncate">
                        Ступенчатый расчёт налога
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Закрыть"
                    onClick={onClose}
                    className="w-9 h-9 shrink-0 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/5 rounded-full transition-colors active:scale-90 cursor-pointer relative after:content-[''] after:absolute after:-inset-1.5"
                  >
                    <X className="w-5 h-5 text-slate-500" />
                  </button>
                </div>

                {/* Body */}
                <div
                  ref={modalBodyRef}
                  className="p-6 sm:p-8 shrink min-h-0 overflow-y-auto overscroll-contain [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
                >
                  <div className="space-y-5">
                    <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                      В {year} году применяется прогрессивная шкала НДФЛ. Повышенная ставка действует только на сумму дохода, превышающую предыдущий порог, а итог округляется до целых рублей (ст. 52 НК РФ).
                    </p>

                    <div className="bg-slate-50/80 dark:bg-slate-900/70 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 overflow-hidden">
                      <div className="grid grid-cols-12 gap-2 p-3 px-4 bg-slate-100/80 dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                        <div className="col-span-8">Доход за год</div>
                        <div className="col-span-4 text-right">Ставка</div>
                      </div>
                      <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                        {brackets.map((bracket, index) => {
                          const prevLimit = index === 0 ? 0 : (brackets[index - 1].limit || 0);
                          const isOpenEnded =
                            bracket.limit === null ||
                            bracket.limit === Infinity ||
                            !Number.isFinite(bracket.limit);
                          return (
                            <div
                              key={`bracket-${index}-${bracket.rate}-${bracket.limit ?? 'inf'}`}
                              className="grid grid-cols-12 gap-2 p-3 px-4 items-center text-sm transition-colors hover:bg-slate-100/60 dark:hover:bg-slate-800/40"
                            >
                              <div className="col-span-8 text-slate-900 dark:text-white font-medium">
                                {isOpenEnded ? (
                                  <span>
                                    Свыше <span className="tabular-nums">{formatNumber(prevLimit)} ₽</span>
                                  </span>
                                ) : index === 0 ? (
                                  <span>
                                    До <span className="tabular-nums">{formatNumber(bracket.limit || 0)} ₽</span>
                                  </span>
                                ) : (
                                  <span>
                                    От <span className="tabular-nums">{formatNumber(prevLimit)}</span> до{' '}
                                    <span className="tabular-nums">{formatNumber(bracket.limit || 0)} ₽</span>
                                  </span>
                                )}
                              </div>
                              <div className="col-span-4 text-right font-bold text-primary-600 dark:text-primary-400">
                                <span className="tabular-nums">{Math.round(bracket.rate * 100)}%</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {exampleCalculation.breakdown.length > 0 && (
                      <div className="bg-primary-50/70 dark:bg-primary-900/20 p-4 sm:p-5 rounded-2xl border border-primary-200/60 dark:border-primary-800/30">
                        <h4 className="text-xs font-black uppercase tracking-wider text-primary-700 dark:text-primary-300 mb-2">
                          Пример расчёта за {year} год
                        </h4>
                        <div className="text-xs text-primary-700 dark:text-primary-300/90 leading-relaxed space-y-1">
                          <p>
                            При годовом доходе{' '}
                            <strong className="tabular-nums">
                              {formatNumber(exampleCalculation.sampleIncome)} ₽
                            </strong>
                            :
                          </p>
                          {exampleCalculation.breakdown.map((step, i) => (
                            <p key={i}>
                              •{' '}
                              {i === 0 ? 'С первых ' : 'С остальных '}
                              <span className="tabular-nums">{formatNumber(step.amount)} ₽</span> по ставке{' '}
                              <span className="tabular-nums">{Math.round(step.rate)}%</span> ={' '}
                              <span className="tabular-nums font-semibold">{formatNumber(step.tax)} ₽</span>
                            </p>
                          ))}
                          <p className="pt-1 font-bold text-primary-800 dark:text-primary-200">
                            Итого НДФЛ:{' '}
                            <span className="tabular-nums">{formatNumber(exampleCalculation.totalTax)} ₽</span>{' '}
                            (эффективная ставка{' '}
                            <span className="tabular-nums">{exampleCalculation.effectiveRate.toFixed(1)}%</span>)
                          </p>
                        </div>
                      </div>
                    )}
                    {year >= 2027 && (
                      <div className="bg-deposit-50/70 dark:bg-deposit-500/10 p-4 sm:p-5 rounded-2xl border border-deposit-200/60 dark:border-deposit-500/20 space-y-3">
                        <h4 className="text-xs font-black uppercase tracking-wider text-deposit-700 dark:text-deposit-300">
                          Вклады с {year} года (ФЗ № 363-ФЗ) и возврат с ЕНС
                        </h4>
                        <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed space-y-2">
                          <p>
                            <strong className="text-slate-900 dark:text-white">Единая шкала с зарплатой:</strong>{' '}
                            облагаемые проценты сверх лимита (160 000 ₽ за 2027 год по ставке ЦБ за 2026) складываются с доходами из раздела «Доходы» в общую шкалу 13%–22%.
                          </p>
                          <p>
                            <strong className="text-slate-900 dark:text-white">Удержание банками и доплата:</strong>{' '}
                            каждый банк удерживает 13% при выплате процентов сверх лимита только по своим счетам. По итогам года ФНС сводит все банки и доначисляет разницу со сроком оплаты до 1 декабря {year + 1} года (налог за 2026 год платится по-старому до 1 декабря 2027).
                          </p>
                          <p>
                            <strong className="text-slate-900 dark:text-white">Как вывести излишек (переплату):</strong>{' '}
                            если ошибку допустил банк внутри года — подайте заявление напрямую в банк (ст. 231 НК РФ). Если переплата попала на ЕНС после сверки ФНС — в ЛК ФЛ откройте <strong>«Единый налоговый счёт» → «Распорядиться сальдо» → «Заявление о возврате» (КНД 1112542)</strong>, укажите счёт или карту «Мир» и подпишите НЭП (ст. 79 НК РФ, зачисление обычно за 2–3 рабочих дня).
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Footer — Assets reference anatomy */}
                <div className="shrink-0 px-5 sm:px-6 pt-5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] sm:pb-6 flex justify-end border-t border-slate-200/50 dark:border-slate-800/50 bg-slate-50 dark:bg-slate-950 z-20">
                  <button
                    type="button"
                    onClick={onClose}
                    className="flex-1 sm:flex-none sm:w-auto py-3.5 sm:py-2 sm:px-6 flex items-center justify-center gap-2 text-sm sm:text-xs font-bold uppercase tracking-wide text-white bg-primary-500 hover:bg-primary-600 sm:hover:scale-[1.02] rounded-xl transition-[background-color,box-shadow,transform] shadow-[0_4px_16px_rgba(37,99,235,0.3)] hover:shadow-[0_4px_20px_rgba(37,99,235,0.4)] active:scale-95 cursor-pointer"
                  >
                    <Check className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2px]" />
                    Понятно
                  </button>
                </div>
              </motion.div>
            </Dialog.Panel>
          </div>
        </Dialog>
      )}
    </AnimatePresence>
  );
};
