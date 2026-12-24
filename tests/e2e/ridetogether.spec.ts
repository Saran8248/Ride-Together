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

  test("full two-rider navigation lifecycle: route, live Start sync, dark/light map, consent, leave, end", async ({
    browser,
  }, testInfo) => {
    const orgContext = await browser.newContext();
    const riderContext = await browser.newContext({
      permissions: ["geolocation"],
      geolocation: { latitude: 13.0827, longitude: 77.5902, accuracy: 12 },
    });
    const lateRiderContext = await browser.newContext();
    const orgPage = await orgContext.newPage();
    const riderPage = await riderContext.newPage();
    const lateRiderPage = await lateRiderContext.newPage();

    const orgEmail = uniqueEmail("organiser");
    const riderEmail = uniqueEmail("rider");
    const lateEmail = uniqueEmail("late");

    // 1. Organiser signs up
    await orgPage.goto("/login?mode=signup");
    await orgPage.getByLabel(/Display name/i).fill("Arjun Rao");
    await orgPage.getByLabel(/Bike label/i).fill("RE Himalayan 450");
    await orgPage.getByLabel(/Email address/i).fill(orgEmail);
    await orgPage.getByLabel(/Password/i).fill("StrongRidePass123");
    await orgPage.getByRole("button", { name: /Create account/i }).click();
    await expect(orgPage).toHaveURL(/\/dashboard/);

    // 2. Organiser creates a trip WITH Start → End route preset
    await orgPage.getByRole("link", { name: /Create trip/i }).first().click();
    await orgPage.getByLabel(/Trip name/i).fill("Nandi Hills Sunrise Ride");
    await orgPage.getByTestId("preset-bengaluru-nandi-hills").click();
    await expect(orgPage.getByTestId("route-start-input")).toHaveValue(/Hebbal/i);
    await expect(orgPage.getByTestId("route-end-input")).toHaveValue(/Nandi Hills/i);
    // Allow OSRM road route polyline calculation to settle when online
    await orgPage.waitForTimeout(1500);
    await orgPage.getByRole("button", { name: /Create trip & generate code/i }).click();

    const codeText = await orgPage.getByTestId("generated-join-code").textContent();
    expect(codeText).toBeTruthy();
    const rawCode = codeText!.replace(/[^A-Z0-9]/gi, "");
    expect(rawCode).toHaveLength(6);

    await orgPage.getByTestId("open-created-trip-btn").click();
    await expect(orgPage).toHaveURL(/\/trips\/(?!new$)/);
    const tripUrl = orgPage.url();
    await expect(orgPage.getByTestId("start-sharing-btn")).toBeVisible();
    await expect(orgPage.getByText(/Hebbal.*Nandi Hills/i).first()).toBeVisible();

    // Before anyone else joins, ONLY the organiser appears (no fake/demo riders!)
    await expect(orgPage.getByTestId("hud-riders-btn")).toContainText("0/1");
    await expect(orgPage.getByTestId("toggle-mock-riders-btn")).toHaveCount(0);

    // 3. First rider signs up & joins
    await riderPage.goto("/login?mode=signup");
    await riderPage.getByLabel(/Display name/i).fill("Meera Nair");
    await riderPage.getByLabel(/Bike label/i).fill("KTM 390 Adv");
    await riderPage.getByLabel(/Email address/i).fill(riderEmail);
    await riderPage.getByLabel(/Password/i).fill("StrongRidePass456");
    await riderPage.getByRole("button", { name: /Create account/i }).click();
    await expect(riderPage).toHaveURL(/\/dashboard/);

    // Invalid code error check
    await riderPage.getByRole("link", { name: /Join with code/i }).first().click();
    await riderPage.getByTestId("join-code-input").fill("ZZZZZZ");
    await riderPage.getByTestId("lookup-trip-btn").click();
    await expect(riderPage.getByTestId("join-error-alert")).toBeVisible();

    // Valid code lookup shows Start → End route preview
    await riderPage.getByTestId("join-code-input").fill(rawCode);
    await riderPage.getByTestId("lookup-trip-btn").click();
    await expect(riderPage.getByTestId("trip-preview-card")).toBeVisible();
    await expect(riderPage.getByText(/Hebbal.*Nandi Hills/i)).toBeVisible();
    await riderPage.getByTestId("accept-join-terms").check();
    await riderPage.getByTestId("confirm-join-trip-btn").click();
    await expect(riderPage).toHaveURL(tripUrl);
    await expect(riderPage.getByText(/Hebbal.*Nandi Hills/i).first()).toBeVisible();

    // 4. Organiser clicks START RIDE on map HUD -> synced live to Rider!
    await orgPage.getByTestId("hud-start-ride-btn").click();
    await expect(orgPage.getByTestId("ride-live-badge")).toBeVisible({ timeout: 10_000 });
    await expect(riderPage.getByTestId("ride-live-badge")).toBeVisible({ timeout: 10_000 });
    await expect(riderPage.getByTestId("hud-rider-sync-status")).toContainText(/Ride Live/i);

    // 5. Late-connecting rider joins AFTER Start -> sees Ride Already Started & syncs live immediately!
    await lateRiderPage.goto("/login?mode=signup");
    await lateRiderPage.getByLabel(/Display name/i).fill("Vikram K.");
    await lateRiderPage.getByLabel(/Bike label/i).fill("Triumph Tiger");
    await lateRiderPage.getByLabel(/Email address/i).fill(lateEmail);
    await lateRiderPage.getByLabel(/Password/i).fill("StrongRidePass789");
    await lateRiderPage.getByRole("button", { name: /Create account/i }).click();
    await expect(lateRiderPage).toHaveURL(/\/dashboard/);
    await lateRiderPage.goto(`/join/${rawCode}`);
    await expect(lateRiderPage.getByText(/Ride already started/i)).toBeVisible({ timeout: 10_000 });
    await lateRiderPage.getByTestId("accept-join-terms").check();
    await lateRiderPage.getByTestId("confirm-join-trip-btn").click();
    await expect(lateRiderPage).toHaveURL(tripUrl);
    await expect(lateRiderPage.getByTestId("ride-live-badge")).toBeVisible({ timeout: 10_000 });

    // 6. Rider consents to share real GPS location -> appears live on organiser map with rounded avatar pin!
    await riderPage.getByTestId("start-sharing-btn").click();
    await expect(riderPage.getByRole("dialog")).toBeVisible();
    await riderPage.getByTestId("confirm-consent-btn").click();
    await expect(riderPage.getByTestId("stop-sharing-btn")).toBeVisible({ timeout: 10_000 });
    await expect(orgPage.getByTestId("hud-riders-btn")).toContainText("1/3", { timeout: 10_000 });

    // Verify BOTH organiser and joined rider have identical route & Follow/Overview toggles
    await expect(riderPage.getByTestId("follow-me-btn")).toBeVisible();
    await expect(riderPage.getByTestId("overview-route-btn")).toBeVisible();
    await orgPage.getByTestId("overview-route-btn").click();
    await orgPage.waitForTimeout(400);
    await orgPage.getByTestId("follow-me-btn").click();

    // Capture crisp Esri road-tile dark navigation HUD screenshot with real joined rider on route
    await orgPage.waitForTimeout(1800);
    await orgPage.screenshot({
      path: `test-results/real-riders-hud-${testInfo.project.name}.png`,
      fullPage: false,
    });

    // Test light/dark toggle and stop sharing
    await orgPage.getByTestId("map-theme-toggle").click();
    await orgPage.waitForTimeout(300);
    await orgPage.getByTestId("map-theme-toggle").click();
    await riderPage.getByTestId("stop-sharing-btn").click();
    await expect(riderPage.getByTestId("start-sharing-btn")).toBeVisible({ timeout: 10_000 });

    // 8. Organiser pauses ride -> Rider & Late Rider see Paused state
    await orgPage.getByTestId("hud-pause-ride-btn").click();
    await expect(orgPage.getByTestId("ride-paused-badge")).toBeVisible({ timeout: 10_000 });
    await expect(riderPage.getByTestId("ride-paused-badge")).toBeVisible({ timeout: 10_000 });

    // 9. Rider leaves trip -> access revoked
    riderPage.once("dialog", (dialog) => dialog.accept());
    await riderPage.getByTestId("leave-trip-btn").click();
    await expect(riderPage).toHaveURL(/\/dashboard/, { timeout: 15_000 });
    await riderPage.goto(tripUrl);
    await expect(riderPage.getByText(/Access denied/i)).toBeVisible({ timeout: 10_000 });

    // 10. Organiser finishes trip
    orgPage.once("dialog", (dialog) => dialog.accept());
    await orgPage.getByTestId("end-trip-btn").click();
    await expect(orgPage.getByTestId("trip-ended-label")).toBeVisible({ timeout: 15_000 });

    await orgContext.close();
    await riderContext.close();
    await lateRiderContext.close();
  });
});
