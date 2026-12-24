import React from "react";
import { ArrowRight, Calendar, CalendarCheck2, History } from "lucide-react";
import { motion } from "motion/react";
import { cn, formatCurrency } from "../../lib/utils";
import { PrivacyBlur } from "../ui/PrivacyBlur";
import { EmptyState } from "../ui/EmptyState";

import { UpcomingEventItem } from "../../lib/upcomingEvents";

interface UpcomingEventsProps {
  events: UpcomingEventItem[];
  isPrivate: boolean;
  selectedYear?: number;
  onSwitchToCurrentYear?: () => void;
}

export function UpcomingEvents({
  events,
  isPrivate,
  selectedYear,
  onSwitchToCurrentYear,
}: UpcomingEventsProps) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const todayMonth = now.getMonth();
  const todayDate = now.getDate();
  const displayYear = selectedYear ?? currentYear;
  const isPastYear = displayYear < currentYear;

  const formatValPlain = (
    val: number,
    cur: string = "RUB",
    hideSymbol: boolean = false,
  ) => {
    let formatted = formatCurrency(val, cur);
    if (hideSymbol) formatted = formatted.replace(/[^\d\s.,-]/g, "").trim();
    return (
      <span className="tabular-nums">
        <PrivacyBlur isPrivate={isPrivate}>{formatted}</PrivacyBlur>
      </span>
    );
  };

  return (
    <motion.div
      whileHover={{ y: -4 }}
      className={cn(
        "w-full apple-card p-4 sm:p-5 flex flex-col",
        events.length > 0 && "min-h-[200px]",
      )}
    >
      <div className={cn("flex items-center justify-between", events.length > 0 ? "mb-6" : "mb-4")}>
        <h3 className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
          Ближайшие события
        </h3>
        <Calendar size={18} className="text-slate-400" />
      </div>
      <div className="flex-1 flex items-center justify-center">
        {events.length > 0 ? (
          <div className="w-full grid grid-cols-1 lg:grid-cols-2 gap-3 content-start">
            {events.map((event, idx) => {
              const eventYear = event.date.getFullYear();
              const isToday =
                eventYear === currentYear &&
                event.date.getMonth() === todayMonth &&
                event.date.getDate() === todayDate;
              const isOtherYear = eventYear !== displayYear;
              const baseLabel = event.type === "salary" ? "Зарплата" : "Вклад";

              return (
                <div
                  key={`event-${event.type}-${event.date.getTime()}-${idx}`}
                  className={cn(
                    "items-center gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-transparent hover:border-slate-200 dark:hover:border-slate-700 hover:shadow-sm transition-all",
                    idx === 5 ? "hidden lg:flex" : "flex"
                  )}
                >
                  <div
                    className={cn(
                      "w-10 h-10 rounded-xl flex flex-col items-center justify-center shrink-0",
                      event.type === "salary"
                        ? "bg-primary-100 text-primary-600 dark:bg-primary-500/20 dark:text-primary-400"
                        : "bg-deposit-100 text-deposit-600 dark:bg-deposit-500/20 dark:text-deposit-400",
                    )}
                  >
                    <span className="text-[8px] font-black uppercase leading-none">
                      {event.date.toLocaleString("ru", { month: "short" })}
                    </span>
                    <span className="text-base font-black leading-none tabular-nums">
                      {event.date.getDate()}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-slate-950 dark:text-white truncate">
                      {event.label}
                    </p>
                    <p className="text-[10px] text-slate-500 font-medium flex items-center gap-1">
                      <span>{baseLabel}</span>
                      {isToday ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-bold text-deposit-600 dark:text-deposit-400">
                            сегодня
                          </span>
                        </>
                      ) : isOtherYear ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums text-slate-400 dark:text-slate-500">
                            {eventYear}
                          </span>
                        </>
                      ) : null}
                    </p>
                  </div>
                  <div className="text-right flex flex-col items-end justify-center shrink-0">
                    <p className="text-xs font-black text-slate-950 dark:text-white leading-tight">
                      {formatValPlain(
                        event.amount || 0,
                        event.currency || "RUB",
                      )}
                    </p>
                    {event.type === "deposit_end" && event.income !== undefined && (
                      <p className="text-[10px] font-bold text-deposit-500 dark:text-deposit-400 mt-0.5 leading-none px-1.5 py-0.5 bg-deposit-50 dark:bg-deposit-500/10 rounded-md inline-block">
                        +{formatValPlain(event.income, event.currency || "RUB")}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : isPastYear ? (
          <EmptyState
            accent="neutral"
            icon={<History className="w-5 h-5 stroke-[1.75]" />}
            title={`События ${displayYear} года завершились`}
            action={
              onSwitchToCurrentYear ? (
                <button
                  type="button"
                  onClick={onSwitchToCurrentYear}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[10px] font-bold uppercase tracking-wider text-primary-600 dark:text-primary-300 bg-primary-500/10 hover:bg-primary-500/15 dark:bg-[#0a1633]/90 dark:hover:bg-[#0e1f47] border border-primary-500/30 hover:border-primary-500/50 dark:border-primary-400/30 dark:hover:border-primary-400/50 shadow-sm backdrop-blur-xl transition-all active:scale-95 cursor-pointer"
                >
                  К {currentYear} году
                  <ArrowRight className="w-3 h-3 stroke-[2.5]" />
                </button>
              ) : undefined
            }
          />
        ) : (
          <EmptyState
            accent="deposit"
            icon={<CalendarCheck2 className="w-5 h-5 stroke-[1.75]" />}
            title="На горизонте всё спокойно"
          />
        )}
      </div>
    </motion.div>
  );
}
