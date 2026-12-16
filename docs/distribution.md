# GBP-Team v0.5.0 分发核查

**公开发布暂缓。** 下列核查范围包括 Git 历史中的资源、文档截图、EXE 内嵌数据和安装介质。能联网读取数据不等于获准打包再分发。

## 游戏内容

| 内容 | 来源与实际用途 | 公开前条件 |
| --- | --- | --- |
| 心心图标 | 所有者提供的 PNG，原始摘要见 [NOTICE](../NOTICE.md)。ICO 用于程序和安装器，README 原样提取 256 像素帧 | 尚未取得可核验的原画来源、作者许可与角色使用依据。确认覆盖软件标识、仓库、文档和二进制再分发 |
| 公共数据和谱面 | [HHWX](https://hhwx.org/) 的卡牌、角色、技能、道具、活动、音乐六表与歌曲 1、2、3 的 EXPERT 谱面，经 tools/seed.mjs 和 tools/desktop.mjs 嵌入应用。接口见 [sources.json](../tools/sources.json) | 核实上游服务使用及底层内容再分发权，覆盖安装包、便携包、样例任务和回归夹具中的派生数据 |
| 卡表与媒体 | [Bestdori!](https://bestdori.com/) 公共卡表用于对照，在线卡图按需缓存。发布包不附带卡图库。文档以离线合成档案截图，不展示在线卡图 | 未确认站点允许批量取用、缓存、转载或镜像的范围，须核实服务条款和图片权属，不随代码许可转授 |

依据包括 [BanG Dream! 著作物使用指南](https://bang-dream.com/bdp-guideline/)和 [HHWX 原声明](../vendor/hhwx/NOTICE.zh-CN.md)。前者对个人非营利二次创作设有条件，不能据此确认原图缩放、软件标识或国服数据包可公开使用。后者明确排除第三方素材授权。公开前保留适用条款或书面许可、适用地区和范围。

## 代码与对应源码

- 项目及 HHWX 组合代码采用 [AGPL-3.0-only](../LICENSE)。[固定上游](https://github.com/BluewaterAlnilamII/hhwx/tree/57e381d3574d48e2e6db413945a0ccdc0eb7b282) 的 LICENSE 和两份 NOTICE 原样保留。修改记录见 [NOTICE](../NOTICE.md)。
- 按许可第 1、5、6 节检查修改标识、日期、许可及对应源码。公开二进制时须在下载位置同时提供免费可取的同版本源码、安装及构建脚本、锁文件和所需输入。仅提供随时变化的在线数据地址不足以复现同一快照。附 [本轮输入摘要](seed-v0.5.0.json)，实际输入仍须在获得许可后固定并提供。若修改版另行作为网络服务提供，另核对第 13 节。
- [Tauri](https://github.com/tauri-apps/tauri) 2 提供桌面宿主与 NSIS 打包，[Rust](https://github.com/rust-lang/rust) 为编译工具链。三个 Cargo.lock 和 package-lock.json 固定版本。安装器用到的 NSIS、插件及 WebView2 引导下载另按[工具许可](https://nsis.sourceforge.io/License)及[微软分发说明](https://learn.microsoft.com/microsoft-edge/webview2/concepts/distribution)核查。
- 发布包 THIRD-PARTY.txt 汇总 Windows 目标 Cargo 元数据（含构建依赖）、版本化源码入口和许可文本，以及 [Lucide](https://github.com/lucide-icons/lucide)、[@noble/hashes](https://github.com/paulmillr/noble-hashes)、[fast-deep-equal](https://github.com/epoberezkin/fast-deep-equal) 的声明。MPL-2.0 库未修改，源码按列出的版本从 crates.io 下载，见 [MPL 第 3 节](https://www.mozilla.org/en-US/MPL/2.0/)。
- 补充包根目录缺失的 [Dropbox BSD 许可](https://github.com/dropbox/rust-alloc-no-stdlib/blob/0a81fd6928ea3b33c8cd484aa4575d50ffb98012/LICENSE)和 Bill Avery 的 [WebView2 COM 许可](https://github.com/wravery/webview2-rs/blob/edc2caf886175ccaebe86078c9cfe1ae2a187328/LICENSE)（[宏版本](https://github.com/wravery/webview2-rs/blob/dffa41a8a46d3f5565eefbff2de57d38d399f158/LICENSE)文本相同）。selectors 与 cssparser 共享 MPL 2.0 全文。
