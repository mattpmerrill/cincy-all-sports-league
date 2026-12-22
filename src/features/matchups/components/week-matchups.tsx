import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { Alert } from "@/ui/alert";
import { EmptyState, PageSection } from "@/ui/page";
import { Skeleton } from "@/ui/skeleton";
import { getSafeMatchupReads } from "../matchups.server";
import type { MatchupView, WeekMatchups as WeekMatchupsData } from "../matchups.service";
import { MatchupCard } from "./matchup-card";
import { gamesLinkClass, MatchupList } from "./matchup-list";

const EMPTY: Record<
  NonNullable<WeekMatchupsData["empty"]>,
  { title: string; description: string }
> = {
  starts_monday: {
    title: "Matchups start Monday",
    description:
      "Every Monday morning each team gets one opponent near it in the standings. The first pairings go up then.",
  },
  none_this_week: {
    title: "No matchups this week",
    description: "Step to another week to see who played.",
  },
};

/** Shown while the section loads, so the games below do not wait on it. */
export function WeekMatchupsFallback() {
  return (
    <div role="status" aria-label="Loading matchups" className="flex flex-col gap-3">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-44 w-full rounded-3xl" />
    </div>
  );
}

/**
 * The Matchups section of the Week page: the viewer's own matchup as a scoreboard, then the rest
 * compactly (everyone's at one size when signed out). It follows the page's week and says
 * plainly when it is showing last week's scores because the Monday rollover has not run yet. A
 * failed read leaves the section out: the games below are the page.
 */
export async function WeekMatchups({
  week,
  viewerId,
  gamesHref,
}: {
  /** The page's `?week=`, as the schedule parsed it. */
  week: string | undefined;
  viewerId: string | undefined;
  gamesHref: (matchup: MatchupView) => string;
}) {
  const result = await getSafeMatchupReads().weekMatchups({ weekStart: week, viewerId });
  if (!result.ok || !result.value) return null;
  const data = result.value;
  // The list is everyone's when the viewer has no matchup of their own to show above it.
  const listLabel = data.mine ? "Other matchups" : "All matchups";

  return (
    <PageSection
      id="week-matchups"
      title="Matchups"
      description={
        data.hasRecords
          ? `${data.rangeLabel} · Records are W-L-T (wins, losses, ties)`
          : data.rangeLabel
      }
    >
      <Link href="#games" className={`${gamesLinkClass} -mt-2 w-fit`}>
        Jump to games
      </Link>

      {data.awaitingRollover ? (
        <Alert variant="info">
          Showing last week&apos;s matchups. Scores are still counting, and final results post when
          the new week opens.
        </Alert>
      ) : null}

      {data.empty ? (
        <EmptyState title={EMPTY[data.empty].title} description={EMPTY[data.empty].description} />
      ) : (
        <>
          {data.mine ? <MatchupCard matchup={data.mine} gamesHref={gamesHref(data.mine)} /> : null}
          {data.others.length === 0 ? null : data.mine ? (
            // A member came for their own matchup and then the games, so the rest wait behind a
            // tap. Without one of their own, the list is the section and stays open.
            <details className="group">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-3 text-sm font-semibold outline-none marker:hidden hover:border-text-muted focus-visible:ring-3 focus-visible:ring-ring/60 [&::-webkit-details-marker]:hidden">
                {data.others.length} other {data.others.length === 1 ? "matchup" : "matchups"}
                <ChevronDown
                  aria-hidden="true"
                  className="size-4 text-text-muted transition-transform group-open:rotate-180"
                />
              </summary>
              <MatchupList
                matchups={data.others}
                gamesHref={gamesHref}
                label={listLabel}
                className="pt-2.5"
              />
            </details>
          ) : (
            <div className="flex flex-col gap-2.5">
              <h3 className="text-lg font-bold">{listLabel}</h3>
              <MatchupList matchups={data.others} gamesHref={gamesHref} label={listLabel} />
            </div>
          )}
          {data.byeTeams.length > 0 ? (
            <p className="text-sm text-text-muted">
              On a bye:{" "}
              {data.byeTeams.map((team, i) => (
                <span key={team.teamId}>
                  {i > 0 ? ", " : ""}
                  <Link
                    href={`/teams/${team.slug}`}
                    className="rounded-sm font-medium text-text underline-offset-2 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
                  >
                    {team.name}
                  </Link>
                </span>
              ))}
              .
            </p>
          ) : null}
        </>
      )}
    </PageSection>
  );
}
