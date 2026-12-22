import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { cn } from "cn";
import { SideTag } from "@/ui/matchup-row";
import type { WeekMatchups } from "../matchups.service";
import { sideDisplay } from "./side-display";

/** One side's points gained, captioned so nobody has to guess which number is theirs. */
function Gain({ label, value, quiet = false }: { label: string; value: string; quiet?: boolean }) {
  return (
    <span className="flex min-w-8 shrink-0 flex-col items-center gap-0.5 leading-none">
      <span
        className={cn(
          "tabular font-display text-xl leading-none font-extrabold",
          quiet && "text-text-muted",
        )}
      >
        {value}
      </span>
      <span className="text-[0.65rem] font-medium text-text-muted">{label}</span>
    </span>
  );
}

/**
 * The viewer's matchup in one tappable line, for the foot of their team card on Standings. Renders
 * nothing without a matchup, which includes a failed read: the page passes null then.
 */
export function ViewerMatchupLine({
  week,
}: {
  week: Pick<WeekMatchups, "mine" | "awaitingRollover"> | null;
}) {
  const matchup = week?.mine;
  if (!matchup) return null;

  const [you, them] = matchup.home.isMine
    ? [matchup.home, matchup.away]
    : [matchup.away, matchup.home];
  const yours = sideDisplay(you);
  const theirs = sideDisplay(them);

  return (
    <Link
      href="/week"
      className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 rounded-b-2xl border-t border-line/70 px-3.5 py-1.5 text-sm outline-none hover:bg-surface-raised focus-visible:ring-3 focus-visible:ring-ring/60 md:px-4"
    >
      <span className="flex min-w-32 flex-1 flex-col leading-tight">
        <span className="text-xs text-text-muted">
          {week.awaitingRollover ? "Last week" : "This week"} vs{" "}
        </span>
        <span className="line-clamp-2 font-semibold break-words">{them.name}</span>
      </span>
      {/* Moves to its own line as one group when big numbers would squeeze the name. */}
      <span className="ml-auto flex shrink-0 items-center gap-2">
        {/* Half a score says nothing, so both gains show or neither does. */}
        {yours.score !== null && theirs.score !== null ? (
          <>
            <Gain label="You" value={yours.score} />
            <Gain label="Them" value={theirs.score} quiet />
            {yours.tag ? <SideTag kind={yours.tag} /> : null}
          </>
        ) : null}
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-text-muted" />
      </span>
    </Link>
  );
}
