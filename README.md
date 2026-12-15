# 📋 投标工作台 · BidDesk

[![CI](https://github.com/chenduowei/bid-desk/actions/workflows/ci.yml/badge.svg)](https://github.com/chenduowei/bid-desk/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/chenduowei/bid-desk)](https://github.com/chenduowei/bid-desk/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

> 帮你把工程投标管在一个地方：项目、开标时间、保证金，一个都不少。

在线用 👉 [https://chenduowei.vercel.app/](https://chenduowei.vercel.app/)（打开是登录页）

![主界面（桌面，含倒计时英雄区）](docs/screenshots/desktop.png)

## ✨ 能帮你做什么

- 🗂️ **项目台账**：报名中 / 制作中 / 已开标，一眼看清每个项目到哪一步了
- ⏰ **开标倒计时**：打开就看到最近一场开标还有多久，再也不怕错过时间
- 🔔 **临期提醒**：报名、质疑、澄清、保证金、开标，未来几天要办的事都列好
- 📅 **日历**：开标日排得明明白白，还能同步到手机系统日历
- 💰 **保证金**：在途、待退还各有多少钱，随时能查
- 📋 **一键复制摘要**：项目信息一键复制，粘贴就能发
- 🔄 **导入导出 / 备份**：Excel 导进来，备份导出去，换设备也不丢

## 🖼️ 截图

| 登录页（桌面） | 主界面（手机） |
| --- | --- |
| ![登录页桌面端](docs/screenshots/auth-desktop.png) | ![主界面手机端](docs/screenshots/mobile-list.png) |

更多截图见 [`docs/screenshots/`](docs/screenshots/)。

## 🛠 技术栈

- **零构建**：原生 JavaScript + HTML + CSS，没有打包步骤，改完直接能看
- **PWA**：可装到手机桌面，离线也能打开（`manifest.json` + `sw.js`）
- **Supabase**：项目、提醒、保证金这些数据都存在你自己的 Supabase 里，别人看不到
- **Vercel**：线上部署，推送即上线
- **测试**：Node 22 自带 `node --test`，369 个测试，推送到 main 自动跑（见 `.github/workflows/ci.yml`）

## 🚀 自己搭一个

1. 复制 `supabase-config.example.js` 为 `supabase-config.js`，填上你自己的 Supabase 地址和 key
2. 在 Supabase 里执行一次 `supabase/baseline.sql` 建表（已有旧库升级则按根目录 `supabase.sql` 的增量段落执行）
3. 用 Vercel 部署，或者本地用静态服务器打开 `index.html`

本地开发：

```bash
git clone https://github.com/chenduowei/bid-desk.git
cd bid-desk
npm ci
npm test        # 跑 369 个测试
npm run lint    # ESLint（抓未用变量/未定义名）
npm run typecheck  # tsc checkJs 体检
npm run test:e2e   # Playwright 真浏览器冒烟（需先 npx playwright install chromium）
npm run build   # 生成 supabase-config.js（需要先配好环境变量）
```

## 🧭 目录结构

```text
.
├── index.html        # 入口页面
├── app.js            # 主逻辑
├── js/ css/          # 页面脚本与样式
├── api/              # Vercel Serverless 接口
├── supabase.sql      # 旧库增量迁移（第 1–15 节，幂等）
├── supabase/baseline.sql  # 新装基线（最终形态，一次执行）
├── supabase-config.example.js  # 配置模板，照着填自己的
├── tests/            # 369 个测试（node --test）
├── docs/             # 截图、变更记录、迁移说明
├── vercel.json       # Vercel 部署配置
└── manifest.json sw.js  # PWA 清单与离线缓存
```

## 📜 许可

MIT（见 `LICENSE`）。自己用、改着用都行，改了不用告诉我。

---

当前版本 v1.1.2。想提建议或报问题，直接开 [Issue](https://github.com/chenduowei/bid-desk/issues)。
