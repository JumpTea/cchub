# cchub

[中文](#中文) · [English](#english) · [MIT](LICENSE)

## 中文

**一起围观 [dsh-Go](https://github.com/ccch1mneyyy/dsh-Go) 冲刺 100,000 Stars。** 戳戳小c、催更，登录后可以去「留言墙」整活，还能去「小c 女装征集处」塞一张照片。首次达标后永久开奖，全站点赞实时排榜。

在互动实验室下方的「[dsh-TUI](https://github.com/ccch1mneyyy/dsh-TUI) 破万冲刺」横卡上，像素鲸鱼随星数游向 10,000 Stars。通过 18+ 门禁后，实测或缓存星数达标时，鲸鱼会带着全屏烟花和金色彩屑登场。浏览器会记住这次庆祝，之后可在卡片上重放。管理员可提前预览，不会消耗首次庆祝机会。开启减少动态效果时仅显示静态横幅。

### 本地启动

需要 Node.js 24+、npm 和 Git。第一次启动只使用本地 D1 与 R2，无需 Cloudflare 账号。

```sh
npm ci
npm run dev
```

打开 Vite 输出的回环地址，默认是 `http://localhost:5173`。`predev` 自动执行 `npm run db:local`，只向本地 D1 应用待处理迁移。页面和 API 同源。开发状态保存在 `.wrangler/`。Windows 若禁用 PowerShell 脚本，可把 `npm` 和 `npx` 分别写成 `npm.cmd` 和 `npx.cmd`。

- **本地登录**　复制 `.dev.vars.example` 为 `.dev.vars`，将 `DEV_MOCK_AUTH=true`，重启 Vite。登录框出现普通用户和管理员两个测试按钮。只接受 `localhost`、`127.0.0.1`。留空会话密钥时，模拟会话使用内存随机密钥，重启即失效。
- **真正的 GitHub 登录**　新建独立的开发用 [OAuth App](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app)，回调设为 `http://localhost:5173/api/auth/github/callback`。本地密钥填入 `.dev.vars`。从开始登录到回调保持相同协议、主机和端口。
- **生产构建的本地验证**　先运行 `npm run db:local`、`npm run build`，再运行 `npx wrangler dev --local`。本地 Cron 可以按 Wrangler 提示手动触发。切勿在真实数据库里通过降低阈值测试解锁。

### 架构和权限

React 19、TypeScript、Vite 与 Tailwind CSS v4 构建到 `dist/client`。单个 [Cloudflare Worker](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/) 通过 Hono 优先处理 `/api/*`，静态资源由 `ASSETS` 提供，页面路由回退到 SPA。

| 模块 | 用途 |
| --- | --- |
| `src/worker/github.ts` | GitHub REST，6 秒超时。星数缓存 60 秒，公开活动及贡献者缓存 5 分钟。过期时先给旧值再刷新。[Cron](https://developers.cloudflare.com/workers/configuration/cron-triggers/) 每 5 分钟主动采样。 |
| `src/worker/forecast.ts` | 冲刺速度取最近 24 小时首尾观测的净增量，间隔不足 5 分钟时预热。稳态速度从 2026-10-25 的创建时间起算。曲线最多展示 24 个点。时间按北京时间显示。 |
| `src/worker/auth.ts` | [GitHub OAuth](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps) 使用签名 state 和 PKCE。七天会话由 HMAC-SHA256 签名，Cookie 设置 HttpOnly 和 SameSite=Lax，HTTPS 下加 Secure。授权令牌只用于读取当前用户。 |
| `src/worker/vault.ts` | [D1 事务](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch) 保存达标时刻和点赞变化。每人最多 3 张有效投稿，开奖前可自行移除。管理员可随时隐藏并尝试删除原件。 |
| `src/worker/community.ts` | 公开留言墙、登录后留言、匿名批量计数和返回 418 的彩蛋。 |
| `migrations/0001_init.sql` | 可重复执行的建表及基线。没有预设的解锁时间、投稿或用户。 |

**投稿照片保护**　私有媒体库优先使用 [R2](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/)（`VAULT`），未绑定 `VAULT` 时自动使用私有 Workers KV（`VAULT_KV`，无需绑卡）。图片使用与投稿 ID 无关的随机键。开奖前列表的 `image_url` 固定为 `null`，没有原文件名、存储键或文件属性。直接请求 `/api/media/:id` 会在读取对象前得到 403。只有管理员明确附带 `?preview=1` 才能预览，响应不缓存，预览无法点赞。F12 彩蛋只供娱乐。浏览器端没有可解密的封存图片。

**解锁规则**　达标观测与 `unlocked_at` 一起写入，已有时间不覆盖。掉星不会重新上锁。GitHub 不可用时优先返回缓存，没有缓存时使用 84,205 和 9,929 的参考值。`source` 区分 `live`、`cache`、`fallback`。参考值不写入实测历史，不触发解锁。手动刷新遵循同一缓存周期。

**社区列表**　`GET /api/submissions` 和 `GET /api/flags` 默认返回完整列表，支持 `limit`（每页 1 到 100 条）和从 0 开始的 `offset`。网页每页显示 8 张投稿或 6 条留言。`total` 与投稿数 `mine` 始终按全部有效记录统计。

**贡献者墙**　Worker 根据 [GitHub 的分页响应](https://docs.github.com/en/rest/using-the-rest-api/using-pagination-in-the-rest-api)读取最多 5 页、每页 100 条，所有请求共用 6 秒。仅展示[贡献者接口](https://docs.github.com/en/rest/repos/repos#list-repository-contributors)已关联账号的公开记录，每屏 12 人。GitHub 端更新可能有延迟。刷新确认仓库已私有化、消失或变空后，会清除旧名单。

**投稿须知**　只上传有权分享且经相关人员同意的图片。仅收 JPEG、PNG、GIF、WebP，最大 8 MiB，校验 MIME 和文件头。图片按原字节保存，投稿前应去掉位置和其他隐私元数据。名字、整活文案、风格、账号和头像会立即展示。公开后浏览器可私下缓存 5 分钟，已保存的副本无法召回。

### 部署到 Cloudflare

以下命令供维护者在准备上线时执行。开发和测试命令不会部署。

1. 在 [Cloudflare](https://developers.cloudflare.com/d1/cli-commands/) 准备数据库和[存储桶](https://developers.cloudflare.com/r2/buckets/create-buckets/)。先将 `wrangler.jsonc` 复制为已忽略的 `wrangler.local.jsonc`。保留仓库配置中的 `REPLACE_WITH_D1_DATABASE_ID`。确认 [R2 公共访问](https://developers.cloudflare.com/r2/buckets/public-buckets/)保持关闭，勿启用公开子域或绑定公开域名。

```sh
npx wrangler login
npx wrangler d1 create cchub-db --config wrangler.local.jsonc --no-update-config
npx wrangler r2 bucket create cchub-vault --config wrangler.local.jsonc --no-update-config
```

2. 只在 `wrangler.local.jsonc` 填入创建出的 D1 ID。若使用其他桶名，同步本地副本。检查 `PROJECT_REPO` 指向公开项目。创建生产 OAuth App，首页为站点的 HTTPS 地址，回调为同一地址加 `/api/auth/github/callback`。应用所需配置见下表。

| [Worker Secret](https://developers.cloudflare.com/workers/configuration/secrets/) | 内容 |
| --- | --- |
| `GITHUB_OAUTH_CLIENT_ID` / `GITHUB_OAUTH_CLIENT_SECRET` | GitHub OAuth App 的凭据 |
| `SESSION_SECRET` | 每个环境独立生成至少 32 字节的随机密钥，轮换后旧会话失效 |
| `ADMIN_GITHUB_LOGINS` | 逗号分隔的 GitHub 登录名，忽略大小写，留空则线上无管理员 |
| `GITHUB_API_TOKEN` | 可选。仅读公开数据，流量较大时建议配置以减轻限流 |
| `DEV_MOCK_AUTH` | **仅供本地使用。线上不要设置。** |

3. 核对目标账号和数据库，应用远端迁移。用 Wrangler 的交互提示逐项设置密钥，首次创建 Worker 时按提示确认。配置齐全后执行发布。

```sh
npm run typecheck
npm run test
npm run build
npx wrangler d1 migrations apply cchub-db --remote --config wrangler.local.jsonc
npx wrangler secret put GITHUB_OAUTH_CLIENT_ID --config wrangler.local.jsonc
npx wrangler secret put GITHUB_OAUTH_CLIENT_SECRET --config wrangler.local.jsonc
npx wrangler secret put SESSION_SECRET --config wrangler.local.jsonc
npx wrangler secret put ADMIN_GITHUB_LOGINS --config wrangler.local.jsonc
npx wrangler deploy --config wrangler.local.jsonc
```

4. 可选令牌使用同样的 `secret put` 命令。检查 `/api/auth/me` 中 `devMockEnabled` 为 `false`，确认 OAuth 回调、底层桶私有、未达标拒绝读图、定时快照及管理员权限。公开运营时建议按流量为匿名互动、投稿和评论配置限流，定期核对隐藏投稿的对象清理结果。勿为 `/api/*` 设置强制公共缓存。

### 参与贡献

在 [cchub 项目](https://github.com/JumpTea/cchub) 提交小而明确的 PR，说明行为变化和验证方式。修改 UI 时附脱敏后的桌面与移动截图。GitHub 贡献者接口首次返回贡献后，墙面按缓存周期刷新。

```sh
npm run typecheck
npm run test
npm run build
npx playwright install chromium
npm run test:e2e
```

Vitest 在内存 SQLite 上运行真实迁移并模拟 D1/R2。Playwright 另起两个回环 Worker，分别验证封存和已达标掉星状态，使用独立的本地数据，检查手机、桌面、键盘和无障碍。已有 Chrome 时可改设 `PLAYWRIGHT_CHANNEL=chrome` 跳过 Chromium 下载。**任何推送前都要审查待推历史、文件、元数据和附件。** 不要提交真实凭据、账号配置、个人信息、私有资料、机器路径或测试产物。

## English

**cchub** tracks the [dsh-Go](https://github.com/ccch1mneyyy/dsh-Go) sprint to 100,000 stars. Visitors can tap the avatar or the pressure button. Signed-in users can post on the message wall and keep up to three active outfit submissions. At the first verified crossing, the photos become public and likes determine the rankings.

The [dsh-TUI](https://github.com/ccch1mneyyy/dsh-TUI) pixel whale celebrates 10,000 stars with fireworks and gold confetti. The celebration plays once per browser after the entry gate and can be replayed from the progress card. Admin previews leave that first play intact. Reduced motion keeps the banner static.

### Run locally

Use Node.js 24+ and npm. Run `npm ci` then `npm run dev`. The predev step applies local D1 migrations. Vite serves the SPA and a local Worker on one origin, normally `http://localhost:5173`. No Cloudflare credentials are needed. Local state lives in `.wrangler/`.

Copy `.dev.vars.example` to `.dev.vars` and set `DEV_MOCK_AUTH=true` for QA. Restart dev and select either local role in the login dialog. Mock identities are only accepted on `localhost` and `127.0.0.1`. The mock signing key is ephemeral when `SESSION_SECRET` is empty. For real OAuth, create a separate development OAuth App with the callback `http://localhost:5173/api/auth/github/callback`. To run the built app locally use `npm run db:local`, `npm run build` and `npx wrangler dev --local`.

### Architecture and access control

- React 19, TypeScript, Tailwind CSS v4 and Vite produce `dist/client`. One Hono Worker serves `/api/*` ahead of the SPA. D1 holds sessions' user profiles, votes, messages (`flags`), counters, cached public data and observations. The private media vault uses R2 (`VAULT`) when bound and automatically falls back to private Workers KV (`VAULT_KV`, no payment card required) when `VAULT` is unbound.
- A five-minute scheduled handler samples both repositories. Star readings use 60-second stale-while-revalidate, events and contributors five minutes. GitHub calls time out after six seconds. Check `source` for live, cached or baseline readings. Only real target observations can set `unlocked_at`. A later drop cannot reverse it. The sprint needs two observations at least five minutes apart within 24 hours. The steady forecast uses repo creation. Times are shown in China Standard Time.
- GitHub OAuth uses signed state, PKCE and a seven-day HMAC-SHA256 signed HttpOnly, SameSite=Lax cookie with Secure on HTTPS. Access tokens are discarded after profile lookup. Admin permissions are evaluated server-side.
- Locked lists expose public copy and a null image URL. No file metadata or storage identifier is sent. The media endpoint denies access before any object lookup. Admin preview requires an authenticated admin and `?preview=1`, is never cached and cannot grant voting rights. The 418 decoy is a joke. D1 is authoritative for access.
- `GET /api/submissions` and `GET /api/flags` return full lists by default. Pass `limit` (1–100) and a zero-based `offset` for pages. The UI requests eight submissions or six messages per page. Totals and per-user counts span all pages.
- The contributor wall reads up to five [GitHub contributor pages](https://docs.github.com/en/rest/repos/repos#list-repository-contributors) of 100 entries within a shared six-second timeout. It displays 12 public profiles per page. GitHub's own cache can delay updates. A refresh reporting a private, missing or empty repository clears the list.
- JPEG, PNG, GIF and WebP only, with matching signatures and MIME types up to 8 MiB. Upload only consented works you have rights to share. Strip metadata before uploading. Originals are preserved. Moderation immediately hides the row and attempts object deletion. Previously downloaded copies can persist.

### Deploy and contribute

Use the [deployment checklist and command blocks above](#部署到-cloudflare) with an ignored `wrangler.local.jsonc` copy. Create D1 and private R2 with public access disabled. Put the real D1 ID only in the local copy. Register a production [OAuth App](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app) with the site's HTTPS origin and the callback path `/api/auth/github/callback`. Apply the remote migration. Configure `GITHUB_OAUTH_CLIENT_ID`, `GITHUB_OAUTH_CLIENT_SECRET`, an independent random `SESSION_SECRET` of at least 32 bytes, and comma-separated `ADMIN_GITHUB_LOGINS` as Worker secrets. Optionally set `GITHUB_API_TOKEN` with public read access. Never enable mock auth in production. Build, deploy with the local config, and verify provider login, vault access, the cron trigger and `devMockEnabled: false`. Configure traffic limits on public writes before broad promotion.

Run the [verification commands](#参与贡献) before opening a focused PR. Vitest uses in-memory SQLite and mock bindings. Playwright runs built assets on two isolated local Workers. Install Chromium once or set `PLAYWRIGHT_CHANNEL=chrome` to use installed Chrome. Review history, changes, metadata and attachments for sensitive material before any push. Keep private settings and test output out of Git.

### License and assets

Project code is under the [MIT License](LICENSE). Bundled Google Fonts are self-hosted through Fontsource under the SIL Open Font License. The build emits `third-party-notices.txt`. The [hero artwork](public/obsidian-star.webp) was generated for cchub using the [documented prompt](docs/artwork.md). External profile images, trademarks and user submissions remain subject to their respective rights.
