/**
 * Service Worker 离线冒烟：模拟 install + 断网 fetch，
 * 验证应用壳（含曾经漏掉的 js/sheet-gestures.js）离线时能从缓存拿到，
 * 而不是 504 让 app.js 整体加载失败。真机飞行模式测试的自动化替身。
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const swSource = fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8");

function loadServiceWorker() {
  const handlers = {};
  const store = new Map();
  const normalize = (url) => {
    const path = new URL(url, "https://example.com/").pathname;
    return path === "/index.html" ? "/" : path;
  };
  const cache = {
    add: async (url) => {
      store.set(normalize(url), new Response(`cached:${url}`, { status: 200 }));
    },
  };
  const sandbox = {
    console,
    URL,
    Response,
    fetch: async () => {
      throw new Error("offline");
    },
    caches: {
      open: async () => cache,
      keys: async () => ["bid-assistant-test"],
      delete: async () => true,
      match: async (request) => {
        const url = typeof request === "string" ? request : request.url;
        return store.get(normalize(url));
      },
    },
    self: null,
  };
  sandbox.self = {
    location: { origin: "https://example.com" },
    addEventListener: (type, fn) => (handlers[type] = fn),
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  vm.createContext(sandbox);
  vm.runInContext(swSource, sandbox);
  return { handlers, store };
}

async function install(handlers) {
  let done;
  handlers.install({ waitUntil: (p) => (done = p) });
  await done;
}

async function offlineFetch(handlers, path, mode = "cors") {
  let responsePromise;
  handlers.fetch({
    request: { method: "GET", url: `https://example.com${path}`, mode },
    respondWith: (p) => (responsePromise = p),
  });
  return responsePromise;
}

test("离线冒烟：install 后应用壳关键模块断网可从缓存拿到", async () => {
  const { handlers } = loadServiceWorker();
  await install(handlers);

  for (const path of [
    "/app.js",
    "/js/sheet-gestures.js",
    "/js/projects.js",
    "/js/ui.js",
    "/css/base.css",
  ]) {
    const res = await offlineFetch(handlers, path);
    assert.equal(res.status, 200, `${path} 离线应命中缓存`);
    assert.match(await res.text(), /cached:/);
  }
});

test("离线冒烟：导航请求断网回落到缓存的应用壳", async () => {
  const { handlers } = loadServiceWorker();
  await install(handlers);

  const res = await offlineFetch(handlers, "/some/route", "navigate");
  assert.equal(res.status, 200);
});

test("离线冒烟：壳外资源断网返回 504，不抛错", async () => {
  const { handlers } = loadServiceWorker();
  await install(handlers);

  const res = await offlineFetch(handlers, "/not-in-shell.png");
  assert.equal(res.status, 504);
});
