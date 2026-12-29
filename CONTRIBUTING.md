# 参与贡献 / Contributing to cchub

## 本地启动 / Run locally

使用 Node.js 24+ 和 npm。在仓库根目录运行以下命令，打开 Vite 输出的地址。启动时会自动应用本地 D1 迁移，无需 Cloudflare 账号。

Use Node.js 24+ and npm. Run these commands from the repository root and open the URL printed by Vite. Startup applies local D1 migrations automatically. No Cloudflare account is required.

```sh
npm ci
npm run dev
```

## 添加 Act 或修复界面 / Add an Act or fix the UI

- 在 `src/components/` 新建 Act 组件，在 `src/App.tsx` 中挂载。更新 `src/components/Playground.tsx` 中的 `Roadmap` 阶段及状态。若阶段数量变化，同步调整连接箭头和 `src/styles/playground.css` 的网格列数。
- 修改界面时，优先调整对应组件和 `src/styles/` 下的样式，检查手机和桌面布局及键盘操作。

- Create the Act component in `src/components/` and render it in `src/App.tsx`. Update the `Roadmap` stages and states in `src/components/Playground.tsx`. If the stage count changes, adjust the arrows and the grid columns in `src/styles/playground.css`.
- Keep visual fixes in the affected component and its stylesheet under `src/styles/`. Check mobile and desktop layouts and keyboard navigation.

## 验证和提交 PR / Verify and open a PR

```sh
npm run typecheck
npm run test
npm run build
```

推送前检查提交历史、文件、元数据和附件，移除密钥、本机路径、账号 ID 和个人信息。从你的分支向 [JumpTea/cchub](https://github.com/JumpTea/cchub) 的 `main` 提交一个主题明确的 PR。按模板说明改动和验证结果，界面改动请附脱敏截图。

Before pushing, review the history, files, metadata and attachments. Remove secrets, local paths, account IDs and personal data. Open a focused PR from your branch against `main` in [JumpTea/cchub](https://github.com/JumpTea/cchub). Use the template to describe the change, report check results and attach redacted screenshots for UI changes.
