import type { Leaderboard } from "../standings.service";
import { relativeTime } from "@/lib/time";
import { cn } from "cn";

const PHASE_STYLE = {
  in_season: "bg-brand shadow-glow-brand",
  complete: "bg-gold",
  upcoming: "bg-surface-high",
} as const;

/**
 * League name, freshness stamp and season progress. Sits above the list on phones, beside it on
 * desktop. Below lg it is deliberately small: the app header already names the league, and every
 * pixel here pushes the standings further down.
 */
export function LeaderboardHero({
  board,
  now,
  className,
}: {
  board: Pick<Leaderboard, "seasonName" | "updatedAt" | "progress">;
  now: Date;
  className?: string;
}) {
  const { progress } = board;
  return (
    <header
      className={cn(
        "hero-backdrop relative overflow-hidden rounded-3xl border border-line bg-surface px-4 py-3 lg:p-6",
        className,
      )}
    >
      <p className="flex w-fit items-center gap-2 text-xs font-medium text-text-muted lg:rounded-full lg:border lg:border-line lg:bg-canvas/60 lg:py-1 lg:pr-3 lg:pl-2.5">
        <span
          aria-hidden="true"
          className={cn(
            "size-2 rounded-full",
            board.updatedAt ? "animate-live bg-brand" : "bg-text-muted",
          )}
        />
        {board.updatedAt
          ? `Updated ${relativeTime(new Date(board.updatedAt), now)}`
          : "Waiting for the first score update"}
      </p>

      {/* Fluid and free to wrap below lg: a nowrap line at a fixed size was once clipped by the
          card on narrow phones. The forced second line returns only in the fixed-width column. */}
      <h1 className="mt-1.5 text-[clamp(1.375rem,7.4vw,1.875rem)] leading-none font-extrabold lg:mt-4 lg:text-[2.25rem] lg:leading-[0.92]">
        Cincy&apos;s <span className="lg:block lg:whitespace-nowrap">All-Sports League</span>
      </h1>
      <p className="mt-1 text-xs text-text-muted lg:mt-2 lg:text-sm">
        {board.seasonName} season, 20 teams, 11 sports
      </p>

      <div className="mt-2 lg:mt-5">
        <div
          className="flex gap-1"
          role="img"
          aria-label={`${progress.inSeason} of ${progress.total} sports in season`}
        >
          {progress.phases.map((phase, i) => (
            <span key={i} className={cn("h-1.5 flex-1 rounded-full", PHASE_STYLE[phase])} />
          ))}
        </div>
        <p className="mt-1 text-xs text-text-muted lg:mt-2 lg:text-sm">
          <span className="font-display text-sm font-bold text-text lg:text-lg">
            {progress.inSeason}
          </span>{" "}
          of {progress.total} sports in season
          {progress.complete > 0 ? `, ${progress.complete} final` : ""}
        </p>
      </div>
    </header>
  );
}
