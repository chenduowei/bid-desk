/**
 * v1.0.10：彻底减法回归测试。
 *
 * 这一版只删不加，钉子集中在三件事：
 *  1. 删干净 —— 废标检查清单前端（HTML / JS / CSS / 字段注册表）、旧版 AI 列剥离
 *     兼容层（stripAiColumns）、孤立的清单 / 证据行样式、邮件提醒目录与文档，
 *     在运行时代码里一根引用都不剩。
 *  2. 没误伤 —— 线上库不碰：`supabase.sql` 一个字符不改（checklist 列与第 14 节
 *     删列段都还在），PDF 全文等活数据照旧。
 *  3. 版本号全站一致（check:version 的同一事实来源）。
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as utils from "../js/utils.js";
import {
  PROJECT_FIELDS,
  exportCsvColumns,
  toUiProject,
  patchFieldMap,
} from "../js/fields.js";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const exists = (path) => fs.existsSync(new URL(path, import.meta.url));

const app = read("../app.js");
const uiJs = read("../js/ui.js");
const utilsJs = read("../js/utils.js");
const projectsJs = read("../js/projects.js");
const fieldsJs = read("../js/fields.js");
const html = read("../index.html");
const cssFiles = ["base", "layout", "components", "views", "breakpoints"].map((n) => ({
  name: `css/${n}.css`,
  text: read(`../css/${n}.css`),
}));
const css = cssFiles.map((f) => f.text).join("\n");
const sql = read("../supabase.sql");
const pkg = JSON.parse(read("../package.json"));

const readAll = (dir, exts) =>
  fs
    .readdirSync(new URL(dir, import.meta.url))
    .filter((f) => exts.some((e) => f.endsWith(e)))
    .map((f) => ({ name: f, text: read(`${dir}/${f}`) }));

/* ---------------- 1. 前端代码与样式：checklist 清零 ---------------- */

test("v1.0.10：checklist 前端引用一根不剩（JS / HTML / CSS）", () => {
  const js = [{ name: "app.js", text: app }, ...readAll("../js", [".js"])];
  for (const f of js) {
    assert.doesNotMatch(f.text, /checklist/i, `${f.name} 仍含 checklist`);
  }
  assert.doesNotMatch(html, /checklist/i);
  for (const f of cssFiles) {
    assert.doesNotMatch(f.text, /checklist/i, `${f.name} 仍含 checklist`);
  }
});

test("v1.0.10：清单事件入口与分区折叠状态已删除", () => {
  for (const frag of [
    "checklist-add",
    "clear-checklist",
    "checklist-delete",
    "checklist-toggle",
    "toggle-section",
    "collapsedSections",
    "expandedSections",
  ]) {
    assert.equal(app.includes(frag), false, `app.js 不应再有 ${frag}`);
  }
  for (const frag of ["SECTION_OPEN_BY_DEFAULT", "isSectionOpen", "toggleSectionOpen"]) {
    assert.equal(utilsJs.includes(frag), false, `utils.js 不应再有 ${frag}`);
  }
});

test("v1.0.10：字段注册表 29 列，无 checklist，CSV 无清单列", () => {
  assert.equal(PROJECT_FIELDS.length, 29);
  assert.equal(PROJECT_FIELDS.some((f) => f.db === "checklist"), false);
  assert.equal("checklist" in patchFieldMap(), false);
  const labels = exportCsvColumns().map((c) => c.label);
  assert.equal(labels.some((l) => l.includes("清单")), false);
  const ui = toUiProject({ id: "p1", name: "某项目", checklist: [{ text: "x" }] });
  assert.equal("checklist" in ui, false);
});

test("v1.0.10：utils 不再导出清单与分区折叠函数", () => {
  for (const name of [
    "normalizeChecklist",
    "getChecklistProgress",
    "isSectionOpen",
    "toggleSectionOpen",
    "SECTION_OPEN_BY_DEFAULT",
  ]) {
    assert.equal(name in utils, false, `utils.js 不应再导出 ${name}`);
  }
});

/* ---------------- 2. 旧版 AI 列兼容层：删干净 ---------------- */

