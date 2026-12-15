/**
 * v1.1.1：设置菜单打不开的回归测试。
 *
 * v1.0.8 清 aiSettingsBtn 角标时，把 app.js 元素表里
 * `aiSettingsBtn: document.getElementById("aiSettingsBtn")` 整行删了，
 * js/settings.js 里那句 `elements.aiSettingsBtn?.addEventListener("click", openSettingsSheet)`
 * 于是挂到 undefined 上，顶栏「设置」与手机端菜单的「设置」都点不开弹窗。
 *
 * 钉子分三层：
 *  1. 源码层 —— app.js 的元素表里有 aiSettingsBtn，且全文件只此一处引用（旧角标不回来）。
 *  2. 结构层 —— index.html 有 #aiSettingsBtn，菜单项的 data-menu-target 指得回来。
 *  3. 行为层 —— 用 app.js 真实拼出来的元素表喂 js/settings.js：点设置按钮真的打开
 *     #settingsSheet（移除 hidden），关闭按钮与遮罩都能关上。
 *     元素表是从 app.js 源码取的，不是手写的，所以再有人删这行，这里会红。
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseHTML } from "linkedom";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const app = read("../app.js");
const html = read("../index.html");
const settingsJs = read("../js/settings.js");
const dataIoJs = read("../js/data-io.js");
const { getReminderDays } = await import("../js/utils.js");

const { window, document } = parseHTML(html);
globalThis.window = window;
globalThis.document = document;
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

/** 从 app.js 源码里取出 `const elements = {…}` 字面量，按 app 的方式建元素表。 */
const buildRealElements = () => {
  const prefix = "const elements = ";
  const start = app.indexOf(prefix + "{");
  assert.ok(start >= 0, "app.js 里应能找到 const elements = {");
  const end = app.indexOf("\n  };", start);
  assert.ok(end > start, "元素表应以 `  };` 收尾");
  const literal = app.slice(start + prefix.length, end + 4);
  return new Function("document", `return (${literal});`)(document);
};

const click = (el) => el.dispatchEvent(new window.Event("click", { bubbles: true }));

/* ---------------- 1. 源码层 ---------------- */

test("v1.1.1：app.js 元素表里有 aiSettingsBtn，且只此一行", () => {
  const elements = buildRealElements();
  // 只比 id，不比节点本身：断言失败时打印一个大 DOM 节点会很慢，也看不出问题。
  assert.equal(
    elements.aiSettingsBtn?.id,
    "aiSettingsBtn",
    "elements.aiSettingsBtn 必须指向真实按钮（v1.0.8 误删过一次）"
  );
  assert.match(app, /aiSettingsBtn: document\.getElementById\("aiSettingsBtn"\),/);
  // 原来挑角标的那段已随 v1.0.8 下线，别再回到 app.js 里：这个名字只应出现在元素表那一行。
  const lines = app.split("\n").filter((l) => l.includes("aiSettingsBtn"));
  assert.equal(lines.length, 1, `aiSettingsBtn 只应在元素表一行：${lines.join(" | ")}`);
});

test("v1.1.1：设置按钮的点击事件确实绑在 elements.aiSettingsBtn 上", () => {
  // 绑定句本身留着；它靠的是元素表里那行，不能改成别处取节点。
  assert.match(
    settingsJs,
    /elements\.aiSettingsBtn\?\.addEventListener\("click", openSettingsSheet\)/
  );
  // 元素表漏了某个按钮时，可选链会安静地什么都不做 —— 设置按钮必须真实存在于元素表。
  const elements = buildRealElements();
  assert.equal(elements.aiSettingsBtn?.id, "aiSettingsBtn");
});

/* ---------------- 2. 结构层 ---------------- */

test("v1.1.1：index.html 有 #aiSettingsBtn，手机端菜单项指得回来", () => {
  const btn = document.getElementById("aiSettingsBtn");
  assert.ok(btn, "顶栏应有「设置」按钮");
  assert.equal(btn.textContent.trim(), "设置");
  const menuItem = document.querySelector('[data-menu-target="aiSettingsBtn"]');
  assert.ok(menuItem, "手机端菜单应有「设置」项");
  // 菜单项的行为是 app.js 里的 document.getElementById(item.dataset.menuTarget).click()：
  // 目标 id 必须真实存在，否则点了没反应。
  assert.ok(document.getElementById(menuItem.dataset.menuTarget));
});

test("v1.1.1：其它菜单项的 data-menu-target 也都指得回真实节点", () => {
  const targets = [...document.querySelectorAll("[data-menu-target]")].map(
    (el) => el.dataset.menuTarget
  );
  assert.ok(targets.length >= 6, "菜单项不应只剩几个");
  for (const id of targets) {
    assert.ok(document.getElementById(id), `菜单项 ${id} 指向的节点不存在`);
  }
});

