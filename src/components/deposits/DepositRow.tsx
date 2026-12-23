import React, { useState } from "react";
import { Edit2, Trash2 } from "lucide-react";
import { format, differenceInDays } from "date-fns";
import { Deposit } from "../../types";
import { formatCurrency, formatPercent, cn } from "../../lib/utils";
import {
  calculateIncome,
  calculateDailyIncome,
  isDepositClosed,
} from "../../lib/depositCalculations";
import { DEFAULT_BANK_ICON, getBankDetails } from "../../lib/banks";
import { BankLogo } from "./BankLogo";
import { PrivacyBlur } from "../ui/PrivacyBlur";

interface DepositRowProps {
  deposit: Deposit;
  onEdit: (deposit: Deposit) => void;
  onDelete: (deposit: Deposit) => void;
  isPrivate?: boolean;
  isLast?: boolean;
}

export const DepositRow: React.FC<DepositRowProps> = React.memo(({
  deposit,
  onEdit,
  onDelete,
  isPrivate = false,
  isLast = false,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const income = calculateIncome(deposit);
  const dailyIncome = calculateDailyIncome(deposit);

  const formatVal = (val: number) => (
    <PrivacyBlur isPrivate={isPrivate}>
      <span className="tabular-nums">{formatCurrency(val, deposit.currency || "RUB")}</span>
    </PrivacyBlur>
  );

  const parseDate = (dateVal: string | Date | undefined | null) => {
    if (!dateVal) return null;
    const date = dateVal instanceof Date ? dateVal : new Date(dateVal);
    return isNaN(date.getTime()) ? null : date;
  };

  const startDate = parseDate(deposit.startDate);
  const endDate = parseDate(deposit.endDate);
  const isClosed = isDepositClosed(deposit);
  const bankDetails = getBankDetails(deposit.bank);
  const isSavingsAccount =
    deposit.formula === "daily_balance" || deposit.formula === "min_balance";

  const trBackground = isExpanded
    ? "bg-slate-50 dark:bg-[#151b2a]"
    : isClosed
      ? "bg-[#f8fafc] dark:bg-[#0d121f] hover:bg-slate-100 dark:hover:bg-[#151b2a]"
      : isSavingsAccount
        ? "bg-[#f4fcfb] dark:bg-[#06141a] hover:bg-[#e4f7f4] dark:hover:bg-[#091e25]"
        : "bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-[#151b2a]";

  const stickyBg = isExpanded
    ? "bg-slate-50 dark:bg-[#151b2a]"
    : isClosed
      ? "bg-[#f8fafc] dark:bg-[#0d121f] group-hover:bg-slate-100 dark:group-hover:bg-[#151b2a]"
      : isSavingsAccount
        ? "bg-[#f4fcfb] dark:bg-[#06141a] group-hover:bg-[#e4f7f4] dark:group-hover:bg-[#091e25]"
        : "bg-white dark:bg-slate-950 group-hover:bg-slate-50 dark:group-hover:bg-[#151b2a]";

  return (
    <>
      <tr
        className={cn(
          "group transition-colors duration-150 cursor-pointer relative",
          trBackground,
        )}
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <td
          className={cn(
            "px-2.5 py-2.5 border-slate-200 dark:border-slate-800 relative",
            !(isLast && !isExpanded) && "border-b",
          )}
        >
          {/* Top Badge Aligned with Bank Name for Fixed Positioning Across Viewports */}
          {isClosed && (
            <div className="absolute top-0 left-[54px] flex items-start z-20 pointer-events-none">
              <span className="bg-slate-500/10 dark:bg-slate-500/15 text-slate-500 dark:text-slate-400 text-[8px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-b-md leading-none border-x border-b border-slate-500/25 whitespace-nowrap">
                Закрыт
              </span>
            </div>
          )}

          <div
            className={cn(
              "flex items-center gap-3 relative z-10",
              isClosed && "opacity-60",
            )}
          >
            <div className="w-8 h-8 rounded-lg overflow-hidden bg-white/50 dark:bg-transparent border border-slate-200 dark:border-slate-800 flex items-center justify-center p-1 shrink-0 shadow-sm transition-colors duration-150">
              <BankLogo
                logoUrl={bankDetails.logoUrl || DEFAULT_BANK_ICON}
                alt=""
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0 flex flex-col justify-center gap-0.5">
              <span className="font-bold text-[13px] whitespace-nowrap truncate text-slate-950 dark:text-white leading-tight">
                {deposit.bank}
              </span>
              {isSavingsAccount && (
                <span className="self-start inline-flex items-center text-[8px] font-black uppercase tracking-widest leading-none shrink-0 text-deposit-600 dark:text-deposit-400 whitespace-nowrap max-w-fit">
                  Накопительный
                </span>
              )}
            </div>
          </div>
        </td>
        <td
          className={cn(
            "px-2 py-2.5 text-center border-slate-200 dark:border-slate-800",
            !(isLast && !isExpanded) && "border-b",
          )}
        >
          <span
            className={cn(
              "font-bold text-deposit-500 dark:text-deposit-400 text-[13px]",
              isClosed && "opacity-60",
            )}
          >
            {formatPercent(deposit.rate)}
          </span>
        </td>

        <td
          className={cn(
            "hidden xl:table-cell px-2 py-2.5 text-center border-slate-200 dark:border-slate-800",
            !(isLast && !isExpanded) && "border-b",
          )}
        >
          <span
            className={cn(
              "text-[13px] font-medium text-slate-950 dark:text-white",
              isClosed && "opacity-60",
            )}
          >
            {startDate ? format(startDate, "dd.MM.yy") : "-"}
          </span>
        </td>
        <td
          className={cn(
            "hidden xl:table-cell px-2 py-2.5 text-center border-slate-200 dark:border-slate-800",
            !(isLast && !isExpanded) && "border-b",
          )}
        >
          <span
            className={cn(
              "text-[13px] font-medium",
              isClosed && "opacity-60",
              !isClosed &&
                endDate &&
                differenceInDays(endDate, new Date()) <= 7 &&
                "text-amber-500 dark:text-amber-400 font-bold",
            )}
          >
            {endDate ? format(endDate, "dd.MM.yy") : "∞"}
          </span>
        </td>

        <td
          className={cn(
            "table-cell xl:hidden px-2 py-2.5 text-center border-slate-200 dark:border-slate-800",
            !(isLast && !isExpanded) && "border-b",
          )}
        >
          <div
            className={cn(
              "flex flex-col items-center justify-center",
              isClosed && "opacity-60",
            )}
          >
            <span className="text-[13px] font-medium text-slate-950 dark:text-white">
              {startDate ? format(startDate, "dd.MM.yy") : "-"}
            </span>
            <span
              className={cn(
                "text-[11px]",
                !isClosed &&
                  endDate &&
                  differenceInDays(endDate, new Date()) <= 7
                  ? "text-amber-500 dark:text-amber-400 font-bold"
                  : "text-slate-500 dark:text-slate-400",
              )}
            >
              {endDate ? format(endDate, "dd.MM.yy") : "∞"}
            </span>
          </div>
        </td>

        <td
          className={cn(
            "px-2 py-2.5 text-center border-slate-200 dark:border-slate-800",
            !(isLast && !isExpanded) && "border-b",
          )}
        >
          <span
            className={cn(
              "text-[13px] font-bold text-slate-950 dark:text-white",
              isClosed && "opacity-60",
            )}
          >
            {formatVal(deposit.amount)}
          </span>
        </td>

        <td
          className={cn(
            "hidden xl:table-cell px-2 py-2.5 text-center border-slate-200 dark:border-slate-800",
            !(isLast && !isExpanded) && "border-b",
          )}
        >
          <span
            className={cn(
              "text-[13px] font-bold text-deposit-500 dark:text-deposit-400",
              isClosed && "opacity-60",
            )}
          >
            +{formatVal(income)}
          </span>
        </td>
        <td
          className={cn(
            "hidden xl:table-cell px-2 py-2.5 text-center border-slate-200 dark:border-slate-800",
            !(isLast && !isExpanded) && "border-b",
          )}
        >
          <span
            className={cn(
              "text-[13px] font-bold text-slate-950 dark:text-white",
              isClosed && "opacity-60",
            )}
          >
            {formatVal(deposit.amount + income)}
          </span>
        </td>

        <td
          className={cn(
            "table-cell xl:hidden px-2 py-2.5 text-center border-slate-200 dark:border-slate-800",
            !(isLast && !isExpanded) && "border-b",
          )}
        >
          <div className="flex flex-col items-center justify-center">
            <span
              className={cn(
                "text-[13px] font-bold text-slate-950 dark:text-white",
                isClosed && "opacity-60",
              )}
            >
              {formatVal(deposit.amount + income)}
            </span>
            <span
              className={cn(
                "text-[11px] font-bold text-deposit-500 dark:text-deposit-400",
                isClosed && "opacity-60",
              )}
            >
              +{formatVal(income)}
            </span>
          </div>
        </td>

        <td
          className={cn(
            "px-2.5 py-2.5 text-right border-slate-200 dark:border-slate-800 transition-colors sticky right-0 z-10",
            stickyBg,
            !(isLast && !isExpanded) && "border-b",
          )}
        >
          <div className="flex flex-nowrap items-center justify-center gap-2.5 transition-opacity">
            <button
              type="button"
              aria-label="Редактировать"
              onClick={(e) => {
                e.stopPropagation();
                onEdit(deposit);
              }}
              onPointerDown={(e) => e.stopPropagation()} className="relative p-1.5 hover:bg-slate-50 dark:hover:bg-white/5 rounded-lg text-slate-500 hover:text-primary-600 transition-all cursor-pointer opacity-60 hover:opacity-100 after:content-[''] after:absolute after:-inset-y-2.5 after:-left-2 after:-right-1"
              title="Редактировать"
            >
              <Edit2 className="w-3.5 h-3.5 stroke-[1.5px]" />
            </button>
            <button
              type="button"
              aria-label="В архив"
              onClick={(e) => {
                e.stopPropagation();
                onDelete(deposit);
              }}
              onPointerDown={(e) => e.stopPropagation()} className="relative p-1.5 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-lg text-slate-500 hover:text-rose-600 transition-all cursor-pointer opacity-60 hover:opacity-100 after:content-[''] after:absolute after:-inset-y-2.5 after:-left-1 after:-right-2"
              title="В архив"
            >
              <Trash2 className="w-3.5 h-3.5 stroke-[1.5px]" />
            </button>
          </div>
        </td>
      </tr>
      <tr className="bg-slate-50/30 dark:bg-white/5">
        <td colSpan={9} className="p-0 border-0">
          <div
            className={cn(
              "grid transition-[grid-template-rows,opacity] duration-200 ease-out transform-gpu will-change-[grid-template-rows,opacity]",
              isExpanded
                ? "grid-rows-[1fr] opacity-100 pointer-events-auto"
                : "grid-rows-[0fr] opacity-0 pointer-events-none",
            )}
          >
            <div className="overflow-hidden">
              <div
                className={cn(
                  "border-slate-200 dark:border-slate-800",
                  !isLast && "border-b",
                )}
              >
                {/* Desktop/Tablet Column Layout */}
                <div className="hidden lg:flex flex-row items-start gap-8 xl:gap-10 2xl:gap-12 px-6 py-3.5">
                  <div className="flex flex-col shrink-0">
                    <span className="text-[8px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 leading-none mb-1">
                      Формула расчета
                    </span>
                    <span className="text-[12px] font-bold text-slate-900 dark:text-white leading-tight">
                      {deposit.formula === "simple_days"
                        ? "В конце срока"
                        : deposit.formula === "simple_months"
                          ? "Ежемесячно"
                          : deposit.formula === "compound_monthly"
                            ? "Капитализация"
                            : deposit.formula === "daily_balance"
                              ? "На ежедневный остаток"
                              : deposit.formula === "min_balance"
                                ? "На минимальный остаток"
                                : "Не указана"}
                    </span>
                  </div>

                  <div className="flex flex-col shrink-0">
                    <span className="text-[8px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 leading-none mb-1">
                      В день
                    </span>
                    <span className="text-[12px] font-bold text-deposit-600 dark:text-deposit-400 leading-tight">
                      +{formatVal(dailyIncome)}
                    </span>
                  </div>

                  {deposit.sourceNote && (
                    <div className="flex flex-col shrink-0 max-w-[200px]">
                      <span className="text-[8px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 leading-none mb-1">
                        Вывод
                      </span>
                      <span
                        className="text-[12px] font-bold text-slate-900 dark:text-white leading-tight truncate"
                        title={deposit.sourceNote}
                      >
                        {deposit.sourceNote}
                      </span>
                    </div>
                  )}

                  {deposit.comment && (
                    <div className="flex flex-col flex-1 min-w-0">
                      <span className="text-[8px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 leading-none mb-1">
                        Заметка
                      </span>
                      <span
                        className="text-[12px] font-bold text-slate-900 dark:text-white leading-tight truncate"
                        title={deposit.comment}
                      >
                        {deposit.comment}
                      </span>
                    </div>
                  )}
                </div>

                {/* Mobile Content */}
                <div className="lg:hidden flex flex-col gap-3.5 p-4 text-[11px]">
                  <div className="grid grid-cols-2 gap-3.5">
                    <div className="flex flex-col">
                      <span className="text-[8px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 leading-none mb-1">
                        Формула расчета
                      </span>
                      <span className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                        {deposit.formula === "simple_days"
                          ? "В конце срока"
                          : deposit.formula === "simple_months"
                            ? "Ежемесячно"
                            : deposit.formula === "compound_monthly"
                              ? "Капитализация"
                              : deposit.formula === "daily_balance"
                                ? "Ежедн. остаток"
                                : deposit.formula === "min_balance"
                                  ? "Мин. остаток"
                                  : "Не указана"}
                      </span>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[8px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 leading-none mb-1">
                        В день
                      </span>
                      <span className="text-xs font-bold text-deposit-600 dark:text-deposit-400 leading-tight">
                        +{formatVal(dailyIncome)}
                      </span>
                    </div>
                    {deposit.sourceNote && (
                      <div className="flex flex-col">
                        <span className="text-[8px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 leading-none mb-1">
                          Счет вывода
                        </span>
                        <span className="text-xs font-bold text-slate-900 dark:text-white leading-tight truncate" title={deposit.sourceNote}>
                          {deposit.sourceNote}
                        </span>
                      </div>
                    )}
                  </div>
                  {deposit.comment && (
                    <div className="flex flex-col">
                      <span className="text-[8px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 leading-none mb-1">
                        Заметка
                      </span>
                      <span className="text-xs font-bold text-slate-900 dark:text-white break-words leading-snug">
                        {deposit.comment}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </td>
      </tr>
    </>
  );
});