test("v1.0.10：stripAiColumns 与 AI_LEGACY_DB_COLUMNS 已删除", () => {
  assert.equal("stripAiColumns" in utils, false);
  assert.equal("AI_LEGACY_DB_COLUMNS" in utils, false);
  for (const f of [
    { name: "js/utils.js", text: utilsJs },
    { name: "js/projects.js", text: projectsJs },
    { name: "js/fields.js", text: fieldsJs },
    { name: "app.js", text: app },
  ]) {
    assert.doesNotMatch(f.text, /stripAiColumns|AI_LEGACY_DB_COLUMNS/, f.name);
  }
});

test("v1.0.10：备份导出与恢复不再调用剥离逻辑", () => {
  assert.doesNotMatch(projectsJs, /allRows\.map\(stripAiColumns\)/);
  assert.doesNotMatch(projectsJs, /\.map\(stripAiColumns\)/);
  // PDF 活数据仍在：备份仍可带全文、恢复仍归一化旧公司名。
  assert.match(projectsJs, /includesPdfText/);
  assert.match(projectsJs, /bidding_company: String\(row\.bidding_company/);
});

/* ---------------- 3. 孤立 CSS 死样式 ---------------- */

test("v1.0.10：.evidence-del 与 .struct-summary 已从 CSS 删除", () => {
  for (const f of cssFiles) {
    assert.equal(f.text.includes(".evidence-del"), false, `${f.name} 仍含 .evidence-del`);
    assert.equal(f.text.includes(".struct-summary"), false, `${f.name} 仍含 .struct-summary`);
  }
  // 其余按钮的焦点环分组不能被误删
  assert.match(
    css,
    /\.btn:focus-visible,[\s\S]*?\.upcoming-item:focus-visible,[\s\S]*?\{ outline: 2px solid var\(--accent\); outline-offset: 2px; \}/
  );
});

/* ---------------- 4. 邮件提醒目录与文档 ---------------- */

test("v1.0.10：邮件提醒 Edge Function 目录与 docs/reminders.md 已删除", () => {
  assert.equal(exists("../supabase/functions"), false);
  assert.equal(exists("../docs/reminders.md"), false);
});

test("v1.0.10：文档里不再把邮件提醒当现行功能指向", () => {
  const security = read("../SECURITY.md");
  const todo = read("../docs/todo.md");
  const readme = read("../README.md");
  const notes = read("../docs/notes.md");
  // SECURITY / todo / README 不再提这两个已删文件
  for (const [name, text] of [
    ["SECURITY.md", security],
    ["docs/todo.md", todo],
    ["README.md", readme],
  ]) {
    assert.equal(text.includes("send-bid-reminders"), false, `${name} 仍提 send-bid-reminders`);
    assert.equal(text.includes("reminders.md"), false, `${name} 仍提 reminders.md`);
  }
  // notes.md 可以在版本记录里写“已删”，但不能再把读者指引过去
  assert.doesNotMatch(notes, /详见 `docs\/reminders\.md`/);
  assert.doesNotMatch(notes, /仍未部署/);
  // 提醒机制本身还在：浏览器通知 + .ics 订阅各有一句。
  assert.match(notes, /浏览器通知仅在页面打开时触发/);
  assert.match(notes, /\.ics 日历订阅/);
});

/* ---------------- 5. 线上库不碰：supabase.sql 原样 ---------------- */

test("v1.0.10：supabase.sql 不动（checklist 列与第 14 节删列段都在）", () => {
  assert.match(sql, /checklist jsonb/);
  assert.match(sql, /add column if not exists checklist jsonb/);
  assert.match(sql, /drop column if exists risk_summary/);
  assert.match(sql, /-- 14\)/);
});

/* ---------------- 6. 版本号全站一致 ---------------- */

test("v1.0.10：版本号 1.0.10 全站一致（check:version 的同一事实来源）", () => {
  assert.equal(pkg.version, "1.0.10");
  assert.equal(utils.APP_VERSION, "1.0.10");
  assert.match(read("../sw.js"), /bid-assistant-v1\.0\.10/);
  assert.match(read("../docs/changelog.md"), /## \[1\.0\.10\]/);
  assert.match(read("../README.md"), /v1\.0\.10/);
  assert.match(read("../SECURITY.md"), /v1\.0\.10/);
  assert.match(read("../docs/todo.md"), /当前 \*\*v1\.0\.10\*\*/);
  assert.match(read("../docs/notes.md"), /当前以 \*\*v1\.0\.10/);
  assert.match(html, /v1\.0\.10/);
});
