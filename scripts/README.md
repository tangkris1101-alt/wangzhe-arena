# 辅助脚本 / Scripts

这些脚本用于交付前的浏览器级快速验证与截图，不属于游戏运行时依赖。
先执行 `npm run build` 并启动 `npm run preview`（默认 http://127.0.0.1:4173）。

| 脚本 | 用途 | 示例 |
|---|---|---|
| `smoke.mjs` | 快速打开菜单 → 选人 → 开局，打印状态与截图到 `artifacts/` | `node scripts/smoke.mjs` |
| `capture-screenshots.mjs` | 以 1440×900、高画质拍摄交付截图到 `docs/screenshots/` | `node scripts/capture-screenshots.mjs` |
| `verify-online.mjs` | 验证 GitHub Pages 线上站点：菜单 → 选人 3D 预览 → 对局 → 胜利结算 | `node scripts/verify-online.mjs` |
| `benchmark.mjs` | 在 SwiftShader 下采样 12s 帧率、帧耗时、模拟追帧速度与 draw call/三角量，用于低画质 A/B | `node scripts/benchmark.mjs` |

环境变量：

- `SMOKE_URL`：`smoke.mjs` 的目标地址（默认 `http://127.0.0.1:4173`）。
- `SHOT_URL`：`capture-screenshots.mjs` 的目标地址（默认 `http://127.0.0.1:4173/?quality=high`）。
- `ONLINE_URL`：`verify-online.mjs` 的目标地址（默认 GitHub Pages 线上地址）。
- `BENCH_URL` / `BENCH_MS`：`benchmark.mjs` 的目标地址与采样毫秒数（默认 `http://127.0.0.1:4173/?quality=low` / 12000）。

无 GPU 的 headless 环境使用 SwiftShader 软件渲染；应用会自动回退到 `low` 画质，
但截图脚本通过 `?quality=high` 强制高画质，因此单帧渲染较慢，需要耐心等待。
正式的自动化门禁是 `npm run test` 与 `npx playwright test`。
