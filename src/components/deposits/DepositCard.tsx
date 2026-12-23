import React, { useState } from "react";
import { motion } from "motion/react";
import { Edit2, Trash2 } from "lucide-react";
import { format, differenceInCalendarDays } from "date-fns";
import { Deposit } from "../../types";
import { formatCurrency, cn } from "../../lib/utils";
import {
  calculateIncome,
  calculateDailyIncome,
  isDepositClosed,
} from "../../lib/depositCalculations";
import { DEFAULT_BANK_ICON, getBankDetails } from "../../lib/banks";

interface DepositCardProps {
  deposit: Deposit;
  onEdit: (deposit: Deposit) => void;
  onDelete: (deposit: Deposit) => void;
  isPrivate?: boolean;
  isLast?: boolean;
}

import { BankLogo } from "./BankLogo";
import { PrivacyBlur } from "../ui/PrivacyBlur";

export const DepositCard: React.FC<DepositCardProps> = React.memo(({
  deposit,
  onEdit,
  onDelete,
  isPrivate = false,
  isLast = false,
}) => {
  const parseDate = (dateVal: string | Date | undefined | null) => {
    if (!dateVal) return null;
    const date = dateVal instanceof Date ? dateVal : new Date(dateVal);
    return isNaN(date.getTime()) ? null : date;
  };

  const startDate = parseDate(deposit.startDate);
  const endDate = parseDate(deposit.endDate);
  const isClosed = isDepositClosed(deposit);
  const income = calculateIncome(deposit);
  const dailyIncome = calculateDailyIncome(deposit);
  const total = deposit.amount + income;
  const [isExpanded, setIsExpanded] = useState(false);
  const bankDetails = getBankDetails(deposit.bank);

  // Time progress calculation
  const now = new Date().getTime();
  const start = startDate ? startDate.getTime() : now;
  const end = endDate ? endDate.getTime() : now;
  const totalDuration = end - start;
  const elapsed = now - start;
  const progressPercent =
    totalDuration > 0
      ? Math.min(Math.max((elapsed / totalDuration) * 100, 0), 100)
      : 100;

  const getDaysRemaining = () => {
    if (isClosed || progressPercent === 100) return "Завершён";
    const days = endDate ? differenceInCalendarDays(endDate, new Date()) : 0;
    return `Осталось дней: ${Math.max(0, days)}`;
  };

  const formatVal = (val: number) => (
    <PrivacyBlur isPrivate={isPrivate}>
      <span className="tabular-nums">{formatCurrency(val, deposit.currency || "RUB")}</span>
    </PrivacyBlur>
  );

  const isSavingsAccount =
    deposit.formula === "daily_balance" || deposit.formula === "min_balance";

  return (
    <div
      className={cn(
        "flex flex-col p-4 relative cursor-pointer group transition-colors duration-150 overflow-hidden outline-none focus:outline-none focus-visible:outline-none select-none tap-highlight-none active:scale-100",
        isSavingsAccount
          ? "bg-deposit-500/[0.02] dark:bg-deposit-500/[0.05] hover:bg-deposit-500/[0.04] dark:hover:bg-deposit-500/[0.08] active:bg-deposit-500/[0.08] dark:active:bg-deposit-500/[0.14]"
          : "hover:bg-slate-50/50 dark:hover:bg-white/5 active:bg-slate-100/80 dark:active:bg-white/[0.08]",
        !isLast && "border-b border-slate-200 dark:border-slate-800",
      )}
      onClick={() => setIsExpanded(!isExpanded)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setIsExpanded(!isExpanded);
        }
      }}
    >
      {/* Dynamic Background Tint */}
      <div
        className="absolute inset-0 opacity-[0.03] dark:opacity-[0.08] pointer-events-none transition-opacity group-hover:opacity-[0.06] dark:group-hover:opacity-[0.12]"
        style={{
          background: `linear-gradient(135deg, ${bankDetails.color}80 0%, transparent 100%)`,
        }}
      />

      {isClosed && (
        <div className="absolute top-0 right-0 z-10 bg-slate-500/10 dark:bg-slate-500/15 text-slate-500 dark:text-slate-400 text-[8px] font-black uppercase tracking-widest px-2.5 py-1 rounded-bl-xl leading-none border-b border-l border-slate-500/25">
          Закрыт
        </div>
      )}

      {/* Top Row: Logo & Rate */}
      <div className={cn("flex items-center justify-between mb-4 relative z-10", isClosed && "opacity-70 grayscale-[0.3]")}>
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-9 h-9 rounded-[10px] bg-transparent border border-slate-200 dark:border-slate-800 flex items-center justify-center p-1 shadow-sm shrink-0">
            <BankLogo
              logoUrl={bankDetails.logoUrl || DEFAULT_BANK_ICON}
              alt={deposit.bank}
              className="w-full h-full object-contain"
            />
          </div>
          <div className="min-w-0 flex-1 flex flex-col items-start justify-center gap-0.5">
            <h3 className="font-bold text-sm text-slate-950 dark:text-white truncate max-w-full leading-tight">
              {deposit.bank}
            </h3>
            {isSavingsAccount && (
              <span className="self-start inline-flex items-center text-[8px] font-black uppercase tracking-widest leading-none shrink-0 text-deposit-600 dark:text-deposit-400 whitespace-nowrap max-w-fit">
                Накопительный
              </span>
            )}
          </div>
        </div>

        <div className="text-right shrink-0 ml-3">
          <span
            className="text-xl sm:text-2xl font-black tracking-tighter"
            style={{ color: bankDetails.color }}
          >
            <span className="tabular-nums">{deposit.rate}%</span>
          </span>
        </div>
      </div>

      {/* Center: Progress Bar */}
      <div className={cn("mb-3 relative z-10", isClosed && "opacity-70 grayscale-[0.3]")}>
        <div className="flex justify-between items-center mb-1.5">
          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider leading-tight">
            {!deposit.endDate ? "Срок счета" : isSavingsAccount ? "Срок надбавки" : "Срок вклада"}
          </span>
          <span
            className="text-[10px] font-bold leading-tight"
            style={{ color: bankDetails.color }}
          >
            {!deposit.endDate ? "Бессрочно" : getDaysRemaining()}
          </span>
        </div>
        {!deposit.endDate ? (
          <div className="h-1.5 w-full bg-[#E5E5EA] dark:bg-slate-700/50 rounded-full overflow-hidden flex">
            <div
              className="h-full rounded-full relative w-full opacity-30"
              style={{ backgroundColor: bankDetails.color }}
            />
          </div>
        ) : (
          <>
            <div className="h-1.5 w-full bg-[#E5E5EA] dark:bg-slate-700/50 rounded-full overflow-hidden flex">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${progressPercent}%` }}
                transition={{ duration: 1, ease: "easeOut" }}
                className="h-full rounded-full relative"
                style={{ backgroundColor: bankDetails.color }}
              >
                <div className="absolute inset-0 bg-white/20" />
              </motion.div>
            </div>
            <div className="flex justify-between items-center mt-1 text-[9px] font-bold text-slate-500 dark:text-slate-400">
              <span>{startDate ? format(startDate, "dd.MM.yyyy") : ""}</span>
              <span>{endDate ? format(endDate, "dd.MM.yyyy") : ""}</span>
            </div>
          </>
        )}
      </div>

      {/* Bottom Row: Amount & Income */}
      <div className={cn("flex items-end justify-between pt-3 border-t border-slate-200/50 dark:border-slate-800/50 relative z-10", isClosed && "opacity-70 grayscale-[0.3]")}>
        <div className="flex flex-col">
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-wider font-bold mb-0.5">
            Сумма
          </span>
          <span className="text-base font-black text-slate-950 dark:text-white tracking-tight">
            {formatVal(deposit.amount)}
          </span>
        </div>
        <div className="flex flex-col text-right">
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-wider font-bold mb-0.5">
            {!deposit.endDate && isSavingsAccount ? "Начислено" : "Ожидаемый доход"}
          </span>
          <span className="text-sm font-black text-deposit-600">
            +{formatVal(income)}
          </span>
        </div>
      </div>

      <div
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-300 ease-out relative z-10",
          isExpanded
            ? "grid-rows-[1fr] opacity-100 pointer-events-auto"
            : "grid-rows-[0fr] opacity-0 pointer-events-none",
        )}
      >
        <div className="overflow-hidden">
          <div className={cn("mt-4 pt-4 border-t border-slate-200/50 dark:border-slate-800/50 flex flex-col gap-2.5 text-xs", isClosed && "opacity-70 grayscale-[0.3]")}>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">
                Формула:
              </span>
              <span className="font-medium text-slate-950 dark:text-white text-right">
                {deposit.formula === "simple_days"
                  ? "В конце срока"
                  : deposit.formula === "simple_months"
                    ? "Ежемесячно"
                    : deposit.formula === "compound_monthly"
                      ? "Капитализация"
                      : deposit.formula === "daily_balance"
                        ? "На ежедн. остаток"
                        : deposit.formula === "min_balance"
                          ? "На мин. остаток"
                          : "Не указана"}
              </span>
            </div>

            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">
                Доход в день:
              </span>
              <span className="font-bold text-deposit-600 dark:text-deposit-400 text-right">
                +{formatVal(dailyIncome)}
              </span>
            </div>

            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">
                Итоговая сумма:
              </span>
              <span className="font-bold text-slate-950 dark:text-white text-right">
                {formatVal(total)}
              </span>
            </div>

            {deposit.sourceNote && (
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">
                  Счет вывода:
                </span>
                <span className="font-medium text-slate-950 dark:text-white text-right">
                  {deposit.sourceNote}
                </span>
              </div>
            )}

            {deposit.comment && (
              <div className="flex justify-between gap-4">
                <span className="text-slate-500 dark:text-slate-400 shrink-0">
                  Заметка:
                </span>
                <span className="font-medium text-slate-950 dark:text-white text-right break-words">
                  {deposit.comment}
                </span>
              </div>
            )}

            <div className="flex justify-end gap-2 mt-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit(deposit);
                }}
                onPointerDown={(e) => e.stopPropagation()} className="relative apple-button bg-slate-50 dark:bg-slate-800/50 hover:bg-primary-50 dark:hover:bg-deposit-500/10 text-slate-500 hover:text-primary-600 flex items-center gap-1.5 px-3 py-1.5 text-xs after:content-[''] after:absolute after:-inset-y-2 after:-inset-x-0.5"
              >
                <Edit2 className="w-3.5 h-3.5" />
                Изменить
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(deposit);
                }}
                onPointerDown={(e) => e.stopPropagation()} className="relative apple-button bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-600 flex items-center gap-1.5 px-3 py-1.5 text-xs after:content-[''] after:absolute after:-inset-y-2 after:-inset-x-0.5"
              >
                <Trash2 className="w-3.5 h-3.5" />В архив
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
