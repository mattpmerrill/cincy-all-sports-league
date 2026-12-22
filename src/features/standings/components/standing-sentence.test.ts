import { describe, expect, it } from "vitest";
import { standingSentence } from "./standing-sentence";

const rival = (name: string, gap: number, others = 0) => ({ name, gap, others });
const say = (input: Partial<Parameters<typeof standingSentence>[0]>) =>
  standingSentence({ ahead: null, behind: null, levelWith: [], ...input });

describe("standingSentence", () => {
  it("names both neighbors in the middle of the table", () => {
    expect(say({ ahead: rival("Sweet Rolls", 3.4), behind: rival("Team Love", 1.2) })).toBe(
      "3.4 pts behind Sweet Rolls, 1.2 ahead of Team Love",
    );
  });

  it("covers the leader and last place", () => {
    expect(say({ behind: rival("Coop Doggies", 6.8) })).toBe("Leading by 6.8 over Coop Doggies");
    expect(say({ ahead: rival("Papie", 1) })).toBe("1 pt behind Papie");
  });

  it("says who a tied team is level with, and what is still to chase", () => {
    const behind = rival("Team Love", 2);
    expect(say({ levelWith: ["Papie"], behind })).toBe("Level with Papie for the lead");
    expect(say({ levelWith: ["Papie", "MumMums", "JV Jibby"], ahead: rival("Sher Bear", 3) })).toBe(
      "Level with Papie and 2 others, 3 pts behind Sher Bear",
    );
    expect(say({ levelWith: ["Papie"] })).toBe("Level with Papie");
  });

  it("counts a tied group on either side", () => {
    expect(say({ ahead: rival("Papie", 3, 1), behind: rival("MumMums", 2, 2) })).toBe(
      "3 pts behind Papie and 1 other, 2 ahead of MumMums and 2 others",
    );
  });

  it("has something to say in a one-team league", () => {
    expect(say({})).toBe("The only team in the league so far");
  });
});
