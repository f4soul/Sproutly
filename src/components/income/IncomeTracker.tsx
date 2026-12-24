import { logger } from '../../lib/logger';
import React, { useState, useEffect, useMemo, useTransition } from 'react';
import { SimulationState, MonthData, Deposit, TaxYearSettings } from '../../types';
import { getOfficialTaxBrackets } from '../../lib/constants';
import { buildNewIncomeYear, getDefaultExpandedQuarters } from '../../lib/helpers';
import { calculateIncomeSchedule, calculateQuarterKrd, calculateYearKrd } from '../../lib/incomeCalculations';
import { TaxReferenceModal } from './TaxReferenceModal';
import { ClearDataModal } from '../ui/ClearDataModal';
import { DeleteYearModal } from './DeleteYearModal';
import { CopyYearModal } from './CopyYearModal';
import { YearSummary } from './YearSummary';
import { YearTabs } from './YearTabs';
import { ScenarioSimulator } from './ScenarioSimulator';

import { useIncome } from '../../context/IncomeContext';
import { showToast } from '../../lib/toast';
import { cn, formatCurrency } from '../../lib/utils';
import { CalendarService } from '../../services/CalendarService';
import { IncomeDesktopTable } from './IncomeDesktopTable';
import { IncomeMobileView } from './IncomeMobileView';
import { useIncomeTotals } from '../../hooks/useIncomeTotals';
import { IncomeSettingsDialog } from './IncomeSettingsDialog';
import { IncomeColumnsDialog } from './IncomeColumnsDialog';
import { GrainLoader } from '../ui/GrainLoader';

const EMPTY_DEPOSITS: Deposit[] = [];
const EMPTY_TAX_SETTINGS: TaxYearSettings[] = [];

interface IncomeTrackerProps {
  isPrivate: boolean;
  setIsPrivate: (val: boolean) => void;
}

