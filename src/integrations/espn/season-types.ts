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
