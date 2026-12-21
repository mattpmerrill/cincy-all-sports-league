# ADR-011: Images arrive at the size they are drawn, without Vercel image optimization

Status: accepted (2026-12-21)

## Context

`images.unoptimized` is on in `next.config.ts` on purpose: Vercel image transformations are a quota
shared by every project on the account, and the owner turned them off for this app on 2026-10-04.
Every image therefore reaches the browser as stored, and images had become the heaviest thing on the
site. ESPN's logos are 500px and its headshots 600x436 (20 to 245 KB each), drawn at 36, 56 or 80
CSS px; the Week page alone pulled 5.7 MB of them. Member photos were stored at 512px (70 to 156 KB
each) and are never drawn above 80 CSS px.

## Decision

**ESPN images: ESPN resizes them.** `ui/participant-image-src.ts` turns an `a.espncdn.com/i/...` url
into `a.espncdn.com/combiner/i?img=<path>&h=<3x the CSS px>`. Height only: asking for a width too
returns a square and squashes headshots. Only that exact host and path, over https with no query,
is rewritten. `ParticipantImage` tries the resized url, then the original, then initials.

**Member photos: stored smaller.** The browser crops to 256px (`AVATAR_PIXELS`, enough for the 80px
slot on a 3x phone) at JPEG quality 0.82 before uploading. The server's limits are unchanged.

**Photos already stored: a one-off script.** `pnpm avatars:shrink` is a dry run unless told to
write. For each larger upload it stores a new object, records the old and new URLs in a rollback
file, then repoints the profile only if the row still holds the old URL. It never deletes or
overwrites an original, and `--rollback` puts the old URLs back under the same kind of guard.

Not chosen: turning optimization back on (the quota), a resizing route or storage transformations of
our own (a service to run or pay for, to do what ESPN already does), and copying ESPN's images into
our storage (a sync to maintain for files we do not own).

## Consequences

- ESPN's combiner is undocumented and can change or disappear without notice. The original url is
  always the fallback, so the failure mode is heavier pages plus one failed request per image, not
  missing pictures. Nothing alerts us when that happens.
- Each new size asked of `ParticipantImage` is a new url on ESPN's CDN. Responses are cached for a
  day.
- The photo limit is enforced by the app's own editor. The server still accepts any image under
  `AVATAR_MAX_BYTES`, so a hand-built request can store a larger one.
- A larger photo slot than 80 CSS px needs a larger `AVATAR_PIXELS`, and photos stored at 256px
  cannot be scaled back up.
- A shrunk member's original stays in storage until they next change or remove their photo, when the
  app's usual cleanup deletes everything else in their folder. After that there is nothing to roll
  back to, and `--rollback` skips them because their row has moved on.
- The script writes straight to the database, so pages serving the cached league read can show the
  old URL for up to 10 minutes. The original still exists, so nothing breaks.
