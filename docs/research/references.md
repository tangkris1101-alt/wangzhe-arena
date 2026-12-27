# 参考资料与链接清单

> **项目**：王者峡谷 · 重燃（Honor Arena: Reforged）  
> **文档版本**：v1.0（2026-12-26）  
> **用途**：为 `gameplay.md`、`map.md`、`heroes.md`、`open-source.md` 提供可追溯的来源索引。  
> **原则**：只做链接与摘要，不复制受版权保护的大段文本，不下载官方图片/视频/音频进仓库。外部链接内容以原站为准；链接可能随官方改版失效。

---

## 0. 核验说明

### 0.1 核验方式

| 标记 | 含义 |
|---|---|
| `web_fetch 200` | 本次检索中通过 `web_fetch` 实际抓取，HTTP 200（官方页为 GBK 编码，正文可能乱码；以检索摘要与页面结构为准） |
| `web_search 命中` | 通过 `web_search` 检索到该 URL 与摘要，未逐页抓取正文 |
| `GitHub API 200` | 通过 `api.github.com` 读取仓库元数据（含 license 字段） |
| `需注意` | 可能需要登录、地区限制、反爬、或内容随版本变化 |

- 检索日期：**2026-12-26**（Asia/Shanghai）。
- 官方英雄页/公告页为 GBK 编码，直接抓取可能出现乱码；本文引用其 URL 与检索摘要，不复制大段原文。
- 社区攻略（9game、17173、NGA、Bilibili 等）的发布时间与版本见链接；其出装/铭文/数值仅作原型参考，**本项目数值以 `src/game/data/**` 为准**。
- 开源项目许可以仓库 `LICENSE` 与 GitHub API 的 `license` 字段为准；素材许可以各站点许可页为准。详见 [open-source.md](./open-source.md)。

### 0.2 来源分级

| 级别 | 本清单中的类别 | 用途 |
|---|---|---|
| **官方资料** | `pvp.qq.com` 官网、英雄页、装备页、召唤师技能页、版本公告、官方微信 | 机制/原型的第一优先来源 |
| **社区资料** | 百度百科、萌娘百科、Fandom、NGA、17173、9game、小米游戏中心、7723、Bilibili | 补充细节、版本差异、实战理解 |
| **开源/素材** | GitHub/Gitee 仓库、Kenney、Poly Haven、ambientCG、OpenGameArt、Freesound、Quaternius、Google Fonts | 技术选型、参考实现、素材许可 |
| **本项目** | `src/game/data/**`、`docs/research/**` | 本项目数值与规则的权威来源 |

---

## 1. 官方资料（站点 / 系统 / 公告）

| # | 类型 | 名称 | URL | 内容/用途 | 核验 |
|---:|---|---|---|---|---|
| O1 | 官网 | 王者荣耀官网 | https://pvp.qq.com/ | 官方入口；英雄/装备/召唤师技能/攻略站导航 | `web_search 命中` |
| O2 | 官网 | 英雄资料列表 | https://pvp.qq.com/web201605/herolist.shtml | 英雄职业、技能、铭文/出装建议；10 位原型英雄入口 | `web_fetch 200` |
| O3 | 官网 | 装备列表 | https://pvp.qq.com/web201605/item.shtml | 官方装备分类（攻击/法术/防御/移动/打野/游走） | `web_fetch 200` |
| O4 | 官网 | 召唤师技能 | https://pvp.qq.com/web201605/summoner.shtml | 官方召唤师技能列表（惩击/终结/狂暴/疾跑/治疗术/干扰/晕眩/净化/弱化/闪现/传送/雾行千山等） | `web_fetch 200` |
| O5 | 官网 | 攻略站 | https://pvp.qq.com/raiders/ | 官方攻略/视频/栏目 | `web_fetch 200` |
| O6 | 官方文章 | 英雄分类介绍（2015） | https://pvp.qq.com/webplat/info/news_version3/15592/15748/15749/15753/m12014/201510/392319.shtml | 坦克/战士/刺客/法师/射手/辅助六类职业定义 | `web_search 命中` |
| O7 | 官方公告 | 峡谷新地图（2017） | https://pvp.qq.com/coming/m/system/wtc-map.html | 蓝红方高地、野区、主宰/暴君、红蓝 Buff 的美术与设定 | `web_search 命中` |
| O8 | 官方文章 | 防御塔隐藏机制完全解析（2021） | https://pvp.qq.com/web201706/newsdetail.shtml?tid=527410 | 塔攻击/无兵线减伤/连续命中/水晶攻击等机制 | `web_search 命中` |
| O9 | 官方公告 | 1 月 14 日正式服版本更新（原初进化） | https://pvp.qq.com/web201706/newsdetail.shtml?tid=498320 | 主宰/暴君原初进化、2 分钟/10 分钟节点、风暴龙王 | `web_search 命中` |
| O10 | 官方公告 | 6 月 26 日抢先服 S40 赛季更新 | https://pvp.qq.com/web201706/newsdetail.shtml?tid=778265 | 分路匹配、装备调整、分路段位等 | `web_search 命中` |
| O11 | 官方公告 | 铭文系统优化 | https://pvp.qq.com/coming/v2/system/1119mingwen.shtml | 铭文等级/属性/碎片/一键复制 | `web_search 命中` |
| O12 | 官方指引 | 征召模式指引（2016） | https://pvp.qq.com/webplat/info/news_version3/15592/18024/18025/18029/m12981/201603/444466.shtml | Ban/Pick 流程（早期版本） | `web_search 命中` |
| O13 | 官方微信 | 破晓版本预告②：峡谷新生 | https://mp.weixin.qq.com/s/I_xcm47500O-qctFqKrcGQ | 新峡谷美术、原初法阵、对抗路传送机制 | `web_search 命中` |
| O14 | 官方世界观 | 王者荣耀世界 | https://world.honorofkings.com/ | 英雄/地区背景（可选） | `web_search 命中` |

