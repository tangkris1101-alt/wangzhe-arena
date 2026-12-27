# 参与贡献 / Contributing

感谢关注「王者峡谷 · 重燃」！这是一个以学习与研究为目的的非官方同人项目。

## 本地开发

```bash
npm ci
npm run dev        # http://127.0.0.1:5173
npm run test       # Vitest 单元测试
npm run build      # 类型检查 + 生产构建
npm run preview    # 预览 dist（http://127.0.0.1:4173）
npx playwright test  # 先 build，再跑浏览器端到端测试
npm run check      # lint + typecheck + unit + build
npm run test:e2e:gpu  # 可选（需本机 GPU）：ANGLE 硬件渲染跑同一套 E2E
npm run bench:gpu     # 可选（需本机 GPU）：高画质帧率/模拟速度基准
```

环境要求：Node.js ≥ 22.12（推荐 24 LTS）、支持 WebGL 2 的现代桌面浏览器。
默认 E2E 固定 SwiftShader（与 CI 一致）；GPU 模式会断言 WebGL 渲染器不是软件回退，详见 [scripts/README.md](./scripts/README.md)。

## 目录约定

| 目录 | 职责 |
|---|---|
| `src/game/sim/` | 确定性 5v5 模拟层（无 DOM/Three 依赖） |
| `src/game/data/` | 英雄、装备、铭文、地图与数值基线（单一事实来源） |
| `src/game/render/` | Three.js 场景、模型、VFX、相机与主渲染器 |
| `src/game/audio.ts` | 程序化 Web Audio 音效与音乐 |
| `src/ui/` | 纯 DOM/CSS 界面（菜单、选人、HUD、商店、结算） |
| `tests/unit/` | Vitest 单元测试（模拟、AI、数据、地图、阵容） |
| `tests/e2e/` | Playwright 浏览器端到端测试 |
| `docs/research/` | 王者荣耀玩法、地图、英雄与参考链接研究 |
| `docs/design/` | 架构、玩法、美术、平衡、测试与部署设计 |

## 提交前检查

1. `npm run lint`
2. `npm run typecheck`
3. `npm run test`
4. `npm run build`
5. `npx playwright test`
6. （有独立显卡时可选）`npm run test:e2e:gpu` 与 `npm run bench:gpu`；改动渲染/画质路径时请记录前后数据。

性能采样请在空闲机器上进行（关闭其它无头浏览器/渲染/编译任务与远程桌面串流）；`scripts/benchmark.mjs` 会固定 `?autoQuality=0`。若改动画面/加载流程，请同时验证首次加载遮罩、重开（约 2 秒）、0:10 首波与**首次走到河道/红方基地/野区**无长卡顿（全图实体预热）。

保持模拟层与渲染层解耦：玩法规则写入 `sim/`，表现层只读取状态与消费 `SimEvent`。
新增英雄时，请同时更新 `data/heroes.ts`、`sim/skills.ts`（若技能有特殊机制）、
`render/models/heroes*`、测试与文档。

## 内容与版权

- 请勿提交来自《王者荣耀》客户端或其他商业游戏的提取素材（模型、贴图、音频、字体）。
- 新增素材必须为原创、程序化生成或具有明确可再分发许可（MIT / CC0 / CC-BY 等），
  并在 `THIRD_PARTY_NOTICES.md` 中登记。
- 本项目仅用于学习交流，避免商业发行。

## 提交信息

推荐使用 Conventional Commits：`feat:`、`fix:`、`docs:`、`test:`、`ci:`、`chore:`。
