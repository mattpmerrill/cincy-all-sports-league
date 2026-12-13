import { Megaphone } from "lucide-react";
import Link from "next/link";
import { relativeTime } from "@/lib/time";
import { getSafeFeedReads } from "../feed.server";
import { LeagueBadge } from "./league-post-card";

/**
 * The commissioner's announcement, pinned above everything else on the Standings page until its
 * pin ends. Renders nothing when there is none, and also when the read fails: the standings are
 * the page, this is the garnish.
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
      className="flex flex-col gap-2.5 rounded-2xl border border-l-4 border-brand/50 border-l-brand bg-linear-to-br from-brand/15 to-surface px-3.5 py-3.5 shadow-glow-brand md:px-4"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-muted">
        <Megaphone aria-hidden="true" className="size-4 shrink-0 text-brand-bright" />
        <LeagueBadge />
        <time dateTime={createdAt} title={posted.toLocaleString()}>
          {relativeTime(posted, new Date())}
        </time>
      </div>
      <h2
        id="pinned-announcement"
        className="font-display text-xl leading-tight font-bold tracking-tight break-words"
      >
        {title}
      </h2>
      <p className="text-sm break-words whitespace-pre-wrap">{body}</p>
      <Link
        href="/feed"
        className="w-fit rounded-md text-sm font-semibold text-brand-bright underline-offset-2 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
      >
        See it in the feed
      </Link>
    </section>
  );
}
