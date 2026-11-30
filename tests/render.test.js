/**
 * v0.35.0：渲染层的最小 DOM 测试（node --test + linkedom，无编译）。
 * 覆盖这次审查里“只在渲染与交互层才看得到”的几条：
 *   - 搜/筛无结果时说“没有匹配的项目”，不是“还没有项目”；
 *   - 项目行容器不再冒充 role=button，行尾箭头是真正的按钮；
 *   - 详情区状态是带 aria-pressed 的三选一；
 *   - 即将到期按“事项”计数（含驼峰截止字段）；
 *   - 回收站剩余天数、保证金合计；
 *   - 三出口确认框的返回值。
 * 只加载 index.html 的骨架（不执行 app.js），不碰网络与 Supabase。
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseHTML } from "linkedom";
import {
  getCountdownInfo,
  resolveRestoreDecision,
  splitRestoreRows,
  upsertById,
} from "../js/utils.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const { window, document } = parseHTML(html);

// ui.js 只在函数体里用 document / window / CSS，import 前把这些挂到全局即可。
globalThis.window = window;
globalThis.document = document;
globalThis.CSS = { escape: (s) => String(s).replace(/["\\]/g, "\\$&") };
window.matchMedia = () => ({ matches: true }); // 减少动效 → 统计直接赋值，不跑 rAF
// ui.js 的提醒窗口读 localStorage（Node 里没有）——给一个内存替身。
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

const { createUi } = await import("../js/ui.js");

const IDS = [
  "list", "filterResultCount", "search", "statusFilter", "resultFilter", "sortBy",
  "toastWrap", "syncStatus", "upcomingList", "upcomingDesc", "deadlineTip", "refundTip",
  "trashList", "trashLimit", "guaranteeList", "guaranteeCount", "guaranteeTotals",
  "calendarGrid", "calendarDayList", "calendarTitle", "calendarDayTitle", "calendarView",
  "totalCount", "registeringCount", "makingCount", "openedCount", "inTransitGuarantee",
  "upcomingCount", "winRate", "collapseAllBtn", "offlineBanner", "scrollProgress",
  "backToTopBtn", "goToBottomBtn", "themeBtn",
  "confirmDialog", "confirmDialogTitle", "confirmDialogMessage", "confirmDialogCancel",
  "confirmDialogOk", "confirmDialogAlt", "confirmDialogActions", "confirmDialogTyping",
  "confirmDialogPhrase", "confirmDialogInput",
];
const elements = {};
for (const id of IDS) elements[id] = document.getElementById(id);

// linkedom 的 <select> 只有 value getter：直接点选 option。
const setSelect = (el, value) => {
  for (const opt of el.querySelectorAll("option")) {
    if (opt.getAttribute("value") === value) opt.setAttribute("selected", "");
    else opt.removeAttribute("selected");
  }
};
elements.search.value = "";
setSelect(elements.statusFilter, "all");
setSelect(elements.sortBy, "date-desc");
setSelect(elements.resultFilter, "all");

const state = {
  projects: [],
  expandedIds: new Set(),
  collapsedSections: new Set(),
  expandedSections: new Set(),
  selectMode: false,
  selectedIds: new Set(),
  listLimit: 50,
  trashLimit: 50,
  calYear: 2026,
  calMonth: 10,
  calSelected: "2026-11-19",
  offlineSnapshot: false,
};
const ui = createUi(elements, () => state);

const project = (over = {}) => ({
  id: "p1",
  date: "2026-11-25",
  bidTime: "",
  type: "房建工程",
  name: "某市人民医院综合楼",
  biddingCompany: "青海一建",
  tenderer: "",
  amount: "",
  guarantee: "",
  contact: "张三",
  status: "制作中",
  notes: "",
  result: "",
  ...over,
});

const render = (filters = {}) => {
  elements.search.value = filters.keyword || "";
  setSelect(elements.statusFilter, filters.status || "all");
  setSelect(elements.resultFilter, filters.result || "all");
  ui.render();
};

test("搜不到时列表说“没有匹配的项目”，并给一键清除，而不是“还没有项目”", () => {
  state.projects = [project()];
  render({ keyword: "zzz不存在" });
  const listHtml = elements.list.innerHTML;
  assert.match(listHtml, /没有匹配的项目/);
  assert.doesNotMatch(listHtml, /还没有项目/);
  assert.match(listHtml, /data-action="clear-filters"/);
  assert.match(elements.filterResultCount.textContent, /筛选结果：0 个（共 1 个）/);
});

test("真的没有项目（且无筛选）时才说“还没有项目”", () => {
  state.projects = [];
  render();
  assert.match(elements.list.innerHTML, /还没有项目/);
  assert.doesNotMatch(elements.list.innerHTML, /没有匹配的项目/);
});

test("结果筛选未命中同样走“没有匹配的项目”", () => {
  state.projects = [project({ status: "已开标", result: "未中标" })];
  render({ result: "已中标" });
  assert.match(elements.list.innerHTML, /没有匹配的项目/);
});

test("项目行：容器不再 role=button，行尾箭头是真按钮且带 aria-expanded", () => {
  state.projects = [project()];
  state.expandedIds = new Set();
  render();
  const head = elements.list.querySelector(".project-head");
  assert.equal(head.getAttribute("role"), null);
  assert.equal(head.getAttribute("tabindex"), null);
  const chevron = elements.list.querySelector(".project-chevron-btn");
  assert.equal(chevron.tagName, "BUTTON");
  assert.equal(chevron.getAttribute("aria-expanded"), "false");
  assert.match(chevron.getAttribute("aria-label"), /展开/);
});

test("详情区：项目状态是带 aria-pressed 的三选一", () => {
  state.projects = [project({ status: "制作中" })];
  state.expandedIds = new Set(["p1"]);
  render();
  const chips = [...elements.list.querySelectorAll(".status-chip")];
  assert.deepEqual(chips.map((c) => c.dataset.status), ["报名中", "制作中", "已开标"]);
  assert.deepEqual(chips.map((c) => c.getAttribute("aria-pressed")), ["false", "true", "false"]);
  assert.ok(chips[1].classList.contains("active"));
});

// v0.35.4：手机端让状态三选一平铺一行的样式靠 kv-row-status 这一类挂钩，
// 它只出现在「项目状态」那一行（其余 kv 行仍是左标签 + 右值）。
test("详情区：v0.40.0 按开标时间/项目类型/投标公司 + 项目名称 + 联系人/中标结果/备注排布", () => {
  state.projects = [project()];
  state.expandedIds = new Set(["p1"]);
  render();
  const rows = [...elements.list.querySelectorAll(".kv-row")];
  assert.ok(rows.some((r) => r.classList.contains("kv-row-time")));
  assert.ok(rows.some((r) => r.classList.contains("kv-row-type")));
  assert.ok(rows.some((r) => r.classList.contains("kv-row-company")));
  assert.ok(rows.some((r) => r.classList.contains("kv-row-name")));
  assert.ok(elements.list.querySelector(".project-head-actions .status-quick-inline"));
});

// v0.35.6：卡片元信息行只剩「日期开标 · 类型」，投标公司包进 .project-sub-company
// 由手机端隐去；详情区把与卡头重复的「项目名称 / 项目类型」挂上对应的 kv-row-* 类。
test("项目卡：投标公司单独包在 .project-sub-company 里（手机端隐去）", () => {
  state.projects = [project({ biddingCompany: "青海一建建筑工程有限责任公司" })];
  state.expandedIds = new Set();
  render();
  const sub = elements.list.querySelector(".project-sub");
  assert.ok(sub, "卡片副标题仍在");
  assert.match(sub.textContent, /开标/);
  const company = sub.querySelector(".project-sub-company");
  assert.ok(company, "投标公司要包一层 .project-sub-company");
  assert.match(company.textContent, /青海一建建筑工程有限责任公司/);
  // 桌面端顺序不变：公司仍在副标题末尾
  assert.ok(sub.textContent.trim().endsWith("青海一建建筑工程有限责任公司"));
});

test("详情区：项目名称 / 项目类型带走样式的挂点，备注带 kv-row-note", () => {
  state.projects = [project({ name: "某某项目", type: "市政工程", notes: "资质原件已备齐" })];
  state.expandedIds = new Set(["p1"]);
  render();
  const rowOfLabel = (label) =>
    [...elements.list.querySelectorAll(".kv-row")].find(
      (r) => r.querySelector(".kv-label")?.textContent === label
    );
  assert.ok(rowOfLabel("项目名称").classList.contains("kv-row-name"));
  assert.ok(rowOfLabel("项目类型").classList.contains("kv-row-type"));
  assert.ok(rowOfLabel("备注").classList.contains("kv-row-note"));
});

test("详情区：展开后 body 带 detail-open（手机端据此收起浮动「＋」）", () => {
  state.projects = [project()];
  state.expandedIds = new Set(["p1"]);
  render();
  assert.ok(document.body.classList.contains("detail-open"));
  state.expandedIds = new Set();
  render();
  assert.equal(document.body.classList.contains("detail-open"), false);
});

test("即将到期：手机端收起态的摘要写清事项数与最近一条", () => {
  state.projects = [
    project({ id: "p1", date: "2026-11-20", registrationDeadline: "2026-11-19" }),
    project({ id: "p2", date: "2026-11-21" }),
  ];
  const RealDate = Date;
  const fixed = new RealDate("2026-11-19T08:00:00");
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [fixed]));
    }
    static now() {
      return fixed.getTime();
    }
  };
  try {
    render();
    const summary = document.getElementById("upcomingSummary");
    assert.ok(summary, "index.html 里应有 #upcomingSummary");
    // v0.35.6：摘要与标题排成一行，文案压到「近 7 天 · 报名截止 今天」
    // （事项数交给上面的「临近」统计卡，这里不再重复，360 才不会截掉「今天」）
    assert.match(summary.textContent, /近 7 天/);
    assert.match(summary.textContent, /报名截止 今天/);
    assert.doesNotMatch(summary.textContent, /个截止/);
    // 摘要按钮包住整行（手机端是它把横条收起来的）
    const btn = document.getElementById("upcomingSummaryBtn");
    assert.equal(btn.getAttribute("aria-controls"), "upcomingList");
    assert.ok(summary.closest("#upcomingSummaryBtn"));
  } finally {
    globalThis.Date = RealDate;
  }
});

// v0.35.7：废标检查清单默认收起（手机与电脑同一套）——展开详情时先给一条紧凑标题栏
// （清单名 + 已完成 X/Y + 箭头），点整条展开；展开态记在 state.expandedSections。




// v0.35.7：长项目名在卡头最多两行会被截，详情区要能看全。
test("详情区：长项目名完整渲染在 .kv-row-name 里（不省略）", () => {
  const longName = "西宁市城东区第七中学教学楼加固改造及室外消防管网、道路恢复工程（第二次）";
  state.expandedIds = new Set(["p1"]);
  state.expandedSections = new Set();
  state.projects = [project({ name: longName })];
  render();
  const row = [...elements.list.querySelectorAll(".kv-row")].find(
    (r) => r.querySelector(".kv-label")?.textContent === "项目名称"
  );
  assert.ok(row, "详情区必须有「项目名称」一行");
  assert.ok(row.classList.contains("kv-row-name"));
  assert.equal(row.querySelector(".kv-value").textContent, longName);
});

// v0.35.5：清单条目改成 label 包勾选框 + 文字 —— 手机端整行可点（原来只有 18px 方框能勾）。


test("即将到期：卡片数字与面板条数同一口径（事项），驼峰截止字段也算", () => {
  state.projects = [
    project({ id: "p1", date: "2026-11-20", registrationDeadline: "2026-11-19" }),
    project({ id: "p2", date: "2026-11-21" }),
  ];
  // 固定“今天”，避免运行日期不同导致窗口判断漂移
  const RealDate = Date;
  const fixed = new RealDate("2026-11-19T08:00:00");
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [fixed]));
    }
    static now() {
      return fixed.getTime();
    }
  };
  try {
    render();
    // p1 的报名截止（今天）+ 开标（明天），p2 开标（后天）→ 3 条事项
    const rows = elements.upcomingList.querySelectorAll(".upcoming-item");
    assert.equal(rows.length, 3);
    assert.equal(elements.upcomingCount.textContent, "3");
  } finally {
    globalThis.Date = RealDate;
  }
});

test("回收站：显示还剩几天自动删除（≤3 天标红）", () => {
  const RealDate = Date;
  const fixed = new RealDate("2026-11-19T12:00:00");
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [fixed]));
    }
    static now() {
      return fixed.getTime();
    }
  };
  try {
    ui.renderTrashList([
      { id: "t1", name: "刚删的", date: "2026-11-01", deletedAt: "2026-11-18T12:00:00" },
      { id: "t2", name: "快到期", date: "2026-10-01", deletedAt: "2026-10-22T12:00:00" },
    ]);
  } finally {
    globalThis.Date = RealDate;
  }
  const text = elements.trashList.textContent;
  assert.match(text, /还剩 29 天自动删除/);
  assert.match(text, /还剩 2 天自动删除/);
  assert.equal(elements.trashList.querySelectorAll(".trash-expire.urgent").length, 1);
});

test("保证金清单：头部给待退还合计（元换算成万元）", () => {
  state.projects = [
    project({ id: "g1", status: "已开标", guaranteeStatus: "已缴纳", guaranteeAmount: 5, guaranteeUnit: "万元" }),
    project({ id: "g2", status: "已开标", guaranteeStatus: "已缴纳", guaranteeAmount: 20000, guaranteeUnit: "元" }),
  ];
  render();
  assert.match(elements.guaranteeTotals.textContent, /待退还合计 7\.00 万元（2 项）/);
});

test("三出口确认框：确定 / 次按钮 / 取消分别返回 confirm / alt / cancel", async () => {
  const p1 = ui.confirmDialog({
    title: "恢复方式",
    message: "m",
    confirmText: "覆盖已有",
    altText: "只补新增",
    cancelText: "取消恢复",
  });
  assert.equal(elements.confirmDialogAlt.textContent, "只补新增");
  assert.equal(elements.confirmDialogCancel.textContent, "取消恢复");
  assert.ok(elements.confirmDialogActions.classList.contains("three"));
  elements.confirmDialogAlt.onclick();
  assert.equal(await p1, "alt");
  // 关闭后恢复两出口，下一次普通确认框仍返回布尔
  assert.ok(!elements.confirmDialogActions.classList.contains("three"));
  const p2 = ui.confirmDialog({ message: "普通确认" });
  elements.confirmDialogOk.onclick();
  assert.equal(await p2, true);
});

test("未展开的项目卡片：详情区带 inert（不可聚焦、不被读屏读出）", () => {
  state.projects = [project()];
  state.expandedIds = new Set();
  render();
  const collapsed = elements.list.querySelector(".project-details .collapse-inner");
  assert.ok(collapsed.hasAttribute("inert"));

  state.expandedIds = new Set(["p1"]);
  render();
  const opened = elements.list.querySelector(".project-details .collapse-inner");
  assert.equal(opened.hasAttribute("inert"), false);
});

test("日历视图隐藏时不重建日历网格（切到日历视图再渲染才动）", () => {
  state.projects = [project()];
  state.expandedIds = new Set();
  elements.calendarView.classList.add("hidden");
  elements.calendarGrid.innerHTML = '<span id="sentinel"></span>';
  render();
  // 隐藏时 render() 不碰日历格：上一步放进去的哨兵还在
  assert.ok(elements.calendarGrid.querySelector("#sentinel"));

  elements.calendarView.classList.remove("hidden");
  render();
  assert.equal(elements.calendarGrid.querySelector("#sentinel"), null);
  elements.calendarView.classList.add("hidden");
});

test("中标率：只在「已开标」且有结果时显示，并标在工具栏", () => {
  state.projects = [
    project({ id: "a", status: "已开标", result: "已中标" }),
    project({ id: "b", status: "已开标", result: "未中标" }),
    project({ id: "c", status: "已开标", result: "" }),
  ];
  render({ status: "已开标" });
  assert.match(elements.winRate.textContent, /中标率 50%（1\/2）/);
  assert.ok(!elements.winRate.classList.contains("hidden"));
  state.projects = [project({ status: "已开标", result: "" })];
  render({ status: "已开标" });
  assert.ok(elements.winRate.classList.contains("hidden"));
});

/* ============ v0.51.4 batch2b：交互流程测试（沿用本文件的替身模式） ============
 * 从“纯函数 / 静态断言”升级到“走真实 ui.js 的端到端流程”，仍只加载 index.html
 * 骨架 + js/ui.js，不跑 app.js、不碰网络与 Supabase：
 *   1) 保存项目 → 列表出现 → 倒计时正确（v0.51.1 起列表卡片不再挂倒计时胶囊，
 *      倒计时只在日历当日行里以 .cd-pill 出现，故倒计时断言落在日历行）；
 *   2) 恢复取消 → 零写入（真实 confirmDialog 点取消 → resolveRestoreDecision → abort，
 *      写入口的 spy 一次也不触发；纯映射本身已由 ui-state.test.js 覆盖，这里补的是
 *      “对话框返回值 → 决策 → 写门”这一整条链）；
 *   3) 恢复“只补新增”→ 只写新增行（insert-only 分支与 js/projects.js restoreBackup 同口径）。
 */
