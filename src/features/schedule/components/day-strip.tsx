import Link from "next/link";
import { cn } from "cn";
import { weekHref } from "../links";
import type { DayTab, DayToggle, WeekPage } from "../schedule.service";
import { LinkPending } from "./link-pending";

/**
 * A link to another view of the same week, keeping the filter. A tap lands on the games list, so
 * the strip and the new list are in view wherever it came from. That takes JavaScript: the page
 * streams in behind its loading screen, so a full load of the same address stays at the top.
 */
export function dayHref(page: WeekPage, day: string | null): string {
  const href = weekHref({
    week: page.isCurrentWeek ? null : page.weekStart,
    team: page.selectedTeam?.slug,
    vs: page.selectedOpponent?.slug,
    day,
  });
  return `${href}#games`;
}

const spokenName = (tab: DayTab) =>
  [
    tab.heading,
    tab.isToday ? "today" : null,
    tab.games === 0 ? "no games" : `${tab.games} ${tab.games === 1 ? "game" : "games"}`,
    tab.live > 0 ? `${tab.live} live` : null,
  ]
    .filter(Boolean)
    .join(", ");

function DayCell({ tab, href }: { tab: DayTab; href: string }) {
  const { isSelected, isToday } = tab;
  const idle = tab.games === 0;
  return (
    <Link
      href={href}
      // Seven more variants of a dynamic page are not worth prefetching on every visit, and an
      // unprefetched link always reports its pending state.
      prefetch={false}
      aria-current={isSelected ? "page" : undefined}
      className={cn(
        "relative flex min-h-15 flex-col items-center justify-center gap-1 rounded-lg border py-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
        // Today is marked by an outline and the word itself, not by colour alone.
        isToday && !isSelected ? "border-text-muted" : "border-transparent",
        isSelected ? "bg-brand text-on-brand" : "hover:bg-surface-raised",
      )}
    >
      <span className="sr-only">{spokenName(tab)}</span>
      <span aria-hidden="true" className="contents">
        <span
          className={cn(
            "text-[0.65rem] leading-none font-semibold tracking-tight uppercase",
            !isSelected && (isToday ? "text-text" : "text-text-muted"),
          )}
        >
          {isToday ? "Today" : tab.weekday}
        </span>
        <span
          className={cn(
            "tabular font-display text-2xl leading-none font-bold",
            !isSelected && idle && "text-text-muted",
          )}
        >
          {tab.dayOfMonth}
        </span>
        <span
          className={cn(
            "tabular flex min-w-5 items-center justify-center gap-1 rounded-full px-1 text-[0.65rem] leading-4 font-semibold",
            isSelected ? "bg-on-brand/20" : "text-text-muted",
            !isSelected && !idle && "bg-surface-high",
          )}
        >
          {/* Inside the count, where it cannot collide with the day's label at 320px. */}
          {tab.live > 0 ? (
            <span
              className={cn(
                "size-1.5 animate-live rounded-full",
                isSelected ? "bg-on-brand" : "bg-brand",
              )}
            />
          ) : null}
          {idle ? "–" : tab.games}
        </span>
      </span>
      <LinkPending />
    </Link>
  );
}

function ToggleLink({ page, toggle }: { page: WeekPage; toggle: DayToggle }) {
  return (
    <Link
      href={dayHref(page, toggle.day)}
      prefetch={false}
      className="relative inline-flex min-h-11 items-center rounded-md px-1 text-sm font-semibold text-brand-bright underline-offset-2 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
    >
      {toggle.show === "week" ? "Whole week" : "One day at a time"}
      <LinkPending />
    </Link>
  );
}

/**
 * The week as seven tappable days. The selection lives in the URL, so the server only sends the
 * games being looked at. The strip itself sticks under the app header while its section scrolls:
 * the parts are returned side by side so that the section, not a wrapper, is what it sticks in.
 */
export function DayStrip({ page }: { page: WeekPage }) {
  return (
    <>
      <div className="-mt-3 -mb-5 flex items-center justify-between gap-3">
        <p className="text-sm text-text-muted">Games by day</p>
        {page.dayToggle ? <ToggleLink page={page} toggle={page.dayToggle} /> : null}
      </div>
      <nav
        aria-label="Day"
        className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-30 -mx-4 bg-canvas/95 px-4 py-2 backdrop-blur-md"
      >
        <ul className="grid grid-cols-7 gap-0.5 rounded-xl border border-line bg-surface p-1">
          {page.dayTabs.map((tab) => (
            <li key={tab.date} className="grid min-w-0">
              <DayCell tab={tab} href={dayHref(page, tab.date)} />
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