> 说明：O7/O13 为较早版本的地图介绍，用于理解官方地图结构与美术设定；当前版本地图/机制可能已调整。O8/O9/O10 为官方公告，数值随版本变化。

---

## 2. 官方英雄资料页（10 位原型英雄）

| # | 英雄 | 官方 URL | 页面内容（检索摘要） | 核验 |
|---:|---|---|---|---|
| H1 | 亚瑟 | https://pvp.qq.com/web201605/herodetail/yase.shtml | 圣光守护/誓约之盾/回旋打击/圣剑裁决；铭文/出装建议 | `web_fetch 200` |
| H2 | 后羿 | https://pvp.qq.com/web201605/herodetail/169.shtml | 惩戒射击/多重箭矢/落日余晖/灼日之矢；铭文/出装建议 | `web_fetch 200` |
| H3 | 妲己 | https://pvp.qq.com/web201605/herodetail/109.shtml | 失心/灵魂冲击/偶像魅力/女王崇拜；铭文/出装建议 | `web_fetch 200` |
| H4 | 韩信 | https://pvp.qq.com/web201605/herodetail/hanxin.shtml | 杀意之枪/无情冲锋/背水一战/国士无双；铭文/出装建议 | `web_fetch 200` |
| H5 | 蔡文姬 | https://pvp.qq.com/web201605/herodetail/184.shtml | 长歌行/思无邪/胡笳乐/忘忧曲；铭文/出装建议 | `web_fetch 200` |
| H6 | 廉颇 | https://pvp.qq.com/web201605/herodetail/lianpo.shtml | 勇士之魂/爆裂冲撞/熔岩重击/天崩地裂；铭文/出装建议 | `web_fetch 200` |
| H7 | 李白 | https://pvp.qq.com/web201605/herodetail/libai.shtml | 侠客行/将进酒/神来之笔/青莲剑歌；铭文/出装建议 | `web_fetch 200` |
| H8 | 貂蝉 | https://pvp.qq.com/web201605/herodetail/diaochan.shtml | 语·花印/落·红雨/缘·心结/绽·风华；铭文/出装建议 | `web_fetch 200` |
| H9 | 孙悟空 | https://pvp.qq.com/web201605/herodetail/167.shtml | 大圣神威/护身咒法/斗战冲锋/如意金箍；铭文/出装建议 | `web_fetch 200` |
| H10 | 鲁班七号 | https://pvp.qq.com/web201605/herodetail/112.shtml | 火力压制/河豚手雷/无敌鲨嘴炮/空中支援；铭文/出装建议 | `web_fetch 200` |

> 备注：后羿另有 `houyi.shtml`、廉颇/李白有移动端 `m/lianpo.html`、`m/libai.html` 等入口；上表为本次实际抓取成功的桌面端 URL。官方英雄页可能随版本改版，若链接失效可从 O2 英雄列表进入。

---

## 3. 社区百科与 Wiki

