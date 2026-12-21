import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/ui/button";
import { cn } from "cn";
import type { WeekPage } from "../schedule.service";
import { dayHref } from "./day-strip";
import { LinkPending } from "./link-pending";

/** At the end of a day's list: on to the next day that has games, without scrolling back up. */
export function NextDayLink({ page }: { page: WeekPage }) {
  const next = page.nextDay;
  if (!next) return null;
  return (
    <Link
      href={dayHref(page, next.date)}
      prefetch={false}
      className={cn(
        buttonVariants({ variant: "outline" }),
        "relative h-auto min-h-12 w-full justify-between gap-3 px-4 py-2 text-sm font-semibold whitespace-normal",
      )}
    >
      <span>
        <span className="sr-only">Next day: </span>
        {next.heading} · {next.games} {next.games === 1 ? "game" : "games"}
      </span>
      <ChevronRight aria-hidden="true" />
      <LinkPending />
    </Link>
  );
}
