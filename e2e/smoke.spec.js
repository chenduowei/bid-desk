import { test, expect } from "@playwright/test";

test("登录页完整渲染且无页面错误", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto("/");
  await expect(page).toHaveTitle(/投标工作台|BidDesk/);
  await expect(page.locator("#authView")).toBeVisible();
  await expect(page.locator("#authEmail")).toBeVisible();
  await expect(page.locator("#authPassword")).toBeVisible();
  await expect(page.locator("#authSubmit")).toBeVisible();
  expect(errors).toEqual([]);
});

test("PWA：manifest 可达且 Service Worker 注册成功", async ({ page }) => {
  await page.goto("/");
  const manifestHref = await page
    .locator('link[rel="manifest"]')
    .getAttribute("href");
  expect(manifestHref).toBeTruthy();
  const manifestRes = await page.request.get(
    new URL(manifestHref, page.url()).href
  );
  expect(manifestRes.ok()).toBeTruthy();

  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const reg = await navigator.serviceWorker.ready;
          return reg.active ? reg.active.state : "no-active";
        }),
      { timeout: 10_000 }
    )
    .toBe("activated");
});

test("离线重载：断网后应用壳仍能打开", async ({ page, context }) => {
  await page.goto("/");
  await expect(page.locator("#authView")).toBeVisible();
  // 等 SW 激活并缓存应用壳
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("#authView")).toBeVisible();
  await expect(page.locator("#authEmail")).toBeVisible();
  await context.setOffline(false);
});
