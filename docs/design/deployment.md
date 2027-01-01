# 部署与运维 · Deployment & Operations

> **文档版本**：v1.3.1（2027-01-01）· 适用仓库：<https://github.com/tangkris1101-alt/wangzhe-arena>  
> 相关：[架构](./architecture.md) · [测试](./testing.md) · [路线图](./roadmap.md) · [README](../../README.md)

---

## 1. 线上状态（2027-01-01）

| 项 | 值 |
|---|---|
| 线上地址 | **<https://tangkris1101-alt.github.io/wangzhe-arena/>** |
| 部署方式 | GitHub Pages（GitHub Actions `deploy.yml`，静态构建产物 `dist/`） |
| 仓库 | <https://github.com/tangkris1101-alt/wangzhe-arena> |
| 当前版本 | v1.3.1（2027-01-01）：王者式 HUD 布局（右下技能弧围绕普攻、底部精简控制台不再显示血蓝条、操作提示移到小地图上方）；同时包含 v1.3.0 之后的头顶 2D 信息层与移动平滑、持续回血 `+N` 飘字、暂停时音乐完全静音；含 v1.3.0 瞄准/多杀/信号/目标面板、v1.2 推荐出装/自动普攻、v1.1 图标/头像与 v1.0.2 性能修复 |
| CI 状态 | ✅ 全绿：[GitHub Actions CI](https://github.com/tangkris1101-alt/wangzhe-arena/actions/workflows/ci.yml) |
| 线上验证 | ✅ 页脚 v1.3.1 → 菜单 → 英雄选择（3D 预览挂载）→ 对局（10 英雄 / 18 塔；右下技能弧 4 技能 + 被动 + 普攻、控制台无血蓝条与技能、经验条保留、操作提示在小地图上方、小地图点击信号）→ 商店推荐装 → 胜利结算，**0 console error**（`scripts/verify-online.mjs`） |
| 架构 | 纯静态：无后端、无数据库、无环境变量/密钥；浏览器直接访问 Pages |
| 构建产物 | 约 2.20 MB（`dist/`，含 10 张头像 WebP 约 166 KB）；哈希文件名，可长期缓存 |
| 运行要求 | 桌面浏览器 + WebGL 2 + 硬件加速（推荐 Chrome / Edge） |
| GPU 验收 | RTX 3070 + ANGLE D3D11：`test:e2e:gpu` 3/3（v1.3.1 本轮 25.2s + 32.3s + 13.3s = 70.8s；含 HUD 技能弧、回血/暂停静音等断言）、`bench:gpu` 极致 1440×900 空闲复测 59.92 fps / 16.7ms（1,194 calls / 1,462,454 三角）；GitHub CI 无 GPU，固定 SwiftShader |
| 许可 | 代码 MIT；运行时仅 `three`（MIT）；UI 图标 Game Icons（CC BY 3.0，逐项署名见 [icon-credits.md](../icon-credits.md)）；其余美术/音频全程序化原创 |

> 验证命令：`node scripts/verify-online.mjs`（默认访问上述 URL）；也可用 `ONLINE_URL=http://127.0.0.1:4173/ node scripts/verify-online.mjs` 验证本地预览。脚本会检查页脚版本、菜单、选人 3D 预览、开局 10 英雄/18 塔、HUD v1.3.1 布局（技能弧/无底部血蓝条/操作提示位置）与小地图点击信号，并输出 `console.error` / `pageerror` 数量；版本或布局不符会写入 errors。

---

## 2. 部署架构

```mermaid
flowchart LR
    Dev["git push main / workflow_dispatch"] --> Build["deploy.yml · build job<br/>ubuntu-latest · Node 24<br/>npm ci → npm run build"]
    Build --> Art["dist/<br/>index.html + assets/*.js/*.css/*.webp + favicon.svg"]
    Art --> Pages["upload-pages-artifact@v3"]
    Pages --> Deploy["deploy job<br/>deploy-pages@v4 · github-pages environment"]
    Deploy --> CDN["GitHub Pages CDN<br/>https://tangkris1101-alt.github.io/wangzhe-arena/"]
    CDN --> Browser["桌面浏览器（WebGL 2）"]
```

- 构建完全静态；`vite.config.ts` 设置 `base: './'`，所有资源使用相对路径，因此部署在 `/wangzhe-arena/` 子路径（或任意子目录/静态服务器）都能正确加载。
- 无 SPA 路由：屏幕切换全部在前端内存中完成（`menu → heroSelect → game → postgame`），刷新页面会回到主菜单，不存在 404 回退问题。
- 资源指纹：Vite 输出 `assets/index-[hash].js`、`assets/three-[hash].js`、`assets/index-[hash].css`；新版本发布后旧 hash 文件自然失效（Pages 无自定义缓存策略）。
- `three` 单独分包（`manualChunks`），应用代码与引擎缓存互不影响。

### 2.1 `ci.yml` 与 `deploy.yml` 的职责

| 工作流 | 触发 | 做什么 | 产物 |
|---|---|---|---|
| [`ci.yml`](../../.github/workflows/ci.yml) | `push`/`pull_request` → `main`；手动 | `npm ci` → lint → typecheck → unit → build → Playwright（Chromium） | Playwright 报告（14 天）、`dist` artifact（14 天） |
| [`deploy.yml`](../../.github/workflows/deploy.yml) | `push` → `main`；手动 | `npm ci` → `npm run build` → 配置 Pages → 上传 `dist` → 部署 `github-pages` | 线上站点 |

- 两个工作流都使用 `concurrency` 取消旧运行，避免重复发布；权限最小化（`contents: read`；部署额外 `pages: write`、`id-token: write`）。
- **注意**：`deploy.yml` 只构建并部署，不重复跑单测/E2E（由 `ci.yml` 把关）。合并到 `main` 前应确保 CI 通过（建议在仓库设置中把 CI 设为必需检查）；必要时可改为 `workflow_run` 或在 build 中加 `npm run test`。

---

## 3. 本地开发与构建

### 3.1 环境要求

| 项 | 要求 |
|---|---|
| Node.js | **≥ 22.12.0**（`package.json#engines`；CI 使用 Node 24） |
| npm | 随 Node 安装（当前开发环境 npm 11） |
| 浏览器 | 支持 WebGL 2 的桌面浏览器（Chrome / Edge 推荐，开启硬件加速） |
| Playwright | 仅测试需要：`npx playwright install chromium`（CI 用 `--with-deps chromium`） |
| 操作系统 | 开发/构建跨平台（Windows / macOS / Linux）；CI 为 ubuntu-latest |

### 3.2 常用命令

```bash
npm ci                      # 按 package-lock.json 安装
npm run dev                 # Vite 开发服务器：http://127.0.0.1:5173（strictPort）
npm run build               # tsc --noEmit && vite build → dist/
npm run preview             # 预览 dist：http://127.0.0.1:4173（strictPort）
npm run typecheck           # 仅类型检查
npm run lint                # ESLint（0 error 通过；允许 warning）
npm run test                # Vitest：125 项
npx playwright test         # E2E：3 项（game.spec 2 + feedback 1；需已 build，或由 webServer 调 preview）
npm run test:e2e            # npm run build && playwright test
npm run test:e2e:gpu        # 可选：硬件 GPU（ANGLE）跑同一套 E2E，并断言非软件渲染
npm run bench               # SwiftShader 低画质 A/B 基准（12s 采样）
npm run bench:gpu           # 可选：GPU 高画质基准（默认 1440×900、high、16s）
npm run check               # lint + typecheck + unit + build
npm run ci                  # check + playwright test（本地一键复现 CI）
```

> `npm run test:e2e` 会先 build 再跑 Playwright；Playwright 配置的 `webServer` 为 `npm run preview -- --port 4173`，本地默认复用已存在的 4173 服务（`reuseExistingServer: !process.env.CI`）。运行 E2E 前请确保端口空闲或已有最新 preview——若 4173 被其他副本的旧 preview 占用，用例会跑到旧构建（曾出现「回血没有 `+N`」的假失败），先关闭占用进程或换端口（`--port` + 自定义 config）再跑。
>
> **GPU 与 CI 的分工**：`npx playwright test`（默认配置）固定使用 SwiftShader，GitHub Actions 也运行该路径，确保无 GPU runner 上稳定并覆盖软件回退；`npm run test:e2e:gpu`（[`playwright.gpu.config.ts`](../../playwright.gpu.config.ts)）通过 ANGLE 使用本机 GPU，在 RTX 3070 上实测 3/3 通过，测试内会断言渲染器不是 SwiftShader/llvmpipe。`bench:gpu` 若仍拿到软件渲染器会以非零码失败。GPU 结果属于本地硬件验收，不是 CI 门禁。

### 3.3 URL 参数

| 参数 | 取值 | 说明 |
|---|---|---|
| `quality` | `low` / `medium` / `high` | 覆盖画质设置（优先级高于 localStorage；`?quality=low` 适合低配/无头环境） |
| `difficulty` | `easy` / `normal` / `hard` | 覆盖默认难度 |
| `autoQuality` | `0` | 关闭连续低帧率自动降档（基准/性能排查用；默认开启） |

示例：`http://127.0.0.1:5173/?quality=low&difficulty=hard`、`http://127.0.0.1:5173/?quality=high&autoQuality=0`。画质/难度覆盖仅在本次加载生效，不会写回 localStorage；`autoQuality=0` 只关闭自动降档，不改变初始画质。设置面板中的值会显示为覆盖后的结果。

### 3.4 本地预览与线上一致

GitHub Pages 上运行的是 `dist/` 的静态文件；本地用 `npm run preview` 访问 `http://127.0.0.1:4173/` 与线上行为等价（都使用相对 `base`）。`npm run dev` 直接加载 `index.html` → `/src/main.ts`，用于开发调试。

---

## 4. 构建产物

最近一次本地构建（2027-01-01，Vite 8.4.6）：

| 文件 | 原始大小 | gzip | 说明 |
|---|---:|---:|---|
| `dist/index.html` | 1.21 kB | 0.68 kB | 入口，含标题/描述/主题色/启动屏 |
| `dist/assets/three-[hash].js` | 619.96 kB | 154.09 kB | Three.js（独立 chunk） |
| `dist/assets/index-[hash].js` | 1,208.78 kB | 385.27 kB | 应用代码（模拟/渲染/UI/音频/数据 + 115 个内联 SVG 图标 + 推荐出装/自动普攻 + 瞄准/信号/目标面板 + 屏幕空间头顶信息层 + 回血飘字/暂停静音 + 右下技能弧） |
| `dist/assets/index-[hash].css` | 207.33 kB | 37.72 kB | 主题、菜单、选人、HUD（技能弧/精简控制台/辅助条/瞄准提示/目标面板）、叠层（含推荐出装面板）、结算等 |
| `dist/assets/<hero>-[hash].webp` | 约 166 kB 合计 | — | 10 张 256×256 英雄头像（单张 12.7–18.5 kB） |
| `dist/favicon.svg` | ~0.7 kB | — | 站点图标（来自 `public/`） |
| **合计** | **约 2.20 MB** | JS+CSS gzip 约 577 kB | 121 个模块；构建约 0.3–0.9s |

- `build.target: 'es2022'`、`sourcemap: false`、`chunkSizeWarningLimit: 1800`；无外链字体/CDN/图片/音频下载；首屏加载 HTML + CSS + 两个 JS，头像 WebP 与图标数据随界面按需/随包加载。
- 图标内联使应用 JS 增加约 166 kB（gzip 约 +76.7 kB）；10 张头像合计约 166 kB。两者均不参与每帧模拟/渲染循环；v1.1.0 已在 RTX 3070 复测：1440×900 极致 **59.91 fps / 16.7ms / 模拟 1.00×**（1,231 calls / 1,462,442 三角），GPU E2E 2/2（30.7s + 14.2s）。v1.2.0 增量：主 JS +14.1 kB（gzip +3.4 kB）、CSS +11.7 kB（gzip +1.9 kB）；同机复测 **59.91 fps / 16.7ms / 模拟 1.00×**（1,231 calls / 1,462,359 三角），GPU E2E 2/2（37.0s + 13.2s）。v1.3.0 增量：主 JS +13.8 kB（gzip +4.5 kB）、CSS +4.3 kB（gzip +0.7 kB）；复测 **59.9 fps / 16.7ms / 模拟 1.00×**（1,231 calls / 1,462,291 三角），GPU E2E 2/2（39.2s + 13.1s）。v1.3.1：主 JS +6.38 kB（gzip +3.00 kB）、CSS +0.63 kB（gzip +0.10 kB，含头顶 2D 信息层、移动平滑、回血/暂停静音与 HUD 改版）；GPU E2E 扩为 3 条（新增回血/暂停静音），基准以本轮实测为准。
- 如需进一步瘦身：按需懒加载 `render/models/**`、压缩/合并模型、分离 `ui/demo`（demo 仅 dev 使用，不进入生产入口）；见 [roadmap](./roadmap.md)。

---

## 5. GitHub Pages 首次配置与日常发布

### 5.1 仓库一次性设置

1. 将仓库推送到 GitHub（默认分支 `main`）。
2. **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**（不要选 “Deploy from a branch”）。
3. 确认 **Actions → General** 允许工作流运行（默认允许）；`deploy.yml` 需要 `pages: write` 与 `id-token: write`（已在工作流内声明）。
4. 首次推送到 `main` 后等待 `Deploy to GitHub Pages` 完成；在 Actions 运行详情中查看 `deploy` job 输出的 `page_url`。
5. 线上地址形如 `https://<owner>.github.io/<repo>/`；本项目为 <https://tangkris1101-alt.github.io/wangzhe-arena/>。

> 若仓库/Pages 名称变化导致子路径变化，无需改代码：`base: './'` 已使用相对路径。若配置了自定义域名或把站点发布到根路径，同样无需改代码。

### 5.2 日常发布流程

1. 本地：`npm run check` + `npx playwright test`（或依赖 PR 的 CI）。
2. 合并/推送到 `main` → `ci.yml` 与 `deploy.yml` 并行触发；CI 绿 + 部署绿即上线。
3. 发布后验证：`node scripts/verify-online.mjs`；必要时浏览器强刷（Ctrl+F5）确认加载新 hash 资源。
4. 记录：在 PR/Release 说明中注明 CI 运行链接与线上验证结果（参见 [roadmap](./roadmap.md) 的里程碑）。
5. 回滚：`git revert <commit>` 或 `git reset --hard <last-good>` 后推 `main`（`deploy.yml` 会重新构建并发布）；也可在 Actions 中重新运行历史成功运行（Re-run jobs）。若需临时下线：Settings → Pages → 关闭/取消发布，或将站点 Source 切回分支。

### 5.3 手动触发

两个工作流均支持 `workflow_dispatch`：Actions → 选择工作流 → Run workflow（分支 `main`）。可用于不新增提交时重新构建/重新部署。

---

## 6. 发布前检查清单

- [ ] `npm run lint`（0 error）、`npm run typecheck`、`npm run test`（125/125）、`npm run build` 通过。
- [ ] `npx playwright test` 3/3 通过（独占运行，避免并发截图任务；确认 4173 服务的是最新构建）。
- [ ] 首局加载遮罩可见并在就绪后消失；重开约 2 秒、返回大厅再开正常；0:10 首波无明显长卡顿；无 console error。
- [ ] 可选（有 GPU 时，空闲环境）：`npm run test:e2e:gpu` 3/3 通过（game.spec 2 + feedback 1），`npm run bench:gpu` 记录当前硬件帧率并同步 testing.md §6.2/§6.4；CI 仍验证 SwiftShader 回退（3 条用例本地 SwiftShader 约 4.7 分钟）。
- [ ] `npm run build` 后本地 `npm run preview` 按 §7 抽查关键流程；无 console error。
- [ ] CI 与 Deploy 工作流均为绿；`verify-online.mjs` 线上通过。
- [ ] 线上验证 4 步：菜单加载 → 选人 3D 预览挂载 → 开局 10 英雄/18 塔 → `debugWin` 或真实对局结算；截图/控制台干净。
- [ ] 截图资产更新（`scripts/capture-screenshots.mjs` → `docs/screenshots/`，1440×900）；`README.md` 图片链接可访问。
- [ ] 图标与头像：关键界面无文字占位；10 张头像加载成功；设置“素材与致谢”可见；`docs/icon-credits.md`、`THIRD_PARTY_NOTICES.md` 与 `scripts/game-icons/selection.json` 已同步；无来自官方/商业游戏的提取素材。
- [ ] 推荐出装与自动普攻：商店右栏 6 步推荐装与一键购买、自动购买开关；HUD 辅助条快捷购买与自动普攻开关；设置新增两行开关；重开后状态复位；见 [testing.md §6.6](./testing.md#66-推荐出装与自动普攻验收v120)。
- [ ] 瞄准/信号/多杀/目标面板：按住技能显示范围/落点/方向、松开施放、右键取消；轻点即时施放；小地图左键进攻/右键撤退、`G` 请求集合、世界/小地图/音效反馈与队友限时响应；双杀→五杀与连杀称号；悬停敌方目标面板；补刀金币飘字；见 [testing.md §6.7](./testing.md#67-瞄准信号多杀与目标面板验收v130)。
- [ ] 版本号：游戏展示版本 `GAME_VERSION`（`src/game/data/constants.ts`）与 `package.json#version`、README/文档一致，均为 `1.2.0`。
- [ ] 许可与合规文件存在且一致：`LICENSE`（MIT）、`THIRD_PARTY_NOTICES.md`、`CONTRIBUTING.md`；非官方声明出现在 README 与游戏主菜单页脚。
- [ ] 新增依赖/素材已登记到 `THIRD_PARTY_NOTICES.md`，无官方/第三方未授权素材。
- [ ] `docs/design/**`、`docs/README.md`、根 `README.md` 链接有效；数值文档与 `src/game/data/**` 一致。

---

## 7. 部署后验证

### 7.1 自动冒烟

```bash
node scripts/verify-online.mjs
# 或本地 preview：
ONLINE_URL=http://127.0.0.1:4173/ node scripts/verify-online.mjs
```

脚本流程：打开页面 → 等待 `#dsh-ui-root` 与 `.screen-menu.is-active` → 点击“开始对局” → 等待选人页与 `#hero-preview-host canvas` → 点击开始 → 等待 `.screen-game.is-active` 与 `getSnapshot().heroes.length === 10` → 输出对局信息并检查 `console.error`/`pageerror`。需本机已安装 Playwright Chromium（`npx playwright install chromium`）。

### 7.2 人工抽查（线上）

1. 打开 <https://tangkris1101-alt.github.io/wangzhe-arena/>，确认主菜单与 3D 展示台加载（首次加载约 2.20 MB 静态资源，含头像 WebP 与内联图标）；页脚显示 v1.3.1。
2. 点击“开始对局” → 选人页出现 3D 英雄预览；切换英雄预览更新；阵容/铭文/难度正常。
3. 开始对局 → 10 英雄、18 塔、兵线与 HUD 正常：**右下角技能弧**（普攻在最右下，Q/E/R/F 沿弧线排布，被动在左上）、**底部精简控制台**（无血条/蓝条，经验条可见）、控制台右上方自动普攻/推荐出装辅助条、小地图上方操作提示（含 `G 信号`）；按 `P` 商店（右侧推荐出装 6 步、下一件高亮、自动购买开关）、`Esc` 暂停、`Tab` 计分板、WASD、Q/E/R/F、B 回城均生效；按住技能可见范围/落点预览与技能区上方提示并松开施放、右键取消；点击小地图/按 `G` 发信号；悬停敌方英雄显示目标面板；一键购买下一件与自动普攻开关可用。
4. 完成一局（或等待/投降）→ 结算页出现；返回大厅/再来一局正常。
5. DevTools Console 无 error；Network 无 404；资源从 `/wangzhe-arena/assets/` 加载。
6. 可选：移动端/低配机查看是否有 WebGL 支持提示；软件渲染机器会自动降为“流畅”。

### 7.3 静态资源路径检查

- 线上 `index.html` 内应为 `./assets/index-*.js`（相对路径），而非 `/assets/...` 或 `/wangzhe-arena/assets/...` 的绝对路径；若出现绝对 `/assets` 说明 `base` 被改动，子路径部署会 404。
- 路由：直接访问 `/wangzhe-arena/` 即可；无需 404 回退（无 history 路由）。
- 强制刷新后应看到新 hash 文件名；若仍是旧版，可能是 CDN 缓存，等待片刻或换无痕窗口。

---

## 8. 故障排查

| 现象 | 可能原因 | 处理 |
|---|---|---|
| Pages 404 / 页面空白 | Pages Source 未设为 GitHub Actions；`deploy.yml` 失败；站点尚未发布 | 检查 Actions 部署运行日志与 Settings → Pages；重新运行 `deploy.yml` |
| 资源 404（CSS/JS 加载失败） | `base` 配置被改为绝对路径；仓库重命名后路径不符 | 确认 `vite.config.ts` `base: './'`；检查构建产物中资源路径 |
| 构建失败（TypeScript） | 类型错误或 tsconfig 严格检查 | 本地 `npm run typecheck` 定位；不要在生产构建里绕过类型检查 |
| CI Lint 失败 | ESLint error（warning 不阻断） | 本地 `npm run lint`；按提示修复 |
| CI E2E 失败 | SwiftShader 环境差异、用例超时、页面 console error | 下载 `playwright-report` artifact 与 trace；本地 `npx playwright test` 复跑；检查是否新增 error 日志或资源加载失败 |
| GPU E2E 仍报 SwiftShader | 缺少启动参数、远程桌面/虚拟机无硬件加速、`PW_ANGLE` 后端不可用 | 确认使用 `npm run test:e2e:gpu`；`PW_ANGLE=d3d11 / gl / metal` 切换后端；`chrome://gpu` 查看 WebGL 硬件状态；无 GPU 机器仍用默认 SwiftShader 路径 |
| 本地 `playwright test` 立刻失败 | 未构建 / 端口 4173 被占用 / 浏览器未安装 | `npm run build`；关闭占用 4173 的进程；`npx playwright install chromium` |
| `npm run dev` 或 `preview` 启动失败 | `strictPort: true` 端口被占用 | 关闭占用 5173/4173 的进程（或使用 `--port` 覆盖，但 E2E 依赖 4173） |
| 启动后显示“未能启动 3D 渲染器” | 浏览器不支持 WebGL 2 / 禁用硬件加速 / 远程桌面/虚拟机软件渲染 | 换 Chrome/Edge 并开启硬件加速；`chrome://gpu` 检查 WebGL；更新显卡驱动；`?quality=low` 仍失败则环境不支持 WebGL |
| 画面很卡、FPS 低 | 高画质 + 集显/软件渲染；同机视频渲染/编译/远程桌面抢占；自适应降档触发 | 先确认 `getAppState().quality`（可能已自动从 high 降档）；设置 → 画质“流畅”；关闭其他 GPU/CPU 任务（曾观测到同机其它渲染任务把 59 fps 压到 27 fps 或更低）；`?quality=low`、`?autoQuality=0` 做对照；远程桌面请在主机直连或降低串流分辨率再测 |
| 首局加载很久 / 重开很快 | 首局需冷编译并预热全图约 122 个着色器程序与 40 个实体视图（约 10–12 秒，弱机更久）；重开复用缓存（约 2 秒） | 看加载遮罩阶段文字是否推进；首局等待属预期；若明显超过 20 秒，检查是否强制 SwiftShader/远程桌面/后台任务；`chrome://gpu` 确认硬件加速 |
| 对局中移动时卡死 | v1.0.1 及更早版本首次走到河道/红方基地/野区时会首次编译红方/中立模型（267–612ms 卡死）；v1.0.2 起已用全图实体预热修复 | 强刷到 v1.3.1（页脚确认）；若仍卡，先看 `getAppState().quality` 是否被自动降档、是否有后台 GPU/CPU 任务或远程桌面串流；再提供浏览器与 GPU 信息 |
| 没有声音 | 浏览器自动播放策略；系统静音；音量设置为 0 | 先在页面内点击或按键解锁音频；检查设置与系统音量；换浏览器验证 |
| 设置不保存 | 隐私模式/禁用 localStorage；存储损坏 | 代码会静默降级为内存设置；检查浏览器存储策略；`localStorage.removeItem('wangzhe-arena:settings:v1')` 重置（旧版设置缺少的 `autoAttack`/`autoBuy` 会按默认值补齐） |
| 线上版本旧 | Pages CDN 缓存 / 部署未完成 | 查看 Actions 最新运行；强刷或无痕窗口；等待一分钟 |
| 图标仍显示旧版汉字 / 头像缺失 / 看不到推荐出装、辅助条、瞄准、目标面板或右下技能弧 | 页面加载了旧 hash 的缓存；或 `dist/assets/*.webp` 未随部署上传 | 强刷（Ctrl+F5）并在页脚确认 v1.3.1；检查 Network 中 `*.webp` 与 `index-*.js` 状态码；重新执行 `npm run build` 与部署；确认右下角为技能弧、底部控制台无血蓝条，设置页“素材与致谢”与“自动普通攻击 / 自动购买推荐装”开关存在，操作提示含 `G 信号` |
| 图标/署名校验失败 | `src/ui/gameIcons.ts` 与 `scripts/game-icons/selection.json` 不一致，或网络受限导致重新拉取失败 | 本地运行 `node scripts/fetch-game-icons.mjs --batch` 校验并重生成；检查 `docs/icon-credits.md` 是否更新；不要手工编辑自动生成文件；保留 8 位作者署名与 CC BY 3.0 链接 |
| Node 版本错误 | Node < 22.12 / npm ci 失败 | 升级 Node（推荐 24 LTS）；删除 `node_modules` 后 `npm ci` |
| `npm ci` 报锁文件不一致 | `package.json` 与 `package-lock.json` 不同步 | 本地 `npm install` 更新 lock 并提交 |
| 金丝雀/线上验证脚本失败 | 网络、Pages 未就绪、资源 404 | 先手动访问；查看脚本输出的 console error；确认 `ONLINE_URL` 正确 |
| E2E 在低配机器超时 | 300s 用例超时；SwiftShader 过慢 | 关闭其他浏览器/截图任务；CI 已配置重试；必要时提高 `playwright.config.ts` 超时（谨慎，需同步文档） |

---

## 9. 运行环境、隐私与合规

- **无后端 / 无数据收集**：无 API、无统计、无 Cookie、无第三方字体/图片/分析脚本；仅 `localStorage` 存本机设置（`wangzhe-arena:settings:v1`，以及预留的 `tutorial:v1`、`record:v1`）。清除站点数据即可重置。
- **静态托管限制**：GitHub Pages 仅支持静态文件；本项目不使用服务端渲染/环境变量。仓库公开与否不影响部署（Pages 对公开仓库免费；私有仓库需相应套餐）。
- **第三方资源**：运行时仅 Three.js（MIT）；UI 图标为 Game Icons（CC BY 3.0，8 位作者，Zeromancer 部分 CC0），逐项署名见 [icon-credits.md](../icon-credits.md)；英雄头像由本项目模型渲染；其余无外部模型/贴图/音频素材；UI 使用系统字体（STKaiti/KaiTi/Noto Serif SC 等回退）。许可证与声明见根目录 [LICENSE](../../LICENSE)、[THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md)。
- **非官方与商标**：游戏名、英雄名、技能名、地图名沿用《王者荣耀》原型，仅用于非官方同人学习交流，**不用于商业发行**；主菜单页脚、README、页面 meta 均标注非官方声明。若权利人提出异议，应及时调整名称/下架。
- **无密钥**：仓库与 Actions 不需要任何 Secrets；`deploy.yml` 的 Pages 部署使用 GitHub 内置 OIDC（`id-token: write`）。
- **发布节奏**：建议保持 `main` 始终可部署；大改动用分支 + PR，CI 通过后合并。版本号变更同步 `package.json`、`GAME_VERSION` 与文档/截图。

---

## 10. 参考

- 工作流：[`ci.yml`](../../.github/workflows/ci.yml) · [`deploy.yml`](../../.github/workflows/deploy.yml)
- 配置：[`vite.config.ts`](../../vite.config.ts) · [`playwright.config.ts`](../../playwright.config.ts) · [`package.json`](../../package.json)
- 测试与验收：[testing.md](./testing.md) · 架构：[architecture.md](./architecture.md) · 路线图：[roadmap.md](./roadmap.md)
- 线上地址：<https://tangkris1101-alt.github.io/wangzhe-arena/> · CI：[GitHub Actions CI](https://github.com/tangkris1101-alt/wangzhe-arena/actions/workflows/ci.yml)
