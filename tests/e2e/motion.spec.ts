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
      await page.clock.install();
      await page.goto("");
      for (const n of [1, 2, 3]) {
        await expect.poll(() => step(page)).toBe(n);
        await page.clock.runFor(2600);
        const [words, scene, button] = await Promise.all(
          ["#intro .words", "#intro .scene", "#intro .pager"].map((s) => page.locator(s).boundingBox()),
        );
        expect(scene!.y).toBeGreaterThanOrEqual(words!.y + words!.height);
        expect(button!.y).toBeGreaterThanOrEqual(scene!.y + scene!.height);
        // The scene is drawn inside that box, so it must also never be cut off at the box's edge.
        // It turns all the time (48 s a turn), so check a whole turn, not one moment.
        for (let k = 0; k < 24; k++) {
          await page.clock.fastForward(2000);
          const ink = await page.evaluate(() => {
            const cv = document.querySelector<HTMLCanvasElement>("#intro .scene")!;
            const { width: w, height: h } = cv, ctx = cv.getContext("2d")!;
            const sum = (x: number, y: number, dx: number, dy: number) =>
              ctx.getImageData(x, y, dx, dy).data.reduce((a, v) => a + v, 0);
            return { edge: sum(0, 0, w, 1) + sum(0, h - 1, w, 1) + sum(0, 0, 1, h) + sum(w - 1, 0, 1, h), all: sum(0, 0, w, h) };
          });
          expect(ink.all).toBeGreaterThan(0);
          expect(ink.edge).toBe(0);
        }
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
