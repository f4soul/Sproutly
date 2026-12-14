import React from 'react';
import { Calculator, Coins, ReceiptRussianRuble, Info } from 'lucide-react';
import { motion } from 'motion/react';
import { AnimatedCurrency } from '../ui/AnimatedCurrency';
import { YearlyTotals } from '../../types/index';
import { formatCurrency } from '../../lib/taxCalculator';
import { cn } from '../../lib/utils';
import { PrivacyBlur } from '../ui/PrivacyBlur';

interface YearSummaryProps {
  yearlyTotals: YearlyTotals;
  netDiff: number | null;
  grossDiff: number | null;
  prevYear: number | null;
  handleCopy: (value: number, type: 'net' | 'gross' | 'tax') => void;
  onShowTaxInfo?: () => void;
  isPrivate?: boolean;
  isSimulated?: boolean;
}

export const YearSummary = ({
  yearlyTotals,
  netDiff,
  grossDiff,
  prevYear,
  handleCopy,
  onShowTaxInfo,
  isPrivate = false,
  isSimulated = false
}: YearSummaryProps) => {
  const [showTooltip, setShowTooltip] = React.useState(false);
  const tooltipRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent | TouchEvent) {
      if (tooltipRef.current && !tooltipRef.current.contains(event.target as Node)) {
        setShowTooltip(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
    }
  }, []);

  const formatVal = (val: number) => <PrivacyBlur isPrivate={isPrivate}><AnimatedCurrency value={val} /></PrivacyBlur>;

  return (
    <div 
      className="grid grid-cols-1 sm:grid-cols-3 gap-3 md:gap-4 w-full max-w-full"
    >
      {/* Net (Hero) */}
      <motion.div
        whileHover={{ y: -4 }}
        className={cn(
          "p-4 sm:p-5 rounded-card flex flex-col justify-between relative overflow-hidden group min-h-[100px] sm:min-h-[110px] md:h-[112px] transition-[background-color,border-color,box-shadow] duration-500 border border-transparent shadow-card dark:shadow-card-dark",
          isSimulated 
            ? "bg-gradient-to-br from-primary-600 to-primary-800 text-white" 
            : "bg-gradient-to-br from-primary-500 to-primary-700 text-white"
        )}
      >
        <div className="absolute -bottom-2 -right-2 text-white opacity-10 transition-all duration-500 ease-out group-hover:scale-110 pointer-events-none">
          <Calculator className="w-20 h-20" />
        </div>
        <div className="relative z-10 flex items-center justify-between gap-2 w-full h-[18px] flex-nowrap">
          <p className="text-[8px] sm:text-[9px] font-bold text-primary-100 uppercase tracking-widest leading-none truncate flex-1 min-w-0">Финальный Net</p>
          {isSimulated && (
            <span className="inline-flex items-center justify-center h-[18px] px-1.5 bg-white/20 rounded backdrop-blur-sm text-[8px] font-black leading-none tracking-widest text-white uppercase animate-pulse shrink-0">
              Simulation
            </span>
          )}
        </div>
        <div 
          onClick={() => !isPrivate && handleCopy(yearlyTotals.finalNet, 'net')}
          role={!isPrivate ? "button" : undefined}
          tabIndex={!isPrivate ? 0 : undefined}
          onKeyDown={(e) => {
            if (!isPrivate && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              handleCopy(yearlyTotals.finalNet, 'net');
            }
          }}
          className={cn("relative z-10 group/copy flex flex-col mt-auto min-w-0", !isPrivate && "cursor-pointer")}
          title={isPrivate ? "" : "Нажмите, чтобы скопировать"}
        >
          <h3 className="text-xl sm:text-lg md:text-sm lg:text-2xl xl:text-3xl font-bold tracking-tighter flex items-center transition-opacity group-hover/copy:opacity-80 truncate">
            {formatVal(yearlyTotals.finalNet)}
          </h3>
          {netDiff !== null && !isPrivate && (
            <div className="mt-0.5 text-[8px] sm:text-[9px] font-medium text-primary-100/80 truncate">
              {netDiff >= 0 ? '↑' : '↓'} <span className="tabular-nums">{formatCurrency(Math.abs(netDiff))}</span> к {prevYear}
            </div>
          )}
        </div>
      </motion.div>

      {/* Gross */}
      <motion.div
        whileHover={{ y: -4 }}
        className={cn(
          "p-4 sm:p-5 rounded-card flex flex-col justify-between relative overflow-hidden group transition-[background-color,border-color,box-shadow] min-h-[100px] sm:min-h-[110px] md:h-[112px] border",
          isSimulated 
            ? "bg-primary-50/60 dark:bg-[#0f121b] border-primary-500/35 dark:border-primary-500/40 shadow-card dark:shadow-card-dark" 
            : "bg-white dark:bg-slate-950/50 border-slate-200/60 dark:border-slate-800/60 shadow-card dark:shadow-card-dark hover:border-slate-300 dark:hover:border-slate-700"
        )}
      >
        <div className="absolute -bottom-2 -right-2 text-black/5 dark:text-white/5 transition-all duration-500 pointer-events-none group-hover:scale-110">
          <Coins className="w-20 h-20" />
        </div>
        <div className="relative z-10 flex items-center justify-between gap-2 w-full h-[18px] flex-nowrap">
          <p className={cn("text-[8px] sm:text-[9px] font-bold uppercase tracking-widest leading-none truncate flex-1 min-w-0", isSimulated ? "text-primary-500 dark:text-primary-400 font-extrabold" : "text-slate-400 dark:text-slate-500")}>Gross (грязными)</p>
        </div>
        <div 
          onClick={() => !isPrivate && handleCopy(yearlyTotals.totalGross, 'gross')}
          role={!isPrivate ? "button" : undefined}
          tabIndex={!isPrivate ? 0 : undefined}
          onKeyDown={(e) => {
            if (!isPrivate && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              handleCopy(yearlyTotals.totalGross, 'gross');
            }
          }}
          className={cn("relative z-10 group/copy mt-auto min-w-0", !isPrivate && "cursor-pointer")}
          title={isPrivate ? "" : "Нажмите, чтобы скопировать"}
        >
          <h3 className="text-xl sm:text-lg md:text-sm lg:text-2xl xl:text-3xl font-bold text-slate-950 dark:text-white tracking-tighter transition-opacity group-hover/copy:opacity-70 truncate">
            {formatVal(yearlyTotals.totalGross)}
          </h3>
          {grossDiff !== null && !isPrivate && !isSimulated && (
             <div className={cn("mt-0.5 text-[8px] sm:text-[9px] font-medium truncate", grossDiff >= 0 ? "text-primary-500" : "text-rose-500")}>
               {grossDiff >= 0 ? '↑' : '↓'} <span className="tabular-nums">{formatCurrency(Math.abs(grossDiff))}</span>
             </div>
          )}
        </div>
      </motion.div>

      {/* Tax */}
      <motion.div
        whileHover={{ y: -4 }}
        className={cn(
          "p-4 sm:p-5 rounded-card flex flex-col justify-between relative overflow-hidden group transition-[background-color,border-color,box-shadow] min-h-[100px] sm:min-h-[110px] md:h-[112px] border",
          isSimulated 
            ? "bg-primary-50/60 dark:bg-[#0f121b] border-primary-500/35 dark:border-primary-500/40 shadow-card dark:shadow-card-dark" 
            : "bg-white dark:bg-slate-950/50 border-slate-200/60 dark:border-slate-800/60 shadow-card dark:shadow-card-dark hover:border-slate-300 dark:hover:border-slate-700"
        )}
      >
        <div className="absolute -bottom-2 -right-2 text-rose-500 opacity-10 transition-all duration-500 pointer-events-none group-hover:scale-110">
          <ReceiptRussianRuble className="w-20 h-20" />
        </div>
        <div className="relative z-20 flex items-center justify-between gap-2 w-full h-[18px] flex-nowrap">
          <p className={cn("text-[8px] sm:text-[9px] font-bold uppercase tracking-widest leading-none truncate flex-1 min-w-0", isSimulated ? "text-primary-500 dark:text-primary-400 font-extrabold" : "text-slate-400 dark:text-slate-500")}>НДФЛ</p>
          {onShowTaxInfo && (
            <div 
              ref={tooltipRef}
              className="relative flex items-center justify-center shrink-0 outline-none"
              onPointerEnter={(e) => { if (e.pointerType === 'mouse') setShowTooltip(true); }}
              onPointerLeave={(e) => { if (e.pointerType === 'mouse') setShowTooltip(false); }}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setShowTooltip(false);
                  onShowTaxInfo();
                }}
                className="relative flex items-center justify-center w-[18px] h-[18px] rounded-md transition-all duration-300 hover:bg-rose-500/10 focus:outline-none cursor-pointer after:content-[''] after:absolute after:-inset-2"
                aria-label="Справочник налоговых ставок"
              >
                <Info 
                  size={12} 
                  className={cn("transition-colors", showTooltip ? "text-rose-500" : "text-rose-500/50 hover:text-rose-500")} 
                />
              </button>
              <div 
                className={cn(
                  "absolute top-full right-0 mt-1 w-32 p-2 bg-slate-900/95 dark:bg-white/95 backdrop-blur-xl rounded-xl shadow-xl transition-all duration-200 z-50 origin-top-right text-center text-white dark:text-slate-900 text-[10px] font-bold leading-tight pointer-events-none",
                  showTooltip ? "opacity-100 scale-100" : "opacity-0 scale-95"
                )}
              >
                Справочник налоговых ставок
              </div>
            </div>
          )}
        </div>
        <div 
          onClick={() => !isPrivate && handleCopy(yearlyTotals.progressiveTax, 'tax')}
          role={!isPrivate ? "button" : undefined}
          tabIndex={!isPrivate ? 0 : undefined}
          onKeyDown={(e) => {
            if (!isPrivate && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              handleCopy(yearlyTotals.progressiveTax, 'tax');
            }
          }}
          className={cn("relative z-10 group/copy mt-auto min-w-0", !isPrivate && "cursor-pointer")}
          title={isPrivate ? "" : "Нажмите, чтобы скопировать"}
        >
          <div className="flex items-center gap-2">
            <h3 className="text-xl sm:text-lg md:text-sm lg:text-2xl xl:text-3xl font-bold text-rose-500 dark:text-rose-400 tracking-tighter transition-opacity group-hover/copy:opacity-70 truncate">
              {formatVal(yearlyTotals.progressiveTax)}
            </h3>
          </div>
          <div className="mt-0.5 text-[8px] sm:text-[9px] font-medium text-rose-600 dark:text-rose-400 opacity-80 truncate">
            <span className="tabular-nums">{yearlyTotals.effectiveRate.toFixed(1)}%</span> ставка
          </div>
        </div>
      </motion.div>
    </div>
  );
};
