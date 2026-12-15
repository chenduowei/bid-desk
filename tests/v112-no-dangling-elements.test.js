/**
 * v1.1.2：元素表与 index.html 对齐的回归测试（「这次彻底清净」那一版）。
 *
 * v1.1.1 排查时发现：`app.js` 的 `elements` 表里还留着 9 条早期下线控件的条目 ——
 * 7 条指向 index.html 里已经不存在的 id（`guaranteeMenuBtn`、`deadlineTip`、`refundTip`、
 * `goToBottomBtn`、`registeringCount`、`makingCount`、`openedCount`），另有 2 条定义后
 * 没人读（`menuToggleBadge`、`headerSubtitle`）。因为调用处都写了 `?.` / `if (!el) return`，
 * 它们不会让任何按钮失效，只是会一直安静地返回 null。
 *
 * 钉子分四层：
 *  1. 源码层 —— 元素表里每一条 `document.getElementById("x")` 的 x 都在 index.html 里；
 *     那 7 个名字不许再回到 app.js / js/（横幅与浮钮都已经从产品里下线）。
 *  2. 反向层 —— 元素表里每个键都真有地方读（防止再挂一条没人用的死条目）。
 *  3. 结构层 —— 仍在使用的关键控件一条不少（设置、导出、备份、恢复、导入、日历、回收站…）。
 *  4. 行为层 —— 用 app.js 真实拼出来的元素表 + index.html 真实 DOM：
 *     `ui.render()` 跑通、统计与临期角标照常更新；保证金抽屉仍从统计卡打开，
 *     「标记已退还」仍走同一条更新路径。
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseHTML } from "linkedom";
import { installHeroTimerFake } from "./hero-timer-fake.mjs";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const app = read("../app.js");
const html = read("../index.html");
const uiJs = read("../js/ui.js");
const drawersJs = read("../js/drawers.js");

// render 会在 renderHero 里起 1 秒 setInterval，真定时器会把 node --test 进程钉住。
const timers = installHeroTimerFake();

const { window, document } = parseHTML(html);
globalThis.window = window;
globalThis.document = document;
globalThis.CSS = { escape: (s) => String(s).replace(/["\\]/g, "\\$&") };
window.matchMedia = () => ({ matches: true });
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

const htmlIds = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));

/** 从 app.js 源码里取出 `const elements = {…}` 字面量。 */
const elementLiteral = () => {
  const prefix = "const elements = ";
  const start = app.indexOf(prefix + "{");
  assert.ok(start >= 0, "app.js 里应能找到 const elements = {");
  const end = app.indexOf("\n  };", start);
  assert.ok(end > start, "元素表应以 `  };` 收尾");
  return app.slice(start + prefix.length, end + 4);
};

/** 按 app 的方式建元素表：字面量丢进真 document 里求值。 */
const buildRealElements = () =>
  new Function("document", `return (${elementLiteral()});`)(document);

/** 元素表里所有 `键: document.getElementById("x")`。 */
const idRefs = (literal) =>
  [...literal.matchAll(/(\w+):\s*document\.getElementById\("([^"]+)"\)/g)].map(
    (m) => ({ key: m[1], id: m[2] })
  );

const click = (el) => el.dispatchEvent(new window.Event("click", { bubbles: true }));

/** 去掉注释再扫：说明文字里提到旧控件名没问题，代码里再引用才算残留。 */
const stripComments = (src) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

/* ---------------- 1. 源码层：没有一条指向不存在的 id ---------------- */

test("v1.1.2：元素表里没有指向 index.html 不存在的 id 的条目", () => {
  const refs = idRefs(elementLiteral());
  assert.ok(refs.length > 140, `元素表条目太少（${refs.length}），可能解析错了`);
  const dangling = refs
    .filter((r) => !htmlIds.has(r.id))
    .map((r) => `elements.${r.key} -> #${r.id}`);
  assert.deepEqual(dangling, [], `这些条目指向 index.html 不存在的 id：${dangling.join(", ")}`);
});

