# GBP-Team 0.4.2 · Windows 本地配队助手

[版本变化](CHANGELOG.md) · [本地档案更新](docs/profile-update.md) · [体验清单](docs/manual-check.md)

目前支持本地档案导入。独立官服登录与完整库存同步仍受阻，详见[研究摘要](docs/research/account-sync.md)。

## 启动

构建后在 `release` 下运行 `GBP-Team-v0.4.2-win64-setup.exe`，或使用 `GBP-Team-v0.4.2-win64-portable.zip`。详见[安装、升级与数据保留](docs/windows.md)。收到便携 ZIP 时先完整解压到可写目录，再启动 GBP-Team.exe。需要 Windows x64 和 WebView2 Runtime。运行时无需 Node.js、Rust 或游戏登录。标准版与便携版共用单实例，切换前请退出当前程序。

1. 首次打开进入配队计算。点击「导入档案」，选择国服 HHWX 或 Bestdori JSON（server 3、compression 2）。也可以在「个人卡库」按 Ctrl+V 比较 HHWX 导出档案，确认后更新或新建。原文件不随本地编辑修改。
2. 选择综合力、演出得分、活动 Pt 或精确控分。点活动、歌曲选择框可搜索名称或编号。高级设置可调整搜索秒数、判定率、道具和排除的主队卡牌 ID。点击卡图可查看卡牌详情。
3. 精确控分可指定歌曲或自动选曲。自动选曲按数字等级筛选，留空为不限。要限定 ≤26 只填最高等级 26。可选全曲库、已有缓存或自选歌曲编号，高级设置可排除歌曲、限定难度类型、单设 AUTO 等级。填写单局火数上限及剩余总火数，后者留空不限。根据实际累计、剩余 AUTO 和火数重新规划时，请手动填写最新余额。
4. 「历史记录」保留本机参数和结果。恢复会使用原档案当前的养成状态和当前数据重新计算。删除档案后仍可查看旧记录。历史上限在下次新增记录时执行。
5. 「游戏数据」中等级留空，点击「下载缺失谱面」可补齐国服目录。支持暂停、退出后继续和失败重试。「检查已有谱面」单独联网复核。随程序附带公共表与 1、2、3 的 EXPERT。若已有本机生成的 data/charts/CN.gbpcharts，选择「导入谱面包」即可离线补齐，无需重下。此包仅供本机使用，未随程序分发。
6. 自动选曲仅搜索已缓存的合格谱面，查看结果中的符合、已缓存、已搜索数量。指定歌曲缺谱时按需下载。卡面和缩略图分别缓存。出门前按需补图并在设置开启离线模式。

## 结果范围

- 最优与无解针对当前规则、卡库、曲目和资源假设。候选表示尚未证明最优，暂未找到解不代表无解。超时或取消保留已有候选。指定歌曲的可达只说明存在路线。自动选曲先要求精确命中，默认按局数、歌曲总时长、换队次数排序。仅局数得到证明时会单列。时长不含加载和菜单。
- 纯综合力不指定队长。其他模式中间为队长。竞演与团队按指定名次和胜负估算，协力要提供四名队友的技能、平均综合力和安可来源。消耗 CP 仅开放 200、400、800。
- 完整组曲 Pt 为固定曲序、每曲相同火数下的模型值。组曲控分仅支持首曲提前结算。协力和消耗 CP 控分未开放。竞演房控分限第 4、5 名，团队仅败方第 5，均禁 AUTO。团队活动的普通自由演出暂未开放。所有收益仍需[国服实机验收](docs/acceptance.md)。
- 角色养成的收藏和培养奖励按千分比填写。导出 HHWX 可保留扩展数据，Bestdori 格式将分项折算为总值。建议用 HHWX 导出作为个人备份。

### 竞演期间的自由演出控分

现代国服竞演活动中，选择「精确控分 → 自由演出」，可指定歌曲或自动选曲。按各队含加成的综合力搜索活动分数，0 火 Pt = 100 + ⌊活动分数 ÷ 9750⌋。不计名次，也不再乘一次卡牌加成。通常得分区间按普通综合力与竞演综合力的比值反推，建议瞄准区间中部。队伍、养成、区域道具须与游戏一致。

第 332 期四局手打 0 火样本与公式吻合。逐音符取整和分数边界仍可能有偏差。用火沿用 1/5/10/15 倍，AUTO 沿用国服自由演出模型，尚未在此场景实测。首次建议剩余 AUTO 设为 0，自动选曲时设 0 火，指定歌曲时选「仅收尾阶段」。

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
