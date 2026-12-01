/**
 * v1.0.8：到期前提醒 + 界面/文档文案收尾。
 *
 * 三件事各自钉住：
 *  1. 日历订阅临期提示 —— 14 天阈值、过期、空值都走纯函数；抽屉里只有一行说明 + 内联「重新生成」，
 *     不弹窗、不新增面板。
 *  2. 本地 JSON 备份提醒 —— 有项目、且超过 30 天（或从未导出）才提示；空库不提示。
 *  3. 下线功能的界面文案（我的资质 / 资质库）清干净，但活数据与旧备份兼容逻辑一个都不能少。
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseHTML } from "linkedom";

import {
  CALENDAR_TOKEN_WARN_DAYS,
  BACKUP_REMINDER_DAYS,
  LAST_BACKUP_KEY,
  getCalendarTokenExpiryNotice,
  shouldRemindBackup,
} from "../js/utils.js";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const html = read("../index.html");
const drawers = read("../js/drawers.js");
const app = read("../app.js");
const projects = read("../js/projects.js");
const dataIo = read("../js/data-io.js");
const settings = read("../js/settings.js");
const ui = read("../js/ui.js");
const css = read("../css/views.css");
const todo = read("../docs/todo.md");
const { document } = parseHTML(html);

/* ---------------- 1. 日历订阅临期提示 ---------------- */

test("v1.0.8：临期阈值 14 天，到期提示按 14 天算", () => {
  assert.equal(CALENDAR_TOKEN_WARN_DAYS, 14);
  // 180 天的令牌用掉 166 天（剩 14 天）就该提示，167 天时还不打扰。
  const now = new Date("2026-11-30T00:00:00Z");
  const at = (days) =>
    new Date(now.getTime() + days * 24 * 3600 * 1000).toISOString();
  assert.deepEqual(getCalendarTokenExpiryNotice(at(14), now), {
    level: "soon",
    daysLeft: 14,
  });
  assert.deepEqual(getCalendarTokenExpiryNotice(at(1), now), {
    level: "soon",
    daysLeft: 1,
  });
  assert.equal(getCalendarTokenExpiryNotice(at(15), now), null, "剩 15 天不提示");
  assert.equal(
    getCalendarTokenExpiryNotice(at(14.01), now),
    null,
    "剩 14 天多一点就算 15 天，不提示"
  );
});

test("v1.0.8：已过期 / 空值 / 非法日期 —— 只报过期，不误报临期", () => {
  const now = new Date("2026-11-30T00:00:00Z");
  assert.deepEqual(
    getCalendarTokenExpiryNotice("2026-11-29T23:59:59Z", now),
    { level: "expired", daysLeft: 0 }
  );
  assert.deepEqual(
    getCalendarTokenExpiryNotice("2026-11-30T00:00:00Z", now),
    { level: "expired", daysLeft: 0 },
    "恰好到期算过期（与 isCalendarTokenExpired 的 <= 同口径）"
  );
  // 第 13 节还没执行时没有 expires_at，不该打扰旧库用户。
  for (const value of [null, undefined, "", "not-a-date"]) {
    assert.equal(getCalendarTokenExpiryNotice(value, now), null, String(value));
  }
});