test("流程：保存项目后列表出现，日历当日行的倒计时与开标日一致", () => {
  const RealDate = Date;
  const fixed = new RealDate("2026-11-19T08:00:00");
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [fixed]));
    }
    static now() {
      return fixed.getTime();
    }
  };
  const prevProjects = state.projects;
  const prevSelected = state.calSelected;
  try {
    state.projects = [];
    state.calSelected = "2026-11-25";
    // 保存：与 app.js 提交成功后同一口径——按 id 并入 state.projects 再渲染
    const saved = project({ id: "p9", date: "2026-11-25", name: "新建测试项目" });
    state.projects = upsertById(state.projects, saved);
    elements.calendarView.classList.remove("hidden");
    render();
    // 列表出现
    assert.match(elements.list.innerHTML, /新建测试项目/);
    assert.equal(elements.list.querySelectorAll(".project-item").length, 1);
    assert.match(elements.filterResultCount.textContent, /共 1 个项目/);
    // 倒计时正确：2026-11-19 看 2026-11-25，无时刻 → 还有 6 天（与纯函数口径一致）
    const expected = getCountdownInfo(saved, fixed);
    assert.equal(expected.text, "还有6天");
    const row = elements.calendarDayList.querySelector('[data-cal-project-id="p9"]');
    assert.ok(row, "日历当日行应有刚保存的项目");
    const pill = row.querySelector(".cd-pill");
    assert.equal(pill.textContent, expected.text);
    assert.ok(pill.classList.contains(expected.cls), `倒计时胶囊应带 ${expected.cls}`);
  } finally {
    globalThis.Date = RealDate;
    state.projects = prevProjects;
    state.calSelected = prevSelected;
    elements.calendarView.classList.add("hidden");
  }
});

