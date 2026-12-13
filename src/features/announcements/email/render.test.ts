import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FREE_AGENTS_NOTES, FREE_AGENTS_STEPS } from "./free-agents-launch-email";
import { ANDROID_STEPS, HOME_SCREEN_TIPS, IPHONE_STEPS, imageUrl } from "./home-screen-email";
import { PRODUCT_UPDATE_FEATURES, shotUrl } from "./product-update-email";
import { PUSH_ALERT_TYPES, PUSH_ALERTS_NOTES, PUSH_ALERTS_STEPS } from "./push-alerts-launch-email";
import {
  renderFreeAgentsLaunchEmail,
  renderHomeScreenEmail,
  renderProductUpdateEmail,
  renderPushAlertsLaunchEmail,
  renderScoringFixEmail,
  renderTradesLaunchEmail,
} from "./render";
import { SCORING_FIX_COPY, SCORING_FIX_PREHEADER, SCORING_FIX_SUBJECT } from "./scoring-fix-email";

const siteUrl = "https://www.cincysports.xyz";

describe("renderTradesLaunchEmail", () => {
  it("links the banner, the Trades area and the rules from the site", async () => {
    const { html, text } = await renderTradesLaunchEmail({
      displayName: "Coop",
      hasTeam: true,
      siteUrl,
    });
    expect(html).toContain(`${siteUrl}/email/trades-live.gif`);
    expect(html).toContain(`href="${siteUrl}/trades"`);
    expect(html).toContain("Hi Coop,");
    expect(text).toContain(`Make your first trade: ${siteUrl}/trades`);
    expect(html).not.toContain("Claim it on your profile");
  });

  it("tells a member without a team to claim one first, in both versions", async () => {
    const { html, text } = await renderTradesLaunchEmail({
      displayName: "Sam",
      hasTeam: false,
      siteUrl,
    });
    expect(html).toContain("Claim it on your profile");
    expect(text).toContain(`${siteUrl}/me`);
  });

  it("keeps human copy free of em dashes", async () => {
    const { html, text } = await renderTradesLaunchEmail({
      displayName: "Coop",
      hasTeam: false,
      siteUrl,
    });
    expect(html).not.toContain("—");
    expect(text).not.toContain("—");
  });
});

