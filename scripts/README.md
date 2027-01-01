# 辅助脚本 / Scripts

这些脚本用于交付前的浏览器级快速验证、截图与性能观测，不属于游戏运行时依赖。
先执行 `npm run build` 并启动 `npm run preview`（默认 http://127.0.0.1:4173）。

| 脚本 | 用途 | 示例 |
|---|---|---|
| `smoke.mjs` | 快速打开菜单 → 选人 → 开局，打印状态与截图到 `artifacts/` | `node scripts/smoke.mjs` |
| `capture-screenshots.mjs` | 以 1440×900、高画质拍摄交付截图到 `docs/screenshots/` | `node scripts/capture-screenshots.mjs` |
| `verify-online.mjs` | 验证 GitHub Pages 线上站点：菜单（页脚须含 v1.3.1）→ 选人（推荐装 1–6 顺序）→ 对局（HUD 辅助条、操作提示信号、瞄准/目标面板元素、**右下技能弧 4 技能/被动/普攻、控制台无技能与血蓝条、经验条保留、操作提示位于小地图上方**、小地图点击信号）→ 商店推荐出装面板 → 胜利结算；布局或版本不符即记入 errors | `node scripts/verify-online.mjs` |
| `benchmark.mjs` | 性能采样：默认 SwiftShader 低画质 A/B；`--gpu` 用 ANGLE 调用硬件 GPU（默认 high）并校验非软件渲染 | `node scripts/benchmark.mjs --gpu` |
| `fetch-game-icons.mjs` | 读取 `game-icons/selection.json` + `authors.json`，拉取/校验 115 个 Game Icons，生成 `src/ui/gameIcons.generated.ts`、`docs/icon-credits.md` 与审阅图 | `node scripts/fetch-game-icons.mjs --batch` |
| `render-hero-portraits.mjs` | 用现有 3D 模型渲染 10 张 256×256 透明 WebP 英雄头像与接触表 | `node scripts/render-hero-portraits.mjs` |

## benchmark.mjs

```bash
node scripts/benchmark.mjs                 # 默认：SwiftShader、low、1440×900、12s
node scripts/benchmark.mjs --gpu           # 硬件 GPU（Windows 默认 ANGLE D3D11）、high、16s
node scripts/benchmark.mjs --gpu --quality=medium
BENCH_DPR=2 node scripts/benchmark.mjs --gpu   # 高 DPI；PowerShell：$env:BENCH_DPR='2'; ...
```

