import { Deposit } from "../types";
import { calculateIncome } from "./depositCalculations";

export interface UpcomingEventItem {
  date: Date;
  type: "deposit_end" | "salary";
  label: string;
  amount?: number;
  currency?: string;
  income?: number;
}

/**
 * Parses a Date or date string (`YYYY-MM-DD` / ISO) into local midnight
 * without UTC-to-local day shifts.
 */
export function parseLocalEventDate(value: Date | string): Date | null {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }

  const trimmed = String(value).trim();
  const isoDateMatch = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(trimmed);
  if (isoDateMatch) {
    const year = Number(isoDateMatch[1]);
    const month = Number(isoDateMatch[2]) - 1;
    const day = Number(isoDateMatch[3]);
    const parsed = new Date(year, month, day);
    if (
      parsed.getFullYear() === year &&
      parsed.getMonth() === month &&
      parsed.getDate() === day
    ) {
      return parsed;
    }
    return null;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

/**
 * Selects up to `limit` nearest upcoming deposit maturity events:
 * - Excludes archived and manually closed deposits.
 * - Compares against local start of today (`00:00:00`) so deposits closing today stay visible all day.
 * - On the current year: spans across the year boundary (e.g. Dec -> Jan next year).
 * - On a future year: shows upcoming maturities within that selected year.
 * - On a past year: returns an empty list so the UI displays the historical empty state.
 */
export function getUpcomingDepositEvents(
  deposits: Deposit[],
  selectedYear: number,
  now: Date = new Date(),
  limit: number = 6,
): UpcomingEventItem[] {
  const currentYear = now.getFullYear();
  if (selectedYear < currentYear) {
    return [];
  }

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const isCurrentYear = selectedYear === currentYear;

  const events: UpcomingEventItem[] = [];

  for (const deposit of deposits) {
    if (deposit.isArchived || deposit.isClosed || !deposit.endDate) continue;

    const endDate = parseLocalEventDate(deposit.endDate);
    if (!endDate) continue;

    if (endDate < startOfToday) continue;

    // When viewing a specific future year (e.g. 2027 while in 2026), focus on that year;
    // when viewing the current year, span naturally across the New Year boundary.
    if (!isCurrentYear && endDate.getFullYear() !== selectedYear) continue;

    events.push({
      date: endDate,
      type: "deposit_end",
      label: `Окончание: ${deposit.bank}`,
      amount: deposit.amount,
      currency: deposit.currency || "RUB",
      income: calculateIncome(deposit),
    });
  }

  return events
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .slice(0, limit);
}
