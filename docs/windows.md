# Windows 安装与更新

## 手动更新

- 标准版运行 Setup，按当前用户安装。默认目录为 `%LOCALAPPDATA%\GBP-Team`，可选其他可写的独立目录。开始菜单自动添加入口，完成页可选桌面快捷方式。缺少 WebView2 时会联网获取微软安装引导程序。离线机器需提前安装 WebView2 Evergreen Runtime。
- 更新前退出全部版本并备份重要数据。旧免安装标准版和安装版共用 `%LOCALAPPDATA%\local.gbp.team`。直接安装并从新入口启动，不必复制档案。旧 EXE 不会自动注册或移除。已安装版本请沿用原路径覆盖，不要先删除数据。
- 在 Windows「已安装的应用」卸载默认保留数据。仅在主动勾选并再次确认后删除。重新安装会沿用保留的数据。若要完整备份，退出后复制整个数据目录，单独导出档案不含缓存和历史。
- 便携 ZIP 解压到可写目录。更新时退出后把包内 `GBP-Team-Portable` 的内容合并到原目录，保留 `portable.flag` 和 `UserData`，不要先清空目录。迁移时连同这两项整体复制，确认可用后再处理旧副本。不要将两种版本安装在同一个目录。便携版需要已有 WebView2，不注册卸载项。

## 正式开源前检查

- [ ] 核实[心心图标来源及版权](../NOTICE.md)，确认许可涵盖仓库中的 ICO、安装与卸载程序、便携版和宣传截图，保留授权依据。未确认前暂停公开分发。
- [ ] 核对 `release/` 中两份版本化产物及 SHA256SUMS.txt，排除用户数据。

## 后续联网更新设计（本版未启用）

当前私有仓库只手动交付，客户端没有 GitHub 凭据，也不查询 Release。未来仓库公开后，标准版可接入 [Tauri Updater](https://v2.tauri.app/plugin/updater/)，采用 [GitHub Releases 固定链接](https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases)，无需额外服务。

1. 仅正式版使用 `https://github.com/TTZW1001/GBP-Team/releases/latest/download/latest.json`。预览版使用独立预发布标签及清单地址，仅显式加入才查询。便携版继续手动合并 ZIP，避免用安装器替换。
2. 固定生产公钥，启用 `bundle.createUpdaterArtifacts`。先完成 Windows Authenticode 签名（如有）再对最终安装包做 Updater 签名，之后只重命名。加密私钥及口令分开保管，离线备份，仅受保护的发布任务短时注入，禁止提交、写日志或打进客户端。换钥先用旧钥签发含新公钥的过渡版本。丢失或泄露时暂停发布，人工核验并重装可信版本。
3. 在草稿 Release 上传最终安装包、签名和校验和，清单用 SemVer 的 version、notes、RFC3339 的 pub_date 和 platforms 下的 windows-x86_64（按插件版本核对 NSIS 专用键），url 指向固定版本的 HTTPS 安装包，signature 填对应 .sig 文件内容。检查下载及验签后一起发布。签名验证安装包，清单仍需限制可信来源、禁止降级并校对包版本。
4. 检查或下载失败保留当前程序，验签失败丢弃下载，均允许手动重试。确认后再退出安装。安装中断无法保证自动回滚，保留数据备份和同版修复安装入口。启用前演练断网、坏签名、磁盘不足、换钥和升级恢复。

参考 [Tauri Windows 安装器](https://v2.tauri.app/distribute/windows-installer/)。