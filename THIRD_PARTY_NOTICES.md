# 第三方组件与许可声明 / Third-Party Notices

本项目（王者峡谷·重燃 / Honor Arena: Reforged）是一个非官方同人学习项目。
代码以 MIT License 发布；下列第三方依赖保留其各自许可。

## 运行时依赖

| 组件 | 版本 | 许可 | 用途 | 链接 |
|---|---|---|---|---|
| three.js | 0.188.0 | MIT | WebGL 3D 渲染、后处理、动画基础 | https://github.com/mrdoob/three.js |

除下文列明的 **UI 图标（Game Icons，CC BY 3.0）** 外，项目运行时**不包含**任何第三方
美术模型、贴图、音频或视频素材：英雄、野怪、防御塔、小兵、水晶、峡谷场景、特效、
音效与音乐均由本仓库代码以程序化方式生成（Three.js 几何/材质、Canvas 纹理、Web Audio 合成）。
界面中的 10 张英雄头像（`src/assets/heroes/*.webp`）同样由本仓库的 3D 模型实时渲染后导出，
不含任何官方立绘或第三方人物素材。

## UI 图标：Game Icons（CC BY 3.0）

| 项目 | 说明 |
|---|---|
| 来源 | [Game Icons](https://game-icons.net) · [game-icons/icons](https://github.com/game-icons/icons) |
| 获取方式 | 通过 [Iconify `game-icons` 图标集](https://iconify.design/icon-sets/game-icons/) API 获取原始 SVG |
| 许可 | [Creative Commons Attribution 3.0（CC BY 3.0）](https://creativecommons.org/licenses/by/3.0/)；Zeromancer 的 `heart-plus` 在 Game Icons `license.txt` 中标注为 CC0（本项目仍署名） |
| 数量 | 115 个图标，用于英雄徽章、50 个技能/被动、24 件装备、铭文、分路、增益、商店页签、玩法指南、设置分区与 HUD 胶囊 |
| 作者 | Lorc（69）、Delapouite（34）、Skoll（4）、Carl Olsen（2）、Sbed（2）、Willdabeast（2）、Zeromancer（1）、Caro Asercion（1） |
| 改动 | 仅去除外层 `<svg>`、内联嵌入并按界面主题使用 `currentColor` 重新着色/缩放；未修改图形路径 |
| 完整署名 | [docs/icon-credits.md](./docs/icon-credits.md)（逐图标作者、来源页与许可说明） |

> **Attribution:** Icons made by Lorc, Delapouite, Skoll, Carl Olsen, Sbed, Willdabeast,
> Zeromancer, and Caro Asercion. Available on [https://game-icons.net](https://game-icons.net).
> 游戏内「设置 → 素材与致谢」也显示作者与许可信息。

图标选择清单与作者目录：[scripts/game-icons/selection.json](./scripts/game-icons/selection.json)、
[scripts/game-icons/authors.json](./scripts/game-icons/authors.json)；重新生成命令：`node scripts/fetch-game-icons.mjs`。

## 开发与测试依赖（不随游戏运行时打包）

| 组件 | 许可 | 用途 |
|---|---|---|
| Vite | MIT | 开发服务器与生产构建 |
| TypeScript | Apache-2.0 | 类型检查与编译 |
| Vitest | MIT | 单元测试 |
| Playwright (`@playwright/test`) | Apache-2.0 | 浏览器端到端测试 |
| ESLint、`@eslint/js`、`typescript-eslint`、`globals` | MIT | 代码规范检查 |
| `@types/three`、`@types/node` | MIT | 类型声明 |

开发依赖的完整清单与精确版本见 `package-lock.json`。

## 非官方声明与商标

- 本项目与腾讯公司、天美工作室群及《王者荣耀》官方**没有任何关联**，也未获得其授权或认可。
- “王者荣耀”“王者峡谷”及部分英雄名称、技能名称、地图与玩法概念源自《王者荣耀》；
  其知识产权归原权利人所有。本项目仅用于学习、研究与交流，不用于商业发行。
- 本项目所有代码、3D 模型、贴图、特效、音效与音乐均为原创或程序化生成，UI 图标为
  上述 CC BY 3.0 的 Game Icons，英雄头像由本项目 3D 模型渲染；未复制、提取或再分发
  《王者荣耀》客户端的任何美术、音频或数据资源。
- 如权利人认为本项目名称或引用方式不妥，请联系仓库维护者，我们会及时调整或下架。

## 参考资料

玩法、地图与英雄原型研究见 [docs/research/](docs/research/)，其中列出的外部链接
仅作为研究参考，其内容与许可归各自权利人所有。
