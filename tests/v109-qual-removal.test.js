/**
 * v1.0.9：彻底删掉「我的资质」抽屉与资质死代码。
 *
 * 这件事故意分两头钉：
 *  1. 死界面与死代码要一根不剩 —— HTML 节点、元素表、state、抽屉事件、projectsApi、
 *     UI 渲染函数、CSS 规则，全部不再出现（否则下次改抽屉又会踩到空元素）。
 *  2. 活数据与旧数据兼容一个都不能误伤 —— `checklist`（废标检查清单）、
 *     `stripAiColumns` 与 AI 遗留列剥离、`supabase.sql` 第 9 节的 qualifications 表。
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseHTML } from "linkedom";

import {
  APP_VERSION,
  stripAiColumns,
} from "../js/utils.js";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const html = read("../index.html");
const app = read("../app.js");
const drawersJs = read("../js/drawers.js");
const projectsJs = read("../js/projects.js");
const uiJs = read("../js/ui.js");
const utilsJs = read("../js/utils.js");
const fieldsJs = read("../js/fields.js");
const viewsCss = read("../css/views.css");
const baseCss = read("../css/base.css");
const breakpointsCss = read("../css/breakpoints.css");
const sql = read("../supabase.sql");
const pkg = JSON.parse(read("../package.json"));
const sw = read("../sw.js");
const changelog = read("../docs/changelog.md");
const notes = read("../docs/notes.md");
const readme = read("../README.md");

const { document } = parseHTML(html);

/* ---------------- 1. 死界面：DOM 里不再有资质抽屉 ---------------- */

test("v1.0.9：index.html 里不再有 #qualSheet 抽屉与任何 qual* 节点", () => {
  assert.equal(document.getElementById("qualSheet"), null);
  for (const id of [
    "qualSheetTitle",
    "qualSheetClose",
    "qualClose",
    "qualCategory",
    "qualName",
    "qualDetails",
    "qualExpires",
    "qualSaveBtn",
    "qualCancelEditBtn",
    "qualList",
    "qualCount",
    "qualMenuBtn",
  ]) {
    assert.equal(document.getElementById(id), null, `#${id} 应已删除`);
  }
  // 兜底：任何 id 以 qual 开头的元素都不该留下（小写比较）。
  const leftovers = [...document.querySelectorAll("[id]")]
    .map((el) => el.id)
    .filter((id) => id.toLowerCase().startsWith("qual"));
  assert.deepEqual(leftovers, [], `残留的资质节点：${leftovers.join(", ")}`);
});

test("v1.0.9：index.html 源码不再出现「我的资质」「资质库」「qualSheet」", () => {
  assert.doesNotMatch(html, /qualSheet/i);
  assert.doesNotMatch(html, /我的资质/);
  assert.doesNotMatch(html, /资质库/);
  assert.doesNotMatch(html, /close-qual/);
  // 页面可见文字里也没有（防止只剩标题 / 空状态文案）。
  assert.doesNotMatch(document.body.textContent, /我的资质|资质库/);
});

/* ---------------- 2. 死代码：元素表 / state / 事件 / 数据层 / 渲染层 ---------------- */

test("v1.0.9：app.js 的元素表与 state 里没有资质残留", () => {
  assert.doesNotMatch(app, /qual/i);
  assert.doesNotMatch(app, /我的资质|资质库/);
  // 注释里也不该再留“待删”的口子。
  assert.doesNotMatch(app, /loadQualifications/);
});

