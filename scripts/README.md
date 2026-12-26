# 辅助脚本 / Scripts

这些脚本用于交付前的浏览器级快速验证、截图与性能观测，不属于游戏运行时依赖。
先执行 `npm run build` 并启动 `npm run preview`（默认 http://127.0.0.1:4173）。

| 脚本 | 用途 | 示例 |
|---|---|---|
| `smoke.mjs` | 快速打开菜单 → 选人 → 开局，打印状态与截图到 `artifacts/` | `node scripts/smoke.mjs` |
| `capture-screenshots.mjs` | 以 1440×900、高画质拍摄交付截图到 `docs/screenshots/` | `node scripts/capture-screenshots.mjs` |
| `verify-online.mjs` | 验证 GitHub Pages 线上站点：菜单 → 选人 3D 预览 → 对局 → 胜利结算 | `node scripts/verify-online.mjs` |
| `benchmark.mjs` | 性能采样：默认 SwiftShader 低画质 A/B；`--gpu` 用 ANGLE 调用硬件 GPU（默认 high）并校验非软件渲染 | `node scripts/benchmark.mjs --gpu` |

## benchmark.mjs

```bash
node scripts/benchmark.mjs                 # 默认：SwiftShader、low、1440×900、12s
node scripts/benchmark.mjs --gpu           # 硬件 GPU（Windows 默认 ANGLE D3D11）、high、16s
node scripts/benchmark.mjs --gpu --quality=medium
BENCH_DPR=2 node scripts/benchmark.mjs --gpu   # 高 DPI；PowerShell：$env:BENCH_DPR='2'; ...
```

- 参数：`--gpu`、`--quality=low|medium|high`、`--angle=d3d11|gl|metal`。
- 环境变量：`BENCH_URL`（默认 `http://127.0.0.1:4173/`）、`BENCH_MS`（默认 12000）、`BENCH_GPU=1`、`BENCH_QUALITY`、`BENCH_ANGLE`、`BENCH_VIEWPORT`（默认 `1440x900`）、`BENCH_DPR`（默认 `1`）。
- 输出：实际 WebGL 渲染器字符串、平均帧率、帧耗时、模拟速度、像素比/画布尺寸、内存与整帧 draw calls/三角量。
- `renderer.info` 在关闭 `autoReset` 后按呈现帧数取平均；high/medium 含阴影、Bloom 与后处理多 pass，因此统计高于单 pass 几何量，不能直接与场景静态模型清单比较。
- `--gpu` 若最终仍是 SwiftShader/llvmpipe，脚本会以非零退出码失败，避免把软件回退当成 GPU 结果。
- 结果对照见 [README 性能节](../README.md#性能与兼容性) 与 [testing.md §6.2](../docs/design/testing.md)（GPU E2E、原始数据、CI 分工）。

## GPU E2E

```bash
npm run test:e2e:gpu   # playwright.gpu.config.ts：ANGLE + 本机 GPU，同一套 2 条用例
```

- 用例内读取 `WEBGL_debug_renderer_info` 并断言不是 SwiftShader；RTX 3070 实测 2/2 通过（25.1s + 11.0s）。
- `PW_ANGLE` 可覆盖后端（Windows 默认 `d3d11`，macOS 默认 `metal`，其它默认 `gl`）。
- CI 的 GitHub 托管 runner 无 GPU，默认 `npx playwright test` 继续固定 SwiftShader，专门验证软件回退路径。

## 环境变量

- `SMOKE_URL`：`smoke.mjs` 的目标地址（默认 `http://127.0.0.1:4173`）。
- `SHOT_URL`：`capture-screenshots.mjs` 的目标地址（默认 `http://127.0.0.1:4173/?quality=high`）。
- `ONLINE_URL`：`verify-online.mjs` 的目标地址（默认 GitHub Pages 线上地址）。

无 GPU 的 headless 环境使用 SwiftShader 软件渲染；应用会自动回退到 `low` 画质，
但截图脚本通过 `?quality=high` 强制高画质，因此单帧渲染较慢，需要耐心等待。
正式的自动化门禁是 `npm run test` 与 `npx playwright test`；有 GPU 时用 `npm run test:e2e:gpu` 做硬件验收。
