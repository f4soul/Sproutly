import React, { useState, useRef, Fragment } from 'react';
import { Dialog } from '@headlessui/react';
import { motion, AnimatePresence } from 'motion/react';
import { Settings2 as Settings2Icon, Plus, Trash2, RotateCcw, ChevronRight, X, Check } from 'lucide-react';
import { useIncome } from '../../../context/IncomeContext';
import { getOfficialTaxBrackets } from '../../../lib/constants';
import { cn } from '../../../lib/utils';
import { getPlural } from '../../../lib/helpers';
import { sanitizeDecimalInput } from '../../../lib/numberInput';
import { showToast } from '../../../lib/toast';
import { useModalScrollLock } from '../../../lib/useModalScrollLock';
import { TaxBracket } from '../../../types';
import { PeriodDrumList, PeriodDrumListHandle } from './PeriodDrumList';

const isOpenEndedLimit = (limit: number | null | undefined): boolean =>
  limit === null || limit === undefined || limit === Infinity || !Number.isFinite(limit);

const getFiniteLimit = (limit: number | null | undefined): number =>
  typeof limit === 'number' && Number.isFinite(limit) ? limit : 0;

const getRateRangeLabel = (brackets: TaxBracket[]): string => {
  if (!brackets.length) return '13%';
  const percents = brackets.map((b) => Math.round((Number.isFinite(b.rate) ? b.rate : 0) * 100));
  const minRate = Math.min(...percents);
  const maxRate = Math.max(...percents);
  return minRate === maxRate ? `${minRate}%` : `${minRate}–${maxRate}%`;
};

