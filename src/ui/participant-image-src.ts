/**
 * Which urls to try for a logo or headshot, best first. ESPN stores 500px logos and 600px
 * headshots, many times what we draw, and its image combiner resizes them on their own CDN (so
 * no Vercel image transformation is spent, see ADR-011). The combiner is undocumented, so the
 * original always stays in the list as the fallback.
 */
const ESPN_HOST = "a.espncdn.com";

/** Phones draw at 3 device pixels per CSS pixel. */
const DENSITY = 3;

export function participantImageSources(src: string, cssPx: number): string[] {
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return [src];
  }
  const resizable =
    url.protocol === "https:" &&
    url.host === ESPN_HOST &&
    url.pathname.startsWith("/i/") &&
    url.search === "";
  if (!resizable) return [src];
  // Height only: asking for a width too makes ESPN return a square and squashes headshots.
  const params = new URLSearchParams({ img: url.pathname, h: String(cssPx * DENSITY) });
  return [`https://${ESPN_HOST}/combiner/i?${params}`, src];
}
