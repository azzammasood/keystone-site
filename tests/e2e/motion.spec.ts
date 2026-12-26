import { expect, test, type Page } from "@playwright/test";
import { existsSync } from "node:fs";
import { join } from "node:path";

const hasIntro = existsSync(join(process.env.KEYSTONE_DATA_DIR ?? "data/site", "pipeline_metrics.json"));

const step = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll("#intro .dots i")].findIndex((d) => d.classList.contains("on")) + 1);

test.describe("intro", () => {
  test.skip(!hasIntro, "no pipeline_metrics.json in this build");

  for (const [width, height] of [[1366, 650], [1440, 900], [390, 844], [360, 640]] as const) {
    test(`the 3D scene never touches the words or the button: ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("");
      for (const n of [1, 2, 3]) {
        await expect.poll(() => step(page)).toBe(n);
        await page.waitForTimeout(2600);
        // The scene turns all the time, so check a whole turn, not one moment.
        const gaps = await page.evaluate(() => {
          const turn = document.querySelector("#intro .spin")!.getAnimations()[0]!;
          turn.pause();
          const words = document.querySelector("#intro .st.on")!.lastElementChild!.getBoundingClientRect().bottom;
          const button = document.querySelector("#intro .pager")!.getBoundingClientRect().top;
          let above = Infinity, below = Infinity;
          for (let k = 0; k < 24; k++) {
            turn.currentTime = (k / 24) * 48_000;
            for (const el of document.querySelectorAll("#intro .spin > *")) {
              if (Number(getComputedStyle(el).opacity) < 0.05) continue;
              const r = el.getBoundingClientRect();
              above = Math.min(above, r.top - words);
              below = Math.min(below, button - r.bottom);
            }
          }
          turn.play();
          return { above, below };
        });
        expect(gaps.above).toBeGreaterThan(0);
        expect(gaps.below).toBeGreaterThan(0);
        if (n < 3) await page.locator("#intro .next").click();
      }
    });
  }

  test("one scroll gesture moves the intro one step", async ({ page }) => {
    await page.goto("");
    await expect.poll(() => step(page)).toBe(1);
    // Sent from the page so the gaps between events stay those of a real trackpad flick.
    await page.evaluate(async () => {
      for (let i = 0; i < 60; i++) {
        document.querySelector("#intro")!.dispatchEvent(new WheelEvent("wheel", { deltaY: 60, bubbles: true }));
        await new Promise((r) => setTimeout(r, 16));
      }
    });
    expect(await step(page)).toBe(2);
  });
});

test("changing page fades the old page out and the new one in, and lands at the top", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("keystone-intro-seen", "1"));
  await page.goto("");
  await page.evaluate(() => {
    scrollTo({ top: 700, behavior: "instant" });
    const w = window as unknown as { fades: string[] };
    const start = Document.prototype.startViewTransition;
    document.startViewTransition = function (cb) {
      const t = start.call(document, cb);
      void t.ready.then(() => {
        w.fades = document.getAnimations().map((a) => (a as CSSAnimation).animationName);
      });
      return t;
    };
  });
  await page.locator('#nav-links a[href$="/pipeline/"]').click();
  await page.waitForFunction(() => (window as unknown as { fades?: string[] }).fades);
  const fades = await page.evaluate(() => (window as unknown as { fades: string[] }).fades);
  expect(fades).toEqual(expect.arrayContaining(["page-out", "page-in"]));
  await expect(page).toHaveURL(/\/pipeline\/$/);
  expect(await page.evaluate(() => scrollY)).toBe(0);
});
