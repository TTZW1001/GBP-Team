<div align="center">
  <img src="docs/assets/kokoro.png" width="108" alt="心心 · GBP-Team">
  <h1>GBP-Team</h1>
  <p>《梦想协奏曲！少女乐团派对！》国服 Windows 本地配队与精确控分助手</p>
  <p>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--only-465366" alt="AGPL-3.0-only"></a>
    <img src="https://img.shields.io/badge/Windows-x64-0078D4" alt="Windows x64">
    <img src="https://img.shields.io/badge/version-v0.5.0-26734D" alt="v0.5.0">
    <img src="https://img.shields.io/badge/Tauri-2-25687B" alt="Tauri 2">
    <img src="https://img.shields.io/badge/Rust-1.98.0-984724" alt="Rust 1.98.0">
  </p>
  <p><a href="#download"><b>下载安装</b></a>　·　<a href="#start">快速开始</a>　·　<a href="CHANGELOG.md">更新记录</a>　·　<a href="https://github.com/TTZW1001/GBP-Team/issues">反馈问题</a></p>
</div>

用自己的卡库比较阵容、查看演出收益，或从当前 Pt 规划到目标 Pt 的演出路线。卡库、历史和计算都留在本机。GBP-Team 是非官方玩家工具，不登录游戏，不提供自动演奏。

## 核心功能

| 目标 | 可以查看 |
| --- | --- |
| 最高综合力 | 五人阵容、队长、站位与区域道具 |
| 最高演出得分 | 指定歌曲、难度和演出条件下的模型期望分 |
| 最高活动 Pt | 活动加成和对应场次的预计单局收益 |
| 精确控分 | 指定歌曲或跨曲规划，比较局数、时长、火耗及换队次数 |

可以手动建库、批量设置养成，也可导入 HHWX 或 Bestdori 档案。提前缓存所需谱面后，可以离线计算。

<a id="download"></a>

## 下载安装

