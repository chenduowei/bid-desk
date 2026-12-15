/**
 * supabase/baseline.sql 契约：新装基线必须覆盖字段注册表的每一列，
 * 含日历令牌三件套与两个订阅函数，且不带已下线的死表/死列。
 * 注册表加列而基线忘了同步时，这里变红。
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { PROJECT_FIELDS, pickKnownColumns } from "../js/fields.js";

const baseline = fs.readFileSync(
  new URL("../supabase/baseline.sql", import.meta.url),
  "utf8"
);

test("基线：字段注册表每一列都在 projects 建表里", () => {
  const tableBody = baseline.match(
    /create table if not exists public\.projects \(([\s\S]*?)\n\);/
  )[1];
  for (const f of PROJECT_FIELDS) {
    assert.match(
      tableBody,
      new RegExp(`^\\s{2}${f.db}\\s`, "m"),
      `基线 projects 缺列 ${f.db}`
    );
  }
});

test("基线：日历令牌表、限流表与订阅函数齐全", () => {
  for (const needle of [
    "create table if not exists public.calendar_tokens",
    "create table if not exists public.calendar_token_reads",
    "create or replace function public.get_calendar_projects",
    "create or replace function public.record_calendar_token_read",
    "enable row level security",
    "supabase_realtime add table public.projects",
  ]) {
    assert.ok(baseline.includes(needle), `基线缺：${needle}`);
  }
});

test("基线：不带已下线的死表与死列", () => {
  for (const dead of [
    "create table if not exists public.notification_log",
    "create table if not exists public.qualifications",
    "checklist jsonb",
    "risk_summary",
    "extracted_meta",
  ]) {
    assert.ok(!baseline.includes(dead), `基线不该含：${dead}`);
  }
});

test("恢复白名单：旧备份的死列被过滤，活列保留", () => {
  const row = {
    id: "p1",
    user_id: "u1",
    name: "项目",
    checklist: [{ id: 1 }],
    risk_summary: "旧 AI 结论",
    pdf_text: "全文",
    unknown_future_col: 1,
  };
  const picked = pickKnownColumns(row);
  assert.equal(picked.name, "项目");
  assert.equal(picked.pdf_text, "全文");
  assert.ok(!("checklist" in picked));
  assert.ok(!("risk_summary" in picked));
  assert.ok(!("unknown_future_col" in picked));
});
