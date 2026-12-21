/** The request for the whole week, as opposed to one of its days. */
export const ALL_DAYS = "all";

/** A day of the shown week; only whether it has games matters here. */
export type ChoosableDay = { date: string; games: readonly unknown[] };

/**
 * Which day of a week the Week page shows: an ISO date, or null for the whole week.
 *
 * A date asked for inside the week wins, even with no games on it (the visitor tapped it). Any
 * other date is ignored, so a shared link that has aged into another week still opens somewhere
 * useful. A team filter defaults to the whole week: that list is short, and the links that set it
 * (team page, matchups) mean "their week". Otherwise the current week opens where the action is
 * next (today, else the next day with games, else the last one that had any) and another week
 * opens on its first day with games.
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
  const chosen = days.some((day) => day.date === today)
    ? (playing.find((day) => day.date >= today) ?? playing.at(-1))
    : playing[0];
  return chosen?.date ?? null;
}
