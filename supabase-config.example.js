/*
 * 复制本文件为 supabase-config.js，再填入真实值。
 * supabase-config.js 已在 .gitignore 中，不会被提交。
 *
 * 在 Supabase 控制台：Project Settings → API 中复制 URL 与 anon/publishable key。
 * 绝不要把 service_role 或 secret key 放在浏览器端。
 */
window.SUPABASE_CONFIG = {
  url: "https://YOUR_PROJECT.supabase.co",
  anonKey: "YOUR_ANON_OR_PUBLISHABLE_KEY",
  // 可选：静态镜像部署（无 /api/calendar）时填主站源，如 "https://chenduowei.vercel.app"
  // calendarOrigin: "https://chenduowei.vercel.app",
};
