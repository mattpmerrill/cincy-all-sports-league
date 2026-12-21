import { z } from "zod";
import { isIsoDate, isWeekStart } from "@/domain/calendar";
import { ALL_DAYS } from "@/domain/schedule";

const TEAM_SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const teamSlug = () => z.string().max(80).regex(TEAM_SLUG).optional().catch(undefined);

/**
 * The Week page's query string. No parameter is worth an error page: a stale bookmark or a
 * hand-edited URL just falls back (to the current week, to all teams), so each field catches its
 * own failure. `week` must be a real Monday; anything else, including a repeated parameter, is
 * ignored rather than guessed at. `vs` adds a second team to the `team` filter (a matchup's two
 * sides); it means nothing alone and nothing when it repeats `team`, so it is dropped then. `day`
 * is "all" or a real date; whether that date is in the shown week is `chooseDay`'s call.
 */
export const weekSearchSchema = z
  .object({
    week: z.string().refine(isWeekStart).optional().catch(undefined),
    team: teamSlug(),
    vs: teamSlug(),
    day: z
      .string()
      .refine((value) => value === ALL_DAYS || isIsoDate(value))
      .optional()
      .catch(undefined),
  })
  .transform(({ week, team, vs, day }) => ({
    day,
    week,
    team,
    vs: team !== undefined && vs !== team ? vs : undefined,
  }));

export type WeekSearch = z.output<typeof weekSearchSchema>;

/**
 * How far back and forward a games refresh looks. `live` re-reads yesterday and today (scores and
 * status); `weeks` loads this week and next (schedules, rescheduled kickoffs).
 */
export const GAMES_RANGES = ["live", "weeks"] as const;
export const gamesRangeSchema = z.enum(GAMES_RANGES);
export type GamesRange = z.output<typeof gamesRangeSchema>;