**[v0.5.0 正式版](https://github.com/TTZW1001/GBP-Team/releases/tag/v0.5.0)** · [SHA256SUMS.txt](https://github.com/TTZW1001/GBP-Team/releases/download/v0.5.0/SHA256SUMS.txt)

| Windows x64 | 使用方式 |
| --- | --- |
| [GBP-Team-v0.5.0-win64-setup.exe](https://github.com/TTZW1001/GBP-Team/releases/download/v0.5.0/GBP-Team-v0.5.0-win64-setup.exe) | 运行安装向导，可自选目录，仅为当前用户安装 |
| [GBP-Team-v0.5.0-win64-portable.zip](https://github.com/TTZW1001/GBP-Team/releases/download/v0.5.0/GBP-Team-v0.5.0-win64-portable.zip) | 完整解压到可写目录，打开 `GBP-Team.exe` |

需要 WebView2，无需安装 Node.js 或 Rust。可用 PowerShell 的 `Get-FileHash 文件名 -Algorithm SHA256` 核对摘要。

## 软件界面

以下为离线运行截图，使用合成档案，未加载在线卡图。

![按活动 Pt 比较队伍和道具](docs/assets/team.png)

<details>
<summary>查看跨曲规划所用的控分结果界面与卡库批量养成</summary>

![指定歌曲的全连容错与目标分数区间](docs/assets/control.png)

![手动卡库批量养成](docs/assets/library.png)

</details>

<a id="start"></a>

## 快速开始

首次使用需联网获取国服公共数据，谱面按需下载。升级后会沿用已下载的缓存。旧版随程序提供的三张 EXPERT 谱面若未单独缓存，请在离线前联网补齐。

1. **个人卡库**　新建档案，添加至少五名不同角色的卡牌。按实际情况设置等级、特训、技能、星光、剧情、区域道具和角色养成。新档案不预设加成。
2. **已有档案**　也可导入国服 JSON。文件导入会新建档案。粘贴 HHWX 完整档案可先核对差异再更新。无法核对来源、缺卡或养成下降时仅可另建。详见[档案更新](docs/profile-update.md)。
3. **游戏数据**　更新国服数据，补齐所需谱面。离线模式只使用本地资源，缺图仍可计算。
4. **配队计算**　选择目标、活动和演出条件。自动选曲可按数字等级筛选，例如只填写最高等级 26。点击「开始计算」后查看结果。

## 升级与数据保存

- 安装版沿用原目录覆盖升级。数据默认位于 `%LOCALAPPDATA%\local.gbp.team`，卸载默认保留。
- 便携版退出后合并目录，保留 `portable.flag` 和 `UserData`。请勿混装两种版本。
- 升级前建议备份整个数据目录。单独导出 HHWX 格式可保留分项养成，不含历史和缓存。详见[Windows 安装与更新](docs/windows.md)。
- 本地数据未额外加密。联网更新、取谱和按需加载图片会向数据源请求对应资源，包含曲目、难度或卡图资源名。可在设置中开启离线模式。

## 精确控分与限制

控分结果仅供参考，以实际结算为准。点击控分标签旁的问号可查看各活动的模型公式。

- 自动选曲只搜索符合条件且已缓存的谱面。缓存不足或超时可能仅得到候选路线。「暂未找到」仍有解的可能。
- 默认使用达到当前等级上限的主队卡牌。可固定道具，排除技能双押谱面。手动全连容错要求剩余 AUTO 为 0，仅覆盖模型内从 AP 到指定 GREAT 数的情况，不涵盖断连、MISS 或中途升级。
- 竞演自由演出的通常得分换算、用火及 AUTO 仍待实机校准。竞演房控分限第 4、5 名，团队限败方第 5 名，组曲仅首曲提前结算。协力、消耗 CP 及团队活动自由演出暂不支持控分。
- 实际收益有偏差时，请按最新累计 Pt、火数及 AUTO 次数重新规划。详见[容错范围](docs/control-audit.md)与[实机核对清单](docs/acceptance.md)。

## 源码构建与回归

Windows x64 需要 MSVC C++ 构建工具、Windows SDK、WebView2、Git、PowerShell 7、Rustup（工具链见 rust-toolchain.toml）、Node.js 24 和 Python 3。以下命令在仓库根目录执行。

~~~powershell
npm ci
cargo fetch --locked
cargo fetch --locked --manifest-path desktop/Cargo.toml
cargo fetch --locked --manifest-path vendor/hhwx/Cargo.toml
npm run build
pwsh -File build.ps1
# 以下仅回归测试需要
pwsh -File tools/prepare.ps1 -Tests
node tools/seed.mjs
pwsh -File verify.ps1
~~~

准备脚本从 HHWX 下载国服公共表和三张测试谱面。`-Tests` 额外获取 Bestdori 公开卡表和固定版本的 HHWX WASM 对照，按上游 Git 对象校验。构建桌面版无需游戏数据。旧工作区如有 desktop/web/seed.json，请先移出该目录。下载结果及生成的快照仅存在 `data/`，重复使用时验证摘要。若上游变更，先在新的工作副本核对版本及测试基线。仓库不包含运行缓存、工具链或构建产物。

`build.ps1` 构建当前用户 NSIS 安装包和便携 ZIP。首次构建可能联网下载 Tauri 的 NSIS 工具。安装版与便携版统一使用 `desktop/icons/icon.ico`，输出到 `release/`。素材授权范围见[分发说明](docs/distribution.md)。`verify.ps1` 在桌面前端构建后执行 Rust、类型检查和 Node 回归。用 `node tools/cli.mjs run examples/library.json examples/power.json --offline` 验证合成档案。可选桌面测试需 Python 的 Playwright 和 psutil，运行 `python -B tools/desktop-qa.py` 或加 `--routes`、`--profiles` 分别验证下载与档案更新。测试使用独立数据目录，可能联网获取公共资源。

## 问题反馈

请在 [Issues](https://github.com/TTZW1001/GBP-Team/issues) 提供软件版本、活动编号、演出条件、复现步骤及预期和实际结果。请勿公开个人档案、账号、UID 或登录凭据。

## 致谢

- **源码复用**　[BluewaterAlnilamII / HHWX](https://github.com/BluewaterAlnilamII/hhwx) 提供 Rust 计分、队伍搜索、控分及 TypeScript 数据处理源码。GBP-Team 适配了本地执行、候选生成与容错边界，并在此基础上实现跨曲路线规划。HHWX 也提供公共数据和谱面。
- **数据与格式**　[Bestdori!](https://bestdori.com/) 提供公共卡表与按需卡图，其档案格式用于互通。兼容编解码采用 HHWX 代码。未打包 Bestdori 网站脚本。
- **兼容性样本**　[hiaatcnd / MaaBanG](https://github.com/hiaatcnd/MaaBanG) 生成的合成档案用于测试，运行软件无需安装它。
- **框架与工具**　[Tauri 项目](https://github.com/tauri-apps/tauri)、[Rust 项目](https://github.com/rust-lang/rust)、[Lucide 贡献者](https://github.com/lucide-icons/lucide) 分别提供桌面框架、编译工具链与界面图标。

## 开源许可

项目组合代码使用 [GNU AGPL-3.0-only](LICENSE)。HHWX 原始代码 © 2026 BluewaterAlnilamII。详见[来源及修改记录](NOTICE.md)和[第三方许可与素材说明](docs/distribution.md)。游戏角色、商标、数据及图片等第三方内容不随代码许可授权。