| # | 类型 | 名称 | URL | 内容/用途 | 核验 |
|---:|---|---|---|---|---|
| C1 | 百科 | 百度百科·王者峡谷 | https://baike.baidu.com/item/%E7%8E%8B%E8%80%85%E5%B3%A1%E8%B0%B7/22365564 | 地图结构、三路、野区、河道、暴君/主宰、兵线/防御塔概述 | `web_search 命中` |
| C2 | 百科 | 百度百科·防御塔机制 | https://baike.baidu.com/item/%E9%98%B2%E5%BE%A1%E5%A1%94%E6%9C%BA%E5%88%B6/69304660 | 塔层级、保护、仇恨、无兵线减伤、S26 调整 | `web_search 命中` |
| C3 | 百科 | 百度百科·召唤师技能 | https://baike.baidu.com/item/%E5%8F%AC%E5%94%A4%E5%B8%88%E6%8A%80%E8%83%BD/22254547 | 召唤师技能效果/冷却/解锁等级 | `web_search 命中` |
| C4 | 百科 | 百度百科·王者荣耀 | https://baike.baidu.com/item/%E7%8E%8B%E8%80%85%E8%8D%A3%E8%80%80/18752941 | 游戏基础信息、职业分类、装备分类 | `web_search 命中` |
| C5 | 百科 | 百度百科·暴君Buff | https://baike.baidu.com/item/%E6%9A%B4%E5%90%9BBuff/67860599 | 暴君 Buff 数值、黑暗暴君、进化方向 | `web_search 命中` |
| C6 | 百科 | 百度百科·征召模式 | https://baike.baidu.com/item/%E5%BE%81%E5%8F%AC%E6%A8%A1%E5%BC%8F/69011503 | 征召模式 Ban/Pick 规则与流程 | `web_search 命中` |
| C7 | 百科 | 百度百科·亚瑟 | https://baike.baidu.com/item/%E4%BA%9A%E7%91%9F/19543596 | 亚瑟技能/定位/背景 | `web_search 命中` |
| C8 | Wiki | 萌娘百科·王者荣耀 | https://zh.moegirl.org.cn/%E7%8E%8B%E8%80%85%E8%8D%A3%E8%80%80 | 游戏模式、地图、基础信息 | `web_search 命中` |
| C9 | Wiki | 萌娘百科·装备 | https://mobile.moegirl.org.cn/%E7%8E%8B%E8%80%85%E8%8D%A3%E8%80%80/%E8%A3%85%E5%A4%87 | 装备图鉴/价格/合成/效果 | `web_search 命中` |
| C10 | Wiki | Honor of Kings Wiki（Fandom） | https://honor-of-kings.fandom.com/wiki/Map | 英文社区地图/机制/英雄资料 | `web_search 命中` |
| C11 | 论坛 | NGA·机关：防御塔/水晶/泉水塔 | https://ngabbs.com/read.php?tid=22916216 | 塔/水晶/泉水规则、攻击顺序、属性 | `web_search 命中` |
| C12 | 论坛 | NGA·二塔未掉水晶能否攻击 | https://ngabbs.com/read.php?tid=38821236 | 高地塔与水晶体保护讨论 | `web_search 命中` |

> 注意：百度百科、萌娘百科、Fandom 的内容由社区维护，可能存在版本滞后或错误；NGA 帖子为玩家讨论，需交叉验证。官方机制以 O 系列为准。

---

## 4. 地图与机制专题

| # | 类型 | 名称 | URL | 内容/用途 | 核验 |
|---:|---|---|---|---|---|
| M1 | 官方 | 峡谷新地图 | https://pvp.qq.com/coming/m/system/wtc-map.html | 蓝红方高地/野区/主宰/暴君/红蓝 Buff 设定 | `web_search 命中` |
| M2 | 官方 | 防御塔隐藏机制 | https://pvp.qq.com/web201706/newsdetail.shtml?tid=527410 | 塔攻击/减伤/连击/水晶攻击 | `web_search 命中` |
| M3 | 官方 | 原初进化公告 | https://pvp.qq.com/web201706/newsdetail.shtml?tid=498320 | 主宰/暴君进化、2/10 分钟节点、风暴龙王 | `web_search 命中` |
| M4 | 官方 | 破晓版本介绍 | https://mp.weixin.qq.com/s/I_xcm47500O-qctFqKrcGQ | 新峡谷美术、原初法阵 | `web_search 命中` |
| M5 | 社区 | 9game·兵线出生 | https://www.9game.cn/wzry/9760483.html | 首波 10 秒、兵种构成、炮车/超级兵/主宰先锋 | `web_search 命中` |
| M6 | 社区 | 9game·野区刷新 | https://www.9game.cn/wzry/10596363.html | 红/蓝 Buff、暴君、主宰刷新时间 | `web_search 命中` |
| M7 | 社区 | 9game·暴君主宰调整 | https://www.9game.cn/wzry/10082975.html | 原初进化/风暴龙王/刷新时间调整 | `web_search 命中` |
| M8 | 社区 | 9game·分路说明 | https://a.9game.cn/wzry/11643178.html | 五个分路职责 | `web_search 命中` |
| M9 | 社区 | 9game·投降说明 | https://www.9game.cn/wzry/11618209.html | 6 分钟投降、4/5 同意 | `web_search 命中` |
| M10 | 社区 | 9game·龙 buff 详解 | https://a.9game.cn/wzry/11552348.html | 暴君/主宰 Buff 区别、进化方向 | `web_search 命中` |
| M11 | 社区 | 小米游戏中心·兵种成长 | https://game.xiaomi.com/viewpoint/1401739964_1661484284303_100 | 六类兵种、刷新时间、兵线构成 | `web_search 命中` |
| M12 | 社区 | 7723·经济与节奏 | https://www.7723.cn/hk/strategy/357393.html | 兵线经济、补刀、节奏 | `web_search 命中` |
| M13 | 社区 | 17173·水晶护盾机制 | https://news.17173.com/z/pvp/content/04202017/170517669_all.shtml | 2017 水晶护盾（2250 护盾/15 秒） | `web_search 命中` |
| M14 | 社区 | 百度百科·防御塔机制 | https://baike.baidu.com/item/%E9%98%B2%E5%BE%A1%E5%A1%94%E6%9C%BA%E5%88%B6/69304660 | 塔保护/仇恨/减伤 | `web_search 命中` |
| M15 | 社区 | 百度百科·王者峡谷 | https://baike.baidu.com/item/%E7%8E%8B%E8%80%85%E5%B3%A1%E8%B0%B7/22365564 | 地图结构/野区/河道/Boss | `web_search 命中` |

