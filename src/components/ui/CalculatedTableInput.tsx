import React, { Fragment, useState } from 'react';
import { Dialog } from '@headlessui/react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Calculator, XCircle, Save } from 'lucide-react';
import { cn } from '../../lib/utils';
import { formatCurrency } from '../../lib/taxCalculator';
import { parseNumericInput } from '../../lib/numberInput';
import { useModalScrollLock } from '../../lib/useModalScrollLock';

interface CalculatedTableInputProps {
  value: number;
  computedValue: number;
  baseAmount?: number;
  onChange: (val: number) => void;
  type: 'percent' | 'percent_annual' | 'coef' | 'percent_base';
  label: string;
  className?: string;
  mobileOnly?: boolean;
}

export const CalculatedTableInput = ({
  value,
  computedValue,
  baseAmount,
  onChange,
  type,
  label,
  className,
  mobileOnly = false
}: CalculatedTableInputProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [localValue, setLocalValue] = useState('');

  useModalScrollLock(isOpen);

  const handleOpen = () => {
    setLocalValue(value === 0 ? '' : value.toString().replace('.', ','));
    setIsOpen(true);
  };

  const handleClose = () => {
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setIsOpen(false);
  };

  const handleSave = () => {
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const parsed = parseNumericInput(localValue);
    const num = parsed !== null && parsed >= 0 ? parsed : 0;

    onChange(num);
    setIsOpen(false);
  };

  const sign = type.includes('percent') ? '%' : 'Коэф.';

  let liveComputed = computedValue;
  if (baseAmount !== undefined && localValue !== '') {
    const parsed = parseNumericInput(localValue);
    const v = parsed !== null && parsed >= 0 ? parsed : 0;
    if (type === 'coef') liveComputed = baseAmount * v;
    else liveComputed = baseAmount * (v / 100);
  } else if (localValue === '') {
    liveComputed = 0;
  }

  return (
    <>
      <div
        onClick={handleOpen}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleOpen();
          }
        }}
        className={cn(
          "w-full flex flex-col justify-center items-end cursor-pointer group relative",
          className
        )}
      >
        <div
          className={cn(
            "tabular-nums font-bold text-primary-600 dark:text-primary-400 w-full text-right truncate",
            mobileOnly && "pb-3"
          )}
        >
          {value > 0 ? value : 0}
        </div>
        {value > 0 && (
          <div
            className={cn(
              "text-slate-400 dark:text-slate-500 tabular-nums select-none pointer-events-none w-full text-left truncate",
              mobileOnly
                ? "absolute left-0 bottom-0 text-[10px] pr-1"
                : "mt-0.5 text-[10px] leading-none"
            )}
          >
            ≈{formatCurrency(computedValue)}
          </div>
        )}
      </div>

      <AnimatePresence>
        {isOpen && (
          <Dialog
            key={`calc-input-${label}`}
            as="div"
            className="fixed inset-0 z-[120] md:left-68"
            open={true}
            onClose={handleClose}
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
              onClick={handleClose}
            />
            <div className="fixed inset-0 md:left-68 z-10 flex items-end sm:items-center justify-center p-0 sm:p-4 pointer-events-none">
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
                  className="relative bg-white dark:bg-slate-950 rounded-t-[32px] sm:rounded-[32px] shadow-2xl max-w-sm w-full mx-auto overflow-hidden border border-slate-200 dark:border-slate-800/50 flex flex-col pointer-events-auto h-auto transform-gpu will-change-[transform,opacity]"
                >
                  {/* Header — Assets reference anatomy */}
                  <div className="px-5 py-4 sm:px-7 sm:py-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-white dark:bg-slate-950">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-primary-100 dark:bg-primary-500/15 flex items-center justify-center text-primary-600 dark:text-primary-400 shrink-0">
                        <Calculator className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2px]" />
                      </div>
                      <div className="flex flex-col justify-center min-w-0">
                        <Dialog.Title
                          as="h3"
                          className="text-lg font-bold text-slate-950 dark:text-white tracking-tight leading-tight truncate"
                        >
                          {label}
                        </Dialog.Title>
                        <p className="text-slate-500 dark:text-slate-400 text-[11px] sm:text-xs font-medium leading-tight mt-0.5 truncate">
                          {type === 'coef' ? 'Расчёт коэффициентом' : 'Расчёт в процентах'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Закрыть"
                      onClick={handleClose}
                      className="w-9 h-9 shrink-0 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/5 rounded-full transition-colors active:scale-90 cursor-pointer relative after:content-[''] after:absolute after:-inset-1.5"
                    >
                      <X className="w-5 h-5 text-slate-500" />
                    </button>
                  </div>

                  {/* Body */}
                  <div className="p-6 sm:p-7 space-y-4">
                    <div className="bg-slate-50/80 dark:bg-slate-900/70 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800/80 shadow-inner">
                      <div className="flex justify-between items-center text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-2">
                        <span>Задать значение</span>
                        <span>{type === 'coef' ? 'Коэффициент' : 'В процентах'}</span>
                      </div>

                      <div className="relative">
                        <input
                          type="text"
                          inputMode="decimal"
                          autoFocus
                          aria-label={label}
                          value={localValue}
                          onChange={(e) => setLocalValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSave();
                          }}
                          className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 pl-14 pr-10 text-lg tabular-nums font-bold text-primary-600 dark:text-primary-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/15 outline-none text-right placeholder:text-slate-300 dark:placeholder:text-slate-600 shadow-sm transition-colors"
                          placeholder="0"
                        />
                        <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 font-bold text-xs uppercase pointer-events-none">
                          {sign}
                        </div>
                        {localValue.length > 0 && (
                          <button
                            type="button"
                            aria-label="Очистить значение"
                            onClick={() => setLocalValue('')}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 transition-colors cursor-pointer"
                          >
                            <XCircle size={16} />
                          </button>
                        )}
                      </div>
                    </div>

                    {(type === 'coef' || type === 'percent' || type === 'percent_base') && baseAmount === 0 && (
                      <div className="px-3 py-2 bg-amber-50 dark:bg-amber-500/10 border border-amber-200/60 dark:border-amber-500/20 rounded-xl">
                        <span className="text-[11px] leading-tight font-medium text-amber-700 dark:text-amber-400 block text-center">
                          Укажите Базовый оклад в настройках, чтобы формула начала расчёт.
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-between px-1">
                      <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        Результат ({sign}):
                      </span>
                      <span className="tabular-nums font-bold text-primary-600 dark:text-primary-400">
                        ≈ {formatCurrency(liveComputed)}
                      </span>
                    </div>
                  </div>

                  {/* Footer — Assets reference anatomy */}
                  <div className="shrink-0 px-5 sm:px-6 pt-5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] sm:pb-6 flex gap-3 sm:gap-2 justify-end border-t border-slate-200/50 dark:border-slate-800/50 bg-slate-50 dark:bg-slate-950 z-20">
                    <button
                      type="button"
                      onClick={handleClose}
                      className="flex-1 sm:flex-none sm:w-auto py-3.5 sm:py-2 sm:px-5 text-sm sm:text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300 sm:text-slate-500 sm:dark:text-slate-400 bg-white/50 dark:bg-slate-800/80 sm:bg-transparent sm:dark:bg-transparent hover:bg-white dark:hover:bg-slate-700 sm:hover:bg-slate-200/50 sm:dark:hover:bg-slate-800 rounded-xl transition-colors active:scale-95 border border-slate-200 dark:border-slate-700/50 sm:border-transparent sm:dark:border-transparent shadow-sm sm:shadow-none cursor-pointer"
                    >
                      Отмена
                    </button>
                    <button
                      type="button"
                      onClick={handleSave}
                      className="flex-1 sm:flex-none sm:w-auto py-3.5 sm:py-2 sm:px-6 flex items-center justify-center gap-2 text-sm sm:text-xs font-bold uppercase tracking-wide text-white bg-primary-500 hover:bg-primary-600 sm:hover:scale-[1.02] rounded-xl transition-[background-color,box-shadow,transform] shadow-[0_4px_16px_rgba(37,99,235,0.3)] hover:shadow-[0_4px_20px_rgba(37,99,235,0.4)] active:scale-95 cursor-pointer"
                    >
                      <Save className="w-4 h-4 sm:w-5 sm:h-5 stroke-[1.5px]" />
                      Сохранить
                    </button>
                  </div>
                </motion.div>
              </Dialog.Panel>
            </div>
          </Dialog>
        )}
      </AnimatePresence>
    </>
  );
};
