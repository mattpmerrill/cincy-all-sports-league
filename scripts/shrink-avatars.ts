/**
 * One-off: shrink member photos that were stored before the app started saving them at
 * AVATAR_PIXELS (ADR-011). Modes (`pnpm avatars:shrink ...`):
 *
 *   (no flags)                          dry run: what would shrink and to what size, no writes
 *   --write --rollback-file <path>      shrinks, recording old and new URLs in the JSON file
 *   --rollback <path>                   puts the old URLs from that file back
 *
 * A shrunk photo is a new object; the original is never deleted or overwritten here. Re-running is
 * safe: small photos are skipped, and both writes only touch a row that still holds the URL they
 * expect. Keep the rollback file outside the repo. A member's next photo change or removal cleans
 * out their folder, original included, after which their entry no longer applies.
 *
 * Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY from the environment (pnpm loads
 * .env.local via --env-file). The secret key bypasses RLS, so the target project is printed before
 * anything is read or written. Members are shown by short id only.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { z } from "zod";
import { createAvatarsRepository } from "../src/data/avatars.repository";
import type { Database } from "../src/data/database.types";
import { createProfilesRepository } from "../src/data/profiles.repository";
import { AVATAR_JPEG_QUALITY, AVATAR_PIXELS } from "../src/features/profile/avatar";
import {
  restorePhoto,
  rollbackFileSchema,
  shrinkPhoto,
  uploadedPhotos,
  type ShrinkDeps,
} from "../src/features/profile/avatar-shrink";

const TIMEOUT_MS = 30_000;

const env = z
  .object({
    NEXT_PUBLIC_SUPABASE_URL: z.url(),
    SUPABASE_SECRET_KEY: z.string().min(1),
  })
  .parse(process.env);

const flags = z
  .object({
    write: z.boolean().default(false),
    "rollback-file": z.string().min(1).optional(),
    rollback: z.string().min(1).optional(),
  })
  .refine((f) => !f.write || f["rollback-file"], "--write needs --rollback-file <path>")
  .refine((f) => f.write || !f["rollback-file"], "--rollback-file only goes with --write")
  .refine((f) => !f.rollback || !f.write, "Use --write or --rollback, not both");

function fail(reason: string): never {
  console.error(reason);
  process.exit(1);
}

function readFlags() {
  const { values } = parseArgs({
    options: {
      write: { type: "boolean" },
      "rollback-file": { type: "string" },
      rollback: { type: "string" },
    },
    strict: true,
  });
  const parsed = flags.safeParse(values);
  if (!parsed.success) fail(parsed.error.issues.map((i) => i.message).join("\n"));
  return parsed.data;
}

const readMap = (path: string) => rollbackFileSchema.parse(JSON.parse(readFileSync(path, "utf8")));

/** Appends to any earlier map, and rewrites the file atomically on every change. */
function openRollbackMap(path: string): NonNullable<ShrinkDeps["rollback"]> {
  const entries = existsSync(path) ? readMap(path) : [];
  const save = () => {
    writeFileSync(`${path}.tmp`, `${JSON.stringify(entries, null, 2)}\n`);
    renameSync(`${path}.tmp`, path);
  };
  // Fails here, before any upload, when the path cannot be written.
  save();
  return {
    add(entry) {
      entries.push(entry);
      save();
    },
    drop(entry) {
      entries.splice(entries.indexOf(entry), 1);
      save();
    },
  };
}

async function download(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`download failed with HTTP ${response.status}`);
  return response.arrayBuffer();
}

async function measure(bytes: ArrayBuffer) {
  const { width, height } = await sharp(bytes).metadata();
  return { width, height };
}

async function resize(bytes: ArrayBuffer): Promise<ArrayBuffer> {
  const out = await sharp(bytes)
    .autoOrient()
    .resize({ width: AVATAR_PIXELS, height: AVATAR_PIXELS, fit: "inside" })
    .flatten({ background: "white" })
    .jpeg({ quality: Math.round(AVATAR_JPEG_QUALITY * 100) })
    .toBuffer();
  return new Uint8Array(out).buffer;
}

const shortId = (id: string) => id.slice(0, 8);
const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;
const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function main() {
  const args = readFlags();
  console.log(`Project: ${new URL(env.NEXT_PUBLIC_SUPABASE_URL).host}`);

  const db = createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) =>
        fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(TIMEOUT_MS) }),
    },
  });
  const profiles = createProfilesRepository(db);
  const avatars = createAvatarsRepository(db);
  let failed = 0;

  if (args.rollback) {
    // Newest first, so a photo that was shrunk twice walks all the way back.
    for (const entry of readMap(args.rollback).reverse()) {
      try {
        const outcome = await restorePhoto(entry, profiles);
        const note = outcome === "restored" ? "restored" : "skipped, photo changed since";
        console.log(`${shortId(entry.profileId)}: ${note}`);
      } catch (error) {
        failed++;
        console.error(`${shortId(entry.profileId)}: FAILED (${reasonOf(error)})`);
      }
    }
  } else {
    const photos = uploadedPhotos(await profiles.list(), avatars.isUploaded);
    console.log(`${photos.length} uploaded photos.`);
    const rollback =
      args.write && args["rollback-file"] ? openRollbackMap(args["rollback-file"]) : null;
    const deps = { profiles, avatars, download, measure, resize, rollback };

    for (const photo of photos) {
      try {
        const outcome = await shrinkPhoto(photo, deps);
        const detail =
          outcome.kind === "already_small"
            ? `${kb(outcome.beforeBytes)}, already small, skipped`
            : `${kb(outcome.beforeBytes)} -> ${kb(outcome.afterBytes)}, ${
                {
                  would_shrink: "would shrink",
                  shrunk: "shrunk",
                  changed_meanwhile: "skipped, photo changed meanwhile",
                }[outcome.kind]
              }`;
        console.log(`${shortId(photo.profileId)}: ${detail}`);
      } catch (error) {
        failed++;
        console.error(`${shortId(photo.profileId)}: FAILED (${reasonOf(error)})`);
      }
    }
    if (!args.write) console.log("Dry run. Nothing written. Add --write --rollback-file <path>.");
  }

  if (failed > 0) {
    console.error(`${failed} failed.`);
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(reasonOf(error));
  process.exitCode = 1;
});
