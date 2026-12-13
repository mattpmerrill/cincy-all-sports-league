import { describe, expect, it } from "vitest";
import {
  ANNOUNCEMENT_TITLE_MAX_LENGTH,
  MESSAGE_MAX_LENGTH,
  buildAnnouncementPost,
  isPinnedAnnouncement,
  type AnnouncementPayload,
  type Message,
} from "./index";

describe("buildAnnouncementPost", () => {
  const pin = new Date("2026-12-16T18:00:00Z");

  it("trims title and text and stores the pin as a UTC timestamp", () => {
    const result = buildAnnouncementPost({
      title: "  Scores are fixed  ",
      body: "\n  Every college football win is back.  \n",
      pinnedUntil: pin,
    });
    expect(result).toEqual({
      ok: true,
      value: {
        body: "Every college football win is back.",
        payload: {
          type: "announcement",
          title: "Scores are fixed",
          pinnedUntil: "2026-12-16T18:00:00.000Z",
        },
      },
    });
  });

  it("builds an announcement that never pins", () => {
    const result = buildAnnouncementPost({ title: "Hi", body: "Hello", pinnedUntil: null });
    expect(result).toMatchObject({ ok: true, value: { payload: { pinnedUntil: null } } });
  });

  it("accepts the longest title and text and refuses one more character", () => {
    const title = "t".repeat(ANNOUNCEMENT_TITLE_MAX_LENGTH);
    const body = "b".repeat(MESSAGE_MAX_LENGTH);
    expect(buildAnnouncementPost({ title, body, pinnedUntil: null }).ok).toBe(true);
    expect(buildAnnouncementPost({ title: `${title}t`, body, pinnedUntil: null })).toMatchObject({
      ok: false,
      error: { code: "invalid_title" },
    });
    expect(buildAnnouncementPost({ title, body: `${body}b`, pinnedUntil: null })).toMatchObject({
      ok: false,
      error: { code: "invalid_body" },
    });
  });

  it("refuses an empty or blank title and text, with a reason", () => {
    expect(buildAnnouncementPost({ title: "  ", body: "x", pinnedUntil: null })).toMatchObject({
      ok: false,
      error: { code: "invalid_title" },
    });
    const noBody = buildAnnouncementPost({ title: "x", body: " \n ", pinnedUntil: null });
    expect(noBody).toMatchObject({ ok: false, error: { code: "invalid_body" } });
    expect(!noBody.ok && noBody.error.message.length).toBeGreaterThan(0);
  });

  it("refuses a pin that is not a real date", () => {
    expect(
      buildAnnouncementPost({ title: "x", body: "y", pinnedUntil: new Date("nope") }),
    ).toMatchObject({ ok: false, error: { code: "invalid_pin" } });
  });
});

describe("isPinnedAnnouncement", () => {
  const now = new Date("2026-12-14T12:00:00Z");
  const payload = (pinnedUntil: string | null): AnnouncementPayload => ({
    type: "announcement",
    title: "Scores are fixed",
    pinnedUntil,
  });
  const post = (over: Partial<Message> = {}): Message => ({
    id: "a1",
    kind: "league",
    parentId: null,
    body: "Every win is back.",
    deleted: false,
    author: null,
    payload: payload("2026-12-14T12:00:01Z"),
    createdAt: "2026-12-13T20:00:00Z",
    ...over,
  });

  it("is pinned while the pin ends after now", () => {
    expect(isPinnedAnnouncement(post(), now)).toBe(true);
  });

  it("is not pinned at the exact end time, or after it", () => {
    expect(isPinnedAnnouncement(post({ payload: payload("2026-12-14T12:00:00Z") }), now)).toBe(
      false,
    );
    expect(isPinnedAnnouncement(post({ payload: payload("2026-12-14T11:59:59Z") }), now)).toBe(
      false,
    );
  });

  it("is not pinned when it was never meant to pin", () => {
    expect(isPinnedAnnouncement(post({ payload: payload(null) }), now)).toBe(false);
  });

  it("is not pinned once removed", () => {
    expect(isPinnedAnnouncement(post({ deleted: true, body: "", payload: null }), now)).toBe(false);
    // A flag the data layer should never combine with a payload still ends the pin.
    expect(isPinnedAnnouncement(post({ deleted: true }), now)).toBe(false);
  });

  it("is not pinned for another kind of post or a member message", () => {
    expect(isPinnedAnnouncement(post({ payload: { type: "score_update", items: [] } }), now)).toBe(
      false,
    );
    expect(isPinnedAnnouncement(post({ payload: null }), now)).toBe(false);
    expect(isPinnedAnnouncement(post({ kind: "member", author: null }), now)).toBe(false);
  });
});
