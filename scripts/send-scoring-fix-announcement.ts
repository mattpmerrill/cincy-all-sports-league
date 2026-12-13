/** One-off: email every league member that the 2026-12-13 scoring bug is fixed. Modes: see announcement-runner.ts. */
import { renderScoringFixEmail } from "../src/features/announcements/email/render";
import { SCORING_FIX_SUBJECT } from "../src/features/announcements/email/scoring-fix-email";
import { runAnnouncement } from "./announcement-runner";

runAnnouncement({
  campaign: "announce-scoring-fix-2026-12-13",
  subject: SCORING_FIX_SUBJECT,
  render: renderScoringFixEmail,
});
