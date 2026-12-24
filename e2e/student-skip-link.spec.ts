import { expect, test } from "@playwright/test";

for (const width of [390, 1280]) {
  test(`skip to content focuses the HQC Timing lesson at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 840 });
    await page.goto("./");
    await expect(page.getByRole("main")).toBeVisible();
    const skip = page.getByRole("link", { name: "Skip to content", exact: true });
    await expect(skip).toHaveCount(1);
    await page.keyboard.press("Tab");
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#app$/);
    await expect(page.locator("#app")).toBeFocused();
    const interactive = page.getByRole("link", { name: "Skip to interactive lab", exact: true });
    await interactive.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Timing Oracle Lab" })).toBeFocused();
  });
}
