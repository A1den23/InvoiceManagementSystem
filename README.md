# 发票夹 · 个人发票管理

一个自用的发票管理网站：录入/上传发票、自动识别电子发票 PDF、跟踪报销状态、统计与导出。基于 Next.js 16 + Postgres，可一键部署到 Vercel。

## 功能

- **上传 PDF 自动识别**：数电发票（全电）与增值税电子发票 PDF，自动提取发票号码、代码、开票日期、购销双方名称与税号、金额、税额、价税合计、税率、项目名称，并推测分类
- **重复检测**：按「发票代码 + 发票号码」去重，上传时即提示已录入
- **附件存档**：PDF / 图片（≤4MB）存入数据库，详情页在线预览、下载
- **报销跟踪**：未报销 / 报销中 / 已报销 / 无需报销，详情页一键切换，列表批量修改
- **检索筛选**：关键词、状态、分类、发票类型、开票日期区间，分页
- **统计概览**：年度合计与税额、待报销金额、月度柱状图、分类占比
- **打包导出**：在列表勾选发票（可跨页），一键下载 ZIP，内含重命名后的附件和发票清单 CSV；多个报销人时按人分文件夹
- **导出 CSV**：按当前筛选条件导出（带 BOM，Excel 直接打开不乱码）
- **单密码登录**：适合自用，所有页面与接口都需要登录
- 适配手机

## 部署到 Vercel

1. 把本仓库推到 GitHub（Vercel 默认部署 `main` 分支）。
2. 打开 [vercel.com/new](https://vercel.com/new)，导入这个仓库，框架会自动识别为 Next.js。
3. 添加数据库：项目里进入 **Storage → Create Database → Neon (Postgres)**，创建后连接到本项目，Vercel 会自动注入 `DATABASE_URL`。（也可以用 Supabase 等任意 Postgres，手动填 `DATABASE_URL` 即可）
4. 在 **Settings → Environment Variables** 添加：

   | 变量 | 说明 |
   | --- | --- |
   | `APP_PASSWORD` | 登录密码（必填） |
   | `AUTH_SECRET` | 会话签名密钥（建议设置，`openssl rand -base64 32` 生成）。不设置则由密码派生 |
   | `DATABASE_URL` | 第 3 步自动注入；也兼容 `POSTGRES_URL` |

5. 重新部署（Deployments → Redeploy）。首次访问时会自动建表，无需手动迁移。

> `vercel.json` 已将函数区域固定为新加坡 `sin1`。创建 Neon 数据库时请选择同一区域（AWS ap-southeast-1 / Singapore），访问更快。

## 本地开发

```bash
cp .env.example .env.local   # 填写 DATABASE_URL 和 APP_PASSWORD
npm install
npm run dev
```

本地需要一个 Postgres，例如：

```bash
docker run -d --name invoice-pg -e POSTGRES_PASSWORD=pg -e POSTGRES_DB=invoices -p 5432:5432 postgres:16
# DATABASE_URL=postgres://postgres:pg@localhost:5432/invoices
```

## 技术说明

- Next.js 16（App Router、Server Actions、`proxy.ts` 做登录拦截），Tailwind CSS 4
- 数据库驱动 [postgres.js](https://github.com/porsager/postgres)，兼容 Neon / PgBouncer 连接池；表结构见 `src/lib/db.ts`
- PDF 文本提取使用 [unpdf](https://github.com/unjs/unpdf)，识别规则在 `src/lib/parse-invoice.ts`，识别不到的字段需手动补全
- Vercel 函数请求体上限约 4.5MB，因此单个附件限制为 4MB
- 扫描件 / 图片发票暂不支持自动识别（OCR），只做存档

## 目录

```
src/
  proxy.ts                 登录拦截
  app/actions.ts           Server Actions（登录、保存、删除、批量操作）
  app/(main)/              概览、发票列表、录入、详情、编辑
  app/api/parse            PDF 识别接口
  app/api/attachments/[id] 附件下载 / 预览
  app/api/export           CSV 导出
  lib/                     数据库、鉴权、查询、发票识别
  components/              表单、表格、图表等组件
```
