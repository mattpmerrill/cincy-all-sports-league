import { describe, expect, it } from "vitest";
import { FREE_AGENT_MESSAGES, moveWarning, pickupLockLabel, pickupLockedMessage } from "./messages";

describe("moveWarning", () => {
  const none = { listings: 0, offersReceived: 0, offersMade: 0 };

  it("says nothing when no trade is touched", () => {
    expect(moveWarning("Texas Rangers", none)).toBeNull();
  });

  it("names the listing, the offers on it and the mover's own offers separately", () => {
    expect(moveWarning("Texas Rangers", { listings: 1, offersReceived: 2, offersMade: 1 })).toBe(
      "This also cancels 1 trade listing that includes Texas Rangers (and the 2 offers on it) and withdraws your 1 offer that gives Texas Rangers.",
    );
  });

  it("leaves out zero parts and agrees the grammar with each count", () => {
    expect(moveWarning("Texas Rangers", { ...none, listings: 1 })).toBe(
      "This also cancels 1 trade listing that includes Texas Rangers.",
    );
    expect(moveWarning("Texas Rangers", { ...none, listings: 2, offersReceived: 1 })).toBe(
      "This also cancels 2 trade listings that include Texas Rangers (and the 1 offer on them).",
    );
    expect(moveWarning("Texas Rangers", { ...none, offersMade: 2 })).toBe(
      "This also withdraws your 2 offers that give Texas Rangers.",
    );
  });
});

describe("pickupLockedMessage", () => {
  it("says the team is playing and when pickups reopen", () => {
    expect(pickupLockedMessage("Iowa Hawkeyes", { state: "playing" })).toBe(
      "The Iowa Hawkeyes game is on right now. Pickups reopen an hour after it ends.",
    );
  });

  it("says the team just finished and that the result has to be scored first", () => {
    expect(pickupLockedMessage("Iowa Hawkeyes", { state: "settling" })).toBe(
      "The Iowa Hawkeyes game just ended. Pickups reopen an hour after the final, once the result is scored.",
    );
  });

  it("names no clock time, because the server cannot format one in the reader's zone", () => {
    for (const state of ["playing", "settling"] as const) {
      expect(pickupLockedMessage("Iowa Hawkeyes", { state })).not.toMatch(/\d|[ap]\.?m\b/i);
    }
  });

  it("has a generic form for the code, with no em dash", () => {
    expect(FREE_AGENT_MESSAGES.game_in_progress).toBe(
      "That team is playing or just finished a game. Pickups reopen an hour after the game ends.",
    );
  });
});

describe("pickupLockLabel", () => {
  it("is the short word a row shows in place of the Add button", () => {
    expect(pickupLockLabel({ state: "playing" })).toBe("Playing");
    expect(pickupLockLabel({ state: "settling" })).toBe("Just played");
  });
});