describe("renderFreeAgentsLaunchEmail", () => {
  it("points the button and the rules link at the live site, in both versions", async () => {
    const { html, text } = await renderFreeAgentsLaunchEmail({
      displayName: "Coop",
      hasTeam: true,
      siteUrl,
    });
    expect(html).toContain(`href="${siteUrl}/free-agents"`);
    expect(html).toContain(`href="${siteUrl}/rules"`);
    expect(html).toContain("Hi Coop,");
    expect(text).toContain(`Make your first move: ${siteUrl}/free-agents`);
    expect(html).not.toContain("Claim it on your profile");
  });

  it("carries every step and note in both versions, from the one source", async () => {
    const { html, text } = await renderFreeAgentsLaunchEmail({
      displayName: "Coop",
      hasTeam: true,
      siteUrl,
    });
    // Attribute-safe: react-email escapes quotes in text nodes, so compare on words without them.
    const plain = (value: string) => value.replace(/["'\u2019]/g, "");
    const htmlPlain = plain(html.replace(/&(?:quot|#x27|#39);/g, ""));
    for (const step of FREE_AGENTS_STEPS) {
      expect(htmlPlain).toContain(plain(step.title));
      expect(text).toContain(step.title);
    }
    for (const note of FREE_AGENTS_NOTES) {
      expect(text).toContain(note);
    }
  });

  it("tells a member without a team to claim one first, in both versions", async () => {
    const { html, text } = await renderFreeAgentsLaunchEmail({
      displayName: "Sam",
      hasTeam: false,
      siteUrl,
    });
    expect(html).toContain("Claim it on your profile");
    expect(text).toContain(`${siteUrl}/me`);
  });

  it("keeps human copy free of em dashes and the old waiver wording", async () => {
    const { html, text } = await renderFreeAgentsLaunchEmail({
      displayName: "Coop",
      hasTeam: false,
      siteUrl,
    });
    for (const output of [html, text]) {
      expect(output).not.toContain("\u2014");
      expect(output).not.toContain("\u2013");
      expect(output.toLowerCase()).not.toContain("waiver");
    }
  });
});

describe("renderHomeScreenEmail", () => {
  const props = { displayName: "Coop", siteUrl };
  const steps = [...IPHONE_STEPS, ...ANDROID_STEPS];

  it("links a hosted picture for the hero and every step, each with alt text", async () => {
    const { html } = await renderHomeScreenEmail(props);
    expect(html).toContain(imageUrl(siteUrl, "hero"));
    for (const step of steps) {
      expect(html).toContain(imageUrl(siteUrl, step.image));
      expect(step.alt.length).toBeGreaterThan(10);
    }
  });

  it("only links pictures that exist in public/email, so nobody gets a broken image", () => {
    const files = ["hero", ...steps.map((s) => s.image)].map((id) =>
      path.join(process.cwd(), "public/email", `home-screen-${id}.png`),
    );
    expect(files.filter((file) => !existsSync(file))).toEqual([]);
  });

  it("writes every step and tip out in the plain-text version too", async () => {
    const { text } = await renderHomeScreenEmail(props);
    for (const step of steps) expect(text).toContain(step.title);
    for (const tip of HOME_SCREEN_TIPS) expect(text).toContain(tip.lead);
    expect(text).toContain("PUSH ALERTS ARE LIVE");
    expect(text).toContain(`Open Cincy's League: ${siteUrl}`);
  });

  it("keeps human copy free of em dashes, in both versions", async () => {
    const { html, text } = await renderHomeScreenEmail(props);
    for (const output of [html, text]) {
      expect(output).not.toContain("\u2014");
      expect(output).not.toContain("\u2013");
    }
  });
});

describe("renderPushAlertsLaunchEmail", () => {
  it("points the button at the profile page, where the Alerts section lives", async () => {
    const { html, text } = await renderPushAlertsLaunchEmail({
      displayName: "Coop",
      hasTeam: true,
      siteUrl,
    });
    expect(html).toContain(`href="${siteUrl}/me"`);
    expect(html).toContain("Hi Coop,");
    expect(text).toContain(`Turn on alerts: ${siteUrl}/me`);
    expect(html).not.toContain("Claim it on your profile");
  });

  it("names every alert type and every step, in both versions", async () => {
    const { html, text } = await renderPushAlertsLaunchEmail({
      displayName: "Coop",
      hasTeam: true,
      siteUrl,
    });
    const plain = (value: string) =>
      value.replace(/["'\u2019]/g, "").replace(/&(?:quot|#x27|#39);/g, "");
    for (const item of [...PUSH_ALERT_TYPES, ...PUSH_ALERTS_STEPS]) {
      expect(plain(html)).toContain(plain(item.title));
      expect(text).toContain(item.title);
    }
    for (const note of PUSH_ALERTS_NOTES) expect(text).toContain(note.lead);
  });

  it("tells a member without a team to claim one first, in both versions", async () => {
    const { html, text } = await renderPushAlertsLaunchEmail({
      displayName: "Sam",
      hasTeam: false,
      siteUrl,
    });
    expect(html).toContain("Claim it on your profile");
    expect(text).toContain(`${siteUrl}/me`);
  });

  it("does not claim more than has been checked, and keeps human copy free of em dashes", async () => {
    const { html, text } = await renderPushAlertsLaunchEmail({
      displayName: "Coop",
      hasTeam: false,
      siteUrl,
    });
    for (const output of [html, text]) {
      expect(output).not.toContain("\u2014");
      expect(output).not.toContain("\u2013");
      expect(output.toLowerCase()).not.toContain("coming soon");
    }
    // Only iPhone and desktop Chrome have been verified; Android and other browsers are "should work".
    expect(text).toContain("should work too");
  });
});

describe("renderProductUpdateEmail", () => {
  it("lists every feature, calls out Papi, and links the Week tab in both versions", async () => {
    const { html, text } = await renderProductUpdateEmail({
      displayName: "Coop",
      hasTeam: true,
      siteUrl,
    });
    for (const title of ["The Week tab", "Team records", "Head to head", "A new slide-out menu"]) {
      expect(html).toContain(title);
      expect(text).toContain(title);
    }
    expect(html).toContain("Hi Coop,");
    expect(html).toContain("Papi");
    expect(text).toContain("Papi");
    expect(html).toContain(`href="${siteUrl}/week"`);
    for (const f of PRODUCT_UPDATE_FEATURES) {
      expect(html).toContain(shotUrl(siteUrl, f.shot.image));
      expect(existsSync(path.join("public/email", `product-update-${f.shot.image}.png`))).toBe(
        true,
      );
    }
    expect(text).toContain(`See this week: ${siteUrl}/week`);
    expect(html).not.toContain("Claim it on your profile");
  });

  it("tells a member without a team to claim one, and keeps copy free of em dashes", async () => {
    const { html, text } = await renderProductUpdateEmail({
      displayName: "Sam",
      hasTeam: false,
      siteUrl,
    });
    expect(html).toContain("Claim it on your profile");
    expect(text).toContain(`${siteUrl}/me`);
    expect(html).not.toContain("\u2014");
    expect(text).not.toContain("\u2014");
  });
});

describe("renderScoringFixEmail", () => {
  const props = { displayName: "Sam", hasTeam: true, siteUrl };
  // The HTML escapes quotes and apostrophes in text nodes; compare on what a reader sees.
  const readable = (html: string) =>
    html
      .replace(/&quot;/g, '"')
      .replace(/&#x27;|&#39;/g, "'")
      .replace(/&amp;/g, "&");

  it("uses the agreed subject", () => {
    expect(SCORING_FIX_SUBJECT).toBe("Scoring bug fixed: your college football points are back");
  });

  it("headlines the bug, not the scores, so it cannot be read as rigged", async () => {
    const { html } = await renderScoringFixEmail(props);
    expect(html).toContain("Scoring bug fixed");
    expect(html).not.toContain("Scores are fixed");
  });

  it("greets by name and carries every section heading and bullet in both versions", async () => {
    const { html, text } = await renderScoringFixEmail(props);
    const shown = readable(html);
    expect(shown).toContain("Hi Sam,");
    expect(text).toContain("Hi Sam,");
    expect(shown).toContain(SCORING_FIX_COPY.intro);
    expect(text).toContain(SCORING_FIX_COPY.intro);
    expect(shown).toContain(SCORING_FIX_COPY.closing);
    expect(text).toContain(SCORING_FIX_COPY.closing);
    expect(SCORING_FIX_COPY.sections).toHaveLength(3);
    for (const section of SCORING_FIX_COPY.sections) {
      expect(shown).toContain(section.heading);
      expect(text).toContain(section.heading.toUpperCase());
      for (const bullet of section.bullets) {
        expect(shown).toContain(bullet);
        expect(text).toContain(`* ${bullet}`);
      }
    }
  });

  it("does not claim every sport is pinned to the regular season, in either version", async () => {
    const { html, text } = await renderScoringFixEmail(props);
    const bullet =
      "The app now asks ESPN for the regular season by name, so the same switch cannot bite basketball in March or the NFL in January.";
    expect(readable(html)).toContain(bullet);
    expect(text).toContain(`* ${bullet}`);
    expect(text).not.toContain("in every sport");
  });

  it("links the standings from the button and the feed from the questions line", async () => {
    const { html, text } = await renderScoringFixEmail(props);
    expect(html).toContain(`href="${siteUrl}"`);
    expect(html).toContain("See the standings");
    expect(html).toContain(`href="${siteUrl}/feed"`);
    expect(html).toContain("Ask in the league feed");
    expect(text).toContain(`See the standings: ${siteUrl}`);
    expect(text).toContain(`Questions? Ask in the league feed: ${siteUrl}/feed`);
  });

  it("never nudges to claim a team, whether or not the member has one", async () => {
    for (const hasTeam of [true, false]) {
      const { html, text } = await renderScoringFixEmail({ ...props, hasTeam });
      expect(html).not.toContain("Claim it on your profile");
      expect(text).not.toContain(`${siteUrl}/me`);
    }
  });

  it("closes with the one-time announcement sentence the other emails use", async () => {
    const { html, text } = await renderScoringFixEmail(props);
    const sentence =
      "You're getting this one-time announcement because you have an account with Cincy's All-Sports League.";
    expect(readable(html)).toContain(sentence);
    expect(text).toContain(sentence);
  });

  it("keeps the subject, preheader, HTML and text free of em dashes", async () => {
    const { html, text } = await renderScoringFixEmail(props);
    for (const output of [SCORING_FIX_SUBJECT, SCORING_FIX_PREHEADER, html, text]) {
      expect(output).not.toContain("\u2014");
    }
  });
});
