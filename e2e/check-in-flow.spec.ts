import { expect, test } from "@playwright/test";

test("kiosk user can complete the check-in flow", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "自助報到" })).toBeVisible();
  await page.getByRole("button", { name: "開始報到" }).click();

  await expect(page.getByRole("heading", { name: "掃描證件" })).toBeVisible();
  await page.getByRole("button", { name: "掃描", exact: true }).click();
  await expect(page.getByText("掃描中", { exact: true })).toBeVisible();

  await expect(page.getByRole("heading", { name: "確認資料" })).toBeVisible({
    timeout: 10_000,
  });
  await page.getByRole("button", { name: "資料正確" }).click();

  await expect(page.getByRole("heading", { name: "報到確認" })).toBeVisible();
  await page.getByRole("button", { name: "確認報到" }).click();
  await expect(page.getByText("送出中", { exact: true })).toBeVisible();

  await expect(page.getByRole("heading", { name: "完成報到" })).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByText("報到編號 KIOSK-20260708")).toBeVisible();
  await expect(page.getByText(/秒後自動返回首頁/)).toBeVisible();
});

test("kiosk user can cancel from scan and reopen utility pages", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("button", { name: "開始報到" }).click();
  await expect(page.getByRole("heading", { name: "掃描證件" })).toBeVisible();
  await page.getByRole("button", { name: "取消報到" }).click();
  await expect(page.getByRole("heading", { name: "自助報到" })).toBeVisible();

  await page.getByRole("button", { name: "協助", exact: true }).click();
  await expect(page.getByRole("heading", { name: "協助中心" })).toBeVisible();
  await page.getByRole("button", { name: "返回首頁" }).click();
  await expect(page.getByRole("heading", { name: "自助報到" })).toBeVisible();
});

test("kiosk user can rescan after reviewing identity", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("button", { name: "開始報到" }).click();
  await page.getByRole("button", { name: "掃描", exact: true }).click();
  await expect(page.getByRole("heading", { name: "確認資料" })).toBeVisible({
    timeout: 10_000,
  });
  await page.getByRole("button", { name: "重新掃描" }).click();
  await expect(page.getByRole("heading", { name: "掃描證件" })).toBeVisible();
});

test("kiosk user can switch language to English", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("button", { name: "語言", exact: true }).click();
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("heading", { name: "Choose language" })).toBeVisible();
  await page.getByRole("button", { name: "Back to home" }).click();
  await expect(page.getByRole("heading", { name: "Self check-in" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start check-in" })).toBeVisible();
});

test("kiosk user can open AI assistant panel", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("button", { name: "AI 語音協助" }).click();
  await expect(page.getByRole("dialog", { name: "AI 語音協助" })).toBeVisible();
  await page.getByRole("button", { name: "關閉" }).click();
  await expect(page.getByRole("heading", { name: "自助報到" })).toBeVisible();
});
