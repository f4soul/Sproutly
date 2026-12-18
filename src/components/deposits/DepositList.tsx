import React, { useState, useMemo, useTransition, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Landmark, Plus, ChevronUp, ChevronDown, BarChart3, TrendingUp, Trash2 } from 'lucide-react';
import { motion, AnimatePresence, useIsPresent } from 'motion/react';
import { Deposit } from '../../types';
import { db, syncWithFirebase } from '../../config/db';
import { DepositForm } from './DepositForm';
import { calculateIncome, isDepositClosed, calculateIncomeByYears } from '../../lib/depositCalculations';
import { SmartActionBar } from './SmartActionBar';
import { DepositRow } from './DepositRow';
import { DepositCard } from './DepositCard';
import { ConfirmActionModal } from '../ui/ConfirmActionModal';
import { cn, formatCurrency } from '../../lib/utils';
import { getExchangeRates, convertToRub, CurrencyRates } from '../../services/currency';
import { PrivacyBlur } from '../ui/PrivacyBlur';

interface DepositListProps {
  deposits: Deposit[];
  selectedYear: number;
  isPrivate?: boolean;
  isOuterPresent?: boolean;
}

export function DepositList({ deposits, selectedYear, isPrivate = false, isOuterPresent = true }: DepositListProps) {
  const isPresent = useIsPresent();
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingDeposit, setEditingDeposit] = useState<Deposit | undefined>();
  const [depositToDelete, setDepositToDelete] = useState<Deposit | null>(null);
  const [searchQuery, setSearchQuery] = useState(() => {
    return sessionStorage.getItem('deposits_searchQuery') || '';
  });
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'closed'>(() => {
    return (sessionStorage.getItem('deposits_filterStatus') as 'all' | 'active' | 'closed') || 'active';
  });
  const [filterYear, setFilterYearState] = useState<number | null>(() => {
    const stored = sessionStorage.getItem('deposits_filterYear');
    if (!stored) return null;
    const num = Number(stored);
    return isNaN(num) ? null : num;
  });
  const [selectedBanks, setSelectedBanks] = useState<string[]>(() => {
    try {
      const stored = sessionStorage.getItem('deposits_selectedBanks');
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });
  const [isAnalyticsExpanded, setIsAnalyticsExpanded] = useState(false);
  const [sortConfig, setSortConfigState] = useState<{ key: 'bank' | 'rate' | 'startDate' | 'endDate' | 'amount' | 'income' | 'total'; direction: 'asc' | 'desc' } | null>(() => {
    try {
      const stored = sessionStorage.getItem('deposits_sortConfig');
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });
  const [isScrolled, setIsScrolled] = useState(false);
  const [isScrolling, setIsScrolling] = useState(false);
  const [rates, setRates] = useState<CurrencyRates | null>(null);

  const [isPending, startTransition] = useTransition();

  const handleSetSearchQuery = (val: string | ((prev: string) => string)) => startTransition(() => setSearchQuery(val));
  const handleSetFilterStatus = (val: 'all' | 'active' | 'closed') => startTransition(() => setFilterStatus(val));
  const handleSetFilterYear = (val: number | null) => startTransition(() => setFilterYearState(val));
  const handleSetSelectedBanks = (val: string[] | ((prev: string[]) => string[])) => startTransition(() => setSelectedBanks(val));
  const setSortConfig = (val: { key: 'bank' | 'rate' | 'startDate' | 'endDate' | 'amount' | 'income' | 'total'; direction: 'asc' | 'desc' } | null | ((prev: any) => any)) => startTransition(() => setSortConfigState(val));

  React.useEffect(() => {
    getExchangeRates().then(setRates);
  }, []);

  React.useEffect(() => {
    sessionStorage.setItem('deposits_searchQuery', searchQuery);
  }, [searchQuery]);

  React.useEffect(() => {
    sessionStorage.setItem('deposits_filterStatus', filterStatus);
  }, [filterStatus]);

  React.useEffect(() => {
    if (filterYear !== null) {
      sessionStorage.setItem('deposits_filterYear', String(filterYear));
    } else {
      sessionStorage.removeItem('deposits_filterYear');
    }
  }, [filterYear]);

  React.useEffect(() => {
    sessionStorage.setItem('deposits_selectedBanks', JSON.stringify(selectedBanks));
  }, [selectedBanks]);

  React.useEffect(() => {
    sessionStorage.setItem('deposits_sortConfig', sortConfig ? JSON.stringify(sortConfig) : '');
  }, [sortConfig]);

  const availableYears = useMemo(() => {
    const yearsSet = new Set<number>();
    const curYear = new Date().getFullYear();
    yearsSet.add(curYear);
    yearsSet.add(curYear - 1);
    if (selectedYear) yearsSet.add(selectedYear);

    deposits.forEach(d => {
      if (d.isArchived) return;
      if (d.endDate) {
        const y = new Date(d.endDate).getFullYear();
        if (!isNaN(y)) yearsSet.add(y);
      }
      if (d.startDate) {
        const y = new Date(d.startDate).getFullYear();
        if (!isNaN(y)) yearsSet.add(y);
      }
    });

    return Array.from(yearsSet).sort((a, b) => b - a);
  }, [deposits, selectedYear]);

  const uniqueBanks = useMemo(() => {
    const names = deposits
      .filter(d => {
        if (d.isArchived) return false;
        const depositClosed = isDepositClosed(d);
        if (filterStatus === 'active' && depositClosed) return false;
        if (filterStatus === 'closed' && !depositClosed) return false;

        if (filterYear !== null) {
          const yearIncomes = calculateIncomeByYears(d);
          const hasIncomeInYear = yearIncomes.some(yi => yi.year === filterYear && yi.income > 0);
          const isClosedInYear = d.endDate ? new Date(d.endDate).getFullYear() === filterYear : false;
          if (!hasIncomeInYear && !isClosedInYear) return false;
        }

        return true;
      })
      .map(d => d.bank.trim());
    return Array.from(new Set(names)).filter(Boolean).sort();
  }, [deposits, filterStatus, filterYear]);

  const [isMounted, setIsMounted] = useState(false);
  const [isTableBottomInView, setIsTableBottomInView] = useState(true);
  const [isTableTopInView, setIsTableTopInView] = useState(false);
  const [tableDimensions, setTableDimensions] = useState<{ left: number; width: number } | null>(null);
  const tableContainerRef = useRef<HTMLDivElement>(null);
  const tfootRef = useRef<HTMLTableSectionElement>(null);

  React.useEffect(() => {
    setIsMounted(true);
    let scrollTimeout: NodeJS.Timeout;
    let isInitial = true;
    
    // Shield the scroll event from the initial mount-time/tab-change scroll reset.
    // This ensures that when the page / tab loads, the FAB does not falsely enter the
    // "scrolling/dimmed" state, synchronized with the page load.
    const initialTimeout = setTimeout(() => {
      isInitial = false;
    }, 250);

    const handleScroll = () => {
      setIsScrolled(window.scrollY > 100);
      
      if (!isInitial) {
        setIsScrolling(true);
        clearTimeout(scrollTimeout);
        scrollTimeout = setTimeout(() => {
          setIsScrolling(false);
        }, 800);
      }
    };
    
    window.addEventListener('scroll', handleScroll, { passive: true });
    
    return () => {
      window.removeEventListener('scroll', handleScroll);
      clearTimeout(scrollTimeout);
      clearTimeout(initialTimeout);
    };
  }, []);

  const filteredDeposits = useMemo(() => {
    const queryLower = searchQuery.toLowerCase().trim();
    const hasSelectedBanks = selectedBanks.length > 0;

    const hasBankMatch = queryLower ? deposits.some(d => d.bank.toLowerCase().includes(queryLower)) : false;

    const sorted = deposits.filter(d => {
      if (d.isArchived) return false;

      // Filter by selected bank pills if any selected
      if (hasSelectedBanks && !selectedBanks.includes(d.bank.trim())) {
        return false;
      }

      // Filter by search query if any entered
      let matchesSearch = true;
      if (queryLower) {
        if (hasBankMatch) {
          matchesSearch = d.bank.toLowerCase().includes(queryLower);
        } else {
          matchesSearch = d.bank.toLowerCase().includes(queryLower) || 
                          (d.comment?.toLowerCase().includes(queryLower) ?? false) ||
                          (d.sourceNote?.toLowerCase().includes(queryLower) ?? false);
        }
      }
      
      const depositClosed = isDepositClosed(d);
      const matchesStatus = filterStatus === 'all' || 
                           (filterStatus === 'active' && !depositClosed) || 
                           (filterStatus === 'closed' && depositClosed);
      
      if (!matchesStatus) return false;

      if (filterYear !== null) {
        const yearIncomes = calculateIncomeByYears(d);
        const hasIncomeInYear = yearIncomes.some(yi => yi.year === filterYear && yi.income > 0);
        const isClosedInYear = d.endDate ? new Date(d.endDate).getFullYear() === filterYear : false;
        if (!hasIncomeInYear && !isClosedInYear) return false;
      }

      return matchesSearch;
    });

    if (sortConfig !== null) {
      sorted.sort((a, b) => {
        let aVal: any = a[sortConfig.key as keyof Deposit];
        let bVal: any = b[sortConfig.key as keyof Deposit];

        if (sortConfig.key === 'bank') {
          aVal = (a.bank || '').toLowerCase();
          bVal = (b.bank || '').toLowerCase();
        } else if (sortConfig.key === 'startDate') {
          aVal = a.startDate ? new Date(a.startDate).getTime() : 0;
          bVal = b.startDate ? new Date(b.startDate).getTime() : 0;
        } else if (sortConfig.key === 'endDate') {
          aVal = a.endDate ? new Date(a.endDate).getTime() : 0;
          bVal = b.endDate ? new Date(b.endDate).getTime() : 0;
        } else if (sortConfig.key === 'income') {
          const aInc = filterYear !== null 
            ? (calculateIncomeByYears(a).find(yi => yi.year === filterYear)?.income ?? 0)
            : calculateIncome(a);
          const bInc = filterYear !== null 
            ? (calculateIncomeByYears(b).find(yi => yi.year === filterYear)?.income ?? 0)
            : calculateIncome(b);
          aVal = convertToRub(aInc, a.currency || 'RUB', rates);
          bVal = convertToRub(bInc, b.currency || 'RUB', rates);
        } else if (sortConfig.key === 'total') {
          const aInc = filterYear !== null 
            ? (calculateIncomeByYears(a).find(yi => yi.year === filterYear)?.income ?? 0)
            : calculateIncome(a);
          const bInc = filterYear !== null 
            ? (calculateIncomeByYears(b).find(yi => yi.year === filterYear)?.income ?? 0)
            : calculateIncome(b);
          aVal = convertToRub(Number(a.amount) || 0, a.currency || 'RUB', rates) + convertToRub(aInc, a.currency || 'RUB', rates);
          bVal = convertToRub(Number(b.amount) || 0, b.currency || 'RUB', rates) + convertToRub(bInc, b.currency || 'RUB', rates);
        } else if (sortConfig.key === 'amount') {
          aVal = convertToRub(Number(a.amount) || 0, a.currency || 'RUB', rates);
          bVal = convertToRub(Number(b.amount) || 0, b.currency || 'RUB', rates);
        } else if (sortConfig.key === 'rate') {
          aVal = Number(aVal) || 0;
          bVal = Number(bVal) || 0;
        }

        if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
    } else {
      sorted.sort((a, b) => {
        // Group by status (active first)
        const aClosed = isDepositClosed(a) ? 1 : 0;
        const bClosed = isDepositClosed(b) ? 1 : 0;
        if (aClosed !== bClosed) return aClosed - bClosed;
        
        // Then sort by start date descending
        const aVal = a.startDate ? new Date(a.startDate).getTime() : 0;
        const bVal = b.startDate ? new Date(b.startDate).getTime() : 0;
        return bVal - aVal;
      });
    }
    return sorted;
  }, [deposits, searchQuery, filterStatus, filterYear, sortConfig, selectedBanks, rates]);

  const filteredTotals = useMemo(() => {
    const amount = filteredDeposits.reduce((acc, d) => acc + convertToRub(Number(d.amount) || 0, d.currency || 'RUB', rates), 0);
    const income = filteredDeposits.reduce((acc, d) => {
      const inc = filterYear !== null
        ? (calculateIncomeByYears(d).find(yi => yi.year === filterYear)?.income ?? 0)
        : calculateIncome(d);
      return acc + convertToRub(inc, d.currency || 'RUB', rates);
    }, 0);
    return {
      amount,
      income,
      total: amount + income,
      count: filteredDeposits.length
    };
  }, [filteredDeposits, filterYear, rates]);

  // Track table bottom visibility (for smoothly docking/floating summary row)
  React.useEffect(() => {
    const tfootEl = tfootRef.current;
    if (!tfootEl) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsTableBottomInView(entry.isIntersecting);
      },
      { threshold: 0.05 }
    );

    observer.observe(tfootEl);
    return () => observer.disconnect();
  }, [filteredDeposits.length]);

  // Track table top visibility & viewport presence
  React.useEffect(() => {
    const containerEl = tableContainerRef.current;
    if (!containerEl) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsTableTopInView(entry.boundingClientRect.top < window.innerHeight && entry.boundingClientRect.bottom > 120);
      },
      { threshold: [0, 0.05, 0.1] }
    );

    observer.observe(containerEl);
    return () => observer.disconnect();
  }, [filteredDeposits.length]);

  // Track table dimensions (left & width) for pixel-perfect floating summary bar alignment
  React.useEffect(() => {
    const containerEl = tableContainerRef.current;
    if (!containerEl) return;

    const updateDims = () => {
      const rect = containerEl.getBoundingClientRect();
      setTableDimensions({ left: rect.left, width: rect.width });
    };

    updateDims();
    const resizeObserver = new ResizeObserver(updateDims);
    resizeObserver.observe(containerEl);

    window.addEventListener('resize', updateDims);
    window.addEventListener('scroll', updateDims, { passive: true });

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('resize', updateDims);
      window.removeEventListener('scroll', updateDims);
    };
  }, [filteredDeposits.length]);

  const requestSort = (key: 'bank' | 'rate' | 'startDate' | 'endDate' | 'amount' | 'income' | 'total') => {
    const defaultDir = key === 'bank' ? 'asc' : 'desc';
    const nextDir = defaultDir === 'asc' ? 'desc' : 'asc';

    if (sortConfig && sortConfig.key === key) {
      if (sortConfig.direction === defaultDir) {
        setSortConfig({ key, direction: nextDir });
      } else {
        setSortConfig(null);
      }
    } else {
      setSortConfig({ key, direction: defaultDir });
    }
  };

  const renderSortIndicator = (key: 'bank' | 'rate' | 'startDate' | 'endDate' | 'amount' | 'income' | 'total') => {
    if (!sortConfig || sortConfig.key !== key) return null;
    
    // Для "bank" 'asc' (А до Я) показывает стрелку вниз (↓), а 'desc' (Я до А) - вверх (↑)
    // Для остальных полей 'desc' (по убыванию) показывает стрелку вниз (↓), а 'asc' (по возрастанию) - вверх (↑)
    const isDown = key === 'bank'
      ? sortConfig.direction === 'asc'
      : sortConfig.direction === 'desc';

    return (
      <span className="absolute -right-3.5 text-primary-500 dark:text-primary-400 font-bold select-none text-[10px]">
        {isDown ? ' ↓' : ' ↑'}
      </span>
    );
  };

  const resetSort = () => setSortConfig(null);

  const confirmDelete = async () => {
    if (depositToDelete && depositToDelete.id) {
      await db.deposits.update(depositToDelete.id as any, { isArchived: 1, updatedAt: Date.now() });
      syncWithFirebase();
      setDepositToDelete(null);
    }
  };

  const handleEditItem = React.useCallback((deposit: Deposit) => {
    setEditingDeposit(deposit);
    setIsFormOpen(true);
  }, []);

  const handleDeleteItem = React.useCallback((deposit: Deposit) => {
    setDepositToDelete(deposit);
  }, []);

  return (
    <div id="deposits-list-content" className="space-y-6 md:space-y-10 w-full max-w-6xl mx-auto">
      <SmartActionBar 
        searchQuery={searchQuery}
        setSearchQuery={handleSetSearchQuery}
        filterStatus={filterStatus}
        setFilterStatus={handleSetFilterStatus}
        selectedYear={filterYear}
        onSelectYear={handleSetFilterYear}
        availableYears={availableYears}
        sortConfig={sortConfig}
        requestSort={requestSort}
        resetSort={resetSort}
        filteredDeposits={filteredDeposits}
        onAddClick={() => { setEditingDeposit(undefined); setIsFormOpen(true); }}
        isScrolled={isScrolled}
        selectedBanks={selectedBanks}
        onSelectedBanksChange={handleSetSelectedBanks}
        uniqueBanks={uniqueBanks}
        onResetAllFilters={() => {
          handleSetFilterStatus('active');
          handleSetFilterYear(null);
          resetSort();
          handleSetSelectedBanks([]);
          handleSetSearchQuery('');
        }}
      />

      {/* Floating Action Button for Mobile & Tablet */}
      {isPresent && isOuterPresent && isMounted && typeof document !== 'undefined' && createPortal(
        <motion.div 
          className={cn(
            "lg:hidden fixed right-4 sm:right-8 z-[60]", 
            filteredDeposits.length > 0 
              ? "floating-fab-bottom-with-analytics" 
              : "floating-fab-bottom-no-analytics",
            isAnalyticsExpanded 
              ? "transition-all opacity-0 scale-50 pointer-events-none translate-y-4 duration-300" 
              : cn(
                  "transition-all duration-300",
                  isScrolling
                    ? "opacity-20 scale-90 pointer-events-none"
                    : "opacity-100 scale-100"
                )
          )}
        >
          <motion.button
            whileTap={{ scale: 0.9 }}
            onClick={() => { setEditingDeposit(undefined); setIsFormOpen(true); }}
            className="w-14 h-14 rounded-full bg-deposit-500 hover:bg-deposit-600 dark:bg-deposit-600 dark:hover:bg-deposit-500 text-white flex items-center justify-center shadow-2xl shadow-deposit-500/40 active:scale-95 transition-transform"
          >
            <Plus className="w-6 h-6 stroke-[3px]" />
          </motion.button>
        </motion.div>,
        document.body
      )}

      {/* Desktop & Landscape Tablet Table */}
      <div id="deposits-list-table" ref={tableContainerRef} className="hidden lg:block w-full overflow-x-auto scrollbar-hide bg-white dark:bg-slate-950 rounded-card border border-slate-200 dark:border-slate-800 shadow-card dark:shadow-card-dark">
        <table className="w-full table-fixed text-left border-separate border-spacing-0 min-w-[700px] xl:min-w-[800px]">
          <thead>
              <tr className="bg-white dark:bg-slate-950">
                <th className="w-[30%] xl:w-[28%] pl-4 xl:pl-6 pr-2 py-3 font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest text-[10px] whitespace-nowrap cursor-pointer hover:text-primary-600 transition-colors text-center border-b border-slate-200 dark:border-slate-800" onClick={() => requestSort('bank')}>
                  <span className="relative inline-flex items-center justify-center">
                    БАНК
                    {renderSortIndicator('bank')}
                  </span>
                </th>
                <th className="w-[9%] xl:w-[8%] px-2 py-3 font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest text-[10px] whitespace-nowrap cursor-pointer hover:text-primary-600 transition-colors text-center border-b border-slate-200 dark:border-slate-800" onClick={() => requestSort('rate')}>
                  <span className="relative inline-flex items-center justify-center">
                    СТАВКА
                    {renderSortIndicator('rate')}
                  </span>
                </th>
                <th className="hidden xl:table-cell xl:w-[9%] px-2 py-3 font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest text-[10px] whitespace-nowrap cursor-pointer hover:text-primary-600 transition-colors text-center border-b border-slate-200 dark:border-slate-800" onClick={() => requestSort('startDate')}>
                  <span className="relative inline-flex items-center justify-center">
                    ОТКРЫТИЕ
                    {renderSortIndicator('startDate')}
                  </span>
                </th>
                <th className="hidden xl:table-cell xl:w-[9%] px-2 py-3 font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest text-[10px] whitespace-nowrap cursor-pointer hover:text-primary-600 transition-colors text-center border-b border-slate-200 dark:border-slate-800" onClick={() => requestSort('endDate')}>
                  <span className="relative inline-flex items-center justify-center">
                    ЗАКРЫТИЕ
                    {renderSortIndicator('endDate')}
                  </span>
                </th>
                <th className="table-cell xl:hidden w-[15%] px-2 py-3 font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest text-[10px] whitespace-nowrap cursor-pointer hover:text-primary-600 transition-colors text-center border-b border-slate-200 dark:border-slate-800" onClick={() => requestSort('startDate')}>
                  <span className="relative inline-flex items-center justify-center">
                    ПЕРИОД
                    {renderSortIndicator('startDate')}
                  </span>
                </th>
                <th className="w-[22%] xl:w-[15%] px-2 py-3 font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest text-[10px] whitespace-nowrap cursor-pointer hover:text-primary-600 transition-colors text-center border-b border-slate-200 dark:border-slate-800" onClick={() => requestSort('amount')}>
                  <span className="relative inline-flex items-center justify-center">
                    СУММА
                    {renderSortIndicator('amount')}
                  </span>
                </th>
                <th className="hidden xl:table-cell xl:w-[14%] px-2 py-3 font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest text-[10px] whitespace-nowrap cursor-pointer hover:text-primary-600 transition-colors text-center border-b border-slate-200 dark:border-slate-800" onClick={() => requestSort('income')}>
                  <span className="relative inline-flex items-center justify-center">
                    ДОХОД
                    {renderSortIndicator('income')}
                  </span>
                </th>
                <th className="w-[24%] xl:w-[17%] px-2 py-3 font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest text-[10px] whitespace-nowrap cursor-pointer hover:text-primary-600 transition-colors text-center border-b border-slate-200 dark:border-slate-800" onClick={() => requestSort('total')}>
                  <span className="relative inline-flex items-center justify-center">
                    ИТОГО
                    {renderSortIndicator('total')}
                  </span>
                </th>
                <th className="w-[84px] xl:w-[100px] shrink-0 pr-4 xl:pr-6 py-3 border-b border-slate-200 dark:border-slate-800 sticky right-0 bg-white dark:bg-slate-950 z-10 font-bold uppercase tracking-widest text-[10px] whitespace-nowrap">&nbsp;</th>
              </tr>
          </thead>
            <tbody>
              {filteredDeposits.length > 0 ? filteredDeposits.map((deposit, index) => (
                <DepositRow 
                  key={`deposit-row-${deposit.id || index}-${index}`} 
                  deposit={deposit} 
                  onEdit={handleEditItem}
                  onDelete={handleDeleteItem}
                  isPrivate={isPrivate}
                  isLast={index === filteredDeposits.length - 1}
                />
              )) : (
                <tr>
                  <td colSpan={9} className="py-24 text-center">
                    <Landmark className="w-16 h-16 text-slate-200 dark:text-slate-800 mx-auto mb-4" />
                    {searchQuery ? (
                      <div className="flex flex-col items-center gap-3">
                        <p className="text-slate-500 dark:text-slate-400 font-bold text-lg">
                          По фильтру «{filterStatus === 'active' ? 'Текущие' : filterStatus === 'closed' ? 'Закрытые' : 'Все'}» ничего не найдено
                        </p>
                        {filterStatus !== 'all' && (
                          <button
                            onClick={() => handleSetFilterStatus('all')}
                            className="px-4 py-2 bg-primary-50 dark:bg-primary-900/20 text-primary-600 dark:text-primary-400 font-bold text-sm rounded-xl hover:bg-primary-100 dark:hover:bg-primary-900/30 transition-colors"
                          >
                            Искать во всех вкладах
                          </button>
                        )}
                        <button
                          onClick={() => { handleSetSearchQuery(''); handleSetSelectedBanks([]); }}
                          className="text-slate-400 hover:text-slate-600 font-medium text-sm transition-colors mt-2 underline underline-offset-4 decoration-slate-300 dark:decoration-slate-700 hover:decoration-slate-500"
                        >
                          Сбросить поиск
                        </button>
                      </div>
                    ) : selectedBanks.length > 0 ? (
                      <div className="flex flex-col items-center gap-3">
                        <p className="text-slate-500 dark:text-slate-400 font-bold text-lg">Для выбранных банков нет записей</p>
                        <button
                          onClick={() => handleSetSelectedBanks([])}
                          className="text-primary-500 hover:text-primary-600 font-semibold underline underline-offset-4 decoration-primary-500/30 hover:decoration-primary-600 transition-colors"
                        >
                          Сбросить фильтр банков
                        </button>
                      </div>
                    ) : (
                      <p className="text-slate-500 dark:text-slate-400 font-bold text-lg">Вклады не найдены</p>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
            {filteredDeposits.length > 0 && (
              <tfoot ref={tfootRef}>
                <tr className="bg-white/80 dark:bg-slate-950/90 font-bold [&>td]:border-t border-slate-200 dark:border-slate-800">
                  <td className="pl-4 xl:pl-6 pr-2 py-4 border-slate-200 dark:border-slate-800 text-left border-b-0">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[8px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500">
                        {filterYear !== null ? `Итого за ${filterYear} год` : 'Итого выбрано'}
                      </span>
                      <span className="text-[12px] font-bold text-slate-800 dark:text-slate-200">
                        {filteredTotals.count} {filteredTotals.count === 1 ? 'вклад' : filteredTotals.count < 5 ? 'вклада' : 'вкладов'}
                      </span>
                    </div>
                  </td>
                  <td className="px-2 py-4 border-slate-200 dark:border-slate-800 border-b-0"></td>
                  <td className="hidden xl:table-cell px-2 py-4 border-slate-200 dark:border-slate-800 border-b-0"></td>
                  <td className="hidden xl:table-cell px-2 py-4 border-slate-200 dark:border-slate-800 border-b-0"></td>
                  <td className="table-cell xl:hidden px-2 py-4 border-slate-200 dark:border-slate-800 border-b-0"></td>
                  <td className="px-2 py-4 text-center border-slate-200 dark:border-slate-800 tabular-nums text-[13px] font-bold text-slate-950 dark:text-white border-b-0">
                    <span className="tabular-nums"><PrivacyBlur isPrivate={isPrivate}>{formatCurrency(filteredTotals.amount)}</PrivacyBlur></span>
                  </td>
                  <td className="hidden xl:table-cell px-2 py-4 text-center border-slate-200 dark:border-slate-800 tabular-nums text-[13px] font-bold text-deposit-600 dark:text-deposit-400 border-b-0">
                    <span className="tabular-nums"><PrivacyBlur isPrivate={isPrivate}>{formatCurrency(filteredTotals.income)}</PrivacyBlur></span>
                  </td>
                  <td className="hidden xl:table-cell px-2 py-4 text-center border-slate-200 dark:border-slate-800 tabular-nums text-[13px] font-black text-slate-950 dark:text-white border-b-0">
                    <span className="tabular-nums"><PrivacyBlur isPrivate={isPrivate}>{formatCurrency(filteredTotals.total)}</PrivacyBlur></span>
                  </td>
                  <td className="table-cell xl:hidden px-2 py-4 text-center border-slate-200 dark:border-slate-800 border-b-0">
                    <div className="flex flex-col items-center justify-center tabular-nums font-semibold tracking-tight">
                      <span className="text-[13px] font-black text-slate-950 dark:text-white">
                        <PrivacyBlur isPrivate={isPrivate}>{formatCurrency(filteredTotals.total)}</PrivacyBlur>
                      </span>
                      <span className="text-[11px] font-bold text-deposit-600 dark:text-deposit-400">
                        +<PrivacyBlur isPrivate={isPrivate}>{formatCurrency(filteredTotals.income)}</PrivacyBlur>
                      </span>
                    </div>
                  </td>
                  <td className="pr-4 xl:pr-6 py-4 border-slate-200 dark:border-slate-800 sticky right-0 bg-white/80 dark:bg-slate-950/90 z-10 border-b-0"></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Mobile & Portrait Tablet Cards */}
        <div
          className={cn(
            "block lg:hidden",
            filteredDeposits.length > 0 &&
              "pb-[calc(env(safe-area-inset-bottom,0px)+80px)] md:pb-[calc(env(safe-area-inset-bottom,0px)+96px)]"
          )}
        >
          <div className="flex flex-col bg-white dark:bg-slate-950 rounded-card border border-slate-200 dark:border-slate-800 shadow-card dark:shadow-card-dark overflow-hidden">
            {filteredDeposits.length > 0 ? filteredDeposits.map((deposit, index) => (
              <DepositCard 
                key={`deposit-card-${deposit.id || index}-${index}`} 
                deposit={deposit} 
                onEdit={handleEditItem} 
                onDelete={handleDeleteItem} 
                isPrivate={isPrivate}
                isLast={index === filteredDeposits.length - 1}
              />
            )) : (
              <div className="py-24 text-center px-4">
                <Landmark className="w-16 h-16 text-slate-200 dark:text-slate-800 mx-auto mb-4" />
                {searchQuery ? (
                  <div className="flex flex-col items-center gap-3">
                    <p className="text-slate-500 dark:text-slate-400 font-bold text-lg text-center leading-snug">
                      По фильтру «{filterStatus === 'active' ? 'Текущие' : filterStatus === 'closed' ? 'Закрытые' : 'Все'}» ничего не найдено
                    </p>
                    {filterStatus !== 'all' && (
                      <button
                        onClick={() => handleSetFilterStatus('all')}
                        className="px-4 py-2 mt-2 bg-primary-50 dark:bg-primary-900/20 text-primary-600 dark:text-primary-400 font-bold inline-flex rounded-xl hover:bg-primary-100 dark:hover:bg-primary-900/30 transition-colors"
                      >
                        Искать во всех
                      </button>
                    )}
                    <button
                      onClick={() => { handleSetSearchQuery(''); handleSetSelectedBanks([]); }}
                      className="text-slate-400 hover:text-slate-600 font-medium text-sm transition-colors mt-2 underline underline-offset-4 decoration-slate-300 dark:decoration-slate-700 hover:decoration-slate-500"
                    >
                      Сбросить поиск
                    </button>
                  </div>
                ) : selectedBanks.length > 0 ? (
                  <div className="flex flex-col items-center gap-3">
                    <p className="text-slate-500 dark:text-slate-400 font-bold text-lg">Выбранные банки пусты</p>
                    <button
                      onClick={() => handleSetSelectedBanks([])}
                      className="text-primary-500 hover:text-primary-600 font-semibold underline underline-offset-4 decoration-primary-500/30 hover:decoration-primary-600 transition-colors"
                    >
                      Сбросить фильтр банков
                    </button>
                  </div>
                ) : (
                  <p className="text-slate-500 dark:text-slate-400 font-bold text-lg">Вклады не найдены</p>
                )}
              </div>
            )}
          </div>
        </div>

      <AnimatePresence>
        {isFormOpen && (
          <DepositForm 
            deposit={editingDeposit} 
            onClose={() => setIsFormOpen(false)} 
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {depositToDelete && (
          <ConfirmActionModal
            icon={<Trash2 className="w-6 h-6 text-rose-500 stroke-[1.5px]" />}
            title="Удалить вклад?"
            message={
              <>
                Вы уверены, что хотите удалить вклад в банке{' '}
                <strong className="text-slate-950 dark:text-white">{depositToDelete.bank}</strong>? Восстановить запись можно будет в архиве.
              </>
            }
            onConfirm={confirmDelete}
            onCancel={() => setDepositToDelete(null)}
          />
        )}
      </AnimatePresence>

      {/* Floating Holographic Analytics Panel for Mobile/Portrait Tablet */}
      {isPresent && isOuterPresent && filteredDeposits.length > 0 && isMounted && typeof document !== 'undefined' && createPortal(
        <motion.div 
          className={cn(
            "block lg:hidden fixed z-[60] pointer-events-none mx-auto inset-x-4 max-w-sm",
            "md:inset-x-auto md:left-[18.5rem] md:right-6 md:max-w-none md:max-w-6xl",
            "floating-analytics-bottom",
            "transition-all duration-300"
          )}
        >
          <div
            className={cn(
              "w-full pointer-events-auto overflow-hidden",
              "border border-slate-200/80 dark:border-white/[0.12] shadow-panel dark:shadow-panel-dark backdrop-blur-3xl transition-all duration-300 ease-in-out cursor-pointer",
              "bg-white/95 dark:bg-slate-950/95 rounded-panel hover:bg-white dark:hover:bg-slate-950 active:scale-[0.98]"
            )}
            onClick={() => setIsAnalyticsExpanded(!isAnalyticsExpanded)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setIsAnalyticsExpanded(!isAnalyticsExpanded);
              }
            }}
          >
            {/* Soft atmospheric gradient glow behind standard cashflow pattern */}
            <AnimatePresence>
              {isAnalyticsExpanded && (
                <motion.div 
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                  className="absolute top-0 right-0 w-24 h-24 bg-deposit-500/10 rounded-full blur-2xl pointer-events-none -translate-y-6 translate-x-6 z-0" 
                />
              )}
            </AnimatePresence>

            <div className="relative z-10 px-5 transition-all duration-300 py-3">
              <div className="flex flex-col">
                
                {/* Header Section (always row) */}
                <div className="flex items-center justify-between w-full">
                  {/* Icon & Title */}
                  <div className="flex items-center gap-3">
                    <div className={cn("shrink-0 rounded-lg flex items-center justify-center transition-all bg-deposit-500/10 dark:bg-deposit-500/25", isAnalyticsExpanded ? "w-7 h-7" : "w-7 h-7 relative")}>
                      {!isAnalyticsExpanded && (
                        <div 
                          className="absolute inset-0 rounded-lg bg-deposit-500/10 animate-ping opacity-60" 
                          style={{ animationDuration: '2s' }}
                        />
                      )}
                      {isAnalyticsExpanded ? (
                        <TrendingUp className="w-4 h-4 text-deposit-600 dark:text-deposit-400" />
                      ) : (
                        <BarChart3 className="w-3.5 h-3.5 text-deposit-600 dark:text-deposit-400 relative z-10" />
                      )}
                    </div>
                    
                    <div className="flex flex-col text-left">
                      <span className={cn("font-black uppercase tracking-tight leading-none mb-0.5", isAnalyticsExpanded ? "text-[10px] text-slate-900 dark:text-white" : "text-[8px] text-slate-400 dark:text-slate-500 tracking-widest mt-0.5")}>
                        {selectedBanks.length > 0 ? (isAnalyticsExpanded ? 'Аналитика фильтра' : 'Фильтр применен') : (isAnalyticsExpanded ? 'Общая аналитика' : 'Вся аналитика')}
                      </span>
                      
                      {isAnalyticsExpanded ? (
                        <span className="text-[8px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest leading-none">Вклады: {filteredTotals.count}</span>
                      ) : (
                        <div className="flex items-center gap-1.5 tabular-nums text-xs font-bold text-slate-800 dark:text-white leading-none">
                          <span className="tabular-nums"><PrivacyBlur isPrivate={isPrivate}>{formatCurrency(filteredTotals.total)}</PrivacyBlur></span>
                          <span className="text-[9px] font-medium text-deposit-600 dark:text-deposit-400">
                            (+<span className="tabular-nums"><PrivacyBlur isPrivate={isPrivate}>{formatCurrency(filteredTotals.income)}</PrivacyBlur></span>)
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right side Actions / Indicators */}
                  <div className="flex items-center justify-end shrink-0 pl-4">
                    <div className={cn(
                      "flex items-center justify-center transition-all", 
                      isAnalyticsExpanded ? "w-7 h-7 rounded-full bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-slate-400" : "w-4 h-4 text-slate-400"
                    )}>
                      {isAnalyticsExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                    </div>
                  </div>
                </div>

                {/* Expanded Card Metrics */}
                <AnimatePresence initial={false}>
                  {isAnalyticsExpanded && (
                    <motion.div 
                      key="card-metrics"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.3, ease: [0.32, 0.72, 0, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="pt-2 grid grid-cols-2 gap-4 pb-2">
                        <div className="flex flex-col text-left">
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-widest font-black mb-1">Сумма вкладов</span>
                          <span className="text-sm font-black text-slate-900 dark:text-white tracking-tight leading-none tabular-nums">
                            <span className="tabular-nums"><PrivacyBlur isPrivate={isPrivate}>{formatCurrency(filteredTotals.amount)}</PrivacyBlur></span>
                          </span>
                        </div>
                        
                        <div className="flex flex-col text-right">
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-widest font-black mb-1">Ожидаемый доход</span>
                          <span className="text-sm font-black text-deposit-600 dark:text-deposit-400 tracking-tight leading-none tabular-nums">
                            +<span className="tabular-nums"><PrivacyBlur isPrivate={isPrivate}>{formatCurrency(filteredTotals.income)}</PrivacyBlur></span>
                          </span>
                        </div>

                        <div className="col-span-2 pt-3 mt-0.5 border-t border-slate-200/50 dark:border-white/[0.05] flex items-center justify-between">
                          <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">Итоговая сумма</span>
                          <span className="text-base font-black text-slate-950 dark:text-white tracking-tight tabular-nums">
                            <span className="tabular-nums"><PrivacyBlur isPrivate={isPrivate}>{formatCurrency(filteredTotals.total)}</PrivacyBlur></span>
                          </span>
                        </div>
                      </div>

                      {/* Tags */}
                      {(selectedBanks.length > 0 || filterStatus !== 'active' || filterYear !== null) && (
                        <div className="flex flex-wrap gap-1 mt-1.5 pt-2 border-t border-slate-100 dark:border-white/[0.03] w-full">
                          {filterYear !== null && (
                            <span className="px-2 py-0.5 bg-deposit-500/10 text-deposit-600 dark:text-deposit-400 text-[8px] font-bold rounded-md uppercase tracking-tight">
                              {filterYear} год
                            </span>
                          )}
                          {selectedBanks.map(b => (
                            <span key={b} className="px-2 py-0.5 bg-deposit-500/10 text-deposit-600 dark:text-deposit-400 text-[8px] font-bold rounded-md uppercase tracking-tight">
                              {b}
                            </span>
                          ))}
                          {filterStatus !== 'active' && (
                            <span className="px-2 py-0.5 bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-400 text-[8px] font-bold rounded-md uppercase tracking-tight">
                              {filterStatus === 'all' ? 'Все' : 'Закрытые'}
                            </span>
                          )}
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </motion.div>,
        document.body
      )}

      {/* Floating Summary Bar for Desktop & Landscape Tablet */}
      {isPresent && isOuterPresent && isMounted && tableDimensions && typeof document !== 'undefined' && createPortal(
        <div
          className="hidden lg:block fixed z-40 pointer-events-none"
          style={{
            bottom: 'calc(env(safe-area-inset-bottom, 0px) + 2rem)',
            left: `${tableDimensions.left}px`,
            width: `${tableDimensions.width}px`,
          }}
        >
          <AnimatePresence>
            {!isTableBottomInView && isTableTopInView && filteredDeposits.length >= 3 && (
              <motion.div 
                key="desktop-floating-summary"
                initial={{ opacity: 0, y: 24, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 16, scale: 0.95, transition: { duration: 0.18, ease: "easeInOut" } }}
                transition={{ type: "spring", stiffness: 450, damping: 32, mass: 0.8 }}
                className="pointer-events-auto w-full bg-white/95 dark:bg-slate-950/95 backdrop-blur-2xl border border-slate-200/80 dark:border-white/[0.12] shadow-[0_12px_36px_rgba(0,0,0,0.16),0_2px_8px_rgba(0,0,0,0.08)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.7),0_8px_24px_rgba(0,0,0,0.5)] rounded-2xl px-5 py-3 flex items-center justify-between gap-4 relative overflow-hidden transform-gpu will-change-[transform,opacity]"
              >
                {/* Subtle atmospheric ambient glow */}
                <div className="absolute -top-6 right-1/4 w-36 h-20 bg-deposit-500/10 rounded-full blur-2xl pointer-events-none -z-0" />

                {/* Left side: Period/Selected title & count */}
                <div className="flex items-center gap-3 shrink-0 relative z-10">
                  <div className="w-8 h-8 rounded-xl bg-deposit-500/10 dark:bg-deposit-500/25 relative flex items-center justify-center text-deposit-600 dark:text-deposit-400 shrink-0">
                    <div 
                      className="absolute inset-0 rounded-xl bg-deposit-500/20 animate-ping opacity-60 pointer-events-none" 
                      style={{ animationDuration: '3s' }}
                    />
                    <BarChart3 className="w-4 h-4 stroke-[2px] relative z-10" />
                  </div>
                  <div className="flex flex-col text-left">
                    <span className="text-[8px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 leading-none mb-1">
                      {filterYear !== null ? `Итого за ${filterYear} год` : 'Итого выбрано'}
                    </span>
                    <span className="text-[12px] font-bold text-slate-800 dark:text-slate-200 leading-none">
                      {filteredTotals.count} {filteredTotals.count === 1 ? 'вклад' : filteredTotals.count < 5 ? 'вклада' : 'вкладов'}
                    </span>
                  </div>
                </div>

                {/* Middle/Right: Summary Values */}
                <div className="flex items-center gap-6 xl:gap-8 min-w-0">
                  {/* Amount */}
                  <div className="flex flex-col items-center xl:items-end">
                    <span className="text-[8px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 leading-none mb-1">
                      Сумма
                    </span>
                    <span className="text-[13px] font-bold text-slate-900 dark:text-white tabular-nums leading-none">
                      <PrivacyBlur isPrivate={isPrivate}>{formatCurrency(filteredTotals.amount)}</PrivacyBlur>
                    </span>
                  </div>

                  {/* Income */}
                  <div className="flex flex-col items-center xl:items-end">
                    <span className="text-[8px] font-black uppercase tracking-widest text-deposit-600/70 dark:text-deposit-400/70 leading-none mb-1">
                      Доход
                    </span>
                    <span className="text-[13px] font-bold text-deposit-600 dark:text-deposit-400 tabular-nums leading-none">
                      +<PrivacyBlur isPrivate={isPrivate}>{formatCurrency(filteredTotals.income)}</PrivacyBlur>
                    </span>
                  </div>

                  {/* Total */}
                  <div className="flex flex-col items-center xl:items-end">
                    <span className="text-[8px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 leading-none mb-1">
                      Итого
                    </span>
                    <span className="text-[13px] font-black text-slate-950 dark:text-white tabular-nums leading-none">
                      <PrivacyBlur isPrivate={isPrivate}>{formatCurrency(filteredTotals.total)}</PrivacyBlur>
                    </span>
                  </div>

                  {/* Scroll to bottom button */}
                  <button
                    onClick={() => {
                      if (tfootRef.current) {
                        const rect = tfootRef.current.getBoundingClientRect();
                        const targetY = window.scrollY + rect.bottom - window.innerHeight + 56;
                        window.scrollTo({ top: targetY, behavior: 'smooth' });
                      }
                    }}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[9px] font-black uppercase tracking-widest text-slate-500 hover:text-deposit-600 dark:text-slate-400 dark:hover:text-deposit-400 hover:bg-slate-100 dark:hover:bg-white/5 border border-slate-200/60 dark:border-white/[0.08] transition-all cursor-pointer active:scale-95 shrink-0"
                    title="Перейти к концу таблицы"
                  >
                    <span className="hidden xl:inline-block leading-none mt-[1px]">В конец</span>
                    <ChevronDown className="w-3.5 h-3.5 stroke-[2.5px]" />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>,
        document.body
      )}
    </div>
  );
}