- 参数：`--gpu`、`--quality=low|medium|high`、`--angle=d3d11|gl|metal`。
- 环境变量：`BENCH_URL`（默认 `http://127.0.0.1:4173/`）、`BENCH_MS`（默认 12000）、`BENCH_GPU=1`、`BENCH_QUALITY`、`BENCH_ANGLE`、`BENCH_VIEWPORT`（默认 `1440x900`）、`BENCH_DPR`（默认 `1`）。
- 脚本会自动在 URL 加 `autoQuality=0`，避免测量期间因瞬时低帧率触发自动降档；输出包含实际 WebGL 渲染器字符串、请求/实际画质、平均帧率、帧耗时、模拟速度、像素比/画布尺寸、内存与整帧 draw calls/三角量。
- `renderer.info` 在关闭 `autoReset` 后按呈现帧数取平均；high/medium 含阴影、Bloom 与后处理多 pass，因此统计高于单 pass 几何量，不能直接与场景静态模型清单比较。
- `--gpu` 若最终仍是 SwiftShader/llvmpipe，脚本会以非零退出码失败，避免把软件回退当成 GPU 结果。
- **采样需在空闲环境进行**：同机其它 GPU/CPU 任务（无头浏览器渲染、编译、远程桌面）会让同一构建的帧率从约 59 fps 掉到 27 fps 甚至更低；如发现 `sampleSeconds` 明显大于 `BENCH_MS` 或模拟速度 <0.9，先排查后台负载再复测。
- 结果对照见 [README 性能节](../README.md#性能与兼容性) 与 [testing.md](../docs/design/testing.md) §6.2/§6.4（GPU E2E、原始数据、加载/首波优化、CI 分工）。

## GPU E2E

```bash
npm run test:e2e:gpu   # playwright.gpu.config.ts：ANGLE + 本机 GPU，同一套 3 条用例
```

- 用例内读取 `WEBGL_debug_renderer_info` 并断言不是 SwiftShader；RTX 3070 实测 3/3 通过（v1.3.1 本轮 25.2s + 32.3s + 13.3s = 70.8s），覆盖首次加载遮罩、休息室重开、暂停返回大厅与大厅再次开局（验证渲染器复用），断言导航/技能/装备/指南/设置图标 SVG 与 10 张头像加载，并包含 HUD 技能弧布局、泉水回血 `+N` 与暂停静音用例；冷编译/全图预热或并发负载下约 1–2 分钟。
- `PW_ANGLE` 可覆盖后端（Windows 默认 `d3d11`，macOS 默认 `metal`，其它默认 `gl`）。
- CI 的 GitHub 托管 runner 无 GPU，默认 `npx playwright test` 继续固定 SwiftShader，专门验证软件回退路径。

## 图标（fetch-game-icons.mjs）

```bash
node scripts/fetch-game-icons.mjs                   # 拉取 + 校验 + 生成模块/署名 + 审阅图
node scripts/fetch-game-icons.mjs --batch           # 只用 Iconify 批量端点（避免单图标限流）
node scripts/fetch-game-icons.mjs --no-sheets       # 只生成模块与 docs/icon-credits.md
node scripts/fetch-game-icons.mjs --refresh-authors # 从 GitHub 目录树重建 scripts/game-icons/authors.json
```

- **输入**：`scripts/game-icons/selection.json`（10 个映射组、115 个唯一图标）与 `scripts/game-icons/authors.json`（Game Icons 作者目录）。输出：`src/ui/gameIcons.generated.ts`、`docs/icon-credits.md`、`artifacts/icons-*.png`。
- **校验**：每个 SVG 必须是 512×512、单根、仅安全标签/属性，颜色只用 `currentColor`/`none`；`src/ui/gameIcons.ts` 的 10 个映射对象必须与选择清单逐项一致；审阅图会 DOM 检查图标数量、尺寸、无裁切/重叠。
- **网络**：Iconify 单图标端点会限流（HTTP 429），脚本自动回退到批量端点；需要网络时可加 `--batch`。**不要手改**生成的 TS 与署名文件；新增/更换图标请改选择清单与映射后重跑。
- **许可**：Game Icons（CC BY 3.0；Zeromancer 标注 CC0）；必须保留完整作者署名与 CC BY 3.0 链接。`artifacts/` 下的审阅图与旧产物不入库，正式署名在 `docs/icon-credits.md`。

## 英雄头像（render-hero-portraits.mjs）

```bash
node scripts/render-hero-portraits.mjs                 # 渲染全部 10 位 + 接触表（约 10 秒）
node scripts/render-hero-portraits.mjs --only=daji    # 只重拍一位，其余从磁盘读取后重建接触表
node scripts/render-hero-portraits.mjs --no-sheet     # 不重建接触表
```

- 通过 Vite 临时服务加载 `scripts/portraits.html/js`，以 `createHeroModel(heroId, 'blue')` 建立本项目 3D 模型，待机后按头/头饰取景，1024² WebGL 渲染 → 256×256 透明 WebP 输出到 `src/assets/heroes/<id>.webp`；同时保存 `artifacts/portrait-<id>.png` 调试图与 `artifacts/hero-portraits-contact.png` 接触表。
- 需要本机 Chrome + 可用硬件 GPU；脚本用 `--enable-gpu --ignore-gpu-blocklist --use-angle=d3d11`（Windows）并对 SwiftShader/软件回退直接失败。Vite 自动选择 ≥5190 的空闲端口。
- 头像属于项目原创美术（由自有 3D 模型渲染），不含官方立绘；E2E 会断言 10 张头像加载成功及 `data-portrait` 标记。重拍后请复核接触表并跑一次 `npx playwright test -c playwright.gpu.config.ts`。

## 环境变量

- `SMOKE_URL`：`smoke.mjs` 的目标地址（默认 `http://127.0.0.1:4173`）。
- `SHOT_URL`：`capture-screenshots.mjs` 的目标地址（默认 `http://127.0.0.1:4173/?quality=high&autoQuality=0`；截图固定高画质，不让自动降档介入）。
- `ONLINE_URL`：`verify-online.mjs` 的目标地址（默认 GitHub Pages 线上地址）。

无 GPU 的 headless 环境使用 SwiftShader 软件渲染；应用会自动回退到 `low` 画质，
但截图脚本通过 `?quality=high` 强制高画质，因此单帧渲染较慢，需要耐心等待。
正式的自动化门禁是 `npm run test` 与 `npx playwright test`；有 GPU 时用 `npm run test:e2e:gpu` 做硬件验收。
