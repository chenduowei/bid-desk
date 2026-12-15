/**
 * 无依赖 JS 检查：全仓脚本语法校验 + 生产代码禁 console.log。
 * 零构建不等于零工具——语法错误和调试输出不该靠用户打开页面才发现。
 * 用法：npm run check:js（CI 同步执行）。
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const dirs = [".", "js", "api", "scripts", "tests"];
const files = [];
for (const dir of dirs) {
  for (const name of fs.readdirSync(path.join(root, dir))) {
    if (/\.(js|mjs)$/.test(name)) files.push(path.join(dir, name));
  }
}

let failed = false;
for (const file of files.sort()) {
  try {
    execFileSync(process.execPath, ["--check", path.join(root, file)], {
      stdio: "pipe",
    });
  } catch (err) {
    failed = true;
    console.error(`语法错误：${file}\n${err.stderr?.toString() || err.message}`);
  }
  // 生产代码（app.js / js/ / api/）不许留 console.log；脚本与测试不在此列。
  if (file === "app.js" || file.startsWith(`js${path.sep}`) || file.startsWith(`api${path.sep}`)) {
    const src = fs.readFileSync(path.join(root, file), "utf8");
    if (/console\.log\s*\(/.test(src)) {
      failed = true;
      console.error(`生产代码留有 console.log：${file}`);
    }
  }
}

if (failed) process.exit(1);
console.log(`JS 校验通过：${files.length} 个文件语法无误，生产代码无 console.log`);
