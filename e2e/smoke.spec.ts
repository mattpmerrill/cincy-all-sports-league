import { expect, test } from "@playwright/test";

// Runs against E2E_BASE_URL (default http://localhost:3000). The league data must be seeded; for a
// local database load supabase/dev-results.sql first.

test("leaderboard renders all 20 teams", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("All-Sports League");
  await expect(page.getByRole("list", { name: "Standings" }).getByRole("listitem")).toHaveCount(20);
});

test("standings render with no announcement pinned", async ({ page }) => {
  // A database with no announcement shows no banner, and the page must not depend on one.
  await page.goto("/");
  await expect(page.getByRole("list", { name: "Standings" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("a team page shows its 11 picks", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("list", { name: "Standings" }).getByRole("link").first().click();
  await expect(page).toHaveURL(/\/teams\//);
  await expect(page.getByRole("region", { name: "Picks" }).getByRole("article")).toHaveCount(11);
});

test("a sport page ranks 20 picks", async ({ page }) => {
  await page.goto("/sports/nfl");
  await expect(
    page.getByRole("list", { name: /NFL picks, ranked/ }).getByRole("listitem"),
  ).toHaveCount(20);
});

test("rules page lists the scoring tables", async ({ page }) => {
  await page.goto("/rules");
  await expect(page.getByRole("heading", { level: 1, name: "Rules" })).toBeVisible();
  await expect(page.getByText("Super Bowl champion")).toBeVisible();
});

test("login page renders the sign-in form", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
});

test("unknown team and sport show a not-found page", async ({ page }) => {
  // With streaming the status is already 200, so assert on the page itself.
  await page.goto("/teams/nobody");
  await expect(page.getByRole("heading", { name: "Team not found" })).toBeVisible();
  await page.goto("/sports/curling");
  await expect(page.getByRole("heading", { name: "Sport not found" })).toBeVisible();
});

test("trades page shows the trading block to signed-out visitors", async ({ page }) => {
  await page.goto("/trades");
  await expect(page.getByRole("heading", { level: 1, name: "Trades" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Trading block" })).toBeVisible();
});

test("new trade sends signed-out visitors to log in", async ({ page }) => {
  await page.goto("/trades/new");
  await expect(page).toHaveURL(/\/login\?next=%2Ftrades%2Fnew/);
});

test("free agents page shows the sport picker and marks the Trades tab current", async ({
  page,
}) => {
  await page.goto("/free-agents");
  await expect(page.getByRole("heading", { level: 1, name: "Free agents" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pick a sport" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^MLB/ })).toHaveAttribute(
    "href",
    "/free-agents/mlb",
  );
  // The Trades tab covers both landing pages; the switch marks which one this is.
  await expect(
    page.getByRole("navigation", { name: "Trades or free agents" }).getByRole("link", {
      name: "Free agents",
    }),
  ).toHaveAttribute("aria-current", "page");
  await expect(page.locator('a[href="/trades"][aria-current="page"]').first()).toBeAttached();
});

test("a sport's free agents page renders without Add buttons for a visitor", async ({ page }) => {
  await page.goto("/free-agents/mlb");
  await expect(page.getByRole("heading", { level: 1, name: "MLB free agents" })).toBeVisible();
  // Structure only, so it holds whether or not the pool has been loaded: the search box and the
  // count render in both states. An empty pool shows the count ("0 free agents") and also an
  // "Every MLB team is taken." notice, so only the count is asserted (the notice would match twice).
  await expect(page.getByLabel("Search MLB free agents")).toBeVisible();
  await expect(page.getByText(/^\d+ free agents?$/)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Add / })).toHaveCount(0);
});

test("an unknown sport on free agents shows a not-found page", async ({ page }) => {
  await page.goto("/free-agents/xyz");
  await expect(page.getByRole("heading", { name: "Sport not found" })).toBeVisible();
});

test("week page renders for a visitor and marks the Week tab current", async ({ page }) => {
  await page.goto("/week");
  await expect(page.getByRole("heading", { level: 1, name: "Week" })).toBeVisible();
  // A fresh local database has no games until the games refresh runs, so this checks the frame
  // (header, refresh note, tab), not the day list.
  await expect(page.getByText(/Scores refresh every 30 minutes/)).toBeVisible();
  await expect(page.locator('a[href="/week"][aria-current="page"]').first()).toBeAttached();
});

test("week page has a matchups region, whatever state the database is in", async ({ page }) => {
  await page.goto("/week");
  const region = page.getByRole("region", { name: "Matchups" });
  await expect(region).toBeVisible();
  // A fresh local database has no matchups until the Monday rollover runs, so accept the empty
  // states as well as the list of matchups.
  await expect(
    region
      .getByText("Matchups start Monday")
      .or(region.getByText("No matchups this week"))
      .or(region.getByRole("list", { name: "Matchups" })),
  ).toBeVisible();
});

test("standings switch moves between Season and Matchups", async ({ page }) => {
  await page.goto("/?view=matchups");
  const switcher = page.getByRole("navigation", { name: "Standings view" });
  await expect(switcher.getByRole("link", { name: "Matchups" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  // The table once a week has finished, otherwise one of the two empty states.
  await expect(
    page
      .getByRole("list", { name: "Matchup standings" })
      .or(page.getByText("Matchups start Monday"))
      .or(page.getByText("No finished weeks yet")),
  ).toBeVisible();

  await switcher.getByRole("link", { name: "Season" }).click();
  await expect(page).not.toHaveURL(/view=/);
  await expect(switcher.getByRole("link", { name: "Season" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByRole("list", { name: "Standings" }).getByRole("listitem")).toHaveCount(20);

  await switcher.getByRole("link", { name: "Matchups" }).click();
  await expect(page).toHaveURL(/\/\?view=matchups$/);
  await expect(switcher.getByRole("link", { name: "Matchups" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});
