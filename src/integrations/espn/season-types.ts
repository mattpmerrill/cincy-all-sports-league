import { err, ok, type Result } from "@/lib/result";
import type { EspnError } from "./http";

/**
 * ESPN's season type numbers, the one owner of them.
 *
 * Every ESPN call that depends on a season type must state it. Left out, ESPN answers for the
 * CURRENT phase, not the regular season: on 2026-12-13 college football moved to "Postseason"
 * overnight, a team schedule asked without `seasontype` returned only postseason events, and every
 * college football win was written as 0.
 */
export const ESPN_SEASON_TYPE = { preseason: 1, regular: 2, postseason: 3 } as const;

export type EspnSeasonType = (typeof ESPN_SEASON_TYPE)[keyof typeof ESPN_SEASON_TYPE];

/**
 * Passes a response through only if it is for the season type that was asked for. ESPN echoes the
 * type it answered for in `requestedSeason.type`, and it is the only place to read it: the
 * top-level `season` is the current phase, whatever was asked. A sparse response (a future season,
 * a postseason with nothing scheduled) has no `requestedSeason` at all; absent means accept, since
 * there is nothing to contradict the request. The message names the sport and both types, never
 * the payload.
 */
export function checkRequestedSeasonType<T extends { requestedSeason?: { type?: number } }>(
  response: T,
  asked: EspnSeasonType,
  sportCode: string,
): Result<T, EspnError> {
  const received = response.requestedSeason?.type;
  if (received === undefined || received === asked) return ok(response);
  return err(
    "espn_shape",
    `ESPN answered the ${sportCode} team schedule for season type ${received} when ${asked} was asked`,
  );
}