test("v1.0.8：临期提示在抽屉里只有一行字 + 内联「重新生成」，先渲染后开抽屉", () => {
  assert.match(drawers, /getCalendarTokenExpiryNotice/);
  assert.match(drawers, /calendarExpiringHint/);
  assert.match(drawers, /calendarExpiringText/);
  assert.match(drawers, /calendarExpiringRegenBtn/);
  assert.match(drawers, /天后到期/);
  // 重新生成只有一条路径：底部按钮与临期提示里的文字按钮共用它。
  const regenBindings = drawers.match(/regenerateCalendarToken\b/g) || [];
  assert.ok(regenBindings.length >= 3, "应定义一次、两处绑定");
  assert.match(drawers, /const regenerateCalendarToken = async \(\) => \{/);
  assert.match(
    drawers,
    /elements\.calendarRegenBtn\?\.addEventListener\("click", regenerateCalendarToken\)/
  );
  assert.match(
    drawers,
    /elements\.calendarExpiringRegenBtn\?\.addEventListener\(\s*"click",\s*regenerateCalendarToken\s*\)/
  );
  // 不弹窗打断：临期提示本身不调 confirmDialog / alert。
  const renderBlock = drawers.slice(
    drawers.indexOf("const renderCalendarSheet"),
    drawers.indexOf("const openCalendarSheet")
  );
  assert.doesNotMatch(renderBlock, /confirmDialog|alert\(/);
  // 不挤动下面的按钮：先渲染（toggle hidden）再移除抽屉的 hidden。
  const openBlock = drawers.slice(
    drawers.indexOf("const openCalendarSheet"),
    drawers.indexOf("const closeCalendarSheet")
  );
  assert.ok(
    openBlock.indexOf("renderCalendarSheet()") <
      openBlock.indexOf('elements.calendarSheet?.classList.remove("hidden")'),
    "打开抽屉前先算好提示，避免弹出后再长出一行"
  );
});

test("v1.0.8：临期提示的 DOM 与元素引用齐全，样式是一行 flex", () => {
  const active = document.getElementById("calendarActive");
  assert.ok(active, "订阅已生成区块仍在");
  const hint = document.getElementById("calendarExpiringHint");
  assert.ok(hint, "临期提示节点应在位");
  assert.ok(active.contains(hint), "临期提示应在「已订阅」区块里，不另开面板");
  assert.ok(hint.classList.contains("hidden"), "默认隐藏，有临期才显示");
  assert.equal(hint.getAttribute("role"), "status");
  assert.ok(document.getElementById("calendarExpiringText"));
  const regen = document.getElementById("calendarExpiringRegenBtn");
  assert.ok(regen);
  assert.equal(regen.textContent.trim(), "重新生成");
  assert.ok(regen.classList.contains("btn-text"), "用文字按钮，不加第二个实心按钮");
  // 已过期的提示改口径：说清“不再同步”，并指向重新生成。
  const expiredHint = document.getElementById("calendarExpiredHint");
  assert.match(expiredHint.textContent, /已过期/);
  assert.match(expiredHint.textContent, /不再同步/);
  assert.match(expiredHint.textContent, /重新生成/);
  for (const id of [
    "calendarExpiringHint",
    "calendarExpiringText",
    "calendarExpiringRegenBtn",
  ]) {
    assert.match(
      app,
      new RegExp(`${id}: document\\.getElementById\\("${id}"\\)`),
      `app.js 元素表应有 ${id}`
    );
  }
  assert.match(css, /\.calendar-expiring-hint \{[^}]*display: flex;/);
});

/* ---------------- 2. 本地 JSON 备份提醒 ---------------- */

test("v1.0.8：备份提醒 —— 30 天阈值，空库不提示", () => {
  assert.equal(BACKUP_REMINDER_DAYS, 30);
  assert.equal(LAST_BACKUP_KEY, "lastBackupAt", "键名沿用 v0.8.0，老用户不用重备");
  const now = new Date("2026-11-30T12:00:00Z");
  const daysAgo = (days) =>
    new Date(now.getTime() - days * 24 * 3600 * 1000).toISOString();
  // 空库：从没备份过也不提示。
  assert.equal(
    shouldRemindBackup({ lastBackupAt: null, projectCount: 0, now }),
    false
  );
  assert.equal(
    shouldRemindBackup({ lastBackupAt: daysAgo(90), projectCount: 0, now }),
    false
  );
  // 有项目：从未导出 / 超过 30 天才提示。
  assert.equal(
    shouldRemindBackup({ lastBackupAt: null, projectCount: 3, now }),
    true
  );
  assert.equal(
    shouldRemindBackup({ lastBackupAt: daysAgo(31), projectCount: 1, now }),
    true
  );
  assert.equal(
    shouldRemindBackup({ lastBackupAt: daysAgo(30), projectCount: 1, now }),
    false,
    "刚好 30 天还不提示（超过才算）"
  );
  assert.equal(
    shouldRemindBackup({ lastBackupAt: daysAgo(2), projectCount: 5, now }),
    false
  );
  // 时间戳读不出来按“没备份过”处理，别把损坏的存储当成刚备份过。
  assert.equal(
    shouldRemindBackup({ lastBackupAt: "坏掉的字符串", projectCount: 2, now }),
    true
  );
  // 不传参不炸。
  assert.equal(shouldRemindBackup(), false);
});

test("v1.0.8：备份时间戳由导出成功时写入，登录后按当前项目数判定", () => {
  assert.match(
    projects,
    /localStorage\.setItem\(LAST_BACKUP_KEY, now\.toISOString\(\)\)/
  );
  assert.match(projects, /LAST_BACKUP_KEY,\n\} from "\.\/utils\.js"/);
  assert.match(app, /shouldRemindBackup\(\{/);
  assert.match(app, /projectCount: state\.projects\.length/);
  assert.match(app, /lastBackupAt: last/);
  // 早就不存在的 AI 设置按钮别再挂角标（v1.1.1 起钉得更细：元素表里那行必须留着，
  // 否则设置按钮打不开；只允许这一行，原来挑角标的旧代码不回来）。
  assert.equal(app.split("\n").filter((l) => l.includes("aiSettingsBtn")).length, 1);
  assert.match(app, /aiSettingsBtn: document\.getElementById\("aiSettingsBtn"\),/);
  // 仍只在登录后检查一次，关闭后本次不再出现（不弹窗拦截）。
  assert.match(app, /let backupTipShown = false;/);
  assert.match(app, /elements\.backupTip\.classList\.remove\("hidden"\)/);
});

test("v1.0.8：备份提示条仍在「数据与备份」区、导出入口旁", () => {
  const tip = document.getElementById("backupTip");
  assert.ok(tip);
  const group = tip.closest(".settings-group");
  assert.match(group.textContent, /数据与备份/);
  assert.ok(document.getElementById("backupNowBtn"), "提示条里直接能备份");
});

/* ---------------- 3. 下线功能文案清理 ---------------- */

test("v1.0.8：设置页不再提下线的「我的资质」", () => {
  const rows = [...document.querySelectorAll(".settings-row-desc")].map(
    (el) => el.textContent
  );
  for (const text of rows) {
    assert.doesNotMatch(text, /我的资质|资质库/, `设置说明残留：${text}`);
  }
  assert.ok(
    rows.some((t) => t.includes("仅含项目数据，不含日历订阅与通知记录")),
    "导出备份说明改成只讲现有数据"
  );
  assert.ok(
    rows.some((t) => t.includes("备份与云端合并") && t.endsWith("不会被删。")),
    "从备份恢复说明删掉「恢复不碰我的资质。」"
  );
});

test("v1.0.8：备份 / 恢复 / 重置的用户提示不再提资质库", () => {
  assert.doesNotMatch(projects, /不含我的资质/);
  assert.doesNotMatch(dataIo, /资质/);
  assert.doesNotMatch(settings, /资质/);
  // 重置确认框仍说清“先备份、再删除、不可撤销”。
  assert.match(settings, /重置将先自动下载一份项目备份，再删除全部项目与通知记录，且无法撤销。/);
});

test("v1.0.8：登录不再预拉已下线的资质库（旧库不再弹过时提示）", () => {
  assert.doesNotMatch(app, /loadQualifications\(\)/);
  assert.doesNotMatch(app, /资质库未就绪/);
});

test("v1.0.10：清单与旧版 AI 列兼容层已下线，PDF 活数据仍在", () => {
  // 废标检查清单前端整体删除（v1.0.10）；旧备份的 AI 列也不再主动剥离。
  assert.doesNotMatch(ui, /废标检查清单/);
  assert.doesNotMatch(ui, /checklistSourceLabel/);
  assert.doesNotMatch(ui, /checklist-add/);
  assert.doesNotMatch(ui, /clear-checklist/);
  assert.doesNotMatch(read("../js/utils.js"), /export function stripAiColumns/);
  assert.doesNotMatch(projects, /stripAiColumns/);
  // PDF 全文 / 文件名仍是活数据（注册表与备份都在）。
  assert.match(read("../js/fields.js"), /key: "pdfText"/);
  assert.match(projects, /includesPdfText/);
});

/* ---------------- 4. docs/todo.md 收干净 ---------------- */

test("v1.0.8：todo.md 只留索引，不再堆与 changelog 重复的历史", () => {
  assert.match(todo, /当前 \*\*v1\.1\.1\*\*/);
  // 旧版逐条历史已删（这些标题只在 changelog 里留一份事实来源）。
  for (const gone of [
    "## v0.5.1 / v0.5.0 / v0.4.6",
    "## v0.4.4",
    "## v0.4.3",
    "## v0.4.2",
    "## v0.4.1",
    "历史细节（当时逐条的完成记录，保留原文）",
    "v0.5.1（已完成",
    "22/22 测试通过",
  ]) {
    assert.equal(todo.includes(gone), false, `todo.md 不应再有：${gone}`);
  }
  // 已下线的 v0.29.0 资质库不再被当成现有功能列着。
  assert.equal(todo.includes("v0.29.0：P1 四件套"), false);
  assert.match(todo, /已移除（v0\.50\.0）/);
  assert.match(todo, /招标全文是活数据，保留/);
  // 邮件提醒只留一句决策，不再带部署步骤。
  assert.equal(todo.includes("RESEND_API_KEY"), false);
  assert.equal(todo.includes("pg_cron"), false);
  assert.match(todo, /邮件提醒：不做/);
  // 索引里仍有当前版的里程碑，且比 changelog 短。
  assert.match(todo, /v1\.1\.1/);
  assert.ok(todo.split("\n").length < 40, "todo.md 应保持一屏可读完");
});

/* ---------------- 5. 真开一次抽屉：临期才显示，重新生成后又收回去 ---------------- */

test("v1.0.8：抽屉实跑 —— 剩 10 天显示临期提示，剩 60 天不显示，过期走过期提示", async () => {
  const { window, document } = parseHTML(html);
  globalThis.window = window;
  globalThis.document = document;
  window.matchMedia = () => ({ matches: false, addEventListener() {} });
  // linkedom 的文档没有真实地址，订阅链接拼装需要 window.location.origin。
  try {
    window.location = { origin: "https://bid-desk.test" };
  } catch {
    Object.defineProperty(window, "location", {
      value: { origin: "https://bid-desk.test" },
    });
  }
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const els = [
    "calendarMenuBtn",
    "calendarSheet",
    "calendarSheetClose",
    "calendarEmpty",
    "calendarActive",
    "calendarUrlInput",
    "calendarCopyBtn",
    "calendarRegenBtn",
    "calendarRevokeBtn",
    "calendarGenerateBtn",
    "calendarSetupHint",
    "calendarExpiredHint",
    "calendarExpiringHint",
    "calendarExpiringText",
    "calendarExpiringRegenBtn",
    "calendarMeta",
  ];
  const elements = Object.fromEntries(
    els.map((id) => [id, document.getElementById(id)])
  );

  const toasts = [];
  const ui = {
    trapFocusIn: () => {},
    releaseFocusTrap: () => {},
    restoreFocusTo: () => {},
    showToast: (m) => toasts.push(m),
    confirmDialog: async () => true,
  };
  let tokenInfo = {
    token: "8f3c1d0e-77aa-4a1e-9be0-2f1d5a6c9b11",
    expired: false,
    expiresAt: new Date(Date.now() + 10 * 24 * 3600 * 1000).toISOString(),
    lastReadAt: null,
  };
  let created = 0;
  const projectsApi = {
    getCalendarToken: async () => tokenInfo,
    isCalendarTableMissing: () => false,
    createCalendarToken: async () => {
      created += 1;
      return "11111111-2222-4333-8444-555555555555";
    },
    revokeCalendarTokens: async () => true,
  };

  const { createDrawers } = await import("../js/drawers.js");
  const drawers = createDrawers({
    elements,
    getState: () => ({}),
    setState: () => {},
    ui,
    projectsApi,
  });
  drawers.bindDrawers();

  const click = (el) => el.dispatchEvent(new window.Event("click", { bubbles: true }));
  const opened = async () => {
    click(elements.calendarMenuBtn);
    await new Promise((r) => setTimeout(r, 0));
  };

  // 剩 10 天：提示显示，且写清了剩几天、到哪天。
  await opened();
  assert.ok(elements.calendarSheet.classList.contains("hidden") === false);
  assert.equal(elements.calendarExpiringHint.classList.contains("hidden"), false);
  assert.match(elements.calendarExpiringText.textContent, /将在 10 天后到期/);
  assert.match(elements.calendarExpiringText.textContent, /\d{4}年\d{1,2}月\d{1,2}日/);
  assert.match(elements.calendarMeta.textContent, /有效期至/);
  assert.equal(elements.calendarExpiredHint.classList.contains("hidden"), true);

  // 点提示里的「重新生成」：换到新令牌（180 天）后提示自己收回去。
  click(elements.calendarExpiringRegenBtn);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(created, 1, "应真的生成了一条新令牌");
  assert.ok(toasts.some((t) => t.includes("旧链接已失效")));
  assert.equal(elements.calendarExpiringHint.classList.contains("hidden"), true);
  assert.match(
    elements.calendarUrlInput.value,
    /11111111-2222-4333-8444-555555555555$/
  );

  // 剩 60 天：不提示（别把正常使用的链接天天提醒）。
  tokenInfo = {
    token: "8f3c1d0e-77aa-4a1e-9be0-2f1d5a6c9b11",
    expired: false,
    expiresAt: new Date(Date.now() + 60 * 24 * 3600 * 1000).toISOString(),
    lastReadAt: null,
  };
  await opened();
  assert.equal(elements.calendarExpiringHint.classList.contains("hidden"), true);

  // 已过期：token 已置空，走「已订阅」区块外的过期提示与「生成订阅链接」。
  tokenInfo = { token: null, expired: true, expiresAt: "2026-11-01T00:00:00Z", lastReadAt: null };
  await opened();
  assert.equal(elements.calendarActive.classList.contains("hidden"), true);
  assert.equal(elements.calendarExpiredHint.classList.contains("hidden"), false);
  assert.equal(elements.calendarExpiringHint.classList.contains("hidden"), true);
});
