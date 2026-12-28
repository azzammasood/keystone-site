import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

type Row = { repo_id: number; scored: boolean; risk: number | null };
const rows: Row[] = JSON.parse(readFileSync(join(process.env.KEYSTONE_DATA_DIR ?? "data/site", "radar.json"), "utf8")).rows;
const scored = rows.filter((r) => r.scored && r.risk !== null);

// The hero's words come first, and the visuals start below the first screen.
test("home opens on the hero text, with the visuals beneath it", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("keystone-intro-seen", "1"));
  await page.goto("");
  await expect(page.locator("h1.big")).toBeInViewport();
  const top = await page.evaluate(() => Math.min(...[...document.querySelectorAll(".scope, .panel")].map((e) => e.getBoundingClientRect().top)));
  expect(top).toBeGreaterThan(page.viewportSize()!.height);
});

test.describe("sonar scope", () => {
  test.skip(!scored.length, "no scored repositories in this build");

  test("shows exactly the scored repositories, with their exported risk", async ({ request }) => {
    const { dots } = await (await request.get("scope.json")).json();
    expect(dots.map((d: unknown[]) => [d[0], d[2]])).toEqual(scored.map((r) => [r.repo_id, r.risk]));
  });

  test("names the dot under the pointer and opens its page", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("");
    const dish = page.locator(".dish canvas");
    await dish.scrollIntoViewIfNeeded();
    await expect(page.locator(".scope")).toHaveAttribute("data-ready", "1");
    const box = (await dish.boundingBox())!, tip = page.locator(".dish .tip");
    // Walk outward along rays until a dot answers.
    for (let k = 0; k < 400 && !(await tip.count()); k++) {
      const a = k * 2.4, r = (0.05 + (k / 400) * 0.42) * box.width;
      await page.mouse.move(box.x + box.width / 2 + Math.cos(a) * r, box.y + box.height / 2 + Math.sin(a) * r);
    }
    await expect(tip).toContainText(/risk \d+\.\d\d/);
    await page.mouse.down();
    await page.mouse.up();
    await expect(page).toHaveURL(/\/project\/\d+\/$/);
  });
});
