import { describe, expect, it } from "vitest";
import { weekDays } from "@/domain/calendar";
import { ALL_DAYS, chooseDay } from "./choose-day";

const MONDAY = "2026-12-21";
const dates = weekDays(MONDAY); // Mon Dec 21 .. Sun Dec 27

/** A week with games on the given weekdays (0 is Monday). */
const week = (...playing: number[]) =>
  dates.map((date, i) => ({ date, games: playing.includes(i) ? ["game"] : [] }));

const choose = (
  days: ReturnType<typeof week>,
  options: { today?: string; requested?: string; filtered?: boolean } = {},
) => chooseDay({ days, today: MONDAY, filtered: false, ...options });

describe("chooseDay: what was asked for", () => {
  it("shows the whole week when asked, filtered or not", () => {
    expect(choose(week(0, 1), { requested: ALL_DAYS })).toBeNull();
    expect(choose(week(0, 1), { requested: ALL_DAYS, filtered: true })).toBeNull();
  });

  it("shows a date inside the week, even one with no games, at both edges", () => {
    expect(choose(week(0), { requested: "2026-12-24" })).toBe("2026-12-24");
    expect(choose(week(3), { requested: "2026-12-21" })).toBe("2026-12-21");
    expect(choose(week(3), { requested: "2026-12-27" })).toBe("2026-12-27");
    expect(choose(week(), { requested: "2026-12-27" })).toBe("2026-12-27");
    expect(choose(week(0), { requested: "2026-12-22", filtered: true })).toBe("2026-12-22");
  });

  it("ignores a date outside the week and uses the default", () => {
    for (const requested of ["2026-12-20", "2026-12-28", "2027-12-21"]) {
      expect(choose(week(2), { requested }), requested).toBe("2026-12-23");
      expect(choose(week(2), { requested, filtered: true }), requested).toBeNull();
    }
  });
});

describe("chooseDay: the default", () => {
  it("is the whole week when a team filter is on", () => {
    expect(choose(week(0, 1), { filtered: true })).toBeNull();
  });

  it("is today in the current week when today has games", () => {
    expect(choose(week(0, 3, 5), { today: "2026-12-24" })).toBe("2026-12-24");
  });

  it("is the next later day with games when today has none", () => {
    expect(choose(week(0, 4, 5), { today: "2026-12-24" })).toBe("2026-12-25");
  });

  it("is the latest earlier day with games when nothing is left this week", () => {
    expect(choose(week(0, 2), { today: "2026-12-24" })).toBe("2026-12-23");
    expect(choose(week(0), { today: "2026-12-27" })).toBe("2026-12-21");
  });

  it("is the first day with games in another week, past or future", () => {
    for (const today of ["2026-12-20", "2026-12-28"]) {
      expect(choose(week(2, 5), { today }), today).toBe("2026-12-23");
    }
  });

  it("is the whole week when there are no games at all", () => {
    expect(choose(week())).toBeNull();
    expect(choose(week(), { today: "2027-01-01" })).toBeNull();
  });
});
