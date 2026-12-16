# GBP-Team 代码来源及许可

GBP-Team 组合源码按 [GNU AGPL-3.0-only](LICENSE) 提供。保留上游版权、许可及声明。

## HHWX

Copyright (c) 2026 BluewaterAlnilamII.

来源为 [BluewaterAlnilamII/hhwx，57e381d3574d48e2e6db413945a0ccdc0eb7b282](https://github.com/BluewaterAlnilamII/hhwx/tree/57e381d3574d48e2e6db413945a0ccdc0eb7b282)。保留 [原许可](vendor/hhwx/LICENSE)、[英文声明](vendor/hhwx/NOTICE.md) 与 [中文声明](vendor/hhwx/NOTICE.zh-CN.md)。

2026-12-13 的 GBP-Team 改动包括以下内容。

- vendor/hhwx/Cargo.toml 只保留 model、reference、search。search/src 对应目录为 crates/bandori-medley-search/src。lib.rs 增加导出，validation.rs 开放 validate_roster，parameters.rs 公开参数计算函数、结果类型和字段。上游计分、搜索与控分公式未改动。
- vendor/hhwx/src 为所需 TypeScript 源码子集，保留原注释。dist/adapter.mjs 是这些源码与 GBP-Team 适配层的生成物。新增的命令行、综合力搜索、快照、验证和基准脚本位于项目根目录各模块。
- 未打包 MaaBanG，测试仅使用其先前生成的合成 JSON。Node、esbuild、TypeScript、Prettier 为开发工具。Rust 第三方依赖以 Cargo.lock 为准。

如需对外提供二进制，应同时按许可准备相应源码、修改说明、许可声明、构建脚本和必要的第三方许可材料。修改版若提供远程交互，需落实 AGPL 第 13 节要求。第三方商标、游戏数据、媒体素材与用户档案不在本项目代码授权范围内。请勿分发个人档案和本地缓存。

## P2 修改记录 · 2026-12-13 至 14

GBP-Team P2 延续上述 AGPL-3.0-only 许可。新增上游 medley-foundation/event-point.ts。修改 vendor/hhwx/crates/bandori-medley-search/src/single_upper.rs 和 single.rs，调整单人旧规则上界、加成分桶及同 Pt 剪枝。原始实现见上游固定提交。新增更新器、搜索取消与状态、Tauri 验证和回归脚本，依赖见根目录及 vendor/hhwx 的 Cargo.lock。Bestdori 前端仅用作公式核对，未打包其脚本。

## P3 修改记录 · 2026-12-14

GBP-Team 0.3 延续 AGPL-3.0-only。新增 desktop 的 Windows Tauri 宿主、ui 的 TypeScript 界面和 Worker、构建与验收脚本。P3 通过本地存储接口和受限网络命令复用 P2 更新器与档案、计分模块，未修改上游算法。界面控件图标为 Lucide，浏览器摘要和深比较使用 @noble/hashes、fast-deep-equal。Rust 依赖见 desktop/Cargo.lock。Release 随附 THIRD-PARTY.txt、HHWX 的许可和原始声明。

发布包不含个人档案、私人截图和用户缓存。v0.5.0 发行包不内嵌公共表或谱面。国服数据与谱面运行时从 HHWX 获取，图片按需访问 Bestdori。当前仅作本机交付，对外发布前应核实数据再分发条件并提供对应完整源码与构建材料。

## P4 修改记录 · 2026-12-14

GBP-Team 0.4.0 延续 AGPL-3.0-only。修改 vendor/hhwx/crates/bandori-medley-search/src 下的 lib.rs、score_control.rs，公开受限的单谱档位生成接口与队伍记录。新增 src/route.rs 联合路线规划，更新 Tauri 命令、Worker、资源缓存及回归工具。原始作者与来源见上文和随附的 HHWX 声明。独立生成的本机谱面包不属于程序发布包。

## 工程整理 · 2026-12-15

本仓库以 GBP-Team v0.4.0 和独立档案更新预览版为基础。沿用上述 HHWX 修改，迁移构建脚本、测试样本和声明，未改变上游算法。测试用 JS 与 WASM 由准备脚本从同一上游固定提交获取，不随应用分发。历史阶段名称仅用于说明修改时间和范围。

## v0.4.3 · 2026-12-15

GBP-Team 修改 HHWX 的 exact_score、score_control、score_control_teams 和 single，修正全连容错上下界、输入限制并增加验证。沿用上述来源与 AGPL-3.0-only 许可。

## v0.4.2 · 2026-12-15

更新本地档案保护、界面布局、窗口适配、图标构建和桌面测试。沿用上述 HHWX 代码、修改说明及许可，新增控分全连 GREAT 容错筛选与道具限制，沿用原计分公式。

应用图标 `desktop/icons/icon.ico` 来自项目所有者提供的 `logo.png`（SHA-256：166E31A07BD5BDFF5E033010E8EF0E95765D77E834052CDD94FA07ADEFAA2825），保留原始心心（弦卷心）形象与透明背景，仅等比缩放并封装为多尺寸 ICO。角色及图像权利归相应权利人所有。项目代码的 AGPL-3.0-only 许可不授予该素材的使用或再分发权。公开分发许可尚未核实，开源前须核查源码、二进制包及截图中的素材授权范围。

## v0.5.0 · 2026-12-16

GBP-Team（TTZW1001）新增手动档案、批量养成、公式说明和对应测试，修正容错范围文字。沿用上述 HHWX 源码及修改，无新增上游算法改动。应用内按钮使用 Lucide 图标，项目徽标从既有 ICO 直接提取。文档截图来自合成档案。

[Bestdori!](https://bestdori.com/) 是公共卡表、图片和档案格式的来源。未认定第三方 GitHub 项目为该站官方实现。[hiaatcnd / MaaBanG](https://github.com/hiaatcnd/MaaBanG) 仅涉及兼容性测试样本。Tauri、Rust 和第三方库的用途及许可见[分发说明](docs/distribution.md)和包内 THIRD-PARTY.txt。上游原声明提到的 Signalsmith Stretch 音频构建未包含在本项目。