> 地图机制随赛季变化较大；M1/M2/M3 为官方较早公告，M5–M13 为社区口径。本项目采用自定基线，详见 [map.md](./map.md) 与 [gameplay.md](./gameplay.md)。

---

## 5. 英雄攻略（社区）

| # | 英雄 | 资料 | URL | 内容/用途 | 核验 |
|---:|---|---|---|---|---|
| G1 | 亚瑟 | 9game·亚瑟最强出装 | https://www.9game.cn/wzry/11701483.html | 半肉出装、铭文、对线思路 | `web_search 命中` |
| G2 | 后羿 | 9game·后羿怎么玩 | https://www.9game.cn/wzry/11618825.html | 出装/铭文/召唤师技能/对局思路 | `web_search 命中` |
| G3 | 妲己 | 9game·妲己上分攻略 | https://a.9game.cn/wzry/11455159.html | 技能机制、出装/铭文、实战节奏 | `web_search 命中` |
| G4 | 韩信 | 17173·韩信双打法 | https://news.17173.com/content/03102026/000403409.shtml | 半肉/纯输出出装、铭文、运营 | `web_search 命中` |
| G5 | 蔡文姬 | 17173·蔡文姬保姆级教学 | https://news.17173.com/content/02032026/163905258.shtml | 技能、出装小件顺序、奶量 | `web_search 命中` |
| G6 | 廉颇 | 9game·廉颇打野出装 | https://9game.cn/wzry/11675102.html | 半肉出装、百穿铭文、开团 | `web_search 命中` |
| G7 | 李白 | 9game·李白通用铭文出装 | https://9game.cn/news/12241399.html | 百穿/狩猎/夺萃、出装顺序、节奏 | `web_search 命中` |
| G8 | 貂蝉 | NGA·多方位解析貂蝉 | https://ngabbs.com/read.php?tid=45204269 | 出装逻辑、圣杯/日暮/防装 | `web_search 命中` |
| G9 | 孙悟空 | 9game·孙悟空打野出装 | https://www.9game.cn/wzry/11619316.html | 无双/鹰眼/兽痕、出装、连招 | `web_search 命中` |
| G10 | 鲁班七号 | 9game·鲁班最强出装 | https://a.9game.cn/wzry/11614528.html | 扫射机制、出装/铭文、对线 | `web_search 命中` |

> 以上攻略的版本/日期见链接；出装与铭文仅作原型参考，**本项目推荐出装/铭文以 `heroes.ts` 为准**。部分攻略可能包含“觉醒/娱乐模式”内容，阅读时注意区分。

---

## 6. 视频与图片资料

### 6.1 视频资料（Bilibili）

