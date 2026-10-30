<div align="center">

# codex-computer-use

在 Pi 中接入本机已安装的 OpenAI macOS Computer Use。

**简体中文** · [English](README.en.md)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Platform: macOS](https://img.shields.io/badge/platform-macOS-lightgrey.svg)](docs/setup.md)

</div>

本仓库提供一个 skill 和两个无第三方依赖的 Node.js 脚本：启动本机官方运行时，转发 stdio MCP 消息，并按应用缓存授权。可用于读取原生应用的辅助功能树、截图，以及后台点击、输入和滚动；具体能力由已安装的官方运行时和目标应用决定。

这是社区集成，非 OpenAI 官方项目。仓库不包含桌面驱动、官方二进制、账户数据或浏览器后端。MIT 许可仅覆盖本仓库代码和文档；官方软件的许可、可用范围与服务费用另行适用，见 [NOTICE](NOTICE)。

## 使用前需要

- macOS 本机桌面环境，以及已合法安装、可正常认证的 OpenAI 签名 Computer Use 服务和配套插件运行时。
- Node.js 22 或更新版本，用于运行桥接脚本和离线测试；实际 CUA 进程使用官方插件配置的命令。
- Pi，以及能处理 stdio MCP **form elicitation（授权表单）** 的宿主集成，例如配置妥当的 `pi-mcp-adapter`。Paseo 为可选界面。
- 按官方要求授予必要的 macOS 权限。没有官方运行时，单独克隆本仓库不能获得桌面控制能力。

## 快速开始

```bash
git clone https://github.com/RUIIIOVO/codex-computer-use.git "$HOME/codex-computer-use"
cd "$HOME/codex-computer-use"
node skills/codex-computer-use/scripts/launch.mjs --check
node --test tests/*.test.mjs
```

`--check` 只检查安装路径与文件可访问性，不启动服务、不读取授权记录，也不验证登录或应用权限。随后按[配置说明](docs/setup.md)添加 `codex_computer_use` MCP 服务，再加载 skill：

```bash
pi --skill "$HOME/codex-computer-use/skills/codex-computer-use"
```

在 Pi 中让 agent 读取 [SKILL.md](skills/codex-computer-use/SKILL.md)，发现宿主实际暴露的工具。新 CUA 会话的首次调用只执行一次 `await cua.getState();`，或一次 `await cua.getApp("<bundle-id>");`；读完返回的 API 文档与状态后再继续。加载 skill 本身不会注册 MCP 服务。

## 授权与使用边界

- 首次应用授权由宿主展示。接受后默认保存为 `always`，前提是该请求提供此范围；客户端明确选择 `session` 时只在当前连接有效。高风险或仅提供 `session` 的请求不会持久化。
- `CUA_ALWAYS_ALLOW=off` 禁用桥接器对永久授权的读取与写入，不影响管理 CLI。默认记录保存在 `$HOME/.local/state/codex-computer-use/approved.json`，可用 `CUA_APPROVALS_PATH` 或 `XDG_STATE_HOME` 调整。
- 普通记录只匹配同一应用、风险等级与警告文本。CLI `allow` 是**显式本地预授权**，会匹配该应用任意非高风险等级和警告，且仍要求本次请求提供 `always`；它不代表用户回答过真实运行时提示。
- `revoke` 删除本地记录，桥接器在后续请求中最长约 2 秒重新读取。它不会撤回当前会话授权或清除原生服务的授权缓存；原生策略 `getAppPolicy` 仍然有效。
- 优先使用后台辅助功能操作，不用物理鼠标或激活前台窗口作为回退。应用、窗口与标签页的可访问性各有局限。网站使用另行配置的隔离浏览器；本桥接器仅启用 `computer` surface。

```bash
node skills/codex-computer-use/scripts/session-approvals.mjs list
node skills/codex-computer-use/scripts/session-approvals.mjs revoke org.example.Editor
```

完整环境变量、预授权命令、故障排查与人工验证步骤见[配置说明](docs/setup.md)。

## 验证范围

离线测试使用临时目录和伪运行时，覆盖授权范围、拒绝与取消、风险和警告变化、无关表单、撤销边界及只读路径检查。它们不访问真实授权或认证文件，不启动官方服务。签名、认证、宿主授权卡片与真实应用的后台行为仍需在合法安装的 macOS 环境中人工验证。
