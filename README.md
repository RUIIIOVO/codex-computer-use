<div align="center">

# codex-computer-use

在 Pi 中接入本机已安装的 OpenAI macOS Computer Use。

[中文](README.md) · [English](README.en.md)

[![License: MIT](https://img.shields.io/badge/license-MIT-64748b)](LICENSE)
[![Platform: macOS](https://img.shields.io/badge/platform-macOS-64748b)](docs/setup.md)

</div>

一个 Skill，配合两个无需额外 npm 依赖的 Node.js 脚本。复用本机官方运行时，转发 stdio MCP 消息、缓存应用授权，用于读取原生应用元素、截图，以及后台点击、输入和滚动。具体支持范围由运行时与目标应用决定。

这是社区集成。MIT 许可覆盖本仓库代码和文档；OpenAI 官方运行时需另行安装，其许可与服务费用另行适用。本仓库不分发官方二进制，详见 [NOTICE](NOTICE)。

## 使用前需要

- **macOS**，以及已安装、认证并授予必要权限的 OpenAI 签名 Computer Use 服务和配套插件。
- **Node.js 22+**，用于桥接与测试；实际 CUA 进程使用官方插件配置的命令。
- **Pi 与支持授权表单的 MCP 宿主**，例如配置妥当的 `pi-mcp-adapter`。宿主须支持 stdio MCP form elicitation；Paseo 是可选界面。

## 快速开始

```bash
git clone https://github.com/RUIIIOVO/codex-computer-use.git "$HOME/codex-computer-use"
cd "$HOME/codex-computer-use"
node skills/codex-computer-use/scripts/launch.mjs --check
node --test tests/*.test.mjs
```

`--check` 只检查路径和文件可访问性，不启动服务、不读取授权记录，也不验证登录或应用权限。

按[配置说明](docs/setup.md)添加 `codex_computer_use` MCP 服务，再加载 Skill：

```bash
pi --skill "$HOME/codex-computer-use/skills/codex-computer-use"
```

加载 Skill 不会注册服务。[SKILL.md](skills/codex-computer-use/SKILL.md) 规定首次调用只执行一个入口调用，读取返回文档与状态后再操作。

## 授权与后台操作

- 首次授权由宿主展示。接受后默认保存为 `always`，前提是官方请求允许持久化且非高风险；明确选择 `session` 时只在当前连接有效。
- `CUA_ALWAYS_ALLOW=off` 让桥接器只缓存会话授权。持久记录默认放在 `$HOME/.local/state/codex-computer-use/approved.json`，不属于仓库文件。
- CLI `allow` 是显式本地预授权；`revoke` 只删本地记录，后续请求最长约 2 秒重读，不会清除现有会话或原生服务缓存。原生 `getAppPolicy` 始终有效。

优先后台辅助功能操作，不用物理鼠标或激活前台窗口作为回退。应用的窗口、标签页可访问性可能受限。网站交给独立配置的隔离浏览器，本桥接器只启用 `computer` surface。

## 验证与许可

离线测试使用临时目录、合成消息和伪运行时，不访问真实授权或认证文件，也不启动官方服务。签名、认证、宿主授权卡片及真实应用的后台行为仍需人工验证。

[配置、授权命令与排查 →](docs/setup.md) · [MIT](LICENSE)