| # | 类型 | 名称 | URL | 内容/用途 | 核验 |
|---:|---|---|---|---|---|
| V1 | 教学 | 【月爱出品】王者荣耀三分钟教学-第一期 | https://www.bilibili.com/video/BV1Qs411e7ud/ | 地图机制、经济体系入门（2017） | `web_search 命中` |
| V2 | 教学 | 新手英雄技能/定位讲解合集 | https://www.bilibili.com/video/BV19M4y1M7QW/ | 亚瑟、妲己、后羿等基础技能/定位 | `web_search 命中` |
| V3 | 英雄 | 【英雄周报】貂蝉教学视频 | https://www.bilibili.com/video/BV12J411j7xp/ | 貂蝉技能、出装/铭文、克制关系 | `web_search 命中` |
| V4 | 英雄 | 巅峰 2100 全局打野思路（李白） | https://www.bilibili.com/video/BV1CnkyzRES3/ | 李白打野运营/操作细节 | `web_search 命中` |
| V5 | 英雄 | 亚瑟王·最普通的英雄最极限的操作 | https://www.bilibili.com/video/BV18AQ3BrE4C/ | 亚瑟操作/对线集锦 | `web_search 命中` |
| V6 | 英雄 | 乌龟流·后羿 | https://www.bilibili.com/video/BV1apKNzeEMA/ | 后羿半肉/减速流玩法 | `web_search 命中` |
| V7 | 英雄 | 巅峰赛妲己 18-0 全局思路 | https://www.bilibili.com/video/BV1BgYKz1Esk/ | 妲己全局思路/出装 | `web_search 命中` |
| V8 | 英雄 | 蔡文姬进阶版教学 | https://www.bilibili.com/video/BV1U7421d7P3/ | 蔡文姬出装/玩法 | `web_search 命中` |
| V9 | 英雄 | 廉颇对线李信全局教学 | https://www.bilibili.com/video/BV1qZKN68Enf/ | 廉颇对线/出装 | `web_search 命中` |
| V10 | 英雄 | 王者 60 星游走辅助教学（廉颇） | https://www.bilibili.com/video/BV1jR1CBeE8S/ | 廉颇游走辅助 | `web_search 命中` |
| V11 | 英雄 | 蔡文姬保姆级攻略教学 | https://www.bilibili.com/video/BV1bn1NBVEU6/ | 蔡文姬零基础教学 | `web_search 命中` |
| V12 | 英雄 | 巅峰赛孙悟空对位诸葛亮 | https://www.bilibili.com/video/BV1m89mB1Eas/ | 孙悟空打野全局思路/铭文出装 | `web_search 命中` |
| V13 | 英雄 | 鲁班七号低端局正确玩法 | https://www.bilibili.com/video/BV1r3Ny63E2A/ | 鲁班对线/团战 | `web_search 命中` |
| V14 | 英雄 | 后羿：怜悯培养出了一位神 | https://www.bilibili.com/video/BV1caySz6ERk/ | 后羿玩法/出装思路 | `web_search 命中` |
| V15 | 娱乐 | 觉醒鲁班·扫射流全局整活 | https://www.bilibili.com/video/BV1qftRzzEds/ | 觉醒模式变体（非标准 5v5，仅作趣味参考） | `web_search 命中` |

> 视频内容由 UP 主创作，观点与版本相关；Bilibili 可能需要登录/地区可用。本文只做链接索引，不下载视频。V15 为“觉醒”变体模式，不代表标准 5v5 数值。

### 6.2 图片/视觉参考（仅链接页面，不下载图片）

| # | 类型 | 名称 | URL | 内容/用途 | 版权/使用注意 | 核验 |
|---:|---|---|---|---|---|---|
| P1 | 官方地图页 | 峡谷新地图 | https://pvp.qq.com/coming/m/system/wtc-map.html | 蓝红方高地、野区、主宰/暴君、红蓝 Buff 的场景图与设定 | 官方版权；仅链接，不下载/不内嵌 | `web_search 命中` |
| P2 | 官方微信文章 | 破晓版本预告②：峡谷新生 | https://mp.weixin.qq.com/s/I_xcm47500O-qctFqKrcGQ | 新峡谷截图、美术/光影参考 | 官方版权；仅链接 | `web_search 命中` |
| P3 | 百科 | 百度百科·王者峡谷 | https://baike.baidu.com/item/%E7%8E%8B%E8%80%85%E5%B3%A1%E8%B0%B7/22365564 | 地图/场景图、区域说明 | 图片版权归原作者/官方；仅链接 | `web_search 命中` |
| P4 | Wiki | Fandom·Map | https://honor-of-kings.fandom.com/wiki/Map | 英文社区地图/机制图 | 社区版权；仅链接 | `web_search 命中` |
| P5 | 官方英雄页 | 10 位英雄资料页 | 见第 2 节 H1–H10 | 英雄立绘、技能图标、皮肤图 | 官方版权；仅链接 | `web_fetch 200` |
| P6 | 官方攻略站 | 王者荣耀攻略站 | https://pvp.qq.com/raiders/ | 官方图文/视频封面 | 官方版权；仅链接 | `web_fetch 200` |
| P7 | 视频 | Bilibili V1–V15 | 见 6.1 节 | 视频画面/封面参考 | UP 主版权；仅链接 | `web_search 命中` |
| P8 | 官网 | 王者荣耀官网 | https://pvp.qq.com/ | 首页视觉/活动图 | 官方版权；仅链接 | `web_search 命中` |

