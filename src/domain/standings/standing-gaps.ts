import { formatPoints } from "@/domain/league/format";

/** The nearest team on one side, and how far away it is. */
export type StandingNeighbor<T> = {
  team: T;
  /** Always above 0, in points, to the two decimals `formatPoints` prints. */
  gap: number;
  /** How many other teams sit on exactly the same total as `team`. */
  others: number;
};

export type StandingGaps<T> = {
  /** Nearest team strictly ahead on points; null for a leader. */
  ahead: StandingNeighbor<T> | null;
  /** Nearest team strictly behind on points; null for last place. */
  behind: StandingNeighbor<T> | null;
  /** Other teams on the same points, in board order. */
  levelWith: T[];
};

/**
 * Totals in whole hundredths, exactly as a reader sees them. Comparing what is printed means two
 * teams showing the same number are level, never "0 pts behind" each other, and float dust
 * (0.1 + 0.2) cannot open a gap.
 */
const printedHundredths = (total: number) => Math.round(Number(formatPoints(total)) * 100);

/**
 * Who a team is chasing and who is chasing it. `rows` is the ranked table, best first. Null when
 * the team is not on it.
 */
export function standingGaps<T extends { teamId: string; total: number }>(
  rows: readonly T[],
  teamId: string,
): StandingGaps<T> | null {
  const own = rows.find((row) => row.teamId === teamId);
  if (!own) return null;
  const mine = printedHundredths(own.total);
  const others = rows
    .filter((row) => row.teamId !== teamId)
    .map((team) => ({ team, units: printedHundredths(team.total) }));

  // `closest` picks which member of a tied group is named: the one next to this team in the table.
  const neighbor = (side: typeof others, closest: "first" | "last"): StandingNeighbor<T> | null => {
    if (side.length === 0) return null;
    const distance = Math.min(...side.map((r) => Math.abs(r.units - mine)));
    const group = side.filter((r) => Math.abs(r.units - mine) === distance);
    const named = group.at(closest === "first" ? 0 : -1);
    return named ? { team: named.team, gap: distance / 100, others: group.length - 1 } : null;
  };

  return {
    ahead: neighbor(
      others.filter((r) => r.units > mine),
      "last",
    ),
    behind: neighbor(
      others.filter((r) => r.units < mine),
      "first",
    ),
    levelWith: others.filter((r) => r.units === mine).map((r) => r.team),
  };
}
