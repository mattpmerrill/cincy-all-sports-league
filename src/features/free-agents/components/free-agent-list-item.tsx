import { formatPoints } from "@/domain/league";
import { pickupLockLabel, pickupLockedMessage } from "@/domain/free-agents";
import type { MoveSideEffects } from "@/domain/free-agents";
import type { ParticipantKind, SportCode } from "@/domain/sports/sports";
import { Badge } from "@/ui/badge";
import { ParticipantImage } from "@/ui/participant-image";
import { RecordText } from "@/ui/record-line";
import type { FreeAgentRow, MyPickView } from "../free-agents.service";
import { MoveDialog, type MoveAction } from "./move-dialog";

/** What a row needs to offer the Add button; absent for anyone who cannot make a move. */
export type MoveContext = {
  sport: SportCode;
  dropped: MyPickView;
  sideEffects: MoveSideEffects;
  action: MoveAction;
  onMoved?: () => void;
};

/** One free agent: who, what they have done so far, and (for a team owner) a way to add them. */
export function FreeAgentListItem({
  row,
  kind,
  move,
}: {
  row: FreeAgentRow;
  kind: ParticipantKind;
  move: MoveContext | null;
}) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <ParticipantImage name={row.name} src={row.logoUrl} kind={kind} size="sm" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="min-w-0 text-sm leading-tight font-semibold break-words">{row.name}</span>
        {/* The record already carries the wins the stat line would repeat, and an athlete's
            ranking replaces its "Rank n". Without one, fall back to what has been scored. */}
        <span className="text-xs text-text-muted">
          {row.record ? <RecordText record={row.record} /> : (row.statLine ?? "No results yet")}
        </span>
      </div>
      <span className="tabular shrink-0 text-right">
        <span className="font-display text-xl leading-none font-bold">
          {formatPoints(row.points)}
        </span>
        <span className="block text-xs text-text-muted">pts</span>
      </span>
      {row.lock ? (
        // Shown to everyone: it is a fact about the game, not about the viewer. The short label is
        // for eyes, the sentence for assistive tech (a `title` tooltip would reach neither touch
        // nor screen readers). The slot takes the Add button's box (h-11, min-w-16 in MoveDialog)
        // when the other rows have one, so row heights and the points column stay in line; a
        // visitor's rows have no button, so there it only keeps the width.
        <span className={`flex min-w-16 shrink-0 items-center justify-end ${move ? "h-11" : ""}`}>
          <Badge variant="secondary">
            <span aria-hidden="true">{pickupLockLabel(row.lock)}</span>
            <span className="sr-only">{pickupLockedMessage(row.name, row.lock)}</span>
          </Badge>
        </span>
      ) : move ? (
        <MoveDialog
          sport={move.sport}
          dropped={move.dropped}
          added={row}
          sideEffects={move.sideEffects}
          action={move.action}
          onMoved={move.onMoved}
        />
      ) : null}
    </li>
  );
}
