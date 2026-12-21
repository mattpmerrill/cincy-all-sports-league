import type { ReactNode } from "react";
import Link from "next/link";
import { formatPoints } from "@/domain/league";
import { MovementIndicator } from "@/ui/movement-indicator";
import { RankBadge } from "@/ui/rank-badge";
import type { ViewerSummary } from "../standings.service";
import { standingSentence } from "./standing-sentence";

/**
 * The signed-in owner's own team, above the table so nobody has to scroll to find themselves. It
 * wears the same brand highlight as their row in the list. `children` is a slot for this week's
 * matchup, which belongs to another feature and is composed by the page.
 */
export function ViewerTeamCard({
  summary,
  children,
}: {
  summary: ViewerSummary;
  children?: ReactNode;
}) {
  return (
    <section
      aria-labelledby="your-team"
      className="flex flex-col rounded-2xl border border-brand/70 bg-linear-to-r from-brand/10 to-surface shadow-glow-brand"
    >
      <div className="flex items-center gap-3 px-3.5 pt-2.5 md:px-4">
        <div className="flex w-11 shrink-0 flex-col items-center gap-1">
          <RankBadge rank={summary.rank} label={summary.rankLabel} isTied={summary.isTied} />
          <span className="tabular text-[0.7rem] leading-none font-medium text-text-muted">
            of {summary.teamCount}
          </span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex items-center gap-2">
            <h2
              id="your-team"
              className="font-sans text-xs font-semibold tracking-wide whitespace-nowrap text-brand-bright"
            >
              Your team
            </h2>
            <MovementIndicator movement={summary.movement} />
          </div>
          <Link
            href={`/teams/${summary.slug}`}
            className="line-clamp-3 rounded-sm text-base leading-tight font-semibold break-words underline-offset-2 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
          >
            {summary.name}
          </Link>
        </div>
        <div className="flex shrink-0 flex-col items-end leading-none">
          <span className="tabular font-display text-3xl font-extrabold min-[380px]:text-4xl">
            {formatPoints(summary.total)}
          </span>
          <span className="mt-1 text-[0.7rem] font-medium text-text-muted">pts</span>
        </div>
      </div>
      <p className="px-3.5 pt-1.5 pb-2 text-sm text-pretty break-words md:px-4">
        {standingSentence(summary)}
      </p>
      {children}
    </section>
  );
}
