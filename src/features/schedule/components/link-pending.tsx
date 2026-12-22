"use client";

import { useLinkStatus } from "next/link";
import { cn } from "cn";

/**
 * The instant answer to a tap: the page takes a server round trip to change day, so the tapped
 * link lights up until the new list arrives. Goes inside a `relative` `<Link>` and covers it, so
 * nothing moves. Always rendered and toggled by opacity, for the same reason.
 */
export function LinkPending() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden="true"
      data-pending={pending || undefined}
      className={cn(
        "pointer-events-none absolute inset-0 rounded-lg",
        pending ? "animate-pulse bg-text/15 ring-2 ring-text-muted ring-inset" : "opacity-0",
      )}
    />
  );
}
