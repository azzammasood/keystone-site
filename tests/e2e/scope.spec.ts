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
    const named = (await tip.locator("b").innerText()).trim();
    const { dots } = await (await page.request.get("scope.json")).json();
    const id = dots.find((d: unknown[]) => d[1] === named)[0];
    // Even when the click's position is a little off the hover's, the named dot opens.
    await dish.evaluate((el, b) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: b.x + b.width * 0.5, clientY: b.y + b.height * 0.9 })), box);
    await expect(page).toHaveURL(new RegExp(`/project/${id}/$`));
  });
});

test("home holds still once it has loaded, and shows the weekly brief", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("keystone-intro-seen", "1"));
  await page.goto("");
  if (scored.length) await expect(page.locator("#brief li")).not.toHaveCount(0);
  await page.locator("#pipeline").scrollIntoViewIfNeeded();
  await page.waitForTimeout(3500); // the landing takes about three seconds
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
  const frame = () => page.evaluate(() => (document.querySelector("#sea") as HTMLCanvasElement).toDataURL());
  const before = await frame();
  await page.mouse.move(200, 300);
  await page.waitForTimeout(400);
  expect(await frame()).toBe(before);
});
