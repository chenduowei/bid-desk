/**
 * 多设备冲突守卫（乐观并发）：编辑保存 / 局部更新带上已知 updated_at，
 * 另一台设备先改过时匹配 0 行 → 不静默覆盖，刷新列表并提示核对。
 * 用假 Supabase client 记录查询条件、模拟 PGRST116（0 行）响应。
 */
import test from "node:test";
import assert from "node:assert/strict";

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

const T1 = "2026-11-26T08:00:00+00:00";
const T2 = "2026-11-27T01:02:03+00:00";

const dbRow = (over = {}) => ({
  id: "p1",
  user_id: "u1",
  bid_date: "2026-12-02",
  bid_time: "09:30:00",
  project_type: "房建工程",
  name: "某市人民医院综合楼",
  bidding_company: "青海一建",
  tenderer: "某市卫健委",
  amount: "1200 万",
  guarantee: "银行保函",
  contact: "张三",
  status: "制作中",
  notes: "",
  deleted_at: null,
  amount_value: 1200,
  amount_unit: "万元",
  guarantee_amount: 20,
  guarantee_unit: "万元",
  guarantee_status: "未缴纳",
  registration_deadline: null,
  inquiry_deadline: null,
  clarification_deadline: null,
  guarantee_deadline: null,
  result: "",
  pdf_filename: "",
  pdf_parsed_at: null,
  created_at: "2026-11-20T08:00:00+00:00",
  updated_at: T1,
  ...over,
});

/** 假查询构造器：链式记录 eq 条件，按 op 返回预设结果。 */
function makeFakeClient({ updateResult, selectRows = [] }) {
  const queries = [];
  const client = {
    from() {
      const q = { op: "select", eqs: [] };
      queries.push(q);
      const builder = {
        select: () => builder,
        update: () => ((q.op = "update"), builder),
        insert: () => ((q.op = "insert"), builder),
        eq: (col, val) => (q.eqs.push([col, val]), builder),
        order: () => builder,
        is: () => builder,
        not: () => builder,
        limit: () => builder,
        range: () => builder,
        single: () => builder,
        then: (resolve) =>
          resolve(
            q.op === "update"
              ? updateResult
              : { data: selectRows, error: null }
          ),
      };
      return builder;
    },
  };
  return { client, queries };
}

const { createProjectsApi } = await import("../js/projects.js");

function makeApi(fake) {
  const state = {
    projects: [],
    user: { id: "u1" },
    offlineSnapshot: false,
    selectedIds: new Set(),
    realtimeReady: true,
  };
  const toasts = [];
  const api = createProjectsApi({
    getClient: () => fake.client,
    getState: () => state,
    setState: (patch) => Object.assign(state, patch),
    ui: {
      showToast: (msg) => toasts.push(msg),
      setSyncStatus: () => {},
      render: () => {},
      renderAfterWrite: () => {},
    },
  });
  return { api, state, toasts };
}

const formProject = {
  bid_date: "2026-12-02",
  project_type: "房建工程",
  name: "某市人民医院综合楼（改）",
  bidding_company: "青海一建",
  contact: "张三",
  status: "制作中",
};

test("冲突守卫：编辑保存带上已知 updated_at，成功照常返回 id", async () => {
  const fake = makeFakeClient({
    updateResult: { data: dbRow({ name: formProject.name, updated_at: T2 }), error: null },
  });
  const { api } = makeApi(fake);
  api.applyRealtimeChange({ eventType: "INSERT", new: dbRow() });

  const result = await api.saveProject(formProject, "p1");

  assert.equal(result, "p1");
  const update = fake.queries.find((q) => q.op === "update");
  assert.ok(
    update.eqs.some(([c, v]) => c === "updated_at" && v === T1),
    "更新条件应含已知 updated_at"
  );
});

test("冲突守卫：另一台设备先改过 → 保存被拒、刷新为最新版、提示核对", async () => {
  const fake = makeFakeClient({
    updateResult: {
      data: null,
      error: { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" },
    },
    selectRows: [dbRow({ name: "另一台设备改的名字", updated_at: T2 })],
  });
  const { api, state, toasts } = makeApi(fake);
  api.applyRealtimeChange({ eventType: "INSERT", new: dbRow() });

  const result = await api.saveProject(formProject, "p1");

  assert.equal(result, false, "冲突时不能报保存成功");
  assert.ok(toasts.some((t) => t.includes("其他设备")), "应提示冲突");
  assert.equal(state.projects[0].name, "另一台设备改的名字", "列表应刷新为云端最新版");
});

test("冲突守卫：局部更新同样带版本，冲突时回滚乐观写入并提示", async () => {
  const fake = makeFakeClient({
    updateResult: {
      data: null,
      error: { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" },
    },
    selectRows: [dbRow({ status: "报名中", updated_at: T2 })],
  });
  const { api, state, toasts } = makeApi(fake);
  api.applyRealtimeChange({ eventType: "INSERT", new: dbRow() });

  const result = await api.updateProjectFields("p1", { status: "已开标" });

  assert.equal(result, false);
  const update = fake.queries.find((q) => q.op === "update");
  assert.ok(update.eqs.some(([c, v]) => c === "updated_at" && v === T1));
  assert.ok(toasts.some((t) => t.includes("其他设备")));
  assert.equal(state.projects[0].status, "报名中", "乐观写入应被云端最新版覆盖回来");
});

test("冲突守卫：不知道该行版本时不带条件，保持旧行为", async () => {
  const fake = makeFakeClient({
    updateResult: { data: dbRow({ updated_at: T2 }), error: null },
  });
  const { api, state } = makeApi(fake);
  state.projects = [{ id: "p1", name: "某市人民医院综合楼", status: "制作中" }];

  const result = await api.saveProject(formProject, "p1");

  assert.equal(result, "p1");
  const update = fake.queries.find((q) => q.op === "update");
  assert.ok(!update.eqs.some(([c]) => c === "updated_at"));
});
