export { GAME_SPORTS, GAME_STATUSES, isGameSport, isLive, opposite } from "./types";
export type { Game, GameSide, GameSideKey, GameStatus } from "./types";
export { ALL_DAYS, chooseDay } from "./choose-day";
export type { ChoosableDay } from "./choose-day";
export { describeGame, describeStatus, outcomeFor } from "./describe-game";
export type { DescribeOptions, GameLine, GameLineTone } from "./describe-game";
export { buildWeekSlate, filterSlateToTeams, teamGames, teamSide } from "./build-week-slate";
export type {
  SlateDay,
  SlateGame,
  SlateOwner,
  SlateTeam,
  Stake,
  TeamGameCount,
  WeekSlate,
} from "./build-week-slate";
