import React, { useState, useId, useEffect, useRef, Fragment } from 'react';
import { Dialog } from '@headlessui/react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Save, Columns, CalendarDays, CalendarCheck2, Plus, SlidersHorizontal, ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils';
import { TableInput } from '../ui/TableInput';
import { formatCurrency } from "../../lib/taxCalculator";
import { useModalScrollLock } from '../../lib/useModalScrollLock';

export interface IncomeTableSettings {
  showQuarterly?: boolean;
  showAnnual?: boolean;
  showMonthly?: boolean;
  showExtraAnnual?: boolean;
  annualCalcType?: 'rub' | 'percent' | 'coef' | 'percent_annual';
  extraAnnualCalcType?: 'rub' | 'percent' | 'coef' | 'percent_annual';
  quarterCalcType?: 'rub' | 'percent' | 'coef';
  mainCalcType?: 'rub' | 'percent' | 'coef';
}

function SegmentedControl<T extends string>({
  options,
  value,
  onChange
}: {
  options: { label: string; value: T }[];
  value: T;
  onChange: (val: T) => void;
}) {
  const id = useId();
  return (
    <div className="flex bg-slate-100/80 dark:bg-slate-900/80 p-1 rounded-xl border border-slate-200/50 dark:border-slate-800/50 w-full relative h-full">
      {options.map((opt) => {
        const isActive = value === opt.value;
        return (
          <button
            type="button"
            key={opt.value}
            onClick={(e) => {
              e.preventDefault();
              onChange(opt.value);
            }}
            className={cn(
              "relative flex-1 flex items-center justify-center text-[10px] font-bold uppercase tracking-wider py-1.5 px-2 rounded-lg transition-colors duration-200 z-20 outline-none leading-none text-center whitespace-nowrap",
              isActive
                ? "text-slate-900 dark:text-white"
                : "text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
            )}
          >
            <span className="relative z-20">{opt.label}</span>
            {isActive && (
              <motion.div
                layout="position"
                layoutId={`segmented-pill-${id}`}
                className="absolute inset-0 bg-white dark:bg-slate-800 rounded-[10px] shadow-[0_1px_3px_rgba(0,0,0,0.1)] border border-slate-200/50 dark:border-slate-700 z-10"
                transition={{ type: "spring", bounce: 0.15, duration: 0.45 }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

function PremiumAccordionItem({
  label,
  icon,
  checked,
  onToggle,
  calcType,
  onCalcTypeChange,
  options
}: {
  label: string;
  icon: React.ReactNode;
  checked: boolean;
  onToggle: (val: boolean) => void;
  calcType: string;
  onCalcTypeChange: (val: any) => void;
  options?: { label: string; value: string }[];
}) {
  const [isExpanded, setIsExpanded] = useState(false);

  const defaultOptions = [
    { label: 'Сумма (₽)', value: 'rub' },
    { label: '% от оклада', value: 'percent' },
    { label: 'Коэф.', value: 'coef' }
  ];

  const currentOptions = options || defaultOptions;
  const currentLabel = currentOptions.find((o) => o.value === calcType)?.label || 'Сумма (₽)';
  const showBody = checked && isExpanded;

  const handleRowToggle = () => {
    if (checked) {
      setIsExpanded((prev) => !prev);
    } else {
      onToggle(true);
      setIsExpanded(true);
    }
  };

  return (
    <div
      className={cn(
        "border transition-colors duration-200 rounded-2xl overflow-hidden group",
        checked
          ? "border-primary-500/30 bg-primary-500/5 dark:bg-primary-500/10"
          : "border-slate-200/80 dark:border-slate-800/80 bg-slate-50/80 dark:bg-slate-900/70 hover:border-slate-300 dark:hover:border-slate-700"
      )}
    >
      <div
        className="flex items-center justify-between p-2.5 cursor-pointer select-none relative"
        onClick={handleRowToggle}
        role="button"
        tabIndex={0}
        aria-expanded={showBody}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleRowToggle();
          }
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={cn(
              "w-8.5 h-8.5 rounded-xl flex items-center justify-center transition-colors shadow-sm shrink-0",
              checked
                ? "bg-primary-500 text-white"
                : "bg-slate-100 dark:bg-slate-800 text-slate-500"
            )}
          >
            {icon}
          </div>
          <div className="flex flex-col min-w-0">
            <span
              className={cn(
                "font-black text-[11px] sm:text-xs tracking-wide uppercase leading-tight truncate",
                checked ? "text-slate-900 dark:text-white" : "text-slate-600 dark:text-slate-400"
              )}
            >
              {label}
            </span>
            {checked && (
              <span className="text-[10px] font-bold uppercase tracking-widest text-primary-500 leading-tight mt-0.5 truncate">
                {currentLabel}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3 mr-1 shrink-0">
          {checked && (
            <div
              className={cn(
                "text-slate-400 transition-transform duration-200 bg-slate-100 dark:bg-slate-800 rounded-full p-1",
                isExpanded && "rotate-180"
              )}
            >
              <ChevronDown className="w-3.5 h-3.5 stroke-[2.5px]" />
            </div>
          )}
          <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-label={`Включить премию: ${label}`}
            onClick={(e) => {
              e.stopPropagation();
              onToggle(!checked);
              if (checked) setIsExpanded(false);
            }}
            className={cn(
              "w-10 h-[22px] rounded-full transition-colors duration-200 relative flex items-center p-[2px] outline-none shrink-0 cursor-pointer active:scale-95 after:content-[''] after:absolute after:-inset-y-2.5 after:-inset-x-1.5",
              checked ? "bg-primary-500" : "bg-[#E9E9EA] dark:bg-[#39393D]"
            )}
          >
            <div
              className={cn(
                "absolute left-[8px] top-1/2 -translate-y-1/2 w-[1.5px] h-[7px] bg-white rounded-full transition-opacity duration-200 pointer-events-none",
                checked ? "opacity-100" : "opacity-0"
              )}
            />
            <div
              className={cn(
                "w-[18px] h-[18px] bg-white rounded-full shadow-[0_2px_4px_rgba(0,0,0,0.15),0_1px_1px_rgba(0,0,0,0.1)] transition-transform duration-200 ease-out z-10",
                checked ? "translate-x-[18px]" : "translate-x-0"
              )}
            />
          </button>
        </div>
      </div>

      <div
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-200 ease-out",
          showBody ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        )}
      >
        <div className="overflow-hidden">
          <div className="px-3 pb-3">
            <div className="p-2 bg-white dark:bg-slate-950/70 rounded-xl border border-slate-200/60 dark:border-slate-800/80 shadow-sm">
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400 block mb-1.5 px-1">
                Тип расчета
              </span>
              <div className="h-[36px] sm:h-[38px] w-full overflow-x-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                <div className="min-w-max h-full">
                  <SegmentedControl
                    options={currentOptions}
                    value={calcType}
                    onChange={onCalcTypeChange}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface IncomeSettingsDialogProps {
  isOpen: boolean;
  onClose: () => void;
  settings?: IncomeTableSettings;
  baseSalary: number;
  onSave: (settings: IncomeTableSettings, baseSalary: number, applyBaseToAll: boolean) => void;
}

export function IncomeSettingsDialog({
  isOpen,
  onClose,
  settings: initialSettings,
  baseSalary: initialBaseSalary,
  onSave
}: IncomeSettingsDialogProps) {
  const modalBodyRef = useRef<HTMLDivElement>(null);
  const [settings, setSettings] = useState<IncomeTableSettings>(
    initialSettings || { showQuarterly: true, showAnnual: true }
  );
  const [baseSalary, setBaseSalary] = useState(initialBaseSalary);
  const [applyBaseToAll, setApplyBaseToAll] = useState(false);

  useModalScrollLock(isOpen, modalBodyRef);

  useEffect(() => {
    if (isOpen) {
      setSettings(initialSettings || { showQuarterly: true, showAnnual: true });
      setBaseSalary(initialBaseSalary);
      setApplyBaseToAll(false);
    }
  }, [isOpen, initialSettings, initialBaseSalary]);

  const handleSave = () => {
    const safeBaseSalary = Math.max(0, Number.isFinite(baseSalary) ? baseSalary : 0);
    onSave(settings, safeBaseSalary, applyBaseToAll);
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <Dialog
          key="income-settings-dialog"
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
            className="fixed inset-0 md:left-68 bg-slate-950/60 dark:bg-slate-950/90 pointer-events-auto"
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
                className="relative bg-white dark:bg-slate-950 w-full max-w-[440px] lg:max-w-[480px] rounded-t-[32px] sm:rounded-[32px] shadow-2xl border border-slate-200 dark:border-slate-800/50 flex flex-col h-auto max-h-[90dvh] sm:max-h-[90vh] pointer-events-auto overflow-hidden transform-gpu will-change-[transform,opacity]"
              >
                {/* Header — Assets reference anatomy */}
                <div className="px-5 py-4 sm:px-7 sm:py-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-white dark:bg-slate-950">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-primary-100 dark:bg-primary-500/15 flex items-center justify-center text-primary-600 dark:text-primary-400 shrink-0">
                      <SlidersHorizontal className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2px]" />
                    </div>
                    <div className="flex flex-col justify-center min-w-0">
                      <Dialog.Title
                        as="h3"
                        className="text-lg sm:text-xl font-bold tracking-tight text-slate-950 dark:text-white leading-tight truncate"
                      >
                        Настройки доходов
                      </Dialog.Title>
                      <p className="text-slate-500 dark:text-slate-400 text-[11px] sm:text-xs font-medium leading-tight mt-0.5 truncate">
                        Базовый оклад и системные премии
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
                  className="shrink min-h-0 overflow-y-auto overscroll-contain [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
                >
                  <div className="p-6 sm:p-8 space-y-6">
                    {/* Base Salary Card */}
                    <div
                      className={cn(
                        "relative border transition-colors duration-200 rounded-3xl shadow-sm overflow-hidden flex flex-col",
                        applyBaseToAll
                          ? "border-teal-500/30 dark:border-teal-400/25 bg-teal-500/[0.04] dark:bg-teal-500/[0.06]"
                          : "border-slate-200/80 dark:border-slate-800/80 bg-slate-50/80 dark:bg-slate-900/70 hover:border-slate-300/80 dark:hover:border-slate-700"
                      )}
                    >
                      <div className="flex px-4 pt-4 pb-3 relative z-10 items-stretch gap-4 sm:gap-0">
                        <div className="flex-1 min-w-0 flex flex-col items-center justify-center gap-2 sm:pr-5">
                          <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400 select-none block leading-none">
                            Базовый оклад
                          </span>
                          <div className="flex items-center bg-white dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800 focus-within:border-teal-500/50 px-3 py-2.5 transition-colors w-full">
                            <TableInput
                              value={baseSalary}
                              onChange={(v) => setBaseSalary(Math.max(0, v))}
                              className="w-full bg-transparent border-transparent hover:border-transparent focus:border-transparent focus:ring-0 p-0 text-right pr-1.5 text-xl font-black text-slate-900 dark:text-white outline-none placeholder:text-slate-300 dark:placeholder:text-slate-700 h-6 leading-none"
                              hideDecimals={true}
                              isInteger={true}
                            />
                            <span className="text-sm font-bold text-slate-400 dark:text-slate-500 select-none shrink-0 font-sans pb-0.5">
                              ₽
                            </span>
                          </div>
                        </div>

                        <div className="hidden sm:block w-[1px] bg-slate-200 dark:bg-slate-800 self-stretch my-1" />

                        <div className="flex flex-col items-center justify-between sm:pl-5 text-center shrink-0 min-w-[108px] gap-2">
                          <span className="text-[10px] text-center font-black uppercase tracking-widest text-slate-500 dark:text-slate-400 select-none block leading-none">
                            Все месяцы
                          </span>
                          <div className="flex items-center justify-center flex-1">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={applyBaseToAll}
                              aria-label="Применить базовый оклад ко всем месяцам"
                              onClick={() => setApplyBaseToAll(!applyBaseToAll)}
                              className={cn(
                                "w-10 h-[22px] rounded-full transition-colors duration-200 relative flex items-center p-[2px] outline-none shrink-0 cursor-pointer active:scale-95 after:content-[''] after:absolute after:-inset-y-2.5 after:-inset-x-1.5",
                                applyBaseToAll ? "bg-teal-500" : "bg-[#E9E9EA] dark:bg-[#39393D]"
                              )}
                            >
                              <div
                                className={cn(
                                  "absolute left-[8px] top-1/2 -translate-y-1/2 w-[1.5px] h-[7px] bg-white rounded-full transition-opacity duration-200 pointer-events-none",
                                  applyBaseToAll ? "opacity-100" : "opacity-0"
                                )}
                              />
                              <div
                                className={cn(
                                  "w-[18px] h-[18px] bg-white rounded-full shadow-[0_2px_4px_rgba(0,0,0,0.15),0_1px_1px_rgba(0,0,0,0.1)] transition-transform duration-200 ease-out z-10",
                                  applyBaseToAll ? "translate-x-[18px]" : "translate-x-0"
                                )}
                              />
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Status Helper Bar */}
                      <div
                        className={cn(
                          "px-4 py-3 border-t text-[11px] font-medium relative z-10 flex items-start gap-2 transition-colors duration-200",
                          applyBaseToAll
                            ? "bg-teal-500/[0.04] border-teal-500/15 text-teal-700 dark:text-teal-400"
                            : "bg-slate-100/60 dark:bg-slate-950/50 border-slate-200/60 dark:border-slate-800/70 text-slate-500 dark:text-slate-400"
                        )}
                      >
                        <span className="shrink-0 text-sm leading-none mt-0.5" aria-hidden="true">
                          💡
                        </span>
                        <span className="leading-snug min-h-[28px] flex items-center">
                          <AnimatePresence mode="wait" initial={false}>
                            <motion.span
                              key={applyBaseToAll ? 'applied' : 'not_applied'}
                              initial={{ opacity: 0, y: 4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -4 }}
                              transition={{ duration: 0.15 }}
                              className="block"
                            >
                              {applyBaseToAll ? (
                                <>
                                  Оклады во всех <strong>12 месяцах</strong> года изменятся на{' '}
                                  <strong className="tabular-nums">{formatCurrency(baseSalary)}</strong> при
                                  сохранении.
                                </>
                              ) : (
                                <>
                                  Оклады в таблице останутся без изменений. Это значение будет шаблоном
                                  только для расчёта премий и новых месяцев.
                                </>
                              )}
                            </motion.span>
                          </AnimatePresence>
                        </span>
                      </div>
                    </div>

                    {/* System Bonuses */}
                    <div className="space-y-2">
                      <h4 className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest ml-1">
                        Системные премии
                      </h4>

                      <div className="flex flex-col gap-2">
                        <PremiumAccordionItem
                          label="Ежемесячная"
                          icon={<Columns className="w-4 h-4 stroke-[2.25px]" />}
                          checked={!!settings.showMonthly}
                          onToggle={(val) => setSettings({ ...settings, showMonthly: val })}
                          calcType={settings.mainCalcType || 'rub'}
                          onCalcTypeChange={(val) => setSettings({ ...settings, mainCalcType: val })}
                        />
                        <PremiumAccordionItem
                          label="Квартальная"
                          icon={<CalendarDays className="w-4 h-4 stroke-[2.25px]" />}
                          checked={settings.showQuarterly ?? true}
                          onToggle={(val) => setSettings({ ...settings, showQuarterly: val })}
                          calcType={settings.quarterCalcType || 'rub'}
                          onCalcTypeChange={(val) => setSettings({ ...settings, quarterCalcType: val })}
                        />
                        <PremiumAccordionItem
                          label="Годовая"
                          icon={<CalendarCheck2 className="w-4 h-4 stroke-[2.25px]" />}
                          checked={settings.showAnnual ?? true}
                          onToggle={(val) => setSettings({ ...settings, showAnnual: val })}
                          calcType={settings.annualCalcType || 'rub'}
                          onCalcTypeChange={(val) => setSettings({ ...settings, annualCalcType: val })}
                          options={[
                            { label: 'Сумма (₽)', value: 'rub' },
                            { label: '% оклада', value: 'percent' },
                            { label: '% годового', value: 'percent_annual' },
                            { label: 'Коэф.', value: 'coef' }
                          ]}
                        />
                        <PremiumAccordionItem
                          label="Дополнительная"
                          icon={<Plus className="w-4 h-4 stroke-[2.25px]" />}
                          checked={settings.showExtraAnnual ?? true}
                          onToggle={(val) => setSettings({ ...settings, showExtraAnnual: val })}
                          calcType={settings.extraAnnualCalcType || 'rub'}
                          onCalcTypeChange={(val) =>
                            setSettings({ ...settings, extraAnnualCalcType: val })
                          }
                          options={[
                            { label: 'Сумма (₽)', value: 'rub' },
                            { label: '% оклада', value: 'percent' },
                            { label: '% годового', value: 'percent_annual' },
                            { label: 'Коэф.', value: 'coef' }
                          ]}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Footer — Assets reference anatomy */}
                <div className="shrink-0 px-5 sm:px-6 pt-5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] sm:pb-6 flex gap-3 sm:gap-2 justify-end border-t border-slate-200/50 dark:border-slate-800/50 bg-slate-50 dark:bg-slate-950 z-20">
                  <button
                    type="button"
                    onClick={onClose}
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
  );
}
