import { expect, test } from "@playwright/test";

// Merged pages: every old address still leads to its content.
const MOVED = {
  backtests: "incidents/", atlas: "incidents/#atlas", health: "ask/#health", lineage: "catalog/#lineage",
  scale: "stack/#scale", briefs: "radar/#brief", built: "about/#site", maker: "about/#author", corrections: "about/#corrections",
};

for (const [from, to] of Object.entries(MOVED)) {
  test(`/${from}/ leads to /${to}`, async ({ page }) => {
    await page.goto(`${from}/`);
    await page.waitForURL(`**/${to}`);
    const id = to.split("#")[1];
    if (id) await expect(page.locator(`[id="${id}"]`)).toHaveCount(1);
  });
}
