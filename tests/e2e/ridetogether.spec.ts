import { expect, test } from "@playwright/test";

function uniqueEmail(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`;
}

test.describe("RideTogether end-to-end MVP journey", () => {
  test("landing and privacy pages render cleanly", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /Know where your riding group is/i })
    ).toBeVisible();
    await expect(page.getByText(/Consent-based group motorcycle ride/i)).toBeVisible();

    await page.getByRole("link", { name: /Privacy & Safety/i }).first().click();
    await expect(
      page.getByRole("heading", { name: /Privacy & Safety Policy/i })
    ).toBeVisible();
  });

  test("full two-rider trip lifecycle: signup, create, join, consent, mock map, leave, end", async ({
    browser,
  }, testInfo) => {
    const orgContext = await browser.newContext();
    const riderContext = await browser.newContext({
      permissions: ["geolocation"],
      geolocation: { latitude: 13.0827, longitude: 77.5902, accuracy: 12 },
    });
    const orgPage = await orgContext.newPage();
    const riderPage = await riderContext.newPage();

    const orgEmail = uniqueEmail("organiser");
    const riderEmail = uniqueEmail("rider");

    // 1. Organiser signs up
    await orgPage.goto("/login?mode=signup");
    await orgPage.getByLabel(/Display name/i).fill("Arjun Rao");
    await orgPage.getByLabel(/Bike label/i).fill("RE Himalayan 450");
    await orgPage.getByLabel(/Email address/i).fill(orgEmail);
    await orgPage.getByLabel(/Password/i).fill("StrongRidePass123");
    await orgPage.getByRole("button", { name: /Create account/i }).click();
    await expect(orgPage).toHaveURL(/\/dashboard/);

    // 2. Organiser creates a trip and gets a 6-character join code
    await orgPage.getByRole("link", { name: /Create trip/i }).first().click();
    await orgPage.getByLabel(/Trip name/i).fill("Nandi Hills Sunrise Test");
    await orgPage.getByRole("button", { name: /Create trip & generate code/i }).click();

    const codeText = await orgPage.getByTestId("generated-join-code").textContent();
    expect(codeText).toBeTruthy();
    const rawCode = codeText!.replace(/[^A-Z0-9]/gi, "");
    expect(rawCode).toHaveLength(6);

    await orgPage.getByTestId("open-created-trip-btn").click();
    await expect(orgPage).toHaveURL(/\/trips\/(?!new$)/);
    const tripUrl = orgPage.url();
    await expect(orgPage.getByTestId("start-sharing-btn")).toBeVisible();

    // 3. Second rider signs up
    await riderPage.goto("/login?mode=signup");
    await riderPage.getByLabel(/Display name/i).fill("Meera Nair");
    await riderPage.getByLabel(/Bike label/i).fill("KTM 390 Adv");
    await riderPage.getByLabel(/Email address/i).fill(riderEmail);
    await riderPage.getByLabel(/Password/i).fill("StrongRidePass456");
    await riderPage.getByRole("button", { name: /Create account/i }).click();
    await expect(riderPage).toHaveURL(/\/dashboard/);

    // 4. Rider tries an invalid code first -> sees clear error
    await riderPage.getByRole("link", { name: /Join with code/i }).first().click();
    await riderPage.getByTestId("join-code-input").fill("ZZZZZZ");
    await riderPage.getByTestId("lookup-trip-btn").click();
    await expect(riderPage.getByTestId("join-error-alert")).toBeVisible();

    // 5. Rider looks up valid code -> previews trip -> accepts notice -> joins
    await riderPage.getByTestId("join-code-input").fill(rawCode);
    await riderPage.getByTestId("lookup-trip-btn").click();
    await expect(riderPage.getByTestId("trip-preview-card")).toBeVisible();
    await expect(riderPage.getByText("Nandi Hills Sunrise Test")).toBeVisible();
    await riderPage.getByTestId("accept-join-terms").check();
    await riderPage.getByTestId("confirm-join-trip-btn").click();
    await expect(riderPage).toHaveURL(tripUrl);

    // 6. Both start with sharing OFF (consent first)
    await expect(riderPage.getByTestId("start-sharing-btn")).toBeVisible();

    // 7. Organiser sees Meera join in real time and toggles Demo Riders for map UI check
    await orgPage.getByTestId("toggle-mock-riders-btn").click();
    // On mobile viewport, rider list is inside collapsible drawer
    const mobileToggle = orgPage.getByRole("button", { name: /Riders \(/i });
    if (await mobileToggle.isVisible()) {
      await mobileToggle.click();
    }
    await expect(orgPage.getByText("Meera Nair").locator("visible=true").first()).toBeVisible();
    await expect(orgPage.getByText("Arjun S.").locator("visible=true").first()).toBeVisible();
    await expect(orgPage.getByText("Stale").locator("visible=true").first()).toBeVisible();

    // Capture screenshot of live Trip Room for visual verification
    await orgPage.screenshot({
      path: `test-results/trip-room-${testInfo.project.name}.png`,
      fullPage: false,
    });

    // 8. Rider opens consent modal, starts sharing (geolocation granted), sees live indicator, then stops
    await riderPage.getByTestId("start-sharing-btn").click();
    await expect(riderPage.getByRole("dialog")).toBeVisible();
    await riderPage.getByTestId("confirm-consent-btn").click();
    await expect(riderPage.getByTestId("sharing-active-indicator")).toBeVisible();
    await riderPage.getByTestId("stop-sharing-btn").click();
    await expect(riderPage.getByTestId("start-sharing-btn")).toBeVisible();

    // 9. Rider leaves trip -> access revoked
    riderPage.once("dialog", (dialog) => dialog.accept());
    const riderLeaveBtn = riderPage.getByTestId("leave-trip-btn").locator("visible=true");
    if ((await riderLeaveBtn.count()) === 0) {
      await riderPage.getByRole("button", { name: /Riders \(/i }).click();
    }
    await riderPage.getByTestId("leave-trip-btn").locator("visible=true").first().click();
    await expect(riderPage).toHaveURL(/\/dashboard/, { timeout: 15_000 });

    await riderPage.goto(tripUrl);
    await expect(riderPage.getByText(/Access denied/i)).toBeVisible({ timeout: 10_000 });

    // 10. Organiser ends trip
    orgPage.once("dialog", (dialog) => dialog.accept());
    const orgEndBtn = orgPage.getByTestId("end-trip-btn").locator("visible=true");
    if ((await orgEndBtn.count()) === 0) {
      await orgPage.getByRole("button", { name: /Riders \(/i }).click();
    }
    await orgPage.getByTestId("end-trip-btn").locator("visible=true").first().click();
    await expect(orgPage.getByText(/Trip ended · locations cleared/i)).toBeVisible({ timeout: 15_000 });

    await orgContext.close();
    await riderContext.close();
  });
});
