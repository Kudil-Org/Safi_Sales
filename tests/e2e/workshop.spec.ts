// Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

import { expect, test } from "@playwright/test";

test("Workshop creates a pipeline by conversation and enforces stage readiness", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Build your sales pipeline")).toBeVisible();

  // Create pipeline via UI
  await page.getByRole("button", { name: "Create pipeline" }).click();
  await expect(page.getByRole("heading", { name: "Lotus AI Works pipeline" })).toBeVisible();

  // Ask Workshop assistant to create a pipeline by conversation (A02)
  const composer = page.getByLabel("Message the Workshop assistant");
  await composer.fill("Please create a Lotus AI Works pipeline");
  await page.getByLabel("Send message").click();
  await expect(page.getByText(/Pipeline GUID:/i)).toBeVisible();

  // Add a made-up lead in Enquiry
  await page.getByLabel("Who they are").fill("Harbour Test Co");
  await page.getByLabel("What they want handled").fill("Order follow-up");
  await page.getByRole("button", { name: /Add lead/i }).click();
  await expect(page.getByRole("heading", { name: "Harbour Test Co" })).toBeVisible();

  // Moving to Free consultation without call-held should be refused
  await page.getByRole("button", { name: /Move to next stage/i }).click();
  await expect(page.getByRole("alert")).toContainText(/missing fields/i);
});
