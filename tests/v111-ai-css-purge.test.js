/**
 * v1.1.0：AI 结果卡死样式清理回归测试。
 *
 * v0.50.0 下线招标文件 AI 解析、v1.0.10 补齐清单与孤立样式之后，`css/` 里还剩一整套
 * 旧「风险与条款」结果卡的样式（`.risk-*` / `.evidence-*` / 结论结构列表 / 核对与收起按钮）。
 * 页面上早已没有任何节点带这些类名 —— 这一版把它们整体删掉，本文件的钉子集中在四件事：
 *  1. 删干净 —— 五份 CSS 里 `.risk-*`、`.evidence-*`、`.struct-*`、`.verify-btn`、
 *     `.section-collapse-btn` 一个不剩，运行时代码（HTML / JS）本来就没有引用。
 *  2. 没误伤 —— 紧挨着被删规则的活样式（`.deadline-line`、`.auth-poster-en` 的换行兜底、
 *     `.load-more-btn`、`.empty-icon .empty-ico`）与焦点环分组都还在，选择器列表没有断逗号。
 *  3. 线上库不碰 —— `supabase.sql` 一行不改（AI 列与第 14 节删列段原样保留）。
 *  4. 版本号全站一致（check:version 的同一事实来源）。
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as utils from "../js/utils.js";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");

const app = read("../app.js");
const html = read("../index.html");
const sql = read("../supabase.sql");
const pkg = JSON.parse(read("../package.json"));
const cssFiles = ["base", "layout", "components", "views", "breakpoints"].map((n) => ({
  name: `css/${n}.css`,
  text: read(`../css/${n}.css`),
}));
const css = cssFiles.map((f) => f.text).join("\n");

const readAll = (dir, exts) =>
  fs
    .readdirSync(new URL(dir, import.meta.url))
    .filter((f) => exts.some((e) => f.endsWith(e)))
    .map((f) => ({ name: `${dir}/${f}`, text: read(`${dir}/${f}`) }));

/** 去掉注释再扫选择器，避免历史注释里的类名误报。 */
const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
const cssCode = cssFiles.map((f) => ({ name: f.name, text: stripComments(f.text) }));

/* ---------------- 1. 死样式清零 ---------------- */

test("v1.1.0：CSS 里不再有 .risk-* / .evidence-* 选择器", () => {
  for (const f of cssCode) {
    assert.doesNotMatch(f.text, /\.risk-/, `${f.name} 仍含 .risk-*`);
    assert.doesNotMatch(f.text, /\.evidence-/, `${f.name} 仍含 .evidence-*`);
  }
});

test("v1.1.0：CSS 里不再有 .struct-* 与旧风险卡专用按钮类", () => {
  for (const f of cssCode) {
    assert.doesNotMatch(f.text, /\.struct-/, `${f.name} 仍含 .struct-*`);
    assert.doesNotMatch(f.text, /\.verify-btn/, `${f.name} 仍含 .verify-btn`);
    assert.doesNotMatch(f.text, /\.section-collapse-btn/, `${f.name} 仍含 .section-collapse-btn`);
  }
});

test("v1.1.0：旧风险卡相关字样在 CSS 里也一并清掉（含注释）", () => {
  // 注释里不该再留着「风险报告 / AI 结果」「分区折叠：风险卡片」这类空壳小节头
  assert.doesNotMatch(css, /风险报告 \/ AI 结果/);
  assert.doesNotMatch(css, /分区折叠：风险卡片/);
  assert.doesNotMatch(css, /风险与清单/);
  // 结论结构列表与证据行的实现函数早就没了，CSS 不该再提
  assert.doesNotMatch(css, /evidence-actions/);
});

test("v1.1.0：运行时代码本来就没有引用（HTML / app.js / js/）", () => {
  const sources = [{ name: "index.html", text: html }, { name: "app.js", text: app }, ...readAll("../js", [".js"])];
  for (const f of sources) {
    for (const frag of ["risk-report", "risk-head", "evidence-meta", "struct-list", "verify-btn", "section-collapse-btn"]) {
      assert.equal(f.text.includes(frag), false, `${f.name} 不应再出现 ${frag}`);
    }
  }
});

/* ---------------- 2. 没误伤 ---------------- */

test("v1.1.0：紧挨着被删规则的活样式都还在", () => {
  assert.match(css, /\.deadline-line \{\n  margin: 14px 0 0;/);
  assert.match(css, /\.auth-poster-en \{ white-space: normal; \}/);
  assert.match(css, /\.load-more-btn \{ width: 100%;/);
  assert.match(css, /\.empty-icon \.empty-ico \{ width: 28px; height: 28px;/);
  assert.match(css, /\.settings-version \{ margin: var\(--sp-4\) 0 0;/);
  // 详情区在桌面断点里仍按两列定义列表排版（注释改写过，但规则在）
  assert.match(css, /\.project-details > \.collapse-inner \{ margin: 0 14px; \}/);
});

test("v1.1.0：选择器列表没有断逗号，焦点环分组完整", () => {
  for (const f of cssCode) {
    assert.doesNotMatch(f.text, /,[\s]*\{/, `${f.name} 有以逗号结尾的选择器列表`);
  }
  assert.match(
    css,
    /\.btn:focus-visible,[\s\S]*?\.upcoming-item:focus-visible,[\s\S]*?\{ outline: 2px solid var\(--accent\); outline-offset: 2px; \}/
  );
});

test("v1.1.0：五份 CSS 仍可正常拼接（大括号平衡）", () => {
  for (const f of cssCode) {
    const open = (f.text.match(/\{/g) || []).length;
    const close = (f.text.match(/\}/g) || []).length;
    assert.equal(open, close, `${f.name} 大括号不平衡`);
    assert.ok(f.text.trim().length > 0, `${f.name} 不应被清空`);
  }
});

/* ---------------- 3. 线上库不碰 ---------------- */

test("v1.1.0：supabase.sql 不动（AI 列与第 14 节删列段都在）", () => {
  assert.match(sql, /risk_summary/);
  assert.match(sql, /risk_points/);
  assert.match(sql, /drop column if exists risk_summary/);
  assert.match(sql, /-- 14\)/);
});

/* ---------------- 4. 版本号全站一致 ---------------- */

test("v1.1.1：版本号 1.1.1 全站一致（check:version 的同一事实来源）", () => {
  assert.equal(pkg.version, "1.1.1");
  assert.equal(utils.APP_VERSION, "1.1.1");
  assert.match(read("../sw.js"), /bid-assistant-v1\.1\.1/);
  assert.match(read("../docs/changelog.md"), /## \[1\.1\.1\]/);
  assert.match(read("../README.md"), /当前版本 v1\.1\.1/);
  assert.match(read("../SECURITY.md"), /当前 `v1\.1\.1`/);
  assert.match(read("../docs/todo.md"), /当前 \*\*v1\.1\.1\*\*/);
  assert.match(read("../docs/notes.md"), /当前以 \*\*v1\.1\.1/);
  // index.html 两处：页眉徽标 + 设置页底部
  assert.match(html, /app-version-badge" aria-label="应用版本">v1\.1\.1</);
  assert.match(html, /投标工作台 · BidDesk v1\.1\.1</);
});