test("v1.0.9：js/drawers.js 只剩三个抽屉，无资质事件绑定", () => {
  assert.doesNotMatch(drawersJs, /qual/i);
  assert.doesNotMatch(drawersJs, /我的资质|资质库/);
  // 三个抽屉的关闭还在（删代码别把邻居带走）。
  assert.match(drawersJs, /bindSheetSwipeGesture\(elements\.guaranteeSheet/);
  assert.match(drawersJs, /bindSheetSwipeGesture\(elements\.calendarSheet/);
  assert.match(drawersJs, /bindSheetSwipeGesture\(elements\.trashSheet/);
  assert.match(drawersJs, /const closeTop = \(\) => \{/);
});

test("v1.0.9：projectsApi 不再导出资质 CRUD，ui 不再导出 renderQualList", () => {
  for (const fn of [
    "loadQualifications",
    "saveQualification",
    "deleteQualification",
  ]) {
    assert.doesNotMatch(projectsJs, new RegExp(fn), `projects.js 不应再有 ${fn}`);
  }
  assert.doesNotMatch(projectsJs, /\.from\("qualifications"\)/);
  assert.doesNotMatch(uiJs, /renderQualList|QUAL_CATEGORY_ORDER/);
  assert.doesNotMatch(uiJs, /qual/i);
});

test("v1.0.9：CSS 里资质样式全部删干净（含对照徽标）", () => {
  for (const [name, css] of [
    ["views.css", viewsCss],
    ["base.css", baseCss],
    ["breakpoints.css", breakpointsCss],
  ]) {
    assert.doesNotMatch(css, /\.qual[-.]/, `${name} 不应再有 .qual-* 规则`);
    assert.doesNotMatch(css, /我的资质|资质库/, `${name} 注释里也不该再提`);
  }
  // 与资质同组的邻居要留着。
  assert.match(viewsCss, /\.guarantee-row \{ border-bottom-color: var\(--hairline\); \}/);
  assert.match(viewsCss, /\.struct-summary \{/);
});

/* ---------------- 3. 活数据与旧备份兼容：一样没少 ---------------- */

test("v1.0.9：checklist 活数据与来源徽标仍在", () => {
  assert.match(uiJs, /废标检查清单/);
  assert.match(uiJs, /checklistSourceLabel/);
  assert.match(uiJs, /"ai-invalid"/);
  assert.match(uiJs, /"ai-risk"/);
  assert.match(uiJs, /checklist-add/);
});

test("v1.0.9：旧备份的 AI 遗留列照旧剥离（含 qualification 列名）", () => {
  assert.equal(typeof stripAiColumns, "function");
  assert.match(utilsJs, /"qualification",/);
  assert.match(fieldsJs, /qualification/);
  // 真剥一次：5 个遗留列去掉，活数据原样留下。
  const row = {
    id: "p1",
    name: "某项目",
    risk_summary: "x",
    risk_points: [],
    qualification: [],
    invalid_bid_clauses: [],
    extracted_meta: {},
    checklist: [{ text: "要盖章", source: "manual" }],
    pdf_text: "全文",
  };
  const out = stripAiColumns(row);
  for (const col of [
    "risk_summary",
    "risk_points",
    "qualification",
    "invalid_bid_clauses",
    "extracted_meta",
  ]) {
    assert.equal(col in out, false, `应剥掉 ${col}`);
  }
  assert.equal(out.checklist.length, 1);
  assert.equal(out.pdf_text, "全文");
  assert.equal(out.name, "某项目");
  assert.equal(row.qualification.length, 0, "不改原对象");
});

test("v1.0.9：supabase.sql 第 9 节的 qualifications 表原样保留（线上库不动）", () => {
  assert.match(sql, /-- 9\) v0\.29\.0/);
  assert.match(sql, /create table if not exists public\.qualifications/);
  assert.match(sql, /alter table public\.qualifications enable row level security/);
  assert.match(sql, /grant select, insert, update, delete on public\.qualifications/);
});

/* ---------------- 4. 抽屉模块与现有 DOM 仍然对得上（真绑一次） ---------------- */

test("v1.0.9：删完之后抽屉模块仍能用现有 DOM 正常绑定、开关", async () => {
  const { window, document: doc } = parseHTML(html);
  globalThis.window = window;
  globalThis.document = doc;
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const ids = [
    "guaranteeSheet",
    "guaranteeSheetClose",
    "guaranteeList",
    "guaranteeCount",
    "guaranteeStatCard",
    "guaranteeTotals",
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
    "trashMenuBtn",
    "trashSheet",
    "trashSheetClose",
    "trashList",
    "emptyTrashBtn",
  ];
  const elements = Object.fromEntries(ids.map((id) => [id, doc.getElementById(id)]));

  const state = { trashLimit: 50 };
  const ui = {
    trapFocusIn: () => {},
    releaseFocusTrap: () => {},
    restoreFocusTo: () => {},
    showToast: () => {},
    confirmDialog: async () => true,
    showTrashSkeleton: () => {},
    renderTrashList: () => {},
  };
  const projectsApi = {
    loadDeletedProjects: async () => [],
    restoreProject: async () => true,
    permanentlyDeleteProject: async () => true,
    isCalendarTableMissing: () => false,
    getCalendarToken: async () => null,
    createCalendarToken: async () => null,
    revokeCalendarTokens: async () => true,
  };

  const { createDrawers } = await import("../js/drawers.js");
  const drawers = createDrawers({
    elements,
    getState: () => state,
    setState: (patch) => Object.assign(state, patch),
    ui,
    projectsApi,
  });

  // 绑定本身不能炸（删了 HTML 却漏删 JS 引用的话，这里会 ReferenceError）。
  assert.doesNotThrow(() => drawers.bindDrawers());

  const click = (el) => el.dispatchEvent(new window.Event("click", { bubbles: true }));
  click(elements.guaranteeStatCard);
  assert.equal(elements.guaranteeSheet.classList.contains("hidden"), false, "保证金抽屉能打开");
  assert.equal(drawers.closeTop(), true, "closeTop 能关掉最上层抽屉");
  assert.equal(elements.guaranteeSheet.classList.contains("hidden"), true);
  assert.equal(drawers.closeTop(), false, "没有抽屉开着时返回 false");
});

/* ---------------- 5. 版本号 1.0.9 全站一致 ---------------- */

test("v1.0.9：版本号 1.0.9 全站一致（check:version 的同一事实来源）", () => {
  assert.equal(pkg.version, "1.0.9");
  assert.equal(APP_VERSION, "1.0.9");
  assert.match(sw, /bid-assistant-v1\.0\.9/);
  assert.match(changelog, /## \[1\.0\.9\]/);
  assert.match(notes, /当前以 \*\*v1\.0\.9/);
  assert.match(readme, /v1\.0\.9/);
  assert.match(html, /v1\.0\.9/);
  assert.match(document.querySelector(".settings-version").textContent, /BidDesk v1\.0\.9/);
});
