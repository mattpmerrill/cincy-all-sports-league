import { formatPoints } from "@/domain/league";
import type { ViewerRival, ViewerSummary } from "../standings.service";

const who = (name: string, others: number) =>
  others === 0 ? name : `${name} and ${others} ${others === 1 ? "other" : "others"}`;

const points = (gap: number) => `${formatPoints(gap)} ${gap === 1 ? "pt" : "pts"}`;

const behindThem = (ahead: ViewerRival) =>
  `${points(ahead.gap)} behind ${who(ahead.name, ahead.others)}`;

/** The one line under the viewer's team. Wording only: who is near and by how much is decided. */
export function standingSentence({
  ahead,
  behind,
  levelWith,
}: Pick<ViewerSummary, "ahead" | "behind" | "levelWith">): string {
  const [level] = levelWith;
  if (level !== undefined) {
    const tie = `Level with ${who(level, levelWith.length - 1)}`;
    if (ahead) return `${tie}, ${behindThem(ahead)}`;
    return behind ? `${tie} for the lead` : tie;
  }
  if (ahead) {
    return behind
      ? `${behindThem(ahead)}, ${formatPoints(behind.gap)} ahead of ${who(behind.name, behind.others)}`
      : behindThem(ahead);
  }
  return behind
    ? `Leading by ${formatPoints(behind.gap)} over ${who(behind.name, behind.others)}`
    : "The only team in the league so far";
}