/* ---------------- 3. 行为层 ---------------- */

test("v1.1.1：点设置按钮真的打开设置弹窗，关闭按钮与遮罩都能关上", async () => {
  const { createSettings } = await import("../js/settings.js");
  const elements = buildRealElements();
  const state = { user: { id: "u1", email: "a@example.com" }, selectedIds: new Set() };
  const settings = createSettings({
    elements,
    getState: () => state,
    setState: (patch) => Object.assign(state, patch),
    ui: {
      showToast: () => {},
      trapFocusIn: () => {},
      releaseFocusTrap: () => {},
      restoreFocusTo: () => {},
      render: () => {},
      confirmDialog: async () => true,
    },
    projectsApi: { exportBackup: async () => true, loadProjects: async () => [] },
    getClient: () => null,
  });
  settings.bindSettings();

  const sheet = document.getElementById("settingsSheet");
  assert.ok(sheet.classList.contains("hidden"), "初始应是收起的");
  assert.ok(elements.aiSettingsBtn, "元素表里得先有这个按钮，否则下面点的是 undefined");

  // 桌面 / 手机菜单走同一条路：都是点这个按钮。
  click(elements.aiSettingsBtn);
  assert.equal(settings.isOpen(), true, "点设置按钮应打开弹窗");
  assert.equal(sheet.classList.contains("hidden"), false, "弹窗应真的显示出来");
  // 打开时提醒天数按本机设置回填
  assert.equal(elements.reminderDays.value, String(getReminderDays()));

  // 关闭按钮
  click(document.getElementById("settingsSheetClose"));
  assert.equal(settings.isOpen(), false);
  assert.ok(sheet.classList.contains("hidden"));

  // 遮罩（[data-action="close-settings"]）
  click(elements.aiSettingsBtn);
  assert.equal(sheet.classList.contains("hidden"), false);
  click(sheet.querySelector('[data-action="close-settings"]'));
  assert.equal(settings.isOpen(), false);
  assert.ok(sheet.classList.contains("hidden"));
});

test("v1.1.1：点手机端菜单项「设置」也能打开弹窗（菜单点的就是原按钮）", async () => {
  const { createSettings } = await import("../js/settings.js");
  const elements = buildRealElements();
  const state = { user: null, selectedIds: new Set() };
  const settings = createSettings({
    elements,
    getState: () => state,
    setState: (patch) => Object.assign(state, patch),
    ui: {
      showToast: () => {},
      trapFocusIn: () => {},
      releaseFocusTrap: () => {},
      restoreFocusTo: () => {},
      render: () => {},
      confirmDialog: async () => true,
    },
    projectsApi: { exportBackup: async () => true, loadProjects: async () => [] },
    getClient: () => null,
  });
  settings.bindSettings();

  const item = document.querySelector('[data-menu-target="aiSettingsBtn"]');
  assert.ok(elements.aiSettingsBtn, "元素表里得先有这个按钮，菜单点它才有反应");
  // app.js 的处理：先收菜单，再点目标按钮。
  document.getElementById(item.dataset.menuTarget).click();
  assert.equal(settings.isOpen(), true);
  assert.equal(
    document.getElementById("settingsSheet").classList.contains("hidden"),
    false
  );
});

/* ---------------- 4. 顺手核查：不再读不存在的节点 ---------------- */

test("v1.1.1：备份不再读已下线的「含招标全文」勾选框", () => {
  assert.doesNotMatch(dataIoJs, /backupIncludePdfText/);
  assert.match(dataIoJs, /projectsApi\.exportBackup\(\)/);
  // exportBackup 不传参即全保真备份（含招标全文，口径见 projects.js）。
  assert.equal(document.getElementById("backupIncludePdfText"), null);
});

test("v1.1.1：js/ 里读的每个 elements 键都在 app.js 元素表里有定义", () => {
  const elements = buildRealElements();
  const files = fs
    .readdirSync(new URL("../js/", import.meta.url))
    .filter((f) => f.endsWith(".js"));
  const missing = [];
  for (const f of files) {
    const src = read(`../js/${f}`);
    for (const m of src.matchAll(/\belements\.(\w+)/g)) {
      if (!(m[1] in elements)) missing.push(`${f} -> elements.${m[1]}`);
    }
    for (const m of src.matchAll(/\belements\.form\.(\w+)/g)) {
      if (!(m[1] in elements.form)) missing.push(`${f} -> elements.form.${m[1]}`);
    }
  }
  assert.deepEqual(missing, [], `这些引用在元素表里没有对应项：${missing.join(", ")}`);
});
