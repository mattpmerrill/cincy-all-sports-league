import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { createAvatarsRepository } from "@/data/avatars.repository";
import type { Database } from "@/data/database.types";
import {
  needsShrinking,
  restorePhoto,
  shrinkPhoto,
  uploadedPhotos,
  type RollbackEntry,
  type ShrinkDeps,
} from "./avatar-shrink";

const ID = "00000000-0000-4000-8000-000000000001";
const OLD = "https://project.test/storage/v1/object/public/avatars/me/1.jpg";
const NEW = "https://project.test/storage/v1/object/public/avatars/me/2.jpg";

describe("uploadedPhotos", () => {
  it("keeps only uploads in this project's avatars bucket", () => {
    const db = createClient<Database>("https://project.test", "key");
    const { isUploaded } = createAvatarsRepository(db);
    const profiles = [
      { id: "upload", avatarUrl: OLD },
      { id: "google", avatarUrl: "https://lh3.googleusercontent.com/a/photo" },
      { id: "other-project", avatarUrl: OLD.replace("project.test", "other.test") },
      { id: "other-bucket", avatarUrl: OLD.replace("/avatars/", "/receipts/") },
      { id: "none", avatarUrl: null },
    ];
    expect(uploadedPhotos(profiles, isUploaded)).toEqual([{ profileId: "upload", url: OLD }]);
  });
});

describe("needsShrinking", () => {
  it.each([
    [512, 512, true],
    [200, 257, true],
    [256, 256, false],
    [100, 80, false],
  ])("%i x %i: %s", (width, height, expected) => {
    expect(needsShrinking({ width, height })).toBe(expected);
  });
});

/** Records every write in order, so a test can assert what happened and what never did. */
function fakes(overrides: { rowMoved?: boolean; side?: number; fail?: "record" | "swap" } = {}) {
  const { rowMoved = false, side = 512, fail } = overrides;
  const writes: string[] = [];
  const map: RollbackEntry[] = [];
  const deps: ShrinkDeps = {
    download: async () => new ArrayBuffer(100),
    measure: async () => ({ width: side, height: side }),
    resize: async () => new ArrayBuffer(10),
    avatars: {
      upload: async () => {
        writes.push("upload");
        return NEW;
      },
      remove: async (url) => {
        writes.push(`remove ${url}`);
      },
    },
    profiles: {
      swapAvatarUrl: async (_id, from, to) => {
        if (fail === "swap") throw new Error("network");
        writes.push(`swap ${from} ${to}`);
        return !rowMoved;
      },
    },
    rollback: {
      add: (entry) => {
        if (fail === "record") throw new Error("disk full");
        writes.push("record");
        map.push(entry);
      },
      drop: (entry) => {
        map.splice(map.indexOf(entry), 1);
      },
    },
  };
  return { deps, writes, map };
}

const photo = { profileId: ID, url: OLD };

describe("shrinkPhoto", () => {
  it("uploads, records the way back, then moves the row, and keeps the original", async () => {
    const { deps, writes, map } = fakes();
    await expect(shrinkPhoto(photo, deps)).resolves.toEqual({
      kind: "shrunk",
      beforeBytes: 100,
      afterBytes: 10,
    });
    expect(writes).toEqual(["upload", "record", `swap ${OLD} ${NEW}`]);
    expect(map).toEqual([{ profileId: ID, oldUrl: OLD, newUrl: NEW }]);
  });

  it("writes nothing on a dry run", async () => {
    const { deps, writes } = fakes();
    await expect(shrinkPhoto(photo, { ...deps, rollback: null })).resolves.toMatchObject({
      kind: "would_shrink",
    });
    expect(writes).toEqual([]);
  });

  it("skips a photo that is already small, so a re-run changes nothing", async () => {
    const { deps, writes } = fakes({ side: 256 });
    await expect(shrinkPhoto(photo, deps)).resolves.toMatchObject({ kind: "already_small" });
    expect(writes).toEqual([]);
  });

  it("removes only its own upload when the member changed their photo meanwhile", async () => {
    const { deps, writes, map } = fakes({ rowMoved: true });
    await expect(shrinkPhoto(photo, deps)).resolves.toMatchObject({ kind: "changed_meanwhile" });
    expect(writes.at(-1)).toBe(`remove ${NEW}`);
    expect(map).toEqual([]);
  });

  it("leaves the row alone when the way back cannot be recorded", async () => {
    const { deps, writes } = fakes({ fail: "record" });
    await expect(shrinkPhoto(photo, deps)).rejects.toThrow("disk full");
    expect(writes).toEqual(["upload", `remove ${NEW}`]);
  });

  it("keeps the new photo and its entry when the row write has an unknown outcome", async () => {
    const { deps, writes, map } = fakes({ fail: "swap" });
    await expect(shrinkPhoto(photo, deps)).rejects.toThrow("network");
    expect(writes).toEqual(["upload", "record"]);
    expect(map).toHaveLength(1);
  });
});

describe("restorePhoto", () => {
  const entry = { profileId: ID, oldUrl: OLD, newUrl: NEW };

  it("puts the old URL back only where the row still holds the new one", async () => {
    const { deps, writes } = fakes();
    await expect(restorePhoto(entry, deps.profiles)).resolves.toBe("restored");
    expect(writes).toEqual([`swap ${NEW} ${OLD}`]);
  });

  it("reports a member who has changed their photo since", async () => {
    const { deps } = fakes({ rowMoved: true });
    await expect(restorePhoto(entry, deps.profiles)).resolves.toBe("changed_meanwhile");
  });
});
