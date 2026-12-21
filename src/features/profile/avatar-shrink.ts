/**
 * Shrinks photos stored before AVATAR_PIXELS came down (ADR-011). The order of the writes is the
 * point: a new object, then the rollback record, then the row, and the original is never touched.
 * Run by scripts/shrink-avatars.ts, which supplies the image library, the network and the file.
 */
import { z } from "zod";
import type { AvatarsRepository } from "@/data/avatars.repository";
import type { Profile, ProfilesRepository } from "@/data/profiles.repository";
import { AVATAR_PIXELS } from "./avatar";

export const rollbackFileSchema = z.array(
  z.object({ profileId: z.guid(), oldUrl: z.url(), newUrl: z.url() }),
);
export type RollbackEntry = z.infer<typeof rollbackFileSchema>[number];

export type StoredPhoto = { profileId: string; url: string };

/** The members whose photo is an upload of ours; Google photos and initials are left alone. */
export function uploadedPhotos(
  profiles: readonly Pick<Profile, "id" | "avatarUrl">[],
  isUploaded: AvatarsRepository["isUploaded"],
): StoredPhoto[] {
  return profiles.flatMap(({ id, avatarUrl }) =>
    avatarUrl && isUploaded(avatarUrl) ? [{ profileId: id, url: avatarUrl }] : [],
  );
}

export const needsShrinking = ({ width, height }: { width: number; height: number }) =>
  Math.max(width, height) > AVATAR_PIXELS;

export type ShrinkDeps = {
  profiles: Pick<ProfilesRepository, "swapAvatarUrl">;
  avatars: Pick<AvatarsRepository, "upload" | "remove">;
  download: (url: string) => Promise<ArrayBuffer>;
  measure: (bytes: ArrayBuffer) => Promise<{ width: number; height: number }>;
  resize: (bytes: ArrayBuffer) => Promise<ArrayBuffer>;
  /** Null for a dry run. Both calls must be on disk when they return. */
  rollback: {
    add: (entry: RollbackEntry) => void;
    drop: (entry: RollbackEntry) => void;
  } | null;
};

export type ShrinkOutcome =
  | { kind: "already_small"; beforeBytes: number }
  | {
      kind: "would_shrink" | "shrunk" | "changed_meanwhile";
      beforeBytes: number;
      afterBytes: number;
    };

export async function shrinkPhoto(
  { profileId, url }: StoredPhoto,
  { profiles, avatars, download, measure, resize, rollback }: ShrinkDeps,
): Promise<ShrinkOutcome> {
  const original = await download(url);
  const beforeBytes = original.byteLength;
  if (!needsShrinking(await measure(original))) return { kind: "already_small", beforeBytes };

  const small = await resize(original);
  const sizes = { beforeBytes, afterBytes: small.byteLength };
  if (!rollback) return { kind: "would_shrink", ...sizes };

  const newUrl = await avatars.upload(profileId, small, "image/jpeg");
  const entry = { profileId, oldUrl: url, newUrl };
  try {
    // Recorded before the row moves: a crash in between leaves a harmless extra entry, never a
    // moved row with no way back.
    rollback.add(entry);
  } catch (error) {
    await avatars.remove(newUrl);
    throw error;
  }
  // If this throws we cannot know whether the row moved, so the new object and its entry stay.
  if (await profiles.swapAvatarUrl(profileId, url, newUrl)) return { kind: "shrunk", ...sizes };

  await avatars.remove(newUrl);
  rollback.drop(entry);
  return { kind: "changed_meanwhile", ...sizes };
}

/** Puts an old URL back, unless the member has changed their photo since. */
export async function restorePhoto(
  { profileId, oldUrl, newUrl }: RollbackEntry,
  profiles: Pick<ProfilesRepository, "swapAvatarUrl">,
): Promise<"restored" | "changed_meanwhile"> {
  return (await profiles.swapAvatarUrl(profileId, newUrl, oldUrl))
    ? "restored"
    : "changed_meanwhile";
}
