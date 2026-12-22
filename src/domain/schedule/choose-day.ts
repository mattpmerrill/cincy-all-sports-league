import { addDays } from "@/domain/calendar";
import { isLive, type GameStatus } from "./types";

/** The request for the whole week, as opposed to one of its days. */
export const ALL_DAYS = "all";

/** A day of the shown week; only how many games it has and which are live matter here. */
export type ChoosableDay = { date: string; games: readonly { status: GameStatus }[] };

/**
 * Which day of a week the Week page shows: an ISO date, or null for the whole week.
 *
 * A date asked for inside the week wins, even with no games on it (the visitor tapped it). Any
 * other date is ignored, so a shared link that has aged into another week still opens somewhere
 * useful. A team filter defaults to the whole week: that list is short, and the links that set it
 * (team page, matchups) mean "their week". Otherwise the current week opens where the action is
 * next (today, else the next day with games, else the last one that had any) and another week
 * opens on its first day with games.
 *
 * One exception in the current week. Days are Eastern but members live further west, so after
 * midnight Eastern "today" has moved on while last night's late games are still being played:
 * while yesterday has a live game and today has none, the page stays on yesterday. Only the day
 * directly before, so a game a bad feed leaves stuck as live cannot pin the page for longer. It
 * does not reach across weeks: on a Monday, Sunday belongs to the week before.
 */
export function chooseDay(input: {
  /** The shown week's days, in order, already narrowed by any team filter. */
  days: readonly ChoosableDay[];
  /** Today's Eastern date. The week that contains it is the current one. */
  today: string;
  /** `ALL_DAYS`, an ISO date, or nothing. */
  requested?: string | undefined;
  /** True when the games are narrowed to one team or a pair. */
  filtered: boolean;
}): string | null {
  const { days, today, requested, filtered } = input;
  if (requested === ALL_DAYS) return null;
  if (days.some((day) => day.date === requested)) return requested ?? null;
  if (filtered) return null;

  const playing = days.filter((day) => day.games.length > 0);
  const todays = days.find((day) => day.date === today);
  if (!todays) return playing[0]?.date ?? null;

  const yesterday = days.find((day) => day.date === addDays(today, -1));
  if (yesterday?.games.some(isLive) && !todays.games.some(isLive)) return yesterday.date;

  return (playing.find((day) => day.date >= today) ?? playing.at(-1))?.date ?? null;
}
