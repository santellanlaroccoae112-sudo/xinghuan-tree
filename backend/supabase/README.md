# 用 Supabase Free 部署星环礼物后端

用 GitHub 登录 [Supabase](https://supabase.com/dashboard)，新建一个独立的 Free 项目。免费方案为每月 0 美元，通常无需信用卡。按提示设置数据库密码，保存在密码管理器中。面向中国大陆用户，可优先试东京 `ap-northeast-1` 或新加坡 `ap-southeast-1`，实际速度和可达性请用目标网络测试。详见[可选区域](https://supabase.com/docs/guides/platform/regions)。

[免费额度](https://supabase.com/pricing)包括 500 MB 数据库、1 GB 文件存储、5 GB 出站流量及每月 50 万次 Edge Function 调用。项目连续一周不活跃可能暂停。发送前请检查项目状态和剩余额度，重要礼物建议另存离线版。

## 部署

在仓库根目录执行以下命令。将 `<ref>` 连同尖括号替换为控制台中的 Project Reference。按提示登录、输入数据库密码，并核对目标项目与待执行的迁移。

```sh
cd backend/supabase
npx supabase login
npx supabase link --project-ref <ref>
npx supabase db push
npx supabase functions deploy gifts --no-verify-jwt
```

默认只允许下面的网页来源。若要改动，在同一目录运行以下可选命令。多个来源用英文逗号隔开，各自只含协议、域名和可选端口，去掉路径和末尾斜杠。

```sh
npx supabase secrets set ALLOWED_ORIGINS=https://santellanlaroccoae112-sudo.github.io
```

项目须开启 Data API 并暴露 `public` 架构，使函数能够访问表和限流 RPC。部署命令参见 [Supabase CLI](https://supabase.com/docs/reference/cli/supabase-functions-deploy)。

可在 `backend/supabase` 目录用 Node.js 24 运行 `node --test gifts.test.mjs`。测试通过模拟 Storage 和 Data API 验证接口行为，无需登录。数据库限流事务和存储权限仍需在部署环境验证。

## 切换前端

部署成功后，在仓库根目录的 `config.js` 只改下面一行，替换 `<project-ref>`，再发布前端。应用会自动追加 `/api/gifts`。

```js
apiBase: 'https://<project-ref>.supabase.co/functions/v1/gifts',
```

先用示例图生成礼物，在无痕窗口打开完整链接，再回到原页面撤销并刷新收礼页，确认显示过期提示。切换存储不会迁移旧礼物，已有链接也会走新的后端。若需保留旧链接，请在切换前等待其过期或保留原站点。

## 安全与回收

- `verify_jwt = false` 允许制作人和收礼人匿名访问。两个表均启用 RLS，没有公开策略。存储桶 `gifts` 为私有桶，限流 RPC 仅授予服务角色。请勿为这些资源添加公开读写策略。
- 函数使用平台注入的 `SUPABASE_URL` 和 `SUPABASE_SERVICE_ROLE_KEY`。[服务角色密钥](https://supabase.com/docs/guides/functions/secrets)可绕过 RLS，只能留在服务端。不要将密钥、数据库密码、令牌、项目关联信息或本地环境文件提交到仓库。函数不记录原始 IP、令牌和请求体。
- 单份密文上限为 8 MiB。解密密钥只在链接的 `#` 后面，撤销令牌只向制作人返回一次，数据库仅保存其 SHA-256 摘要。请在制作页面关闭前完成需要的撤销操作。
- 同一 IP 的 SHA-256 摘要每小时最多占用 15 次上传额度，滚动 24 小时最多 40 次。来源白名单只约束浏览器。自建代理应覆盖客户端提供的转发头，确保首个 IP 可信。
- 礼物满 30 天即拒绝读取。过期访问会触发后台删除，新上传也会分批清理过期对象，限流记录在后续上传时抽样清理。没有请求时可能仍占用存储空间。需要定时物理删除时应另设清理作业，通过 Storage API 删除对象后再删元数据。
