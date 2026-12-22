import { expect, test, type Page } from "@playwright/test";

// The Week page's day strip. Runs against E2E_BASE_URL like the smoke suite, and on an empty
// database: with no games there is no strip, so the tests that need one skip themselves and the
// first test still checks what the page says instead.

const strip = (page: Page) => page.getByRole("navigation", { name: "Day" });
const daySections = (page: Page) =>
  page.getByRole("region", { name: "Games" }).locator('section[aria-labelledby^="day-"]');

async function openWeek(page: Page, query = "") {
  await page.goto(`/week${query}`);
  // The page streams in behind its loading screen; the footnote arrives with the content.
  await expect(page.getByText(/Scores refresh every 30 minutes/)).toBeVisible();
  return (await strip(page).count()) > 0;
}

test("week shows the day strip, or says why there is nothing to list", async ({ page }) => {
  if (await openWeek(page)) {
    await expect(strip(page).getByRole("link")).toHaveCount(7);
    await expect(strip(page).locator('[aria-current="page"]')).toHaveCount(1);
    await expect(daySections(page)).toHaveCount(1);
  } else {
    await expect(
      page.getByText("Nothing scheduled yet").or(page.getByText("No games for your picks")),
    ).toBeVisible();
  }
});

test("tapping a day shows only that day, and back returns to the last one", async ({ page }) => {
  test.skip(!(await openWeek(page)), "no games in this database, so no day strip");

  const links = strip(page).getByRole("link");
  const cells = await links.evaluateAll((all) =>
    all.map((a) => ({
      href: a.getAttribute("href") ?? "",
      current: a.getAttribute("aria-current") === "page",
    })),
  );
  const opened = cells.findIndex((c) => c.current);
  const target = opened === 6 ? 5 : 6;
  const dateOf = (href: string) => new URL(href, "http://x").searchParams.get("day") ?? "";
  const targetDate = dateOf(cells[target]?.href ?? "");

  await links.nth(target).click();
  await expect(page).toHaveURL(new RegExp(`day=${targetDate}#games$`));
  await expect(links.nth(target)).toHaveAttribute("aria-current", "page");
  await expect(daySections(page)).toHaveCount(1);
  await expect(daySections(page)).toHaveAttribute("aria-labelledby", `day-${targetDate}`);
  await expect(strip(page)).toBeInViewport();

  await page.goBack();
  await expect(links.nth(opened)).toHaveAttribute("aria-current", "page");
  await expect(daySections(page)).toHaveCount(1);
});

test("the whole week can be shown, and left again", async ({ page }) => {
  test.skip(!(await openWeek(page)), "no games in this database, so no day strip");

  await page.getByRole("link", { name: "Whole week" }).click();
  await expect(page).toHaveURL(/day=all#games$/);
  await expect(daySections(page)).toHaveCount(7);
  await expect(strip(page).locator('[aria-current="page"]')).toHaveCount(0);

  await page.getByRole("link", { name: "One day at a time" }).click();
  await expect(daySections(page)).toHaveCount(1);
});

test("a day that is not a date is ignored", async ({ page }) => {
  if (await openWeek(page, "?day=someday")) {
    await expect(daySections(page)).toHaveCount(1);
  }
  await expect(page.getByRole("heading", { level: 1, name: "Week" })).toBeVisible();
});
