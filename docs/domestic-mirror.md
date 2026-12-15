# 国内镜像评估

## 现状链路

| 环节 | 现在在哪 | 镜像后 |
| --- | --- | --- |
| 前端静态文件 | Vercel（境外） | CloudBase 静态托管（国内） |
| 数据 / 登录 / 实时同步 | Supabase（境外） | 不变，仍境外 |
| 日历订阅接口 `/api/calendar` | Vercel Serverless | 仍走主站（`calendarOrigin` 配置） |
| SheetJS CDN | cdn.sheetjs.com（境外，仅导入 Excel 时懒加载） | 不变 |

## 结论

镜像只能加速「首屏静态文件」这一段；登录、拉项目、实时同步的每一次
请求仍要跨境到 Supabase，那才是日常使用的延迟大头。PWA 装到桌面后
静态文件走 Service Worker 缓存，首屏加速的收益进一步变小。

因此：**不建议为速度单独维护一个镜像**。除非出现 Vercel 域名在国内
打不开的情况，那时镜像是可用性兜底，值得开。

## 真要开时怎么做

```bash
SUPABASE_URL=... SUPABASE_ANON_KEY=... \
CALENDAR_ORIGIN=https://chenduowei.vercel.app \
npm run build:static
# 把 dist-static/ 整目录上传到 CloudBase 静态托管（文件管理直传）
```

注意事项：

- 镜像与主站是两个源：localStorage 不共享（日历令牌明文、草稿、诊断
  各存一份），在镜像上生成的订阅链接指向主站接口，可正常使用。
- 每次发版要多同步一处；忘了同步镜像会停在旧版（SW 新版本提示只在
  同源内生效）。建议把镜像同步写进发版清单，或干脆不开。
- CloudBase 默认域名有开发测试定位与限流提示，正式长期用需绑自有域名
  并备案——这一步的成本高于镜像本身的收益。