test("v1.1.2：那 7 个已下线控件的名字不再出现在 app.js / js/ 里", () => {
  const gone = [
    "guaranteeMenuBtn",
    "deadlineTip",
    "refundTip",
    "goToBottomBtn",
    "registeringCount",
    "makingCount",
    "openedCount",
  ];
  const files = [
    ["app.js", app],
    ["js/ui.js", uiJs],
    ["js/drawers.js", drawersJs],
    ...fs
      .readdirSync(new URL("../js/", import.meta.url))
      .filter((f) => f.endsWith(".js"))
      .map((f) => [`js/${f}`, read(`../js/${f}`)]),
  ];
  for (const id of gone) {
    assert.ok(!htmlIds.has(id), `index.html 里不该再有 #${id}`);
    for (const [name, src] of files) {
      assert.ok(
        !stripComments(src).includes(id),
        `${name} 里不该再出现 ${id}（早期下线控件的残留）`
      );
    }
  }
});

test("v1.1.2：临期提示横幅删除后，角标逻辑仍由 renderUpcomingBadges 负责", () => {
  const code = stripComments(uiJs);
  assert.ok(!code.includes("renderDeadlineTip"), "旧名应已改掉，别留两套");
  assert.ok(!code.includes("renderRefundReminder"), "退还提醒横幅已整段删除");
  assert.match(code, /const renderUpcomingBadges = \(projects\) => \{/);
  // 两个角标都还要写：顶栏「临期」与手机端 ☰ 上的未看数。
  assert.match(code, /getElementById\("upcomingBadgeCount"\)/);
  assert.match(code, /getElementById\("menuToggleBadge"\)/);
  // 原来横幅里那句「未来 N 天有 M 个截止事项」不该回来。
  assert.ok(!code.includes("个截止事项"));
});

test("v1.1.2：退还提醒的专属样式与工具函数一并收掉", () => {
  const views = read("../css/views.css");
  const breakpoints = read("../css/breakpoints.css");
  for (const css of [views, breakpoints]) {
    assert.ok(
      !/\.refund-(tip|item|btn|compact|open-btn|text|more)\b/.test(stripComments(css))
    );
  }
  // 工具函数随横幅下线：只剩保证金清单自己的口径（getGuaranteeTotals）。
  assert.ok(!stripComments(read("../js/utils.js")).includes("getGuaranteeRefundReminders"));
});

/* ---------------- 2. 反向层：每个键都有人读 ---------------- */

test("v1.1.2：元素表里没有定义后没人读的条目", () => {
  const literal = elementLiteral();
  const keys = [...literal.matchAll(/^\s{4}(\w+):/gm)].map((m) => m[1]);
  assert.ok(keys.length > 140);
  const sources = [
    app,
    ...fs
      .readdirSync(new URL("../js/", import.meta.url))
      .filter((f) => f.endsWith(".js"))
      .map((f) => read(`../js/${f}`)),
  ];
  const used = new Set();
  for (const src of sources) {
    for (const m of src.matchAll(/\belements\.(\w+)/g)) used.add(m[1]);
  }
  const unused = keys.filter((k) => !used.has(k));
  assert.deepEqual(unused, [], `这些条目定义了却没人读：${unused.join(", ")}`);
});

/* ---------------- 3. 结构层：仍在用的关键控件一条不少 ---------------- */

test("v1.1.2：仍在使用的关键控件都在元素表里而且指向真实节点", () => {
  const elements = buildRealElements();
  const critical = [
    "authView",
    "appView",
    "aiSettingsBtn",
    "settingsSheet",
    "exportBtn",
    "backupBtn",
    "restoreBtn",
    "importBtn",
    "projectForm",
    "submitBtn",
    "list",
    "search",
    "statusFilter",
    "calendarView",
    "calendarSheet",
    "calendarGenerateBtn",
    "guaranteeStatCard",
    "guaranteeSheet",
    "guaranteeList",
    "trashSheet",
    "trashList",
    "emptyTrashBtn",
    "confirmDialog",
    "backToTopBtn",
    "themeBtn",
    "totalCount",
    "inProgressCount",
    "upcomingCount",
    "inTransitGuarantee",
  ];
  const broken = critical.filter((k) => elements[k]?.id !== k);
  assert.deepEqual(broken, [], `这些控件在元素表里取不到真节点：${broken.join(", ")}`);
});

/* ---------------- 4. 行为层 ---------------- */

const { createUi } = await import("../js/ui.js");
const { createDrawers } = await import("../js/drawers.js");

// 夹具日期别写死（同 v106 的教训）：临期角标只算今天起默认提醒窗口内的截止项，
// 写死的开标日（原 2026-12-05）一过，角标变 0，这个测试从此一直挂。
// 改成相对今天算：开标日在 3 天后，永远落在默认 7 天提醒窗口内。
const daysFromNow = (n) => {
  const t = new Date();
  t.setDate(t.getDate() + n);
  const y = t.getFullYear();
  const m = String(t.getMonth() + 1).padStart(2, "0");
  const d = String(t.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};
const bidDate = daysFromNow(3);

const makeState = () => ({
  projects: [
    {
      id: "p1",
      date: bidDate,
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
      guaranteeStatus: "已缴纳",
      guaranteeAmount: 5,
      guaranteeUnit: "万元",
    },
  ],
  expandedIds: new Set(),
  collapsedSections: new Set(),
  expandedSections: new Set(),
  selectMode: false,
  selectedIds: new Set(),
  listLimit: 50,
  trashLimit: 50,
  calYear: Number(bidDate.slice(0, 4)),
  calMonth: Number(bidDate.slice(5, 7)) - 1,
  calSelected: bidDate,
  offlineSnapshot: false,
  viewMode: "list",
  formExpanded: false,
  optionalExpanded: false,
});

test("v1.1.2：render 跑通，统计与临期角标照常更新", () => {
  const elements = buildRealElements();
  const state = makeState();
  const ui = createUi(elements, () => state);
  ui.render();
  assert.equal(elements.totalCount.textContent, "1");
  assert.equal(elements.inProgressCount.textContent, "1");
  // 开标日在 3 天后、默认提醒窗口内 → 「临近」1 条，两个角标都亮起。
  assert.equal(elements.upcomingCount.textContent, "1");
  assert.equal(document.getElementById("upcomingBadgeCount").textContent, "1");
  assert.equal(elements.menuToggleBadge, undefined, "元素表里不该再挂这个键");
  const menuBadge = document.getElementById("menuToggleBadge");
  assert.equal(menuBadge.textContent, "1");
  assert.equal(menuBadge.classList.contains("hidden"), false);
});

test("v1.1.2：保证金抽屉仍从统计卡打开，「标记已退还」走的还是同一条更新路径", async () => {
  const elements = buildRealElements();
  const state = makeState();
  // 清单只列「已开标 + 保证金已缴纳」：再加一条让清单里真有一行按钮。
  state.projects.push({
    id: "p2",
    date: daysFromNow(-7),
    bidTime: "",
    type: "市政工程",
    name: "某县污水管网",
    biddingCompany: "青海二建",
    tenderer: "",
    amount: "",
    guarantee: "",
    contact: "",
    status: "已开标",
    notes: "",
    result: "",
    guaranteeStatus: "已缴纳",
    guaranteeAmount: 10,
    guaranteeUnit: "万元",
  });
  const ui = createUi(elements, () => state);
  ui.render();
  const calls = [];
  const drawers = createDrawers({
    elements,
    getState: () => state,
    setState: (patch) => Object.assign(state, patch),
    ui: {
      showToast: () => {},
      trapFocusIn: () => {},
      releaseFocusTrap: () => {},
      restoreFocusTo: () => {},
      render: () => {},
      renderGuaranteeList: (projects) => ui.renderGuaranteeList(projects),
      confirmDialog: async () => true,
    },
    projectsApi: {
      updateProjectFields: async (id, fields) => {
        calls.push({ id, fields });
        return true;
      },
      loadDeletedProjects: async () => [],
      revokeCalendarTokens: async () => true,
      createCalendarToken: async () => null,
    },
  });
  drawers.bindDrawers();

  const sheet = elements.guaranteeSheet;
  assert.ok(sheet.classList.contains("hidden"), "初始应是收起的");
  click(elements.guaranteeStatCard);
  assert.equal(sheet.classList.contains("hidden"), false, "点统计卡应打开保证金清单");
  click(elements.guaranteeSheetClose);
  assert.ok(sheet.classList.contains("hidden"), "关闭按钮应能关上");

  // 清单里的「标记已退还」仍绑定在 guaranteeList 上（原来那条 refundTip 监听已删）。
  const button = elements.guaranteeList.querySelector(
    'button[data-action="mark-refunded"]'
  );
  assert.ok(button, "清单里应有一条「标记已退还」");
  assert.equal(button.dataset.id, "p2");
  click(button);
  await Promise.resolve();
  assert.deepEqual(calls, [{ id: "p2", fields: { guaranteeStatus: "已退回" } }]);
  timers.restore();
});