> **使用原则**：本项目 3D 美术为原创/程序化生成（[terrain.ts](../../src/game/render/models/terrain.ts)、[audio.ts](../../src/game/audio.ts) 等），**不复制、不下载、不内嵌**上述图片/视频；如需参考构图、配色或氛围，仅做人工观察，不描图、不截取素材进仓库。官方英雄立绘/皮肤图/技能图标均不进入本项目。v1.1.0 的 UI 图标来自开放图标库 [Game Icons](https://game-icons.net)（CC BY 3.0，逐项署名见 [icon-credits.md](../icon-credits.md)），英雄头像由本项目 3D 模型渲染，与上述官方图片无关。

---

## 7. 开源项目与工具

### 7.1 本项目实际使用的依赖

| # | 项目 | URL | 许可 | 用途 | 核验 |
|---:|---|---|---|---|---|
| S1 | Three.js | https://github.com/mrdoob/three.js | MIT | 3D 渲染引擎（`three`） | `GitHub API 200` |
| S2 | Vite | https://github.com/vitejs/vite | MIT | 开发服务器/构建（`vite`） | `GitHub API 200` |
| S3 | Vitest | https://github.com/vitest-dev/vitest | MIT | 单元测试（`vitest`） | `GitHub API 200` |
| S4 | Playwright | https://github.com/microsoft/playwright | Apache-2.0 | E2E 测试（`@playwright/test`） | `GitHub API 200` |
| S5 | TypeScript | https://github.com/microsoft/TypeScript | Apache-2.0 | 类型系统/编译（`typescript`） | `GitHub API 200` |
| S6 | ESLint | https://github.com/eslint/eslint | MIT | 代码检查（`eslint`） | `GitHub API 200` |
| S7 | typescript-eslint | https://github.com/typescript-eslint/typescript-eslint | MIT | TS ESLint 规则 | `GitHub API 200` |
| S8 | @types/three | https://www.npmjs.com/package/@types/three | MIT（DefinitelyTyped） | Three.js 类型 | 以 npm 包为准 |
| S9 | @types/node | https://www.npmjs.com/package/@types/node | MIT（DefinitelyTyped） | Node 类型 | 以 npm 包为准 |
| S10 | globals | https://www.npmjs.com/package/globals | MIT | ESLint 全局变量 | 以 npm 包为准 |
| S11 | @eslint/js | https://www.npmjs.com/package/@eslint/js | MIT | ESLint 官方配置 | 以 npm 包为准 |

> 版本以 [package.json](../../package.json) 与 `package-lock.json` 为准；许可以各仓库 `LICENSE` 为准。本项目 `package.json` 声明 MIT，但仓库根目录暂未见 `LICENSE` 文件（截至 2026-12-26），建议补充。

### 7.2 可参考的 MOBA/游戏开源项目

| # | 项目 | 技术栈 | 许可 | 可参考点 | 复用建议 | 核验 |
|---:|---|---|---|---|---|---|
| R1 | Claude of Legends | TypeScript + Three.js | MIT | 确定性 5v5 模拟、权威服务器、可训练 bot、三路/野区/装备 | 可学习架构与模拟设计；注意美术/模型另见 CREDITS | `GitHub API 200` |
| R2 | Voidfall | JavaScript + Three.js + Vite | MIT | 浏览器 3D 5v5 MOBA、三路、野区、Boss、装备、召唤师技能 | 可参考 Three.js 场景/系统拆分 | `GitHub API 200` |
| R3 | NexusEngine | Unity + C# | MIT | MOBA/ARPG 基础引擎、ScriptableObject、技能/物品 | 可参考数据驱动设计 | `GitHub API 200` |
| R4 | NKGMobaBasedOnET | Unity + C# + ET | MIT（代码） | 技能系统、行为树、联机/回滚 | 代码 MIT；文档注明部分插件仅供学习，需逐项核对 | `web_search 命中` |
| R5 | 3DMoba游戏（Gitee） | Three.js | Apache-2.0 | 单文件 3D MOBA 原型、程序化模型、5v5/AI | 可参考程序化美术与轻量架构 | `web_fetch 200` |
| R6 | MFTR | Rust + Godot | AGPL-3.0 | 自托管 5v5、技能射击、服务端权威 | **AGPL 传染性**；仅参考，不复制代码 | `GitHub API 200` |
| R7 | LeagueSandbox GameServer | C#/.NET | AGPL-3.0 | LoL 风格服务器、技能/单位/地图 | 已归档；AGPL + 法律风险；仅参考 | `GitHub API 200` |
| R8 | Shotcaller | Godot/GDScript | Other（NOASSERTION） | 2D 俯视 1v1 MOBA、自主单位、设计文档 | 许可需读 LICENSE；仅参考 | `GitHub API 200` |
| R9 | Rift Clash | TypeScript + Three.js | 无明确许可（`license: null`） | 浏览器 LoL 风格 MOBA、程序化美术/音频、16 英雄 | **无许可不得复用代码/素材**；仅阅读参考 | `GitHub API 200` |

> 说明：R1–R9 均为第三方项目，本项目**未复制其代码/素材**；仅作为架构与玩法参考。AGPL/无许可项目尤其需要注意。详见 [open-source.md](./open-source.md)。

### 7.3 工具/文档

| # | 名称 | URL | 用途 |
|---:|---|---|---|
| T1 | Three.js Docs | https://threejs.org/docs/ | 渲染/场景/材质/动画 API |
| T2 | Vite Docs | https://vite.dev/ | 开发/构建/配置 |
| T3 | Vitest Docs | https://vitest.dev/ | 单元测试 |
| T4 | Playwright Docs | https://playwright.dev/ | E2E 测试 |
| T5 | TypeScript Docs | https://www.typescriptlang.org/docs/ | 类型系统/配置 |
| T6 | MDN Web Audio API | https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API | 程序化音效/音频 |
| T7 | MDN Canvas API | https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API | 小地图/2D HUD |
| T8 | Creative Commons CC0 | https://creativecommons.org/publicdomain/zero/1.0/ | CC0 许可说明 |

---

## 8. 素材与许可来源

| # | 来源 | URL | 许可 | 内容/用途 | 本项目是否使用 | 核验 |
|---:|---|---|---|---|---|---|
| A1 | Kenney | https://kenney.nl/assets | CC0（站点支持页确认） | 2D/3D/UI/音频/纹理素材 | 未使用（当前美术为程序化/原创） | `web_fetch 200`（assets）；支持页 `web_search 命中` |
| A2 | Poly Haven | https://polyhaven.com/ | CC0 | HDRI/纹理/3D 模型 | 未使用 | `web_fetch 200`（license） |
| A3 | ambientCG | https://ambientcg.com/ | CC0 | PBR 纹理/材质/模型 | 未使用 | `web_fetch 200`（docs license） |
| A4 | OpenGameArt | https://opengameart.org/ | 逐项不同（含 CC0/CC-BY/CC-BY-SA/GPL） | 2D/3D/音频素材 | 未使用 | `web_search 命中` |
| A5 | OpenGameArt CC0 2D 合集 | https://opengameart.org/content/cc0-2d | CC0（合集内逐项确认） | CC0 像素/2D 素材 | 未使用 | `web_search 命中` |
| A6 | Freesound | https://freesound.org/ | 逐项不同：CC0 / CC-BY / CC-BY-NC | 音效/环境声 | 未使用 | `web_fetch 200`（FAQ） |
| A7 | Quaternius | https://quaternius.com/ | **Quaternius Asset License (QAL) v1.0**（2026-08-28 起；非 CC0） | 低多边形 3D 模型/动画 | 未使用 | `web_fetch 200`（license） |
| A8 | Google Fonts·Noto Sans SC | https://fonts.google.com/noto/specimen/Noto+Sans+SC | SIL Open Font License 1.1（OFL） | 中文无衬线字体 | 未使用（当前 UI 使用系统字体栈） | `web_fetch 200`（页面） |
| A9 | Kenney 支持页 | https://kenney.nl/support | CC0 说明 | 确认 Kenney 素材可商用/无需署名 | — | `web_search 命中` |
| A10 | Freesound FAQ | https://freesound.org/help/faq/ | 许可说明 | CC0/CC-BY/CC-BY-NC 区别与署名 | — | `web_fetch 200` |
| A11 | Poly Haven License | https://polyhaven.com/license | CC0 说明 | 资产许可/ToS | — | `web_fetch 200` |
| A12 | ambientCG License | https://docs.ambientcg.com/license/ | CC0 说明 | 资产许可 | — | `web_fetch 200` |
| A13 | Quaternius License | https://quaternius.com/license.html | QAL v1.0 | 资产许可（不可转售/再分发素材本身） | — | `web_fetch 200` |

> **重要更正**：Quaternius 自 2026-08-28 起使用 QAL v1.0，不再是 CC0；旧资料若称其为 CC0 已过时。QAL 允许用于游戏（含商业）且无需署名，但**禁止将素材本身作为素材包转售/再分发**。本项目当前未使用任何第三方美术/音频素材；若后续引入，需逐项记录来源、许可与署名要求。

---

## 9. 核验记录、失效链接与风险

### 9.1 已确认不可用/未采用的链接

| 链接 | 状态 | 处理 |
|---|---|---|
| https://github.com/ibmkynl/web-moba | `GitHub API 404`（2026-12-26） | 曾出现在搜索结果，但仓库不可访问；**未列入可用参考** |
| https://github.com/JaronKBragg7337/rift-clash | 仓库可访问，但 `license: null` | 仅作阅读参考；**不得复用代码/素材** |
| https://github.com/spicylobstergames/shotcaller-godot | 仓库可访问，`license: Other/NOASSERTION` | 需读 LICENSE 后再判断；仅参考 |
| https://github.com/LeagueSandbox/GameServer | 仓库可访问，AGPL-3.0，已归档 | 仅参考；AGPL 传染性 + 法律风险 |
| https://github.com/ilioscio/mftr | 仓库可访问，AGPL-3.0 | 仅参考；AGPL 传染性 |
| https://github.com/miaomiao1992/mftr | 是 `ilioscio/mftr` 的 fork | 以主仓库为准；fork 不单独列 |

### 9.2 访问限制/不确定性

| 事项 | 说明 | 建议 |
|---|---|---|
| 官方页 GBK 编码 | `pvp.qq.com` 英雄页直接抓取可能乱码 | 浏览器访问；或使用检索摘要；引用 URL 即可 |
| 百度百科/萌娘百科/Fandom | 可能需要登录/反爬/地区限制；内容社区维护 | 交叉验证；以官方为准 |
| NGA | 部分帖子需登录/可能被归档 | 仅作社区观点；不依赖单一帖子 |
| Bilibili | 可能需要登录/地区可用；视频可能下架 | 链接仅索引；不下载 |
| 9game/17173 等攻略 | 发布时间/版本相关；可能含 AI 生成/转载内容 | 仅作原型参考；不当作官方数值 |
| 官方数值随赛季变化 | 英雄/装备/塔/龙数值频繁调整 | 文档标注检索日期；本项目以代码为准 |
| 官方英雄页 URL 别名 | 后羿有 `169.shtml`/`houyi.shtml`；廉颇/李白有 `m/` 移动页 | 以英雄列表 O2 为准；失效时从列表进入 |
| 搜索结果中的未来日期 | 本环境检索结果可能包含 2026 年内容 | 以链接实际内容为准；不把日期当作事实保证 |
| Quaternius 许可变更 | 2026-08-28 起 QAL v1.0，非 CC0 | 若使用，按 QAL 记录；不要标 CC0 |
| 本项目 LICENSE | `package.json` 声明 MIT，但根目录暂未见 `LICENSE` 文件 | 建议补充 `LICENSE` 与 `THIRD_PARTY_NOTICES.md` |

### 9.3 版权与引用风险

| 风险 | 说明 | 缓解 |
|---|---|---|
| 官方文本/图片/视频 | 受版权保护；不可大段复制或下载进仓库 | 本文只做链接与摘要；不复制原文；不下载素材 |
| 英雄/技能/地图名称 | 可能涉及商标/角色形象版权 | 非官方声明；原创美术/文案；避免商业发行；不使用官方 Logo |
| 社区攻略 | 作者享有著作权 | 只链接与摘要；不整段搬运 |
| 开源代码 | 各仓库许可不同（MIT/Apache/AGPL/无许可） | 不复制代码；参考时遵守许可；AGPL/无许可仅阅读 |
| 素材许可 | CC0/CC-BY/CC-BY-NC/OFL/QAL 义务不同 | 建立素材清单；逐项记录来源/许可/署名；不使用 NC 素材于商业场景 |

---

## 10. 引用规范与维护

### 10.1 引用规范

- 正文引用外部事实时，优先链接**官方页面**；社区资料注明“社区口径”。
- 本项目数值引用 `src/game/data/**` 文件路径，不引用外部攻略数值。
- 引用官方技能摘要时，注明“检索时点”与“以官方页面为准”，不复制大段原文。
- 图片/视频只放链接，不下载、不内嵌受版权保护的素材。

### 10.2 维护流程

1. 官方版本更新后，复核 O 系列公告与 H 系列英雄页。
2. 若 `heroes.ts`/`items.ts`/`constants.ts`/`map.ts` 变更，优先更新 `gameplay.md`、`map.md`、`heroes.md` 中对应表格。
3. 新增外部链接时，记录：URL、类型、内容摘要、核验方式、许可/版权注意。
4. 每季度检查一次链接可用性（HTTP 状态/是否需登录）；失效链接标注并替换。
5. 新增素材/依赖时，同步更新 [open-source.md](./open-source.md) 与 `THIRD_PARTY_NOTICES.md`（建议）。

---

## 11. 快速索引（按文档）

| 文档 | 主要引用 |
|---|---|
| [gameplay.md](./gameplay.md) | O1–O14、C1–C12、M1–M15、G1–G10、V1–V15、P1–P8 |
| [map.md](./map.md) | O7–O10、C1–C2、C10–C12、M1–M15、P1–P4 |
| [heroes.md](./heroes.md) | H1–H10、G1–G10、V1–V15、P5 |
| [open-source.md](./open-source.md) | S1–S11、R1–R9、A1–A13、T1–T8 |
| [README.md](./README.md) | 全部 |

---

> **免责声明**：本清单仅用于学习/研究索引，不构成对任何外部内容的授权。所有外部链接内容归原作者/权利人所有；《王者荣耀》相关知识产权归腾讯及其关联方所有。本项目为非官方同人复刻，不包含官方图片、音频或大段受版权保护文本。
