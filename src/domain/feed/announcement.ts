import { messageBodySchema } from "./body";
import type { LeaguePost } from "./league-posts";
import { ANNOUNCEMENT_TITLE_MAX_LENGTH } from "./types";
import type { AnnouncementPayload, Message } from "./types";

/** Same shape as `AppError` in `lib/result` (domain cannot import lib), so it can travel in a `Result`. */
export type AnnouncementError = {
  code: "invalid_title" | "invalid_body" | "invalid_pin";
  message: string;
};

export type BuildAnnouncementResult =
  { ok: true; value: LeaguePost<AnnouncementPayload> } | { ok: false; error: AnnouncementError };

export type AnnouncementInput = {
  title: string;
  body: string;
  /** When the pin on the Standings page ends; null posts to the feed only. */
  pinnedUntil: Date | null;
};

const fail = (code: AnnouncementError["code"], message: string): BuildAnnouncementResult => ({
  ok: false,
  error: { code, message },
});

/**
 * A commissioner announcement as a league post. Title and body are trimmed and held to the same
 * limits the card and the database enforce, so a post that builds is a post that stores.
 */
export function buildAnnouncementPost(input: AnnouncementInput): BuildAnnouncementResult {
  const title = input.title.trim();
  if (title.length === 0) return fail("invalid_title", "The title cannot be empty.");
  if (title.length > ANNOUNCEMENT_TITLE_MAX_LENGTH) {
    return fail(
      "invalid_title",
      `The title is ${title.length} characters; the limit is ${ANNOUNCEMENT_TITLE_MAX_LENGTH}.`,
    );
  }

  const body = messageBodySchema.safeParse(input.body);
  if (!body.success) {
    return fail("invalid_body", body.error.issues[0]?.message ?? "The text is not valid.");
  }

  if (input.pinnedUntil !== null && Number.isNaN(input.pinnedUntil.getTime())) {
    return fail("invalid_pin", "The pin end time is not a real date.");
  }

  return {
    ok: true,
    value: {
      body: body.data,
      payload: {
        type: "announcement",
        title,
        pinnedUntil: input.pinnedUntil ? input.pinnedUntil.toISOString() : null,
      },
    },
  };
}

export type PinnedAnnouncement = Message & { payload: AnnouncementPayload };

/**
 * True while an announcement should sit at the top of Standings: a live league post with an
 * announcement payload whose pin ends after `now`. The pin is derived from the clock, so there is
 * nothing to expire; at the exact end time it is already over.
 */
export function isPinnedAnnouncement(message: Message, now: Date): message is PinnedAnnouncement {
  const payload = message.payload;
  if (message.kind !== "league" || message.deleted || payload?.type !== "announcement") {
    return false;
  }
  if (payload.pinnedUntil === null) return false;
  return Date.parse(payload.pinnedUntil) > now.getTime();
}
