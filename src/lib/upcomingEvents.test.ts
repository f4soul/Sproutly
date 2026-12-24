import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Deposit } from "../types";
import { getUpcomingDepositEvents, parseLocalEventDate } from "./upcomingEvents";

function makeDeposit(overrides: Partial<Deposit>): Deposit {
  return {
    bank: "Т-Банк",
    amount: 500_000,
    rate: 18,
    startDate: new Date(2026, 5, 1),
    endDate: new Date(2027, 0, 15),
    currency: "RUB",
    formula: "simple_days",
    isArchived: 0,
    isClosed: false,
    ...overrides,
  };
}

describe("parseLocalEventDate", () => {
  it("parses YYYY-MM-DD strings into local midnight without timezone day drift", () => {
    const d = parseLocalEventDate("2027-01-15");
    assert.ok(d !== null);
    assert.equal(d!.getFullYear(), 2027);
    assert.equal(d!.getMonth(), 0);
    assert.equal(d!.getDate(), 15);
    assert.equal(d!.getHours(), 0);
  });

  it("normalizes Date instances to local midnight", () => {
    const d = parseLocalEventDate(new Date(2026, 11, 23, 22, 45, 10));
    assert.ok(d !== null);
    assert.equal(d!.getFullYear(), 2026);
    assert.equal(d!.getMonth(), 11);
    assert.equal(d!.getDate(), 23);
    assert.equal(d!.getHours(), 0);
  });
});

describe("getUpcomingDepositEvents", () => {
  const nowLateDec = new Date(2026, 11, 23, 23, 15, 0); // Dec 23, 2026 23:15

  it("shows January next-year maturities when viewing the current year in December", () => {
    const deposits: Deposit[] = [
      makeDeposit({ bank: "ВТБ", endDate: new Date(2027, 0, 10) }),
      makeDeposit({ bank: "Сбербанк", endDate: new Date(2027, 0, 25) }),
    ];

    const events = getUpcomingDepositEvents(deposits, 2026, nowLateDec);
    assert.equal(events.length, 2);
    assert.equal(events[0].label, "Окончание: ВТБ");
    assert.equal(events[0].date.getFullYear(), 2027);
    assert.equal(events[1].label, "Окончание: Сбербанк");
  });

  it("keeps deposits maturing today visible until the end of the day", () => {
    const deposits: Deposit[] = [
      makeDeposit({ bank: "Сегодняшний", endDate: new Date(2026, 11, 23) }),
      makeDeposit({ bank: "Вчерашний", endDate: new Date(2026, 11, 22) }),
    ];

    const events = getUpcomingDepositEvents(deposits, 2026, nowLateDec);
    assert.equal(events.length, 1);
    assert.equal(events[0].label, "Окончание: Сегодняшний");
  });

  it("excludes archived, manually closed, and deposits without endDate", () => {
    const deposits: Deposit[] = [
      makeDeposit({ bank: "Архивный", isArchived: 1, endDate: new Date(2027, 0, 5) }),
      makeDeposit({ bank: "Досрочно закрыт", isClosed: true, endDate: new Date(2027, 0, 6) }),
      makeDeposit({ bank: "Бессрочный", endDate: undefined }),
      makeDeposit({ bank: "Активный", endDate: new Date(2027, 0, 7) }),
    ];

    const events = getUpcomingDepositEvents(deposits, 2026, nowLateDec);
    assert.equal(events.length, 1);
    assert.equal(events[0].label, "Окончание: Активный");
  });

  it("returns empty list for past years and filters strictly when viewing a future year", () => {
    const deposits: Deposit[] = [
      makeDeposit({ bank: "2026", endDate: new Date(2026, 11, 28) }),
      makeDeposit({ bank: "2027", endDate: new Date(2027, 2, 15) }),
      makeDeposit({ bank: "2028", endDate: new Date(2028, 1, 10) }),
    ];

    assert.equal(getUpcomingDepositEvents(deposits, 2025, nowLateDec).length, 0);

    const events2027 = getUpcomingDepositEvents(deposits, 2027, nowLateDec);
    assert.equal(events2027.length, 1);
    assert.equal(events2027[0].label, "Окончание: 2027");
  });

  it("sorts chronologically and caps results at 6", () => {
    const deposits: Deposit[] = Array.from({ length: 8 }, (_, idx) =>
      makeDeposit({
        bank: `Банк ${8 - idx}`,
        endDate: new Date(2027, 0, 20 - idx),
      }),
    );

    const events = getUpcomingDepositEvents(deposits, 2026, nowLateDec);
    assert.equal(events.length, 6);
    assert.equal(events[0].date.getDate(), 13);
    assert.equal(events[5].date.getDate(), 18);
  });
});
