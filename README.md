# dsh-tavern-auto-mode · 全自动模式

> 给 DSH-Tavern（DSHT）移植 SillyTavern 群聊的 **Auto Mode（自动模式）**：挂上之后不用手动点发送，每隔固定时间自动推进下一轮；你在输入框里一打字，它就自动暂停。

- 适用：DSH-Tavern 3.5+（桌面版 / Web 端；已在 DSHT 3.7.0 插件 API 环境下实现）
- 形态：folder-drop 用户插件（放进 `data/plugins/<folder>` 即生效）
- 标识：`dsh-tavern-auto-mode` ｜ 侧栏面板「全自动模式」

---

## 功能

- **全自动续写**：开启后，每轮正文结算完成（`onTurnSettled`）后等待设定秒数（默认 **5 秒**，对齐原版 Auto Mode）自动提交下一轮。
- **打字即停**：自动模式开启期间，只要你在对话输入框里敲入实际文字，插件立即关闭自动模式并取消后续排队；**已经发出、正在写的那一轮不会被强行中断**（与原版说明一致）。
- **安全轮数上限**：默认连续自动 **20 轮**后自动停止，可改为 1–999；填 **0 = 不限**（原版没有上限，但每次自动推进都会真实调用模型，建议用本地模型或留意余额）。
- **可自定义自动推进指令**：作为玩家消息提交，默认 `【自动模式】请继续推进当前剧情，让角色自然发言与行动，不要等待玩家输入。` 可改成更短的「继续」「（自动模式）继续」等。
- **独立侧栏面板**：状态徽章、倒计时、已自动轮数、手动开关、重新排入下一轮、恢复默认；配置按会话保存在本局数据，随回退/分叉随行。
- **不魔改宿主**：不改 `tavern-plugin` 任何文件，全部走官方插件接口。

## 与 SillyTavern 原版 Auto Mode 的对照

| 项目 | SillyTavern（群聊 Auto Mode） | 本插件（DSHT） |
| --- | --- | --- |
| 自动触发 | 上一个角色发言结束后，延时自动触发下一轮 | 每轮正文结算后，延时自动提交自动推进指令触发下一轮 |
| 间隔 | 固定 5 秒 | 默认 5 秒，可在 1–600 秒间调整 |
| 打字停止 | 在发送框输入文字即关闭自动模式，已排队生成不中断 | 同（监听对话输入框文字输入，关闭并取消后续排队；当前轮不打断） |
| 发言顺序 | 群聊成员按手动/自然/轮询/合并顺序选人 | DSHT 为单卡单线对话，没有群成员模型；由模型按当前场景与角色卡自行续写 |
| 用户消息 | 不插入用户消息 | 受官方插件 API `sendPlayerInput`（非空文本）限制，会留下一行可自定义的自动推进指令 |
| 轮数上限 | 无 | 默认 20 轮，可设 0 不限（成本保护） |

> 为什么每轮会有一条「自动推进指令」：DSHT 官方插件接口只有 `tavern.sendPlayerInput` 可触发新回合，且校验 `text.trim()` 非空。相比绕过宿主内部接口模拟空发送，本插件选择透明、稳定、可自定义的显式指令。

## 安装

1. 下载本仓库，得到文件夹 `dsh-tavern-auto-mode/`（含 `package.json`、`lib/`）。
2. 整个文件夹放进：

   ```
   <DSH_HOME>/profile-data/tavern/data/plugins/dsh-tavern-auto-mode/
   ```

   Windows 默认通常在 `%USERPROFILE%\.dsh\profile-data\tavern\data\plugins\`（若设置了 `DSH_HOME` 环境变量，以它为准）。
3. 回到 DSHT：插件列表里应出现 `dsh-tavern-auto-mode` 并处于启用状态（`profiles/tavern/cordis.patch.yml` 的 `tavern-user-plugin-*` 由 DSHT 自动维护，不要手改）。
4. 刷新页面（`Ctrl+Shift+R`）。侧栏会多出「全自动模式」Tab。

## 使用

1. 打开任意一局酒馆游玩对话，进入侧栏「全自动模式」面板。
2. 按需调整「间隔（秒）」「轮数上限」与「自动推进指令」，点击 **开启全自动模式**。
3. 面板会显示倒计时与已连续自动轮数；想接管时直接在对话框输入文字即可——插件检测到输入会立刻暂停自动模式。
4. 也可以随时点击 **停止全自动模式**。页面上若显示「已开启（等待排程）」可点 **重新排入下一轮**（例如 DSHT 重启后）。

## 注意事项

- **自动推进 = 真实生成**：每次自动触发的回合都会调用你当前配置的模型，请留意 API 费用或本地模型负载；建议先设置较小的轮数上限。
- 自动推进指令会作为一条普通玩家消息留在对话记录里；介意的话请把指令写短，或只在挂机时使用。
- 本插件只负责「排程与触发」，不修改正文、不替换结算、不读写卡片文件。
- 若当前版本没有 `tavern.sendPlayerInput` 能力，插件会在第一次触发时记录错误并自动停止，不会陷入无限报错。

## 技术实现（调用的官方接口）

服务端：

- `tavern.handle(name, handler)`：注册 `dsh-tavern-auto-mode.state / start / stop / save / resume / reset`
- `tavern.readGameData / saveGameData`：按会话保存配置与计数
- `tavern.getTurnState`：判断 `busy/generating/settling`
- `tavern.sendPlayerInput`：提交自动推进指令
- `tavern.onTurnSettled`：正文结算后安排下一轮
- `tavern.publishState`：向其他界面发布 `auto-mode` 状态

客户端：

- `tavernUi.registerPanel`：注册侧栏 Tab「全自动模式」
- `tavernUi.callHost`：调用上述宿主处理函数

## 许可

MIT