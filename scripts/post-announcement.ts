/**
 * One-off: post a League announcement, a feed post that also pins to the top of the Standings page
 * until it expires (see "Announcements" in docs/architecture.md). Modes (`pnpm announce:post ...`):
 *
 *   --title "..." --body "..."            dry run: shows what would be posted, writes nothing
 *   --title "..." --body "..." --post     posts it
 *
 *   --pin-hours N    how long it stays pinned on Standings: default 72, 0 means feed only, max 336
 *
 * Posting is idempotent: if the newest announcement of the season already has this title and text,
 * nothing is written and the script says so, so a retried command never posts twice. Reads
 * NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY from the environment (pnpm loads .env.local via
 * --env-file). The secret key bypasses RLS, so the target project is printed before anything is
 * read or written, and the key is never printed.
 */
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "../src/data/database.types";
import { createMessagesRepository } from "../src/data/messages.repository";
import {
  ANNOUNCEMENT_TITLE_MAX_LENGTH,
  buildAnnouncementPost,
  isPinnedAnnouncement,
  MESSAGE_MAX_LENGTH,
  type Message,
} from "../src/domain/feed";

const MAX_PIN_HOURS = 336;
const DEFAULT_PIN_HOURS = 72;

const env = z
  .object({
    NEXT_PUBLIC_SUPABASE_URL: z.url(),
    SUPABASE_SECRET_KEY: z.string().min(1),
  })
  .parse(process.env);

const flags = z.object({
  title: z.string().min(1, "--title is required"),
  body: z.string().min(1, "--body is required"),
  "pin-hours": z.coerce
    .number()
    .int("--pin-hours must be a whole number")
    .min(0, "--pin-hours cannot be negative")
    .max(MAX_PIN_HOURS, `--pin-hours is at most ${MAX_PIN_HOURS} (14 days)`)
    .default(DEFAULT_PIN_HOURS),
  post: z.boolean().default(false),
});

function fail(reason: string): never {
  console.error(reason);
  process.exit(1);
}

function readFlags() {
  const { values } = parseArgs({
    options: {
      title: { type: "string" },
      body: { type: "string" },
      "pin-hours": { type: "string" },
      post: { type: "boolean" },
    },
    strict: true,
  });
  const parsed = flags.safeParse(values);
  if (!parsed.success) fail(parsed.error.issues.map((i) => i.message).join("\n"));
  return parsed.data;
}

function describeState(message: Message, now: Date): string {
  const payload = message.payload?.type === "announcement" ? message.payload : null;
  const pin = payload?.pinnedUntil ?? null;
  return [
    `  id:           ${message.id}`,
    `  posted:       ${message.createdAt}`,
    `  pinnedUntil:  ${pin ?? "never pinned"}`,
    `  pinned now:   ${isPinnedAnnouncement(message, now) ? "yes" : "no"}`,
  ].join("\n");
}

async function main() {
  const args = readFlags();
  const now = new Date();

  console.log(`Project: ${new URL(env.NEXT_PUBLIC_SUPABASE_URL).host}`);

  const built = buildAnnouncementPost({
    title: args.title,
    body: args.body,
    pinnedUntil:
      args["pin-hours"] === 0 ? null : new Date(now.getTime() + args["pin-hours"] * 3_600_000),
  });
  if (!built.ok) fail(`Cannot post: ${built.error.message}`);
  const { body, payload } = built.value;

  const db = createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const messages = createMessagesRepository(db);

  const seasonId = await messages.getActiveSeasonId();
  if (!seasonId) fail("There is no active season, so there is nowhere to post.");

  const latest = await messages.latestAnnouncement(seasonId);
  const duplicate =
    latest?.payload?.type === "announcement" &&
    latest.payload.title === payload.title &&
    latest.body === body;

  console.log(`Season: ${seasonId}`);
  console.log(`Title (${payload.title.length}/${ANNOUNCEMENT_TITLE_MAX_LENGTH}): ${payload.title}`);
  console.log(`Text (${body.length}/${MESSAGE_MAX_LENGTH}):\n${body}`);
  console.log(`pinnedUntil: ${payload.pinnedUntil ?? "never pinned (feed only)"}`);

  if (duplicate) {
    console.log(
      "Already posted: the newest announcement has this title and text. Nothing written.",
    );
    console.log(describeState(latest, now));
    return;
  }

  if (!args.post) {
    console.log("Dry run. Nothing written. Add --post to post it.");
    return;
  }

  await messages.insertLeague(seasonId, body, payload);
  const posted = await messages.latestAnnouncement(seasonId);
  console.log("Posted.");
  if (posted) console.log(describeState(posted, new Date()));
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
