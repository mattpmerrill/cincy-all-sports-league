/**
 * Dev tool: renders the "scores are fixed" email for a sample recipient into a directory so the
 * HTML can be opened in a browser and the plain text read. No environment, no network, no send.
 *
 *   pnpm tsx scripts/preview-announcement-email.ts <directory>
 *
 * Writes scoring-fix.html and scoring-fix.txt there (the directory is created if missing).
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { renderScoringFixEmail } from "../src/features/announcements/email/render";

async function main() {
  const target = process.argv[2];
  if (!target) throw new Error("Usage: pnpm tsx scripts/preview-announcement-email.ts <directory>");
  const dir = path.resolve(target);

  const { html, text } = await renderScoringFixEmail({
    displayName: "Sam",
    hasTeam: true,
    siteUrl: "https://www.cincysports.xyz",
  });
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "scoring-fix.html"), html);
  await writeFile(path.join(dir, "scoring-fix.txt"), `${text}\n`);
  console.log(`Wrote scoring-fix.html and scoring-fix.txt to ${dir}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
