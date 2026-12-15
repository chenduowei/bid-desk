/**
 * 日历同步健康提示与本地错误诊断的纯函数测试。
 * 阈值口径：苹果日历默认每周拉取一次，超过 8 天没同步才警告，避免误报。
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  appendDiagnostic,
  formatDiagnostics,
  getCalendarSyncNotice,
} from "../js/utils.js";

const NOW = new Date("2026-12-15T09:00:00+08:00");
const daysAgo = (n) => new Date(NOW.getTime() - n * 24 * 3600 * 1000).toISOString();

test("日历同步：刚同步过 / 每周节奏内不提示", () => {
  assert.equal(getCalendarSyncNotice(daysAgo(0), daysAgo(30), NOW), null);
  assert.equal(getCalendarSyncNotice(daysAgo(7), daysAgo(30), NOW), null);
  assert.equal(getCalendarSyncNotice(daysAgo(8), daysAgo(30), NOW), null);
});

test("日历同步：超过 8 天没拉取 → stale 警告带天数", () => {
  assert.deepEqual(getCalendarSyncNotice(daysAgo(9), daysAgo(30), NOW), {
    level: "stale",
    days: 9,
  });
  assert.deepEqual(getCalendarSyncNotice(daysAgo(20), daysAgo(30), NOW), {
    level: "stale",
    days: 20,
  });
});

test("日历同步：从未读取，刚生成不吓人，超过 1 天才提示", () => {
  assert.equal(getCalendarSyncNotice(null, daysAgo(0), NOW), null);
  assert.deepEqual(getCalendarSyncNotice(null, daysAgo(2), NOW), {
    level: "never",
  });
  assert.equal(getCalendarSyncNotice(null, null, NOW), null);
  assert.equal(getCalendarSyncNotice("不是日期", daysAgo(2), NOW), null);
});

test("诊断日志：追加、截断、封顶", () => {
  let list = [];
  list = appendDiagnostic(list, { message: "boom", source: "app.js:1" });
  assert.equal(list.length, 1);
  assert.equal(list[0].message, "boom");

  const long = appendDiagnostic([], { message: "x".repeat(500) });
  assert.equal(long[0].message.length, 300);

  let capped = [];
  for (let i = 0; i < 30; i++) capped = appendDiagnostic(capped, { message: `e${i}` });
  assert.equal(capped.length, 20);
  assert.equal(capped[0].message, "e10");
  assert.equal(capped.at(-1).message, "e29");

  assert.equal(appendDiagnostic("坏数据", { message: "ok" }).length, 1);
});

test("诊断日志：格式化为可复制文本", () => {
  assert.match(formatDiagnostics([], "1.1.2"), /共 0 条/);
  assert.match(formatDiagnostics([], "1.1.2"), /暂无错误记录/);
  const text = formatDiagnostics(
    [{ time: "2026-12-15T01:00:00.000Z", message: "boom", source: "app.js:9" }],
    "1.1.2"
  );
  assert.match(text, /v1\.1\.2/);
  assert.match(text, /boom @ app\.js:9/);
});