export function IncomeTracker({ isPrivate }: IncomeTrackerProps) {
  const { state, setState, isInitialized } = useIncome();
  
  const handleCopy = React.useCallback(async (value: number, _type?: 'net' | 'gross' | 'tax') => {
    try {
      const formatted = Number.isFinite(value) ? String(Math.round(value * 100) / 100) : '0';
      await navigator.clipboard.writeText(formatted);
      showToast('Сумма скопирована в буфер обмена');
    } catch (e) {
      logger.error('Failed to copy income value:', e);
      showToast('Не удалось скопировать сумму', 'error');
    }
  }, []);

  const [expandedQuarters, setExpandedQuarters] = useState<Record<number, boolean>>(() => getDefaultExpandedQuarters(state.activeYear));
  const [isTaxInfoModalOpen, setIsTaxInfoModalOpen] = useState(false);
  const [isClearModalOpen, setIsClearModalOpen] = useState(false);
  const [isCopyModalOpen, setIsCopyModalOpen] = useState(false);
  const [isDeleteYearModalOpen, setIsDeleteYearModalOpen] = useState(false);
  const [isSimulationOpen, setIsSimulationOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isColumnsOpen, setIsColumnsOpen] = useState(false);
  const isAddingYearRef = React.useRef(false);
  
  const [, startTransition] = useTransition();
  const handleSetActiveYear = (year: number) => {
    startTransition(() => {
      setState(prev => ({ ...prev, activeYear: year }));
    });
  };

  const [simulation, setSimulation] = useState<SimulationState>({
    isActive: false,
    salaryIncrease: 0,
    bonusMultiplier: 1,
    extraIncome: 0
  });

  const activeYearData = state.years[state.activeYear];

  // Initialize V2 data structure if not present
  useEffect(() => {
    if (isInitialized && activeYearData && !activeYearData.v2) {
      setState(prev => {
        const newYears = { ...prev.years };
        const currentData = newYears[prev.activeYear];
        if (currentData && !currentData.v2) {
          newYears[prev.activeYear] = {
            ...currentData,
            v2: {
              columns: [],
              settings: {
                showQuarterly: false,
                showAnnual: false,
                showMonthly: false,
                showExtraAnnual: false,
              },
              months: currentData.months.map(m => ({
                normDays: m.normDays,
                factDays: m.factDays,
                salary: m.salary,
                values: {}
              }))
            }
          };
        }
        return { ...prev, years: newYears };
      });
    }
  }, [isInitialized, activeYearData, setState]);

  useEffect(() => {
    if (isSimulationOpen && !simulation.isActive && activeYearData) {
      setSimulation(prev => ({
        ...prev,
        projectedSalary: activeYearData.bonusBase,
        bonusFrequency: 'quarterly',
        bonusType: 'coef',
        bonusValue: activeYearData.quarters?.[0]?.bonusCoef || 0.3
      }));
    } else if (!isSimulationOpen && simulation.isActive) {
      setSimulation(prev => ({ ...prev, isActive: false }));
    }
  }, [isSimulationOpen, simulation.isActive, activeYearData]);

  useEffect(() => {
    setExpandedQuarters(getDefaultExpandedQuarters(state.activeYear));
  }, [state.activeYear]);

  // --- Handlers ---

  const handleMonthChange = React.useCallback((monthIndex: number, field: keyof MonthData, value: number) => {
    setState(prev => {
      const currentYearData = prev.years[prev.activeYear];
      if (!currentYearData) return prev;
      const newYears = { ...prev.years };
      const newMonths = [...currentYearData.months];
      newMonths[monthIndex] = { ...newMonths[monthIndex], [field]: value };
      
      newYears[prev.activeYear] = { ...currentYearData, months: newMonths };
      return { ...prev, years: newYears };
    });
  }, [setState]);

  const addNewYear = async () => {
    if (isAddingYearRef.current) return;
    isAddingYearRef.current = true;

    try {
      const existingYears = Object.keys(state.years).map(Number).filter(Number.isFinite);
      const latestExistingYear = existingYears.length > 0 ? Math.max(...existingYears) : null;
      const newYear = latestExistingYear !== null ? latestExistingYear + 1 : new Date().getFullYear();

      // Attempt to fetch official working days for the new year
      let customNorms: number[] | undefined;
      try {
        customNorms = await CalendarService.getWorkingDays(newYear);
      } catch (e) {
        logger.error(e);
      }

      let inheritedFromYear: number | null = null;

      setState(prev => {
        const templateYear =
          (latestExistingYear !== null ? prev.years[latestExistingYear] : undefined) ||
          prev.years[prev.activeYear];
        inheritedFromYear = templateYear ? templateYear.year : null;

        const nextYearData = buildNewIncomeYear(newYear, {
          customNorms,
          templateYear,
        });

        const sourceBrackets =
          prev.taxBrackets[newYear] ||
          (newYear >= 2025 && (prev.taxBrackets[newYear - 1]?.length ?? 0) <= 2
            ? getOfficialTaxBrackets(newYear)
            : prev.taxBrackets[newYear - 1]) ||
          getOfficialTaxBrackets(newYear);
        const clonedBrackets = sourceBrackets.map((b) => ({
          ...b,
          limit: b.limit === null || !Number.isFinite(b.limit) ? Infinity : b.limit,
        }));

        return {
          ...prev,
          years: {
            ...prev.years,
            [newYear]: nextYearData,
          },
          activeYear: newYear,
          taxBrackets: {
            ...prev.taxBrackets,
            [newYear]: clonedBrackets,
          },
        };
      });

      showToast(
        inheritedFromYear
          ? `Добавлен ${newYear} год (структура из ${inheritedFromYear})`
          : `Добавлен ${newYear} год`
      );
    } finally {
      isAddingYearRef.current = false;
    }
  };

  const handleQuarterChange = React.useCallback((qIndex: number, field: 'bonusCoef' | 'bonusAmount', value: number) => {
    setState(prev => {
      const currentYearData = prev.years[prev.activeYear];
      if (!currentYearData) return prev;
      const newYears = { ...prev.years };
      const newQuarters = [...(currentYearData.quarters || Array.from({ length: 4 }, () => ({ bonusCoef: 0, bonusAmount: 0 })))];

      if (field === 'bonusCoef') {
        const krd = calculateQuarterKrd(currentYearData.months, qIndex);
        const base = currentYearData.bonusBase || 0;
        newQuarters[qIndex] = {
          bonusCoef: value,
          bonusAmount: Math.round((base * value * krd) * 100) / 100
        };
      } else {
        newQuarters[qIndex] = {
          ...newQuarters[qIndex],
          bonusAmount: Math.round(value * 100) / 100
        };
      }

      newYears[prev.activeYear] = { ...currentYearData, quarters: newQuarters };
      return { ...prev, years: newYears };
    });
  }, [setState]);

  const handleAnnualBonusChange = React.useCallback((field: 'annualBonusCoef' | 'annualBonusAmount' | 'extraBonusAmount' | 'bonusBase' | 'iisContribution' | 'deductions' | 'applyBaseToAll', value: number | { social?: number, property?: number, standard?: number }) => {
    if (field === 'applyBaseToAll') {
      setState(prev => {
        const currentYearData = prev.years[prev.activeYear];
        if (!currentYearData) return prev;
        const base = currentYearData.bonusBase || 0;
        const newYears = { ...prev.years };
        const newMonths = currentYearData.months.map(m => ({ ...m, salary: base }));
        newYears[prev.activeYear] = { ...currentYearData, months: newMonths };
        
        setTimeout(() => showToast(`Оклад во всех месяцах установлен равным базе (${formatCurrency(base)})`, 'success'), 0);
        return { ...prev, years: newYears };
      });
      return;
    }

    setState(prev => {
      const currentYearData = prev.years[prev.activeYear];
      if (!currentYearData) return prev;
      const newYears = { ...prev.years };
      
      if (field === 'extraBonusAmount') {
        newYears[prev.activeYear] = { ...currentYearData, extraBonusAmount: value as number };
        return { ...prev, years: newYears };
      }

      if (field === 'iisContribution') {
        newYears[prev.activeYear] = { ...currentYearData, iisContribution: value as number };
        return { ...prev, years: newYears };
      }

      if (field === 'deductions') {
        newYears[prev.activeYear] = { ...currentYearData, deductions: value as { social?: number, property?: number, standard?: number } };
        return { ...prev, years: newYears };
      }

      if (field === 'bonusBase') {
        newYears[prev.activeYear] = {
          ...currentYearData,
          bonusBase: value as number
        };
        return { ...prev, years: newYears };
      }

      if (field === 'annualBonusCoef') {
        const krdg = calculateYearKrd(currentYearData.months);
        const bonusBase = currentYearData.bonusBase || 0;
        newYears[prev.activeYear] = {
          ...currentYearData,
          annualBonusCoef: value as number,
          annualBonusAmount: Math.round((bonusBase * (value as number) * krdg) * 100) / 100
        };
        return { ...prev, years: newYears };
      }

      newYears[prev.activeYear] = {
        ...currentYearData,
        annualBonusAmount: value as number
      };
      return { ...prev, years: newYears };
    });
  }, [setState]);

  const handleValueChange = React.useCallback((index: number, colId: string, value: number) => {
    setState(prev => {
      const currentYear = prev.years[prev.activeYear];
      if (!currentYear || !currentYear.v2) return prev;
      const newYears = { ...prev.years };
      const newMonths = [...currentYear.v2.months];
      newMonths[index] = { 
        ...newMonths[index], 
        values: { ...newMonths[index].values, [colId]: value } 
      };
      newYears[prev.activeYear] = { ...currentYear, v2: { ...currentYear.v2, months: newMonths } };
      return { ...prev, years: newYears };
    });
  }, [setState]);

  const clearActiveYearData = () => {
    const targetYear = state.activeYear;
    setState(prev => {
      const currentData = prev.years[prev.activeYear];
      if (!currentData) return prev;
      const clearedMonths = currentData.months.map(m => ({
        normDays: m.normDays,
        factDays: m.normDays,
        salary: 0
      }));
      const clearedV2 = currentData.v2
        ? {
            ...currentData.v2,
            months: currentData.months.map(m => ({
              normDays: m.normDays,
              factDays: m.normDays,
              salary: 0,
              values: {}
            }))
          }
        : undefined;

      return {
        ...prev,
        years: {
          ...prev.years,
          [prev.activeYear]: {
            ...currentData,
            months: clearedMonths,
            quarters: Array.from({ length: 4 }, () => ({ bonusCoef: 0, bonusAmount: 0 })),
            bonusBase: 0,
            annualBonusCoef: 0,
            annualBonusAmount: 0,
            extraBonusAmount: 0,
            additionalIncome: 0,
            iisContribution: 0,
            deductions: { social: 0, property: 0, standard: 0 },
            v2: clearedV2
          }
        }
      };
    });
    showToast(`Данные за ${targetYear} год очищены`);
    setIsClearModalOpen(false);
  };

  const availableYears = Object.keys(state.years).map(Number).sort((a, b) => a - b);
  const currentIndex = availableYears.indexOf(state.activeYear);
  const prevYear = currentIndex > 0 ? availableYears[currentIndex - 1] : null;

  const copyFromPreviousYear = () => {
    if (prevYear === null || !state.years[prevYear]) {
      logger.warn(`Нет данных за предыдущий год для копирования.`);
      return;
    }
    const sourceYear = prevYear;
    setState(prev => {
      const prevData = prev.years[sourceYear];
      const currentData = prev.years[prev.activeYear];
      if (!prevData || !currentData) return prev;

      const newMonths = currentData.months.map((m, i) => ({
        ...m,
        salary: prevData.months[i]?.salary ?? 0,
      }));
      const newQuarters = Array.from({ length: 4 }, (_, i) => ({
        bonusCoef: prevData.quarters?.[i]?.bonusCoef || 0,
        bonusAmount: prevData.quarters?.[i]?.bonusAmount || 0,
      }));

      const copiedV2 = prevData.v2
        ? {
            columns: prevData.v2.columns.map(c => ({ ...c })),
            settings: { ...prevData.v2.settings },
            months: currentData.months.map((m, i) => ({
              normDays: m.normDays,
              factDays: m.factDays,
              salary: prevData.months[i]?.salary ?? 0,
              values: { ...(prevData.v2?.months[i]?.values || {}) }
            }))
          }
        : currentData.v2;

      return {
        ...prev,
        years: {
          ...prev.years,
          [prev.activeYear]: { 
            ...currentData, 
            months: newMonths, 
            quarters: newQuarters,
            additionalIncome: prevData.additionalIncome || 0,
            bonusBase: prevData.bonusBase || 0,
            annualBonusCoef: prevData.annualBonusCoef || 0,
            annualBonusAmount: prevData.annualBonusAmount || 0,
            extraBonusAmount: prevData.extraBonusAmount || 0,
            iisContribution: prevData.iisContribution || 0,
            deductions: prevData.deductions ? { ...prevData.deductions } : { social: 0, property: 0, standard: 0 },
            v2: copiedV2
          }
        }
      };
    });
    showToast(`Данные из ${sourceYear} года скопированы`);
    setIsCopyModalOpen(false);
  };

  const deleteActiveYear = () => {
    if (availableYears.length <= 1) {
      showToast("Нельзя удалить единственный год", "info");
      return;
    }

    const deletedYear = state.activeYear;
    setState(prev => {
      const yearToDelete = prev.activeYear;
      const newYears = { ...prev.years };
      delete newYears[yearToDelete];
      
      const newTaxBrackets = { ...prev.taxBrackets };
      delete newTaxBrackets[yearToDelete];
      
      const newAvailableYears = Object.keys(newYears).map(Number).sort((a, b) => a - b);
      const newActiveYear = newAvailableYears.includes(yearToDelete - 1) 
        ? yearToDelete - 1 
        : newAvailableYears[newAvailableYears.length - 1];

      return { ...prev, years: newYears, activeYear: newActiveYear, taxBrackets: newTaxBrackets };
    });
    
    showToast(`${deletedYear} год удален`);
    setIsDeleteYearModalOpen(false);
  };

  // --- Calculations ---

  const incomeSchedule = useMemo(
    () =>
      calculateIncomeSchedule({
        year: state.activeYear,
        yearData: activeYearData,
        taxBrackets: state.taxBrackets,
        simulation,
      }),
    [state.activeYear, activeYearData, state.taxBrackets, simulation]
  );

  const calculatedMonths = incomeSchedule.calculatedMonths;

  const prevYearData = state.years[state.activeYear - 1];
  const { yearlyTotals, grossDiff, netDiff } = useIncomeTotals({
    activeYear: state.activeYear,
    activeYearData,
    prevYearData,
    deposits: EMPTY_DEPOSITS,
    taxSettings: EMPTY_TAX_SETTINGS,
    taxBrackets: state.taxBrackets,
    simulation
  });

  if (!isInitialized || !activeYearData) {
    return (
      <div className="absolute inset-x-0 top-[calc(env(safe-area-inset-top,0px)+5rem)] bottom-[calc(env(safe-area-inset-bottom,0px)+5.25rem)] md:inset-y-0 flex items-center justify-center pointer-events-none z-30">
        <GrainLoader label="Загрузка данных..." />
      </div>
    );
  }

  return (
    <div id="income-tracker-content" className="relative text-slate-800 dark:text-slate-200 font-sans transition-colors duration-300 selection:bg-primary-500/30">
      <div className="max-w-full lg:max-w-6xl mx-auto space-y-6">

        {/* Top Summary Section Wrapper */}
        <div className="hidden md:flex flex-col gap-3">
          <YearSummary 
            yearlyTotals={yearlyTotals}
            netDiff={netDiff}
            grossDiff={grossDiff}
            prevYear={prevYear}
            handleCopy={handleCopy}
            isPrivate={isPrivate}
            onShowTaxInfo={() => setIsTaxInfoModalOpen(true)}
            isSimulated={simulation.isActive}
          />
        </div>

        <div className="flex flex-col gap-3 lg:bg-white lg:dark:bg-slate-950 lg:rounded-3xl lg:shadow-[0_8px_30px_rgb(0,0,0,0.04)] lg:dark:shadow-[0_8px_30px_rgb(0,0,0,0.1)] lg:border lg:border-slate-200/60 lg:dark:border-slate-800/60 lg:p-2 lg:pt-3 lg:px-2">
          <div className="flex flex-col">
            {/* Scenario Simulator (Collapsible) */}
            <div 
              className={cn(
                "grid transition-[grid-template-rows,opacity,margin] duration-300 ease-out",
                isSimulationOpen ? "relative z-40 grid-rows-[1fr] opacity-100 pointer-events-auto mb-4" : "grid-rows-[0fr] opacity-0 pointer-events-none mb-0"
              )}
            >
              <div className={cn("min-h-0", isSimulationOpen ? "overflow-visible" : "overflow-hidden")}>
                  <ScenarioSimulator 
                    simulation={simulation}
                    onUpdate={setSimulation}
                    onClose={() => setIsSimulationOpen(false)}
                    bonusBase={activeYearData.bonusBase}
                    averageMonthlyNet={yearlyTotals.finalNet / 12}
                    isPrivate={isPrivate}
                  />
              </div>
            </div>

            {/* Tabs & Toolbar */}
            <div>
              <YearTabs 
                availableYears={availableYears}
                activeYear={state.activeYear}
                setActiveYear={handleSetActiveYear}
                addNewYear={addNewYear}
                setIsDeleteYearModalOpen={setIsDeleteYearModalOpen}
                setIsClearModalOpen={setIsClearModalOpen}
                prevYear={prevYear}
                copyFromPreviousYear={() => setIsCopyModalOpen(true)}
                onExportPDF={async () => {
                  const { exportToPDF } = await import('../../services/ExportService');
                  await exportToPDF(null, {
                    totalGross: yearlyTotals.totalGross,
                    totalNet: yearlyTotals.finalNet,
                    totalTax: yearlyTotals.progressiveTax,
                    effectiveRate: yearlyTotals.effectiveRate
                  }, undefined, {
                    months: calculatedMonths,
                    totals: yearlyTotals,
                    year: state.activeYear,
                    annualBonusGross: incomeSchedule.annualBonusGross,
                    extraAnnualBonusGross: incomeSchedule.extraAnnualBonusGross,
                    additionalIncome: activeYearData.additionalIncome || 0,
                  });
                }}
                onExportXLSX={async () => {
                  const { exportIncomeToXLSX } = await import('../../services/ExportService');
                  await exportIncomeToXLSX(calculatedMonths, state.activeYear, yearlyTotals, {
                    yearData: activeYearData,
                    schedule: incomeSchedule,
                  });
                }}
                isSimulationOpen={isSimulationOpen}
                setIsSimulationOpen={setIsSimulationOpen}
                onOpenSettings={() => setIsSettingsOpen(true)}
                onOpenColumns={() => setIsColumnsOpen(true)}
              />
            </div>
          </div>

          <div className="flex flex-col gap-8 md:gap-10">
            {/* Mobile Layout (Cards) */}
            <div className="block lg:hidden">
              {activeYearData.v2 && (
                <IncomeMobileView
                  activeYearData={activeYearData}
                  calculatedMonths={calculatedMonths}
                  incomeSchedule={incomeSchedule}
                  yearlyTotals={yearlyTotals}
                  expandedQuarters={expandedQuarters}
                  onToggleQuarter={(qIndex) => setExpandedQuarters(prev => ({ ...prev, [qIndex]: !prev[qIndex] }))}
                  handleAnnualBonusChange={handleAnnualBonusChange}
                  handleQuarterChange={handleQuarterChange}
                  handleMonthChange={handleMonthChange}
                  onValueChange={handleValueChange}
                  isPrivate={isPrivate}
                  isSimulationOpen={isSimulationOpen}
                  onShowTaxInfo={() => setIsTaxInfoModalOpen(true)}
                />
              )}
            </div>

            {/* Desktop Layout (Table) */}
            <div className="hidden lg:block">
              {activeYearData.v2 && (
                <IncomeDesktopTable
                  yearKey={state.activeYear}
                  activeYearData={activeYearData}
                  calculatedMonths={calculatedMonths}
                  incomeSchedule={incomeSchedule}
                  yearlyTotals={yearlyTotals}
                  handleQuarterChange={handleQuarterChange}
                  handleMonthChange={handleMonthChange}
                  handleAnnualBonusChange={handleAnnualBonusChange}
                  onShowTaxInfo={() => setIsTaxInfoModalOpen(true)}
                  isPrivate={isPrivate}
                  onValueChange={handleValueChange}
                />
              )}
            </div>
          </div>
        </div>

      </div>

      {activeYearData.v2 && (
        <>
          <IncomeSettingsDialog 
            isOpen={isSettingsOpen}
            onClose={() => setIsSettingsOpen(false)}
            settings={activeYearData.v2.settings}
            baseSalary={activeYearData.bonusBase || 0}
            onSave={(settings, baseSalary, applyBaseToAll) => {
              setState(prev => {
                const currentYear = prev.years[prev.activeYear];
                if (!currentYear || !currentYear.v2) return prev;
                const newYears = { ...prev.years };
                
                let newMonths = [...currentYear.months];
                let newV2Months = [...currentYear.v2.months];
                
                if (applyBaseToAll && baseSalary > 0) {
                  newMonths = currentYear.months.map(m => ({ ...m, salary: baseSalary }));
                  newV2Months = currentYear.v2.months.map(m => ({ ...m, salary: baseSalary }));
                }
                
                newYears[prev.activeYear] = {
                  ...currentYear,
                  bonusBase: baseSalary,
                  months: newMonths,
                  v2: { 
                    ...currentYear.v2, 
                    settings,
                    months: newV2Months
                  }
                };
                return { ...prev, years: newYears };
              });
              showToast('Настройки успешно сохранены');
            }}
          />
          <IncomeColumnsDialog 
            isOpen={isColumnsOpen}
            onClose={() => setIsColumnsOpen(false)}
            columns={activeYearData.v2.columns}
            onSave={(columns) => {
              setState(prev => {
                const currentYear = prev.years[prev.activeYear];
                if (!currentYear || !currentYear.v2) return prev;
                const newYears = { ...prev.years };
                newYears[prev.activeYear] = {
                  ...currentYear,
                  v2: {
                    ...currentYear.v2,
                    columns
                  }
                };
                return { ...prev, years: newYears };
              });
              showToast('Столбцы успешно сохранены');
            }}
          />
        </>
      )}

      {/* Clear Data Modal */}
      <ClearDataModal 
        isOpen={isClearModalOpen} 
        onClose={() => setIsClearModalOpen(false)} 
        onConfirm={clearActiveYearData} 
        year={state.activeYear} 
      />

      {/* Delete Year Modal */}
      <DeleteYearModal 
        isOpen={isDeleteYearModalOpen} 
        onClose={() => setIsDeleteYearModalOpen(false)} 
        onConfirm={deleteActiveYear} 
        year={state.activeYear} 
      />

      {/* Copy Year Modal */}
      {prevYear !== null && (
        <CopyYearModal
          isOpen={isCopyModalOpen}
          onClose={() => setIsCopyModalOpen(false)}
          onConfirm={copyFromPreviousYear}
          prevYear={prevYear}
        />
      )}

      {/* Tax Info Modal */}
      <TaxReferenceModal 
        isOpen={isTaxInfoModalOpen}
        onClose={() => setIsTaxInfoModalOpen(false)}
        year={state.activeYear}
        brackets={state.taxBrackets[state.activeYear] || getOfficialTaxBrackets(state.activeYear)}
      />
    </div>
  );
}