export function TaxBracketsSettings() {
  const { state, setState } = useIncome();

  const [editingYear, setEditingYear] = useState<number | null>(null);
  const [bracketYearToDelete, setBracketYearToDelete] = useState<number | null>(null);
  const [bracketToDelete, setBracketToDelete] = useState<{ year: number; index: number } | null>(null);
  const cancelYearDeleteRef = useRef<HTMLButtonElement>(null);
  const cancelBracketDeleteRef = useRef<HTMLButtonElement>(null);
  const modalBodyRef = useRef<HTMLDivElement>(null);
  const drumRef = useRef<PeriodDrumListHandle>(null);
  useModalScrollLock(
    editingYear !== null || bracketYearToDelete !== null || bracketToDelete !== null,
    modalBodyRef
  );

  const handleBracketChange = (
    year: number,
    index: number,
    field: 'limit' | 'rate' | 'label',
    value: string | number
  ) => {
    setState((prev) => {
      const yearBrackets = prev.taxBrackets[year] || getOfficialTaxBrackets(year);
      const newBrackets = yearBrackets.map((b, i) => (i === index ? { ...b, [field]: value } : { ...b }));
      return {
        ...prev,
        taxBrackets: { ...prev.taxBrackets, [year]: newBrackets },
      };
    });
  };

  const addBracket = (year: number) => {
    setState((prev) => {
      const yearBrackets = prev.taxBrackets[year] || getOfficialTaxBrackets(year);
      const cloned = yearBrackets.map((b) => ({ ...b }));
      const openEndedLast = cloned.length > 0 && isOpenEndedLimit(cloned[cloned.length - 1].limit);
      const idx = openEndedLast ? cloned.length - 1 : cloned.length;
      const prevFiniteLimit = idx > 0 ? getFiniteLimit(cloned[idx - 1].limit) : 0;
      const defaultLimit = prevFiniteLimit > 0 ? prevFiniteLimit + 1000000 : 2400000;
      const prevRate = idx > 0 ? cloned[idx - 1].rate : 0.13;

      const newBracket: TaxBracket = {
        limit: defaultLimit,
        rate: prevRate,
        label: 'Новая ступень',
      };

      const newBrackets = [...cloned.slice(0, idx), newBracket, ...cloned.slice(idx)];

      return {
        ...prev,
        taxBrackets: { ...prev.taxBrackets, [year]: newBrackets },
      };
    });
  };

  const resetYearToOfficialScale = (year: number) => {
    const official = getOfficialTaxBrackets(year);
    setState((prev) => ({
      ...prev,
      taxBrackets: {
        ...prev.taxBrackets,
        [year]: official,
      },
    }));
    showToast(`Применена официальная шкала НДФЛ РФ за ${year} год`);
  };

  const removeBracket = (year: number, index: number) => {
    setState((prev) => {
      const yearBrackets = prev.taxBrackets[year] || getOfficialTaxBrackets(year);
      if (yearBrackets.length <= 1) return prev;
      const newBrackets = yearBrackets.filter((_, i) => i !== index).map((b) => ({ ...b }));
      if (index === yearBrackets.length - 1 && newBrackets.length > 0) {
        newBrackets[newBrackets.length - 1] = {
          ...newBrackets[newBrackets.length - 1],
          limit: Infinity,
        };
      }
      return {
        ...prev,
        taxBrackets: { ...prev.taxBrackets, [year]: newBrackets },
      };
    });
  };

  const availableBracketYears = Object.keys(state.taxBrackets)
    .map(Number)
    .sort((a, b) => a - b);

  const addBracketYear = () => {
    const maxYear =
      availableBracketYears.length > 0 ? Math.max(...availableBracketYears) : new Date().getFullYear();
    const nextYear = maxYear + 1;
    setState((prev) => {
      const shouldUseOfficial = nextYear >= 2025 && maxYear <= 2024;
      const sourceBrackets = shouldUseOfficial
        ? getOfficialTaxBrackets(nextYear)
        : prev.taxBrackets[maxYear] || getOfficialTaxBrackets(nextYear);
      const clonedBrackets = sourceBrackets.map((b) => ({
        ...b,
        limit: isOpenEndedLimit(b.limit) ? Infinity : b.limit,
      }));
      return {
        ...prev,
        taxBrackets: {
          ...prev.taxBrackets,
          [nextYear]: clonedBrackets,
        },
      };
    });
    setEditingYear(nextYear);
    requestAnimationFrame(() => drumRef.current?.scrollToTop());
    showToast(`Период ${nextYear} добавлен в шкалу НДФЛ`);
  };

  const removeBracketYear = (year: number) => {
    if (availableBracketYears.length <= 1) {
      showToast('Должен остаться хотя бы один период', 'info');
      return;
    }
    setState((prev) => {
      const newBrackets = { ...prev.taxBrackets };
      delete newBrackets[year];
      return { ...prev, taxBrackets: newBrackets };
    });
    showToast(`Период ${year} удален из шкалы НДФЛ`);
    if (editingYear === year) {
      setEditingYear(null);
    }
  };

  const confirmDeleteBracketYear = () => {
    if (bracketYearToDelete !== null) {
      removeBracketYear(bracketYearToDelete);
      setBracketYearToDelete(null);
    }
  };

  const confirmDeleteBracket = () => {
    if (bracketToDelete !== null) {
      removeBracket(bracketToDelete.year, bracketToDelete.index);
      setBracketToDelete(null);
    }
  };

  const editingBrackets =
    editingYear !== null ? state.taxBrackets[editingYear] || getOfficialTaxBrackets(editingYear) : [];

  const currentYear = new Date().getFullYear();
  const sortedBracketYears = [...availableBracketYears].sort((a, b) => b - a);

  return (
    <>
      <section className="apple-card p-4 sm:p-5 xl:p-6 flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3 h-12">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-primary-500/10 flex items-center justify-center shrink-0">
              <Settings2Icon className="w-6 h-6 text-primary-500 stroke-[1.5px]" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold tracking-tight text-slate-950 dark:text-white truncate">
                Шкала НДФЛ
              </h3>
              <p className="text-[11px] lg:text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5 truncate">
                Настройки ступеней
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <PeriodDrumList ref={drumRef} itemCount={sortedBracketYears.length}>
            {sortedBracketYears.map((year) => {
              const yearBrackets = state.taxBrackets[year] || getOfficialTaxBrackets(year);
              const isCurrentYear = year === currentYear;

              return (
                <div
                  key={year}
                  className={cn(
                    'snap-start rounded-2xl overflow-hidden border transition-colors shadow-sm group',
                    isCurrentYear
                      ? 'border-primary-500/35 dark:border-primary-400/35 hover:border-primary-500/55'
                      : 'border-slate-200 dark:border-slate-800 hover:border-primary-500/30'
                  )}
                >
                  <div
                    className={cn(
                      'h-16 px-4 flex items-center justify-between cursor-pointer transition-colors',
                      isCurrentYear
                        ? 'bg-primary-50/45 dark:bg-primary-500/[0.08] hover:bg-primary-50/80 dark:hover:bg-primary-500/[0.12]'
                        : 'bg-slate-50 dark:bg-slate-800/50 hover:bg-primary-50/70 dark:hover:bg-slate-800'
                    )}
                    onClick={() => setEditingYear(year)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setEditingYear(year);
                      }
                    }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <ChevronRight
                        size={18}
                        className={cn(
                          'group-hover:text-primary-500 group-hover:translate-x-0.5 transition-all shrink-0',
                          isCurrentYear ? 'text-primary-500/80' : 'text-slate-500'
                        )}
                      />
                      <span className="text-base font-bold text-slate-950 dark:text-white tabular-nums">
                        {year}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <span className="block text-[8px] uppercase text-slate-500 font-black tracking-widest">
                          Структура
                        </span>
                        <span className="text-sm font-bold text-primary-600 dark:text-primary-400 tabular-nums whitespace-nowrap">
                          {yearBrackets.length}{' '}
                          {getPlural(yearBrackets.length, 'ступень', 'ступени', 'ступеней')}
                        </span>
                      </div>

                      <button
                        type="button"
                        aria-label={`Удалить период ${year}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setBracketYearToDelete(year);
                        }}
                        className="relative p-1.5 text-slate-500 hover:text-rose-500 hover:bg-rose-500/10 rounded-xl transition-all cursor-pointer opacity-100 lg:opacity-40 lg:group-hover:opacity-100 after:content-[''] after:absolute after:-inset-2"
                      >
                        <Trash2 className="w-4 h-4 stroke-[2px]" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </PeriodDrumList>

          <button
            type="button"
            onClick={addBracketYear}
            className="w-full apple-button border border-primary-500/20 bg-white dark:bg-slate-950/50 hover:bg-primary-50 dark:hover:bg-primary-500/5 text-primary-600 dark:text-primary-400 flex items-center justify-center gap-2 py-3 transition-all shadow-sm active:scale-[0.99] group cursor-pointer"
          >
            <Plus size={16} className="stroke-[3px] group-hover:scale-110 transition-transform" />
            <span className="text-xs font-bold uppercase tracking-wider">Добавить период</span>
          </button>
        </div>
      </section>

      {/* Monolithic Spring Modal Editor for Selected Year (Assets Design Code + AGENTS.md §19) */}
      <AnimatePresence>
        {editingYear !== null && (
          <Dialog
            key="tax-brackets-editor-dialog"
            as="div"
            className="fixed inset-0 z-[100] pointer-events-none"
            open={true}
            onClose={() => {
              if (bracketToDelete === null) setEditingYear(null);
            }}
            static
            __demoMode
          >
            <motion.div
              key="edit-tax-brackets-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => {
                if (bracketToDelete === null) setEditingYear(null);
              }}
              className="fixed inset-y-0 right-0 left-0 md:left-68 bg-slate-950/60 dark:bg-slate-950/90 pointer-events-auto cursor-pointer"
              aria-hidden="true"
            />
            <div className="fixed inset-y-0 right-0 left-0 md:left-68 flex items-end sm:items-center justify-center p-0 sm:p-4 pointer-events-none z-10">
              <Dialog.Panel as={Fragment}>
                <motion.div
                  initial={{ opacity: 0, y: 48, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{
                    opacity: 0,
                    y: 32,
                    scale: 0.98,
                    transition: { duration: 0.18, ease: 'easeInOut' },
                  }}
                  transition={{ type: 'spring', stiffness: 380, damping: 32, mass: 0.8 }}
                  className="w-full max-w-2xl pointer-events-auto bg-white dark:bg-slate-950 rounded-t-[32px] sm:rounded-[32px] shadow-2xl overflow-hidden border border-slate-200 dark:border-slate-800/50 flex flex-col h-auto max-h-[90dvh] sm:max-h-[90vh] relative transform-gpu will-change-[transform,opacity]"
                >
                  {/* Header — Assets reference anatomy */}
                  <div className="px-5 py-4 sm:px-7 sm:py-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-white dark:bg-slate-950">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-primary-100 dark:bg-primary-500/15 flex items-center justify-center text-primary-600 dark:text-primary-400 shrink-0">
                        <Settings2Icon className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2px]" />
                      </div>
                      <div className="flex flex-col justify-center min-w-0">
                        <Dialog.Title
                          as="h3"
                          className="text-lg sm:text-xl font-bold tracking-tight text-slate-950 dark:text-white leading-tight truncate"
                        >
                          Шкала НДФЛ · {editingYear}
                        </Dialog.Title>
                        <p className="text-slate-500 dark:text-slate-400 text-[11px] sm:text-xs font-medium leading-tight mt-0.5 truncate">
                          {editingBrackets.length}{' '}
                          {getPlural(editingBrackets.length, 'ступень', 'ступени', 'ступеней')} ·{' '}
                          {getRateRangeLabel(editingBrackets)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Закрыть"
                      onClick={() => setEditingYear(null)}
                      className="w-9 h-9 shrink-0 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/5 rounded-full transition-colors active:scale-90 cursor-pointer relative after:content-[''] after:absolute after:-inset-1.5"
                    >
                      <X className="w-5 h-5 text-slate-500" />
                    </button>
                  </div>

                  {/* Body (scrollable, hidden scrollbar to prevent horizontal shift) */}
                  <div
                    ref={modalBodyRef}
                    className="px-5 sm:px-8 py-5 sm:py-6 overflow-y-auto overscroll-contain [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] shrink min-h-0 space-y-2.5"
                  >
                    <div className="hidden sm:grid grid-cols-[1.2fr_1fr_92px_36px] gap-2.5 px-2 text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                      <span>Название</span>
                      <span>Лимит (₽)</span>
                      <span>Ставка</span>
                      <span />
                    </div>

                    {editingBrackets.map((bracket, index) => {
                      const isLast = index === editingBrackets.length - 1;
                      const openEnded = isLast && isOpenEndedLimit(bracket.limit);

                      return (
                        <div
                          key={`modal-bracket-${editingYear}-${index}`}
                          className={cn(
                            'rounded-2xl p-2.5 sm:p-2 border transition-colors',
                            isLast
                              ? 'bg-primary-50/40 dark:bg-slate-900 border-primary-500/30 dark:border-primary-500/25'
                              : 'bg-slate-50/80 dark:bg-slate-900/70 border-slate-200/80 dark:border-slate-800/80'
                          )}
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-[1.2fr_1fr_92px_36px] gap-2.5 items-center">
                            {/* Name */}
                            <div className="space-y-1 sm:space-y-0">
                              <div className="flex items-center justify-between sm:hidden">
                                <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                                  Ступень {index + 1} • Название
                                </label>
                                <button
                                  type="button"
                                  aria-label="Удалить ступень"
                                  disabled={editingBrackets.length <= 1}
                                  onClick={() => setBracketToDelete({ year: editingYear, index })}
                                  className="relative p-1 text-slate-400 hover:text-rose-500 disabled:opacity-30 cursor-pointer after:content-[''] after:absolute after:-inset-2"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              <input
                                type="text"
                                value={bracket.label ?? ''}
                                placeholder={`Ступень ${index + 1}`}
                                onChange={(e) =>
                                  handleBracketChange(editingYear, index, 'label', e.target.value)
                                }
                                className="h-11 w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/15 rounded-xl px-3 text-xs font-semibold text-slate-950 dark:text-white outline-none transition-colors"
                              />
                            </div>

                            {/* Limit + Rate grouped on mobile, separate grid cells on sm+ */}
                            <div className="grid grid-cols-[1fr_96px] sm:contents gap-2.5">
                              {/* Limit (fixed h-11 in both states — zero vertical jump) */}
                              <div className="space-y-1 sm:space-y-0">
                                <label className="block sm:hidden text-[10px] font-bold uppercase tracking-widest text-slate-500">
                                  Лимит (₽)
                                </label>
                                {isLast ? (
                                  <div className="relative h-11 flex items-center bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 focus-within:border-primary-500 focus-within:ring-2 focus-within:ring-primary-500/15 rounded-xl overflow-hidden transition-colors">
                                    {openEnded ? (
                                      <div
                                        title="Верхняя ступень без ограничения суммы"
                                        className="h-full w-full flex items-center pl-3 pr-11 text-xs font-bold text-slate-400 dark:text-slate-400 select-none truncate"
                                      >
                                        Без лимита (∞)
                                      </div>
                                    ) : (
                                      <input
                                        type="text"
                                        inputMode="decimal"
                                        value={getFiniteLimit(bracket.limit) === 0 ? '' : String(getFiniteLimit(bracket.limit))}
                                        placeholder="0"
                                        onChange={(e) => {
                                          const res = sanitizeDecimalInput(e.target.value);
                                          if (res) {
                                            handleBracketChange(
                                              editingYear,
                                              index,
                                              'limit',
                                              Math.max(0, res.value ?? 0)
                                            );
                                          }
                                        }}
                                        className="h-full w-full bg-transparent pl-3 pr-11 text-xs font-bold tabular-nums text-slate-950 dark:text-white outline-none transition-none"
                                      />
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (openEnded) {
                                          const prevLimit =
                                            index > 0
                                              ? getFiniteLimit(editingBrackets[index - 1].limit)
                                              : 0;
                                          handleBracketChange(
                                            editingYear,
                                            index,
                                            'limit',
                                            prevLimit > 0 ? prevLimit + 1000000 : 5000000
                                          );
                                        } else {
                                          handleBracketChange(editingYear, index, 'limit', Infinity);
                                        }
                                      }}
                                      title={
                                        openEnded
                                          ? 'Задать числовой лимит (₽)'
                                          : 'Сделать без верхнего лимита (∞)'
                                      }
                                      className={cn(
                                        'absolute right-1.5 h-8 w-8 rounded-lg border text-xs font-bold flex items-center justify-center transition-colors active:scale-95 cursor-pointer select-none',
                                        openEnded
                                          ? 'bg-slate-100 dark:bg-slate-800 hover:bg-primary-500/15 text-slate-600 dark:text-slate-300 hover:text-primary-600 dark:hover:text-primary-400 border-slate-200/80 dark:border-slate-700/80'
                                          : 'bg-primary-500/10 hover:bg-primary-500/20 text-primary-600 dark:text-primary-400 border-primary-500/30 dark:border-primary-400/30 text-sm font-black'
                                      )}
                                    >
                                      {openEnded ? '₽' : '∞'}
                                    </button>
                                  </div>
                                ) : (
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    value={getFiniteLimit(bracket.limit) === 0 ? '' : String(getFiniteLimit(bracket.limit))}
                                    placeholder="0"
                                    onChange={(e) => {
                                      const res = sanitizeDecimalInput(e.target.value);
                                      if (res) {
                                        handleBracketChange(
                                          editingYear,
                                          index,
                                          'limit',
                                          Math.max(0, res.value ?? 0)
                                        );
                                      }
                                    }}
                                    className="h-11 w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/15 rounded-xl px-3 text-xs font-bold tabular-nums text-slate-950 dark:text-white outline-none transition-colors"
                                  />
                                )}
                              </div>

                              {/* Rate */}
                              <div className="space-y-1 sm:space-y-0">
                                <label className="block sm:hidden text-[10px] font-bold uppercase tracking-widest text-slate-500">
                                  Ставка
                                </label>
                                <div className="relative h-11">
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    value={Math.round(bracket.rate * 100) === 0 ? '' : String(Math.round(bracket.rate * 100))}
                                    placeholder="0"
                                    onChange={(e) => {
                                      const res = sanitizeDecimalInput(e.target.value);
                                      if (res) {
                                        const pct = Math.min(100, Math.max(0, res.value ?? 0));
                                        handleBracketChange(
                                          editingYear,
                                          index,
                                          'rate',
                                          pct / 100
                                        );
                                      }
                                    }}
                                    className="h-11 w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/15 rounded-xl pl-3 pr-7 text-xs font-bold tabular-nums text-primary-600 dark:text-primary-400 outline-none transition-colors"
                                  />
                                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-[10px] pointer-events-none">
                                    %
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Desktop Delete Button */}
                            <button
                              type="button"
                              aria-label="Удалить ступень"
                              disabled={editingBrackets.length <= 1}
                              onClick={() => setBracketToDelete({ year: editingYear, index })}
                              title="Удалить ступень"
                              className="hidden sm:flex h-11 w-9 items-center justify-center rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 disabled:opacity-30 transition-colors active:scale-95 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4 stroke-[2px]" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Footer — Assets reference anatomy */}
                  <div className="shrink-0 px-5 sm:px-6 pt-5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] sm:pb-6 border-t border-slate-200/50 dark:border-slate-800/50 bg-slate-50 dark:bg-slate-950 z-20 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-2">
                    <div className="grid grid-cols-2 sm:flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => addBracket(editingYear)}
                        className="h-11 sm:h-9 px-2.5 sm:px-3.5 rounded-xl border border-primary-500/30 dark:border-primary-400/30 bg-primary-500/10 hover:bg-primary-500/15 text-primary-600 dark:text-primary-400 flex items-center justify-center gap-1.5 text-[11px] sm:text-xs font-bold uppercase tracking-wide whitespace-nowrap leading-none transition-colors active:scale-95 cursor-pointer shadow-sm"
                      >
                        <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5px] shrink-0" />
                        <span>Ступень</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => resetYearToOfficialScale(editingYear)}
                        title={`Загрузить официальную шкалу НДФЛ РФ (ст. 224 НК РФ) для ${editingYear} года`}
                        className="h-11 sm:h-9 px-2.5 sm:px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center gap-1.5 text-[11px] sm:text-xs font-bold uppercase tracking-wide whitespace-nowrap leading-none transition-colors active:scale-95 cursor-pointer shadow-sm"
                      >
                        <RotateCcw className="w-3.5 h-3.5 stroke-[2.25px] shrink-0" />
                        <span>Шкала РФ ({editingYear})</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setEditingYear(null)}
                      className="h-12 sm:h-9 sm:px-6 flex items-center justify-center gap-2 text-sm sm:text-xs font-bold uppercase tracking-wide whitespace-nowrap leading-none text-white bg-primary-500 hover:bg-primary-600 sm:hover:scale-[1.02] rounded-xl transition-[background-color,box-shadow,transform] shadow-[0_4px_16px_rgba(37,99,235,0.3)] hover:shadow-[0_4px_20px_rgba(37,99,235,0.4)] active:scale-95 cursor-pointer"
                    >
                      <Check className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2px] shrink-0" />
                      Готово
                    </button>
                  </div>
                </motion.div>
              </Dialog.Panel>
            </div>
          </Dialog>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Dialogs (z-[110], ConfirmActionModal parity) */}
      <AnimatePresence>
        {bracketYearToDelete !== null && (
          <Dialog
            key="delete-tax-bracket-year-dialog"
            as="div"
            className="relative z-[110]"
            open={true}
            onClose={() => setBracketYearToDelete(null)}
            initialFocus={cancelYearDeleteRef}
            static
            __demoMode
          >
            <motion.div
              key="delete-bracket-year-modal-settings"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 md:left-68 bg-slate-900/10 dark:bg-slate-950/80 backdrop-blur-sm"
              aria-hidden="true"
            />
            <div className="fixed inset-0 md:left-68 flex items-end sm:items-center justify-center p-0 sm:p-4 pointer-events-none">
              <Dialog.Panel as={Fragment}>
                <motion.div
                  initial={{ opacity: 0, y: 48, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{
                    opacity: 0,
                    y: 32,
                    scale: 0.98,
                    transition: { duration: 0.18, ease: 'easeInOut' },
                  }}
                  transition={{ type: 'spring', stiffness: 380, damping: 32, mass: 0.8 }}
                  className="bg-white/95 dark:bg-[#0B0F19]/95 backdrop-blur-3xl rounded-t-[2rem] sm:rounded-[2.5rem] shadow-[0_24px_60px_rgba(37,99,235,0.06)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.8)] border border-slate-200/60 dark:border-white/[0.08] flex flex-col pointer-events-auto px-6 pt-6 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] sm:p-8 max-w-sm w-full h-auto transform-gpu will-change-[transform,opacity]"
                >
                  <div className="w-12 h-12 rounded-2xl bg-rose-500/10 flex items-center justify-center mb-6 self-center">
                    <Trash2 className="w-6 h-6 text-rose-500 stroke-[1.5px]" />
                  </div>
                  <h3 className="text-xl font-bold text-slate-950 dark:text-white mb-2 tracking-tight text-center">
                    Удалить период?
                  </h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mb-8 leading-relaxed text-center">
                    Вы уверены, что хотите удалить настройки шкалы НДФЛ для{' '}
                    <strong className="text-slate-950 dark:text-white">{bracketYearToDelete}</strong>{' '}
                    года? Это действие нельзя отменить.
                  </p>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <button
                      ref={cancelYearDeleteRef}
                      type="button"
                      onClick={() => setBracketYearToDelete(null)}
                      className="flex-1 px-4 py-3 rounded-2xl bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold transition-[color,background-color,border-color,transform] border border-slate-200/60 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 hover:border-slate-300 dark:hover:border-slate-600 active:scale-95 shadow-sm text-sm uppercase tracking-wide flex items-center justify-center cursor-pointer"
                    >
                      Отмена
                    </button>
                    <button
                      type="button"
                      onClick={confirmDeleteBracketYear}
                      className="flex-1 px-4 py-3 rounded-2xl bg-rose-500 hover:bg-rose-600 active:scale-95 text-white font-bold transition-[background-color,box-shadow,transform] shadow-[0_4px_16px_rgba(244,63,94,0.3)] hover:shadow-[0_4px_20px_rgba(244,63,94,0.4)] flex items-center justify-center text-sm uppercase tracking-wide cursor-pointer"
                    >
                      Удалить
                    </button>
                  </div>
                </motion.div>
              </Dialog.Panel>
            </div>
          </Dialog>
        )}

        {bracketToDelete !== null && (
          <Dialog
            key="delete-tax-bracket-item-dialog"
            as="div"
            className="relative z-[110]"
            open={true}
            onClose={() => setBracketToDelete(null)}
            initialFocus={cancelBracketDeleteRef}
            static
            __demoMode
          >
            <motion.div
              key="delete-bracket-modal-settings"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 md:left-68 bg-slate-900/10 dark:bg-slate-950/80 backdrop-blur-sm"
              aria-hidden="true"
            />
            <div className="fixed inset-0 md:left-68 flex items-end sm:items-center justify-center p-0 sm:p-4 pointer-events-none">
              <Dialog.Panel as={Fragment}>
                <motion.div
                  initial={{ opacity: 0, y: 48, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{
                    opacity: 0,
                    y: 32,
                    scale: 0.98,
                    transition: { duration: 0.18, ease: 'easeInOut' },
                  }}
                  transition={{ type: 'spring', stiffness: 380, damping: 32, mass: 0.8 }}
                  className="bg-white/95 dark:bg-[#0B0F19]/95 backdrop-blur-3xl rounded-t-[2rem] sm:rounded-[2.5rem] shadow-[0_24px_60px_rgba(37,99,235,0.06)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.8)] border border-slate-200/60 dark:border-white/[0.08] flex flex-col pointer-events-auto px-6 pt-6 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] sm:p-8 max-w-sm w-full h-auto transform-gpu will-change-[transform,opacity]"
                >
                  <div className="w-12 h-12 rounded-2xl bg-rose-500/10 flex items-center justify-center mb-6 self-center">
                    <Trash2 className="w-6 h-6 text-rose-500 stroke-[1.5px]" />
                  </div>
                  <h3 className="text-xl font-bold text-slate-950 dark:text-white mb-2 tracking-tight text-center">
                    Удалить ступень?
                  </h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mb-8 leading-relaxed text-center">
                    Вы уверены, что хотите удалить эту ступень налога? Расчеты могут измениться.
                  </p>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <button
                      ref={cancelBracketDeleteRef}
                      type="button"
                      onClick={() => setBracketToDelete(null)}
                      className="flex-1 px-4 py-3 rounded-2xl bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold transition-[color,background-color,border-color,transform] border border-slate-200/60 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 hover:border-slate-300 dark:hover:border-slate-600 active:scale-95 shadow-sm text-sm uppercase tracking-wide flex items-center justify-center cursor-pointer"
                    >
                      Отмена
                    </button>
                    <button
                      type="button"
                      onClick={confirmDeleteBracket}
                      className="flex-1 px-4 py-3 rounded-2xl bg-rose-500 hover:bg-rose-600 active:scale-95 text-white font-bold transition-[background-color,box-shadow,transform] shadow-[0_4px_16px_rgba(244,63,94,0.3)] hover:shadow-[0_4px_20px_rgba(244,63,94,0.4)] flex items-center justify-center text-sm uppercase tracking-wide cursor-pointer"
                    >
                      Удалить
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
}
