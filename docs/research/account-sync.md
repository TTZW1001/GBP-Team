# 国服本人档案同步研究

**2026-12-15 · Blocked**。独立登录与完整库存自动读取仍是长期目标。当前软件支持用户主动导入档案，没有登录或自动同步功能。

目标是在 Windows 上由用户手动完成一次官方验证，应用只读取得已有角色的完整快照，更新本地档案并清理会话。运行时无需手机、模拟器、游戏客户端或第三方取数服务。

## 已有证据

| 证据类型 | 结论与边界 |
|---|---|
| 上游文档与源码 | [HHWX 同步说明](https://github.com/BluewaterAlnilamII/hhwx/blob/f73f3a1551633edd030171259ec22c7102bab5b7/documents/game-profile-sync.zh-CN.md)记录了安卓侧成功案例。[公开适配器](https://github.com/BluewaterAlnilamII/hhwx/blob/57e381d3574d48e2e6db413945a0ccdc0eb7b282/src/lib/user-game-snapshot-fetcher.ts)依赖私有 user-fetcher 承接 TV 登录、游戏专属 SDK 配置、平台与角色匹配、会话建立及 `suite/user` 取数。缺少配置时适配器在本地终止，不能据此推断国服拒绝访问。 |
| 静态对照 | [TV 登录参考](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/login/login_action/QR.md)没有赋予本项目使用其他应用身份的权限。[OurNotes-Team-Up](https://github.com/TTZW1001/Ournotes-Team-Up)有对应游戏的认证、版本协商和数据解析实现，只有任务生命周期等通用设计可借鉴。 |
| 本人联网验证 | B 站网页登录后，[官方助手](https://game.bilibili.com/bangdream/michelle-happy-play/h5#/mine)能显示安卓角色、招募历史和旧活动最高分队伍。页面未展示完整持有及当前养成，无法区分服务能力和账号权限。真机正常登录的加密连接摘要也不能确认具体取数内容。 |
| 官方 SDK 实验 | [Android SDK](https://open.biligame.com/docs/#/view-v2/1697151933908987904) 5.9.10 原版演示程序在真机完成授权及登出，仅验证演示应用。[PCSDK](https://open.biligame.com/docs/#/view-v2/1697151933925765120) 5.2.7 在 Windows 可加载，64 位空配置初始化两次返回 -1，无回调，未进入登录。 |
| 离线验证 | 依据[上游转换](https://github.com/BluewaterAlnilamII/hhwx/blob/57e381d3574d48e2e6db413945a0ccdc0eb7b282/src/lib/user-game-profiles-server.ts#L457-L653)核对成员、等级、特训、技能、星光、区域道具及角色加成。合成样本和导出档案只能验证下游转换，无法证明原始库存完整。 |

## 恢复条件

先确认国服允许该工具使用的客户端身份或委托认证方式，以及当前版本支持的只读会话流程。用户同意登录不能替代应用授权。无需 PCSDK 的兼容路径尚未验证。

随后用本人已有角色验证一次性会话、同一角色的完整库存与同期档案对照、会话清理及失败回退。缺少字段、版本不匹配、目标角色不明或要求游戏写入时停止，保留原档。
