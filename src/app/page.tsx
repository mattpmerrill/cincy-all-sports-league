import { Suspense } from "react";
import { getCurrentUser } from "@/features/auth/guards";
import { claimTeamHref, viewerCanClaim } from "@/features/claims/claim-links";
import { ClaimInvite } from "@/features/claims/components/claim-invite";
import { AnnouncementBanner } from "@/features/feed/components/announcement-banner";
import {
  LatestTrashTalk,
  LatestTrashTalkFallback,
} from "@/features/feed/components/latest-trash-talk";
import {
  MatchupStandingsFallback,
  MatchupStandingsView,
} from "@/features/matchups/components/matchup-standings-view";
import { ViewerMatchupLine } from "@/features/matchups/components/viewer-matchup-line";
import { getSafeMatchupReads } from "@/features/matchups/matchups.server";
import { LeaderboardHero } from "@/features/standings/components/leaderboard-hero";
import { LeaderboardRow } from "@/features/standings/components/leaderboard-row";
import { StandingsViewSwitch } from "@/features/standings/components/standings-view-switch";
import { ViewerTeamCard } from "@/features/standings/components/viewer-team-card";
import { standingsSearchSchema } from "@/features/standings/schemas";
import { getLeaderboard } from "@/features/standings/standings.server";
import { viewerSummary } from "@/features/standings/standings.service";
import { EmptyState, PageMain } from "@/ui/page";

export default async function LeaderboardPage({ searchParams }: PageProps<"/">) {
  const { view } = standingsSearchSchema.parse(await searchParams);
  const userRead = getCurrentUser();
  const [board, user, records, week] = await Promise.all([
    getLeaderboard(),
    userRead,
    // The small matchup record on each season row is a garnish: without it the rows still render.
    view === "season" ? getSafeMatchupReads().records() : null,
    // Chained off the session only, so it runs beside the board instead of after it.
    userRead.then((u) => (u ? getSafeMatchupReads().weekMatchups({ viewerId: u.id }) : null)),
  ]);

  if (!board) {
    return (
      <PageMain>
        <EmptyState
          title="No season is set up yet"
          description="Standings appear here once an admin activates a season."
        />
      </PageMain>
    );
  }

  const canClaim = viewerCanClaim(board.rows, user?.id ?? null);
  const hasOpenTeams = board.claimedTeams < board.rows.length;
  const viewer = viewerSummary(board, user?.id ?? null);

  // DOM order is the phone's reading order: hero, standings, then the extras. From lg the grid
  // moves the extras under the hero and lets the standings column start at the top.
  return (
    <PageMain
      width="wide"
      className="gap-3 py-3 lg:grid lg:grid-cols-[20rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-8 lg:gap-y-4"
    >
      <LeaderboardHero board={board} now={new Date()} className="lg:col-start-1 lg:row-start-1" />

      <div className="flex min-w-0 flex-col gap-3 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <AnnouncementBanner />
        {viewer ? (
          <ViewerTeamCard summary={viewer}>
            <ViewerMatchupLine week={week?.ok ? week.value : null} />
          </ViewerTeamCard>
        ) : null}
        <StandingsViewSwitch current={view} />
        {view === "matchups" ? (
          <Suspense fallback={<MatchupStandingsFallback />}>
            <MatchupStandingsView viewerId={user?.id} />
          </Suspense>
        ) : (
          <>
            <p className="text-xs text-text-muted">
              Ranked by season points. Bars show points from each sport.
            </p>
            <ol aria-label="Standings" className="flex flex-col gap-2.5">
              {board.rows.map((row, index) => (
                <LeaderboardRow
                  key={row.teamId}
                  row={row}
                  index={index}
                  maxSportPoints={board.maxSportPoints}
                  isMine={user !== null && row.owner?.id === user.id}
                  claimHref={canClaim && !row.owner ? claimTeamHref(row.slug, user !== null) : null}
                  matchupRecord={records?.ok ? records.value.labelFor(row.teamId) : null}
                />
              ))}
            </ol>
          </>
        )}
      </div>

      {/* Sticks only on screens tall enough to show all of it, so none of it is ever out of reach. */}
      <div className="flex min-w-0 flex-col gap-4 lg:top-20 lg:col-start-1 lg:row-start-2 lg:[@media(min-height:48rem)]:sticky">
        <Suspense fallback={<LatestTrashTalkFallback />}>
          <LatestTrashTalk />
        </Suspense>
        {!user && hasOpenTeams ? (
          <ClaimInvite claimed={board.claimedTeams} total={board.rows.length} />
        ) : null}
      </div>
    </PageMain>
  );
}
