import { ChevronDown, Megaphone } from "lucide-react";
import Link from "next/link";
import { relativeTime } from "@/lib/time";
import { getSafeFeedReads } from "../feed.server";
import { LeagueBadge } from "./league-post-card";

/**
 * The commissioner's announcement, pinned above everything else on the Standings page until its
 * pin ends. Closed by default, because a long one would otherwise push the standings off the first
 * screen; a native disclosure, so it opens without JavaScript. Renders nothing when there is none,
 * and also when the read fails: the standings are the page, this is the garnish.
 */
export async function AnnouncementBanner() {
  const result = await getSafeFeedReads().pinnedAnnouncement();
  if (!result.ok || !result.value) return null;

  const { title } = result.value.payload;
  const { body, createdAt } = result.value;
  const posted = new Date(createdAt);
  return (
    <section
      aria-labelledby="pinned-announcement"
      className="rounded-2xl border border-l-4 border-brand/40 border-l-brand bg-linear-to-br from-brand/10 to-surface shadow-lift"
    >
      <details className="group">
        <summary className="flex min-h-11 cursor-pointer list-none flex-col gap-1.5 rounded-xl px-3.5 py-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/60 md:px-4 [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-2 text-xs text-text-muted">
            <Megaphone aria-hidden="true" className="size-4 shrink-0 text-brand-bright" />
            <LeagueBadge />
            <time dateTime={createdAt}>{relativeTime(posted, new Date())}</time>
            <span className="ml-auto flex shrink-0 items-center gap-1 text-sm font-semibold text-brand-bright">
              <span className="group-open:hidden">Read it</span>
              <span className="hidden group-open:inline">Close</span>
              <ChevronDown
                aria-hidden="true"
                className="size-4 transition-transform group-open:rotate-180"
              />
            </span>
          </span>
          <h2
            id="pinned-announcement"
            className="font-display text-xl leading-tight font-bold tracking-tight text-balance break-words"
          >
            {title}
          </h2>
        </summary>
        <div className="flex flex-col gap-2.5 px-3.5 pb-3.5 md:px-4">
          <p className="text-sm break-words whitespace-pre-wrap">{body}</p>
          <Link
            href="/feed"
            className="w-fit rounded-md text-sm font-semibold text-brand-bright underline-offset-2 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
          >
            See it in the feed
          </Link>
        </div>
      </details>
    </section>
  );
}
