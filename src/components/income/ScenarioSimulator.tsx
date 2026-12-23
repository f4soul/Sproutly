import React, { useState, useEffect, Fragment } from 'react';
import { Listbox, Transition } from '@headlessui/react';
import { SquareStop, Zap, HandCoins, RussianRuble, Gift, ChevronDown, Check, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { SimulationState } from '../../types';
import { cn, formatCurrency } from '../../lib/utils';
import { sanitizeDecimalInput } from '../../lib/numberInput';
import { ClearButton } from '../ui/ClearButton';
import { PrivacyBlur } from '../ui/PrivacyBlur';

interface ScenarioSimulatorProps {
  simulation: SimulationState;
  onUpdate: (simulation: SimulationState) => void;
  onClose?: () => void;
  bonusBase?: number;
  averageMonthlyNet?: number;
  isPrivate?: boolean;
}

const FREQ_OPTIONS = [
  { value: 'none', label: 'Нет' },
  { value: 'monthly', label: 'Месяц' },
  { value: 'quarterly', label: 'Квартал' },
  { value: 'annual', label: 'Год' },
] as const;

const TYPE_OPTIONS = [
  { value: 'coef', label: 'Кф.' },
  { value: 'fixed', label: '₽' },
] as const;

export function ScenarioSimulator({
  simulation,
  onUpdate,
  onClose,
  bonusBase = 0,
  averageMonthlyNet,
  isPrivate = false,
}: ScenarioSimulatorProps) {
  const [projectedSalaryStr, setProjectedSalaryStr] = useState<string>(() =>
    simulation.projectedSalary !== undefined ? String(simulation.projectedSalary) : ''
  );
  const [bonusValueStr, setBonusValueStr] = useState<string>(() =>
    simulation.bonusValue !== undefined ? String(simulation.bonusValue) : ''
  );
  const [extraIncomeStr, setExtraIncomeStr] = useState<string>(() =>
    simulation.extraIncome ? String(simulation.extraIncome) : ''
  );

  useEffect(() => {
    const currentNum = projectedSalaryStr === '' ? undefined : Number(projectedSalaryStr.replace(',', '.'));
    if (simulation.projectedSalary !== currentNum) {
      setProjectedSalaryStr(simulation.projectedSalary !== undefined ? String(simulation.projectedSalary) : '');
    }
  }, [simulation.projectedSalary]);

  useEffect(() => {
    const currentNum = bonusValueStr === '' ? undefined : Number(bonusValueStr.replace(',', '.'));
    if (simulation.bonusValue !== currentNum) {
      setBonusValueStr(simulation.bonusValue !== undefined ? String(simulation.bonusValue) : '');
    }
  }, [simulation.bonusValue]);

  useEffect(() => {
    const currentNum = extraIncomeStr === '' ? 0 : Number(extraIncomeStr.replace(',', '.'));
    if (simulation.extraIncome !== currentNum) {
      setExtraIncomeStr(simulation.extraIncome ? String(simulation.extraIncome) : '');
    }
  }, [simulation.extraIncome]);

  const stopSimulation = () => {
    setProjectedSalaryStr('');
    setBonusValueStr('');
    setExtraIncomeStr('');
    onUpdate({
      isActive: false,
      salaryIncrease: 0,
      bonusMultiplier: 1,
      extraIncome: 0,
      projectedSalary: undefined,
      projectedBonusCoef: undefined,
      bonusType: 'coef',
      bonusFrequency: 'quarterly',
      bonusValue: 0,
    });
  };

  const handleClose = () => {
    stopSimulation();
    onClose?.();
  };

  const handleProjectedSalaryChange = (val: string) => {
    const res = sanitizeDecimalInput(val);
    if (res) {
      setProjectedSalaryStr(res.display);
      onUpdate({ ...simulation, projectedSalary: res.value ?? undefined });
    }
  };

  const handleBonusValueChange = (val: string) => {
    const res = sanitizeDecimalInput(val);
    if (res) {
      setBonusValueStr(res.display);
      onUpdate({ ...simulation, bonusValue: res.value ?? undefined });
    }
  };

  const handleExtraIncomeChange = (val: string) => {
    const res = sanitizeDecimalInput(val);
    if (res) {
      setExtraIncomeStr(res.display);
      onUpdate({ ...simulation, extraIncome: res.value ?? 0 });
    }
  };

  const startSimulation = () => {
    onUpdate({ ...simulation, isActive: true });
  };

  const activeFreq = simulation.bonusFrequency || 'quarterly';
  const activeType = simulation.bonusType || 'coef';
  const effectiveSalary = (simulation.projectedSalary ?? bonusBase) * (1 + (simulation.salaryIncrease || 0) / 100);

  return (
    <div
      className={cn(
        "rounded-card p-5 lg:p-6 transition-colors duration-300 relative",
        simulation.isActive
          ? "bg-slate-100/50 dark:bg-[#0f121b] text-slate-900 dark:text-white border border-primary-500/25 dark:border-primary-500/30 shadow-[0_20px_50px_rgba(37,99,235,0.08)] dark:shadow-[0_20px_50px_rgba(37,99,235,0.15)]"
          : "bg-slate-50/80 dark:bg-slate-950/40 border border-slate-200 dark:border-white/10"
      )}
    >
      {/* Decorative Background Elements for Simulation Mode */}
      {simulation.isActive && (
        <div className="absolute inset-0 pointer-events-none rounded-card overflow-hidden z-0">
          <div className="absolute top-[-20%] right-[-10%] w-[50%] h-[150%] bg-primary-600/10 blur-[120px] rounded-full" />
          <div className="absolute bottom-[-20%] left-[-10%] w-[30%] h-[100%] bg-deposit-600/10 blur-[100px] rounded-full" />
        </div>
      )}

      <div className="relative z-10 flex flex-col gap-4">
        {/* Header Section */}
        <div className="flex items-center justify-between gap-3 w-full relative">
          <div className="flex items-center gap-3 flex-row min-w-0 flex-1">
            <div
              className={cn(
                "w-12 h-12 rounded-2xl flex items-center justify-center transition-colors duration-300 shadow-inner shrink-0",
                simulation.isActive
                  ? "bg-primary-50 dark:bg-[#1A1F30] text-primary-600 dark:text-primary-400 border border-primary-100/30 dark:border-white/5"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-400"
              )}
            >
              <Zap size={20} fill={simulation.isActive ? "currentColor" : "none"} className={simulation.isActive ? "animate-pulse" : ""} />
            </div>
            <div className="min-w-0 flex-1 flex flex-col justify-center gap-1">
              <div className="flex items-center">
                <h3 className="text-base sm:text-lg font-black uppercase tracking-[0.1em] whitespace-nowrap leading-none text-slate-950 dark:text-white">
                  What-if
                </h3>
              </div>

              <div className="min-h-4 flex items-center">
                <AnimatePresence mode="wait">
                  {!simulation.isActive ? (
                    <motion.p
                      key="promo-text"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.16 }}
                      className="text-[10px] sm:text-xs text-slate-500 truncate select-none leading-tight"
                    >
                      Прогноз дохода
                    </motion.p>
                  ) : (
                    averageMonthlyNet !== undefined && (
                      <motion.div
                        key="average-badge"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.16 }}
                        className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 leading-tight text-deposit-600 dark:text-deposit-400 drop-shadow-[0_0_8px_rgba(20,184,166,0.4)] select-none min-w-0"
                      >
                        <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-widest opacity-80 whitespace-nowrap">
                          Средний Net:
                        </span>
                        <span className="text-[11px] sm:text-xs font-black tabular-nums whitespace-nowrap">
                          <PrivacyBlur isPrivate={isPrivate}>~{formatCurrency(averageMonthlyNet)}/мес.</PrivacyBlur>
                        </span>
                      </motion.div>
                    )
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 self-center sm:self-auto shrink-0">
            {simulation.isActive ? (
              <button
                type="button"
                onClick={stopSimulation}
                aria-label="Остановить симуляцию"
                className="relative group flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 bg-slate-100 dark:bg-white/5 hover:bg-rose-500/10 text-slate-700 dark:text-white hover:text-rose-500 dark:hover:text-rose-400 rounded-xl transition-colors border border-slate-200 dark:border-white/10 hover:border-rose-500/20 active:scale-95 after:content-[''] after:absolute after:-inset-y-1.5 after:-left-1.5 after:right-0"
                title="Остановить симуляцию"
              >
                <SquareStop size={16} fill="currentColor" className="transition-transform group-hover:scale-110" />
              </button>
            ) : (
              <button
                type="button"
                onClick={startSimulation}
                aria-label="Запустить симуляцию"
                className="relative group flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 bg-primary-500 hover:bg-primary-600 text-white rounded-xl transition-colors shadow-sm active:scale-95 after:content-[''] after:absolute after:-inset-y-1.5 after:-left-1.5 after:right-0"
                title="Запустить симуляцию"
              >
                <Zap size={16} fill="currentColor" className="transition-transform group-hover:scale-110" />
              </button>
            )}
            {onClose && (
              <button
                type="button"
                onClick={handleClose}
                aria-label="Закрыть What-if"
                title="Остановить и закрыть What-if"
                className="relative flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-white/10 transition-colors active:scale-95 cursor-pointer focus:outline-none after:content-[''] after:absolute after:-inset-y-1.5 after:left-0 after:-right-1.5"
              >
                <X size={18} />
              </button>
            )}
          </div>
        </div>

        {/* Responsive layout Flex Grid */}
        <div className="flex flex-col lg:flex-row gap-4">
          {/* Left Column: Base Salary & Extra Income */}
          <div className="flex flex-row lg:flex-col gap-4 w-full lg:w-1/3">
            {/* Card 1: Base Salary */}
            <div
              className={cn(
                "relative flex-1 group p-4 lg:p-5 gap-0.5 rounded-2xl transition-colors duration-200 flex flex-col justify-between min-h-[100px]",
                simulation.isActive
                  ? "bg-white dark:bg-white/5 backdrop-blur-xl border border-deposit-500/30 hover:border-deposit-500/40"
                  : "bg-slate-50/80 dark:bg-slate-950/40 backdrop-blur-xl border border-slate-200 dark:border-white/5"
              )}
            >
              <div className="flex items-start justify-between gap-1.5 flex-nowrap w-full">
                <div className="flex items-center gap-1.5 min-w-0 pr-1">
                  <HandCoins size={14} className={cn("shrink-0", simulation.isActive ? "text-deposit-600 dark:text-deposit-400" : "text-slate-400")} />
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 truncate">
                    {simulation.isActive ? "Новый оклад" : "Оклад"}
                  </span>
                </div>
                {simulation.isActive && (simulation.salaryIncrease ?? 0) > 0 && (
                  <span className="text-[10px] font-black uppercase tracking-wider text-deposit-600 dark:text-deposit-400 bg-deposit-500/10 px-1.5 py-0.5 rounded-md border border-deposit-500/20 shrink-0 select-none">
                    <span className="tabular-nums">+{simulation.salaryIncrease}%</span>
                  </span>
                )}
              </div>

              {simulation.isActive ? (
                <div className="mt-auto flex flex-col gap-0.5">
                  <div className="flex items-baseline text-deposit-600 dark:text-deposit-400 select-all font-sans font-semibold text-xl sm:text-2xl tracking-tight leading-none">
                    <PrivacyBlur isPrivate={isPrivate}>
                      <span className="tabular-nums">
                        {formatCurrency(effectiveSalary).replace(/\s?[₽|RUB]$/i, '')}
                      </span>
                      <span className="text-sm font-semibold opacity-85 ml-1">₽</span>
                    </PrivacyBlur>
                  </div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mt-1">
                    Базовый:{' '}
                    <PrivacyBlur isPrivate={isPrivate}>
                      <span className="tabular-nums">{formatCurrency(simulation.projectedSalary ?? bonusBase)}</span>
                    </PrivacyBlur>
                  </span>
                </div>
              ) : isPrivate ? (
                <div className="mt-auto flex items-baseline border-b border-slate-200 dark:border-slate-700/50 py-1 text-xl sm:text-2xl font-semibold text-slate-800 dark:text-white">
                  <PrivacyBlur isPrivate={true}>{formatCurrency(simulation.projectedSalary ?? bonusBase)}</PrivacyBlur>
                </div>
              ) : (
                <div className="mt-auto flex items-baseline border-b transition-colors border-slate-200 dark:border-slate-700/50 focus-within:border-primary-500 text-slate-800 dark:text-white">
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label="Прогнозируемый оклад"
                    value={projectedSalaryStr}
                    placeholder={bonusBase.toString()}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => handleProjectedSalaryChange(e.target.value)}
                    className="w-full bg-transparent outline-none focus:outline-none focus:ring-0 border-none shadow-none text-xl sm:text-2xl font-sans tracking-tight font-semibold py-1 pr-2"
                  />
                  <div className="flex items-center gap-1 shrink-0 mb-1">
                    {Boolean(projectedSalaryStr) && (
                      <ClearButton
                        onClick={() => handleProjectedSalaryChange('')}
                        title="Сбросить оклад к базовому"
                      />
                    )}
                    <span className="text-sm font-semibold text-slate-500 pointer-events-none">₽</span>
                  </div>
                </div>
              )}
            </div>

            {/* Card 2: Extra Income */}
            <div
              className={cn(
                "flex-1 group p-4 lg:p-5 rounded-2xl transition-colors duration-200 flex flex-col justify-between min-h-[100px]",
                simulation.isActive
                  ? "bg-white dark:bg-white/5 backdrop-blur-xl border border-slate-200 dark:border-white/10 shadow-sm hover:border-slate-300 dark:hover:border-white/20"
                  : "bg-slate-50/80 dark:bg-slate-950/40 backdrop-blur-xl border border-slate-200 dark:border-white/5"
              )}
            >
              <div className="flex items-center gap-2">
                <RussianRuble size={14} className={simulation.isActive ? "text-primary-600 dark:text-primary-400" : "text-slate-400"} />
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Доп. доход</span>
              </div>
              {isPrivate ? (
                <div className="mt-auto flex items-baseline border-b border-slate-200 dark:border-slate-700/50 py-1 text-xl sm:text-2xl font-semibold text-slate-800 dark:text-white">
                  <PrivacyBlur isPrivate={true}>{formatCurrency(simulation.extraIncome || 0)}</PrivacyBlur>
                </div>
              ) : (
                <div
                  className={cn(
                    "mt-auto flex items-baseline border-b transition-colors",
                    simulation.isActive
                      ? "border-slate-200 dark:border-white/20 focus-within:border-primary-500 dark:focus-within:border-primary-400 text-slate-800 dark:text-white"
                      : "border-slate-200 dark:border-slate-700/50 focus-within:border-primary-500 text-slate-800 dark:text-white"
                  )}
                >
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label="Дополнительный доход"
                    value={extraIncomeStr}
                    placeholder="0"
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => handleExtraIncomeChange(e.target.value)}
                    className="w-full bg-transparent outline-none focus:outline-none focus:ring-0 border-none shadow-none text-xl sm:text-2xl font-sans tracking-tight font-semibold py-1 pr-2"
                  />
                  <div className="flex items-center gap-1 shrink-0 mb-1">
                    {Boolean(extraIncomeStr) && (
                      <ClearButton
                        onClick={() => handleExtraIncomeChange('')}
                        title="Очистить доп. доход"
                      />
                    )}
                    <span className="text-sm font-semibold text-slate-500 pointer-events-none">₽</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Combined Bonus & Salary Increase */}
          <div
            className={cn(
              "w-full lg:w-2/3 group p-4 lg:p-5 rounded-2xl transition-colors duration-200 flex flex-col justify-between min-h-[100px] relative",
              simulation.isActive
                ? "bg-white dark:bg-white/5 backdrop-blur-xl border border-slate-200 dark:border-white/10 shadow-sm hover:border-slate-300 dark:hover:border-white/20"
                : "bg-slate-50/80 dark:bg-slate-950/40 backdrop-blur-xl border border-slate-200 dark:border-white/5"
            )}
          >
            {/* Premium Controls Row */}
            <div className="flex flex-row items-end justify-between gap-4 sm:gap-6 mb-4 lg:mb-6">
              <div className="flex flex-col gap-2 shrink-0">
                <div className="flex items-center gap-2">
                  <Gift size={14} className={simulation.isActive ? "text-primary-400" : "text-slate-400"} />
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Премия</span>
                </div>

                <Listbox
                  value={activeFreq}
                  onChange={(val) => onUpdate({ ...simulation, bonusFrequency: val })}
                >
                  {({ open }) => (
                    <div className={cn("relative", open && "z-50")}>
                      <Listbox.Button
                        aria-label="Периодичность премии"
                        className={cn(
                          "text-[10px] font-semibold uppercase flex items-center justify-between gap-2 transition-colors border rounded-lg px-2 py-1 outline-none w-[96px]",
                          simulation.isActive
                            ? "bg-slate-100 dark:bg-white/10 text-slate-800 dark:text-white border-slate-200 dark:border-white/20 hover:bg-slate-200 dark:hover:bg-white/20"
                            : "bg-slate-50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300 border-slate-200/70 dark:border-slate-800/70 hover:bg-white dark:hover:bg-slate-700 hover:text-primary-600 dark:hover:text-primary-400"
                        )}
                      >
                        <span>{FREQ_OPTIONS.find((o) => o.value === activeFreq)?.label || 'Квартал'}</span>
                        <ChevronDown size={12} className={cn("transition-transform", open && "rotate-180")} />
                      </Listbox.Button>

                      <Transition
                        as={Fragment}
                        enter="transition ease-out duration-150"
                        enterFrom="opacity-0 scale-95 translate-y-1"
                        enterTo="opacity-100 scale-100 translate-y-0"
                        leave="transition ease-in duration-100"
                        leaveFrom="opacity-100 scale-100 translate-y-0"
                        leaveTo="opacity-0 scale-95 translate-y-1"
                      >
                        <Listbox.Options className="absolute left-0 top-full mt-1.5 min-w-[130px] bg-white dark:bg-[#0B0F19] border border-slate-200/70 dark:border-white/[0.08] rounded-2xl shadow-2xl z-50 outline-none p-1.5 flex flex-col gap-0.5">
                          {FREQ_OPTIONS.map((opt) => (
                            <Listbox.Option
                              key={opt.value}
                              value={opt.value}
                              className={({ active, selected }) =>
                                cn(
                                  "w-full px-3 py-2 text-left text-[10px] rounded-xl font-bold uppercase tracking-wider transition-colors border border-transparent flex items-center justify-between gap-1.5 cursor-pointer select-none",
                                  selected
                                    ? "bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white border-slate-200/50 dark:border-white/[0.06] font-black"
                                    : active
                                      ? "bg-slate-100/70 dark:bg-slate-800/60 text-slate-900 dark:text-white"
                                      : "text-slate-500 dark:text-slate-400"
                                )
                              }
                            >
                              {({ selected }) => (
                                <>
                                  <span>{opt.label}</span>
                                  {selected && <Check size={10} className="text-deposit-500 shrink-0 stroke-[2.5px]" />}
                                </>
                              )}
                            </Listbox.Option>
                          ))}
                        </Listbox.Options>
                      </Transition>
                    </div>
                  )}
                </Listbox>
              </div>

              <div
                className={cn(
                  "relative flex-1 w-full max-w-[160px] flex items-center border-b transition-colors pb-1",
                  simulation.isActive
                    ? "border-slate-200 dark:border-white/20 focus-within:border-primary-500 dark:focus-within:border-primary-400 text-slate-800 dark:text-white"
                    : "border-slate-300 dark:border-slate-700 focus-within:border-primary-500 text-slate-800 dark:text-white"
                )}
              >
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="Размер премии в симуляции"
                  value={bonusValueStr}
                  placeholder={activeType === 'coef' ? "0.3" : "50000"}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => handleBonusValueChange(e.target.value)}
                  className="w-full bg-transparent outline-none focus:outline-none focus:ring-0 border-none shadow-none text-xl sm:text-2xl font-sans tracking-tight font-semibold text-right mr-1"
                />
                {Boolean(bonusValueStr) && (
                  <div className="mr-1.5 shrink-0 self-center">
                    <ClearButton
                      onClick={() => handleBonusValueChange('')}
                      title="Очистить значение"
                    />
                  </div>
                )}

                <Listbox
                  value={activeType}
                  onChange={(val) => onUpdate({ ...simulation, bonusType: val })}
                >
                  {({ open }) => (
                    <div className={cn("relative shrink-0", open ? "z-50" : "z-30")}>
                      <Listbox.Button
                        aria-label="Тип расчёта премии"
                        className={cn(
                          "text-[10px] font-semibold uppercase flex items-center justify-between gap-1 transition-colors border rounded-md px-1.5 py-0.5 outline-none",
                          simulation.isActive
                            ? "bg-slate-100 dark:bg-white/10 text-slate-800 dark:text-white border-slate-200 dark:border-white/20 hover:bg-slate-200 dark:hover:bg-white/20"
                            : "bg-slate-50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300 border-slate-200/70 dark:border-slate-800/70 hover:bg-white dark:hover:bg-slate-700"
                        )}
                      >
                        <span>{TYPE_OPTIONS.find((o) => o.value === activeType)?.label || 'Кф.'}</span>
                        <ChevronDown size={10} className={cn("transition-transform opacity-70", open && "rotate-180")} />
                      </Listbox.Button>

                      <Transition
                        as={Fragment}
                        enter="transition ease-out duration-150"
                        enterFrom="opacity-0 scale-95 translate-y-1"
                        enterTo="opacity-100 scale-100 translate-y-0"
                        leave="transition ease-in duration-100"
                        leaveFrom="opacity-100 scale-100 translate-y-0"
                        leaveTo="opacity-0 scale-95 translate-y-1"
                      >
                        <Listbox.Options className="absolute right-0 top-full mt-1.5 min-w-[100px] bg-white dark:bg-[#0B0F19] border border-slate-200/70 dark:border-white/[0.08] rounded-2xl shadow-2xl z-50 outline-none p-1.5 flex flex-col gap-0.5">
                          {TYPE_OPTIONS.map((opt) => (
                            <Listbox.Option
                              key={opt.value}
                              value={opt.value}
                              className={({ active, selected }) =>
                                cn(
                                  "w-full px-2.5 py-1.5 text-left text-[10px] rounded-xl font-bold uppercase tracking-wider transition-colors border border-transparent flex items-center justify-between gap-1.5 cursor-pointer select-none",
                                  selected
                                    ? "bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white border-slate-200/50 dark:border-white/[0.06] font-black"
                                    : active
                                      ? "bg-slate-100/70 dark:bg-slate-800/60 text-slate-900 dark:text-white"
                                      : "text-slate-500 dark:text-slate-400"
                                )
                              }
                            >
                              {({ selected }) => (
                                <>
                                  <span>{opt.label}</span>
                                  {selected && <Check size={10} className="text-deposit-500 shrink-0 stroke-[2.5px]" />}
                                </>
                              )}
                            </Listbox.Option>
                          ))}
                        </Listbox.Options>
                      </Transition>
                    </div>
                  )}
                </Listbox>
              </div>
            </div>

            {/* Growth Controls Row */}
            <div className="flex flex-col mt-auto">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <HandCoins size={14} className={simulation.isActive ? "text-primary-600 dark:text-primary-400" : "text-slate-400"} />
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Индексация</span>
                </div>
                <span className="inline-flex items-center justify-center text-center text-[10px] font-bold text-primary-600 dark:text-primary-400 bg-primary-500/10 px-2 py-0.5 rounded-md tabular-nums">
                  +{simulation.salaryIncrease}%
                </span>
              </div>
              <input
                type="range"
                aria-label="Процент индексации оклада"
                min="0"
                max="100"
                step="5"
                value={simulation.salaryIncrease}
                onChange={(e) => onUpdate({ ...simulation, salaryIncrease: Number(e.target.value) })}
                className="premium-range my-1"
              />
              <div className="flex justify-between mt-2 px-1">
                <span className="text-[10px] font-semibold opacity-50 text-slate-400">0%</span>
                <span className="text-[10px] font-semibold opacity-50 text-slate-400">100%</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
