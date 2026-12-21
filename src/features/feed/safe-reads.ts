import type { Logger } from "@/lib/logger";
import { err, ok, type AppError, type Result } from "@/lib/result";
import type { FeedService } from "./feed.service";

const ANNOUNCEMENT_UNAVAILABLE = "announcement_unavailable";
const MESSAGES_UNAVAILABLE = "latest_messages_unavailable";
export type AnnouncementUnavailable = AppError<typeof ANNOUNCEMENT_UNAVAILABLE>;
export type LatestMessagesUnavailable = AppError<typeof MESSAGES_UNAVAILABLE>;

type ReadableFeed = Pick<FeedService, "getPinnedAnnouncement" | "getLatest">;

/**
 * The feed reads for pages that must keep working without them. The pinned announcement and the
 * latest trash talk sit on the Standings page, which is the front door: a failed read is logged
 * with its cause and comes back as "unavailable", and the page leaves that section out. Same
 * stance as `createSafeMatchupReads`. The service is resolved inside the guard because building it
 * (it opens a session client) can fail too.
 */
export function createSafeFeedReads(service: () => Promise<ReadableFeed>, log: Logger) {
  async function guard<T, Code extends string>(
    what: string,
    unavailable: AppError<Code>,
    run: (feed: ReadableFeed) => Promise<T>,
  ): Promise<Result<T, AppError<Code>>> {
    try {
      return ok(await run(await service()));
    } catch (error) {
      log.error(`${what} read failed`, { error });
      return err(unavailable.code, unavailable.message);
    }
  }

  return {
    pinnedAnnouncement: () =>
      guard(
        "pinned announcement",
        {
          code: ANNOUNCEMENT_UNAVAILABLE,
          message: "The announcement is not loading right now.",
        },
        (feed) => feed.getPinnedAnnouncement(),
      ),
    latestMessages: (limit: number) =>
      guard(
        "latest messages",
        { code: MESSAGES_UNAVAILABLE, message: "The latest messages are not loading right now." },
        (feed) => feed.getLatest(limit),
      ),
  };
}
