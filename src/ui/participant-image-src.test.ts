import { describe, expect, it } from "vitest";
import { participantImageSources } from "./participant-image-src";

const LOGO = "https://a.espncdn.com/i/teamlogos/nba/500/atl.png";
const HEADSHOT = "https://a.espncdn.com/i/headshots/golf/players/full/5539.png";

describe("participantImageSources", () => {
  it.each([
    [36, 108],
    [56, 168],
    [80, 240],
  ])("asks for 3x the height of a %ipx slot, then falls back to the original", (px, height) => {
    expect(participantImageSources(LOGO, px)).toEqual([
      `https://a.espncdn.com/combiner/i?img=%2Fi%2Fteamlogos%2Fnba%2F500%2Fatl.png&h=${height}`,
      LOGO,
    ]);
  });

  it("sends a headshot no width, so ESPN keeps its shape", () => {
    const [resized = "", original] = participantImageSources(HEADSHOT, 56);
    const params = new URL(resized).searchParams;
    expect(params.get("img")).toBe("/i/headshots/golf/players/full/5539.png");
    expect([...params.keys()]).toEqual(["img", "h"]);
    expect(original).toBe(HEADSHOT);
  });

  it.each([
    ["another host", "https://example.com/i/teamlogos/nba/500/atl.png"],
    ["a look-alike host", "https://a.espncdn.com.evil.test/i/teamlogos/nba/500/atl.png"],
    ["another port", "https://a.espncdn.com:8443/i/teamlogos/nba/500/atl.png"],
    ["another path", "https://a.espncdn.com/photo/2026/atl.png"],
    ["a url with a query", `${LOGO}?w=50`],
    ["plain http", "http://a.espncdn.com/i/teamlogos/nba/500/atl.png"],
    ["a relative path", "/i/teamlogos/nba/500/atl.png"],
    ["garbage", "not a url"],
    ["an empty string", ""],
  ])("leaves %s alone", (_label, src) => {
    expect(participantImageSources(src, 36)).toEqual([src]);
  });
});
