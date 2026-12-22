import { expect, test } from "@playwright/test";

// Signed-out behaviour of the Standings page that holds on any seeded database.

test("the standings come before the latest trash talk", async ({ page }) => {
  await page.goto("/");
  const standings = page.getByRole("list", { name: "Standings" });
  const trashTalk = page.getByRole("region", { name: "Latest trash talk" });
  await expect(standings).toBeVisible();
  await expect(trashTalk).toBeVisible();

  // Document order is what a phone shows and what a keyboard or screen reader walks.
  const precedes = await standings.evaluate(
    (list, other) =>
      Boolean(other && list.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING),
    await trashTalk.elementHandle(),
  );
  expect(precedes).toBe(true);
});

test("the league name is still the page heading", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cincy's All-Sports League");
});

test("a visitor gets no Your team card", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("list", { name: "Standings" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Your team" })).toHaveCount(0);
});
