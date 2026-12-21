import { describe, expect, it } from "vitest";
import { standingGaps } from "./standing-gaps";

const table = (...totals: [string, number][]) =>
  totals.map(([teamId, total]) => ({ teamId, total }));

const gaps = (rows: ReturnType<typeof table>, teamId: string) => {
  const found = standingGaps(rows, teamId);
  if (!found) throw new Error(`${teamId} is not on the table`);
  const side = (n: typeof found.ahead) => (n ? [n.team.teamId, n.gap, n.others] : null);
  return {
    ahead: side(found.ahead),
    behind: side(found.behind),
    levelWith: found.levelWith.map((t) => t.teamId),
  };
};

describe("standingGaps", () => {
  it("finds the nearest team on each side and the points between them", () => {
    const rows = table(["a", 30], ["b", 25.4], ["c", 22], ["d", 20.8], ["e", 10]);
    expect(gaps(rows, "c")).toEqual({
      ahead: ["b", 3.4, 0],
      behind: ["d", 1.2, 0],
      levelWith: [],
    });
  });

  it("has nobody ahead of the leader and nobody behind last place", () => {
    const rows = table(["a", 30], ["b", 23.2], ["c", 10]);
    expect(gaps(rows, "a")).toEqual({ ahead: null, behind: ["b", 6.8, 0], levelWith: [] });
    expect(gaps(rows, "c")).toEqual({ ahead: ["b", 13.2, 0], behind: null, levelWith: [] });
  });

  it("reports a tie at the top as level, with the chaser behind", () => {
    const rows = table(["a", 25.4], ["b", 25.4], ["c", 25.4], ["d", 22.4]);
    expect(gaps(rows, "b")).toEqual({ ahead: null, behind: ["d", 3, 0], levelWith: ["a", "c"] });
  });

  it("names the adjacent member of a tied group and counts the rest", () => {
    const rows = table(["a", 30], ["b", 30], ["c", 20], ["d", 20], ["e", 15], ["f", 15]);
    expect(gaps(rows, "c")).toEqual({
      ahead: ["b", 10, 1],
      behind: ["e", 5, 1],
      levelWith: ["d"],
    });
  });

  it("has no neighbors in a one-team league", () => {
    expect(gaps(table(["a", 12]), "a")).toEqual({ ahead: null, behind: null, levelWith: [] });
  });

  it("is level across float dust instead of showing a gap of 0", () => {
    const rows = table(["a", 0.1 + 0.2], ["b", 0.3], ["c", 0.1]);
    expect(gaps(rows, "b")).toEqual({ ahead: null, behind: ["c", 0.2, 0], levelWith: ["a"] });
  });

  it("is level when two totals print the same number", () => {
    const rows = table(["a", 10.004], ["b", 10.001]);
    expect(gaps(rows, "b")).toEqual({ ahead: null, behind: null, levelWith: ["a"] });
  });

  it("rounds a gap to the printed decimals", () => {
    expect(gaps(table(["a", 25.4], ["b", 22]), "b").ahead).toEqual(["a", 3.4, 0]);
    expect(gaps(table(["a", 0.02], ["b", 0.01]), "b").ahead).toEqual(["a", 0.01, 0]);
  });

  it("returns null for a team that is not on the table", () => {
    expect(standingGaps(table(["a", 1]), "z")).toBeNull();
  });
});