test("流程：恢复时点“取消恢复”→ 一条都不写", async () => {
  const writes = [];
  const writeRows = (rows) => writes.push(...rows); // 写入口替身：代表库写入
  const backupRows = [
    { id: "old", name: "已有项目" },
    { id: "new", name: "新增项目" },
  ];
  const choice = ui.confirmDialog({
    title: "恢复方式",
    message: "备份里有 1 条已存在、1 条新增。",
    confirmText: "覆盖已有",
    altText: "只补新增",
    cancelText: "取消恢复",
  });
  elements.confirmDialogCancel.onclick();
  const mode = resolveRestoreDecision(await choice);
  assert.equal(mode, "abort");
  // 与 js/projects.js restoreBackup 同口径：abort 直接 return，写入口不触发
  if (mode === "overwrite") writeRows(backupRows);
  else if (mode === "insert-only") writeRows(backupRows.filter((r) => r.id === "new"));
  assert.deepEqual(writes, []);
  assert.ok(elements.confirmDialog.classList.contains("hidden"), "点取消后确认框应关闭");
});

test("流程：恢复时选“只补新增”→ 只写新增行，已有行不动", async () => {
  const backupRows = [
    { id: "old", name: "已有项目" },
    { id: "new", name: "新增项目" },
  ];
  const { insert, update } = splitRestoreRows(backupRows, new Set(["old"]));
  assert.deepEqual(insert.map((r) => r.id), ["new"]);
  assert.deepEqual(update.map((r) => r.id), ["old"]);
  const choice = ui.confirmDialog({
    title: "恢复方式",
    message: "备份里有 1 条已存在、1 条新增。",
    confirmText: "覆盖已有",
    altText: "只补新增",
    cancelText: "取消恢复",
  });
  elements.confirmDialogAlt.onclick();
  const mode = resolveRestoreDecision(await choice);
  assert.equal(mode, "insert-only");
  // 与 js/projects.js restoreBackup 的 insert-only 分支同口径：只插新增行
  const writes = [];
  if (mode === "overwrite") writes.push(...backupRows);
  else if (mode === "insert-only") writes.push(...insert);
  assert.deepEqual(writes.map((r) => r.id), ["new"]);
});
