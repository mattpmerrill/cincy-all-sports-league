import type { Logger } from "@/lib/logger";
import { err, ok, type AppError, type Result } from "@/lib/result";
import type { FeedService } from "./feed.service";

const UNAVAILABLE = "announcement_unavailable";
export type AnnouncementUnavailable = AppError<typeof UNAVAILABLE>;

/**
 * The feed reads for pages that must keep working without them. The pinned announcement sits on
 * the Standings page, which is the front door: a failed read is logged with its cause and comes
 * back as "unavailable", and the page leaves the announcement out. Same stance as
 * `createSafeMatchupReads`. The service is resolved inside the guard because building it (it opens
 * a session client) can fail too.
 */
export function createSafeFeedReads(
  service: () => Promise<Pick<FeedService, "getPinnedAnnouncement">>,
  log: Logger,
) {
  return {
    async pinnedAnnouncement(): Promise<
      Result<Awaited<ReturnType<FeedService["getPinnedAnnouncement"]>>, AnnouncementUnavailable>
    > {
      try {
        return ok(await (await service()).getPinnedAnnouncement());
      } catch (error) {
        log.error("pinned announcement read failed", { error });
        return err(UNAVAILABLE, "The announcement is not loading right now.");
      }
    },
  };
}
