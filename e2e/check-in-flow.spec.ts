import { expect, test, type Page } from "@playwright/test";

async function uploadAndScanSyntheticPassport(page: Page) {
  const pngBase64 = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1600;
    canvas.height = 1000;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable");

    context.fillStyle = "#d8d2c6";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#111111";
    context.font = "bold 54px Arial";
    context.fillText("PASSPORT · UTOPIA", 80, 130);
    context.font = "38px Arial";
    context.fillText("Surname: ERIKSSON", 80, 250);
    context.fillText("Given names: ANNA MARIA", 80, 330);
    context.fillText("Passport No: L898902C3", 80, 410);
    context.font = "bold 39px monospace";
    context.fillText("P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<", 80, 820);
    context.fillText("L898902C36UTO7408122F3001019ZE184226B<<<<<16", 80, 890);
    return canvas.toDataURL("image/png").split(",")[1];
  });

  await page.getByRole("radio", { name: "護照" }).check();
  await page.getByRole("button", { name: "開始掃描" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "synthetic-passport.png",
    mimeType: "image/png",
    buffer: Buffer.from(pngBase64, "base64"),
  });
}

test("kiosk user can complete the check-in flow", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "自助報到" })).toBeVisible();
  await page.getByRole("button", { name: "開始報到" }).click();

  await expect(page.getByRole("heading", { name: "掃描證件" })).toBeVisible();
  await uploadAndScanSyntheticPassport(page);
  await expect(page.getByText("掃描中", { exact: true })).toBeVisible();

  await expect(page.getByRole("heading", { name: "確認資料" })).toBeVisible({
    timeout: 30_000,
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
  await uploadAndScanSyntheticPassport(page);
  await expect(page.getByRole("heading", { name: "確認資料" })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole("button", { name: "資料不正確" }).click();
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
