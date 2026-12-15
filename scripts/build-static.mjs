/**
 * 打包静态镜像（国内 CloudBase 等纯静态托管用）。
 * 用法：SUPABASE_URL=... SUPABASE_ANON_KEY=... \
 *       CALENDAR_ORIGIN=https://chenduowei.vercel.app npm run build:static
 * 产物在 dist-static/，整目录上传到静态托管即可。
 * 注意：镜像只有前端；数据仍走 Supabase（境外），日历订阅接口走
 * calendarOrigin 指向的主站。取舍说明见 docs/domestic-mirror.md。
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "dist-static");

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) {
  console.error(
    "缺少 SUPABASE_URL / SUPABASE_ANON_KEY，拒绝打包占位配置的镜像。"
  );
  process.exit(1);
}
if (!process.env.CALENDAR_ORIGIN) {
  console.warn(
    "[build-static] 未设 CALENDAR_ORIGIN：镜像上的日历订阅链接将指向镜像源，/api/calendar 不存在会 404。"
  );
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const entries = [
  "index.html",
  "app.js",
  "sw.js",
  "manifest.json",
  "favicon.svg",
  "js",
  "css",
  "vendor",
  "icons",
];
for (const entry of entries) {
  fs.cpSync(path.join(root, entry), path.join(out, entry), {
    recursive: true,
  });
}

// 生成 supabase-config.js 后拷进产物，再删掉根目录那份（不留真实配置在工作区）。
execFileSync(process.execPath, [path.join(root, "scripts/generate-config.mjs")], {
  stdio: "inherit",
  env: process.env,
});
fs.copyFileSync(
  path.join(root, "supabase-config.js"),
  path.join(out, "supabase-config.js")
);
fs.rmSync(path.join(root, "supabase-config.js"));

const count = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).reduce(
    (n, e) => n + (e.isDirectory() ? count(path.join(dir, e.name)) : 1),
    0
  );
console.log(`[build-static] 已打包 ${count(out)} 个文件到 dist-static/`);
