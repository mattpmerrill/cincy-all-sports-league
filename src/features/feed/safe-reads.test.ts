import { describe, expect, it, vi } from "vitest";
import type { PinnedAnnouncement } from "@/domain/feed";
import { createLogger } from "@/lib/logger";
import { createSafeFeedReads } from "./safe-reads";

const announcement: PinnedAnnouncement = {
  id: "a1",
  kind: "league",
  parentId: null,
  body: "Every win is back.",
  deleted: false,
  author: null,
  payload: { type: "announcement", title: "Scores are fixed", pinnedUntil: "2026-12-16T18:00:00Z" },
  createdAt: "2026-12-13T20:00:00Z",
};

function setup(getPinnedAnnouncement: () => Promise<PinnedAnnouncement | null>) {
  const error = vi.fn();
  const log = { ...createLogger(), error };
  const reads = createSafeFeedReads(async () => ({ getPinnedAnnouncement }), log);
  return { reads, error };
}

describe("createSafeFeedReads", () => {
  it("passes the announcement, or none, straight through", async () => {
    expect(await setup(async () => announcement).reads.pinnedAnnouncement()).toEqual({
      ok: true,
      value: announcement,
    });
    expect(await setup(async () => null).reads.pinnedAnnouncement()).toEqual({
      ok: true,
      value: null,
    });
  });

  it("turns a failed read into an unavailable result and logs the cause", async () => {
    const cause = new Error("connection reset");
    const { reads, error } = setup(async () => {
      throw cause;
    });
    expect(await reads.pinnedAnnouncement()).toMatchObject({
      ok: false,
      error: { code: "announcement_unavailable" },
    });
    expect(error).toHaveBeenCalledWith("pinned announcement read failed", { error: cause });
  });

  it("also survives the service failing to build", async () => {
    const error = vi.fn();
    const reads = createSafeFeedReads(
      async () => {
        throw new Error("no cookies");
      },
      { ...createLogger(), error },
    );
    expect(await reads.pinnedAnnouncement()).toMatchObject({ ok: false });
    expect(error).toHaveBeenCalledOnce();
  });
});
