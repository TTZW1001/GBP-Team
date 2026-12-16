# GBP-Team v0.5.0

Windows x64 本地配队助手，支持国服最高综合力、最高演出得分、最高活动 Pt 和精确控分。可从零手动建库，也可导入 HHWX 或 Bestdori 档案，计算在本机完成。暂不支持[独立官服登录和库存同步](docs/research/account-sync.md)。

[版本变化](CHANGELOG.md) · [安装与升级](docs/windows.md) · [档案更新](docs/profile-update.md) · [容错审查](docs/control-audit.md) · [体验清单](docs/manual-check.md)

## 启动

两种版本共用心心图标和单实例。切换前请退出已运行的程序。运行需要 WebView2，无需 Node.js 或 Rust。

| 本地构建产物 | 使用方式 |
|---|---|
| `release/GBP-Team-v0.5.0-win64-setup.exe` | 当前用户安装，可自选路径。升级时沿用原目录，卸载默认保留数据。 |
| `release/GBP-Team-v0.5.0-win64-portable.zip` | 完整解压至可写目录，启动 `GBP-Team.exe`。升级时合并目录，保留 `portable.flag` 和 `UserData`。 |

1. 在「个人卡库」点「新建档案」，输入名称后点「添加卡牌」，也可直接导入国服 HHWX 或 Bestdori JSON。文件导入会新建档案。按 Ctrl+V 粘贴 HHWX 档案可先比较差异再更新。备份建议导出 HHWX，以保留养成分项。
2. 在「游戏数据」下载需要的谱面。等级留空可补齐全部缺失谱面。自动选曲只搜索已缓存的合格谱面。离线前请先补齐谱面和所需图片。
3. 在「配队计算」选择目标和条件。控分可指定歌曲或自动选曲。限定 ≤26 时只填最高等级 26。连打可固定道具，默认仅用当前等级已满的主队成员。实际收益偏离时，按最新累计 Pt、剩余火数和 AUTO 次数重新规划。
4. 「历史记录」保留当时的结果。恢复参数后重新计算使用当前档案和公共数据。

## 手动管理卡库

- 在国服卡牌中按卡名、角色、乐队、属性或星级筛选。点击一张或多张，可跨页选择，再点「添加所选」。已持有卡牌不会重复显示在添加列表。
- 新卡默认等级和技能为 1，未特训、星光和剧情均为 0。添加时可勾选养成，也可对已有卡牌使用「批量养成」。仅提高勾选项，先特训再按对应上限升级。点击持有卡牌可单独编辑或确认移除。
- 新档案没有区域道具和角色加成。在「区域道具」「角色养成」按实际情况设置。配队至少需要五名不同角色，控分默认仅用满级主队。
- 手动添加不会生成获得时间。粘贴 HHWX 时，无法核对来源、缺卡或养成下降均只允许另建档案，原档案保留。请用 HHWX 格式备份分项养成。

## 如何理解结果

- 最优和无解限于模型、筛选条件和搜索覆盖范围。超时或取消可能保留候选。「暂未找到」仍有解的可能。自动选曲默认依次比较局数、演出总时长、换队次数。
- 手动全连容错要求剩余 AUTO 为 0。模型检查 AP 到指定 GREAT 数的保守分数范围，排除依赖连续判定的技能。容错可能漏掉可行队伍，不宣称最优或无解。断连、GOOD、BAD、MISS、技能触发时差及养成变化超出范围。关闭容错时 PERFECT 率只用于估算。
- 竞演期间自由演出采用零火模型 `100 + floor(活动分数 / 9750)`。**通常得分与活动分数的综合力比例换算、局内显示口径、用火与 AUTO 尚未完成国服实机校准。** 通常得分窗口仅供参考。
- 组曲 Pt 按固定曲序、每曲同火估算，控分仅支持首曲提前结算。竞演房控分限第 4、5 名，团队限败方第 5 名，均禁 AUTO。团队活动自由演出、协力和消耗 CP 控分暂未开放。其他计分及结算假设见[国服实机验收单](docs/acceptance.md)。

## 存储和隐私

标准版保存到本机 %LOCALAPPDATA%\local.gbp.team，便携版保存到程序旁的 UserData。实际路径见「设置」。保留 portable.flag 才会使用便携目录。升级前先退出并导出重要档案，切勿把用过的 UserData 一起分发。持久化使用 WebView2 的 IndexedDB 和 localStorage，未另行加密。

档案、配队与历史在本机处理。联网更新只请求 HHWX 公共表和谱面、Bestdori 公共卡表。按需图片请求会向 Bestdori 暴露相应公共卡图资源名，取谱会暴露曲目和难度。关闭自动更新仍可手动更新和按需取资源。离线模式禁止新的联网请求，已经发送的请求可能继续完成。

## 源码构建与回归

Windows x64 需要 MSVC C++ 构建工具、Windows SDK、WebView2、Git、PowerShell 7、Rustup（工具链见 rust-toolchain.toml）、Node.js 24 和 Python 3。以下命令在仓库根目录执行。

~~~powershell
npm ci
cargo fetch --locked
cargo fetch --locked --manifest-path desktop/Cargo.toml
cargo fetch --locked --manifest-path vendor/hhwx/Cargo.toml
npm run build
pwsh -File tools/prepare.ps1 -Tests
node tools/seed.mjs
pwsh -File build.ps1
pwsh -File verify.ps1
~~~

准备脚本从 HHWX 下载国服公共表和三张测试谱面。`-Tests` 额外获取 Bestdori 公开卡表和固定版本的 HHWX WASM 对照，按上游 Git 对象校验。只构建时可省略此开关和最后一步。下载结果及生成的快照仅存在 `data/`，重复使用时验证摘要。若上游变更，先在新的工作副本核对版本及测试基线。仓库不包含运行缓存、工具链或构建产物。

`build.ps1` 构建当前用户 NSIS 安装包和便携 ZIP。首次构建可能联网下载 Tauri 的 NSIS 工具。安装版与便携版统一使用 `desktop/icons/icon.ico`，输出到 `release/`。公开前请完成[素材许可核查](docs/windows.md)。`verify.ps1` 在桌面前端构建后执行 Rust、类型检查和 Node 回归。用 `node tools/cli.mjs run examples/library.json examples/power.json --offline` 验证合成档案。可选桌面测试需 Python 的 Playwright 和 psutil，运行 `python -B tools/desktop-qa.py` 或加 `--routes`、`--profiles` 分别验证下载与档案更新。测试使用独立数据目录，可能联网获取公共资源。

## 许可

组合代码使用 [AGPL-3.0-only](LICENSE)。[来源及修改说明](NOTICE.md)保留 HHWX 对应提交、版权与许可。公开分发软件前仍须核实游戏数据与素材的分发条件，提供与二进制相对应的完整源码和构建材料。
