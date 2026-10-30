# 配置 / Setup

[中文](#中文) · [English](#english) · [README](../README.md)

## 中文

### 1. 检查前置环境

仅支持 macOS 本机原生桌面。先通过官方渠道合法安装 OpenAI 签名 Computer Use 服务及其配套插件，完成官方认证和必要的 macOS 权限设置。本仓库不提供这些组件，也不改变它们的签名、认证或 `getAppPolicy`。官方软件与服务的许可和费用另行适用。

桥接脚本使用 Node.js 22 或更新版本，无需 `npm install`。Pi 的 MCP 宿主必须支持 stdio 和 form elicitation，并能把空表单授权请求显示给用户。使用 `pi-mcp-adapter` 时，其 `/mcp` 界面和配置规则可能替代 Pi 内置 MCP；按实际宿主版本配置。Paseo 是可选界面，不是桌面后端。仅有 MCP 工具调用能力、没有表单处理能力的宿主不足以完成首次授权。

### 2. 只读路径检查

假设仓库位于 `$HOME/codex-computer-use`：

```bash
cd "$HOME/codex-computer-use"
node skills/codex-computer-use/scripts/launch.mjs --check
```

launcher 在 `${CODEX_HOME:-$HOME/.codex}/plugins/cache/openai-bundled/unified-computer-use/` 下，按目录名降序（数字感知）选择最新可用的 `.mcp.json` 中的 `mcpServers.cua_repl`。它检查命令、首个参数和两个运行时环境变量所指文件的可访问性，随后保留官方命令与环境，仅将 surface 设置为 `computer`。详见[集成参考](../skills/codex-computer-use/references/integration.md)。

`--check` 不启动官方服务，不建立授权桥接，不验证签名、登录、宿主表单或真实应用。输出含本机路径，分享前自行脱敏。只使用可信的官方插件目录；路径检查不验证来源。

### 3. 注册 MCP 服务并加载 skill

在宿主使用的 MCP 配置中**合并**下面的服务定义，保留其他服务。将示例中的占位路径替换为本机 `node` 和本仓库的绝对路径，可通过 `command -v node` 与仓库内的 `pwd` 查看。JSON 不会按 shell 规则展开 `$HOME`；不要直接填入字面量 `$HOME`。

```json
{
  "mcpServers": {
    "codex_computer_use": {
      "command": "/absolute/path/to/node",
      "args": [
        "/absolute/path/to/codex-computer-use/skills/codex-computer-use/scripts/launch.mjs"
      ],
      "env": {
        "CUA_ALWAYS_ALLOW": "off"
      }
    }
  }
}
```

示例用 `off` 从会话授权开始；删除该环境变量即恢复默认的永久授权读写行为。标准 Pi 的用户配置在 `$HOME/.pi/agent/mcp.json`，项目配置在 `.pi/mcp.json`，但扩展适配器可能有自己的覆盖设置。不要同时启动重复的同名服务。重新启动宿主，并在其 MCP 界面确认服务与授权表单支持；先不要批量操作应用。

然后在当前进程加载仓库中的 skill，无需复制到用户全局 skills：

```bash
pi --skill "$HOME/codex-computer-use/skills/codex-computer-use"
```

Paseo 中应在对应 Pi agent 的启动方式中加载同一路径，并新建或重启 agent。宿主的工具名称与直接暴露方式可能不同；先发现 `codex_computer_use` 服务的实际 JS 执行与重置工具。某些集成会直接暴露 `codex_computer_use_js` 和 `codex_computer_use_js_reset`，但本仓库不会注册这些别名。

### 4. 首次调用

让 agent 读取 [SKILL.md](../skills/codex-computer-use/SKILL.md)。在全新或重置的 CUA 会话中，首次执行内容必须只有下面一种入口调用，可选赋值：

```javascript
await cua.getState();
```

或针对用户指定应用：

```javascript
var app = await cua.getApp("<bundle-id>");
```

不要在这次执行中混入其他 API、日志、等待或截图。先读取返回文档与初始状态，处理真实的授权表单，再使用运行时实际支持的 API。动作前查看当前 AX，动作后重新观察。优先后台 AX 操作，不移动物理鼠标，也不用激活前台应用作为回退。

网站应交给独立配置的隔离浏览器。本仓库没有浏览器 API 或浏览器配置。应用多窗口、标签页、辅助功能暴露和沙箱文件访问可能受限；不能从“成功启动”推断所有应用操作可用。

### 5. 授权范围与管理

| 设置或行为 | 实际含义 |
| --- | --- |
| `session` | 仅当前 MCP 连接；连接结束或清理后失效 |
| `always` | 保存到本地状态文件；仅在当前请求提供 `always` 且非 `high` / `critical` 风险时使用 |
| 默认接受 | 若可持久化则保存；客户端明确选 `session` 时保持会话范围 |
| `CUA_ALWAYS_ALLOW=off` | 禁用永久记录的复用和写入；仍缓存用户接受的会话授权 |
| `CUA_APPROVALS_PATH` | 覆盖完整授权文件路径 |
| `XDG_STATE_HOME` | 未覆盖文件路径时，使用其下的 `codex-computer-use/approved.json` |
| `CODEX_HOME` | 覆盖官方插件搜索根目录，默认 `$HOME/.codex` |

默认状态文件为 `$HOME/.local/state/codex-computer-use/approved.json`。写入时文件模式为 `0600`，新建父目录为 `0700`。这是本地状态，不是账户凭据或与账户自动绑定的权限记录。损坏 JSON 会尽可能保留为 `.bad` 并按空列表处理。普通记录匹配应用、风险和警告文本，任意变化都要重新询问；拒绝、取消或无关表单不会授权。原生 `getAppPolicy` 仍可拒绝访问。

以下命令会操作所选的本地授权记录，不受桥接器的 `CUA_ALWAYS_ALLOW=off` 设置影响：

```bash
cd "$HOME/codex-computer-use"
node skills/codex-computer-use/scripts/session-approvals.mjs path
node skills/codex-computer-use/scripts/session-approvals.mjs list
node skills/codex-computer-use/scripts/session-approvals.mjs revoke org.example.Editor
```

撤销优先按精确 bundle ID 匹配，也支持显示名称或唯一片段；歧义匹配会拒绝并给出候选。桥接器在后续适用请求中最多约 2 秒后重新读取。**撤销不会删除当前连接的 session 授权，也不会清除原生服务可能缓存的授权。** 如需立即停止访问，先停止连接并使用官方软件提供的权限管理方式，再验证访问确已停止。

只有明确需要本地预授权时才使用：

```bash
node skills/codex-computer-use/scripts/session-approvals.mjs allow org.example.Editor
```

`allow` 写入风险通配记录，覆盖该应用任意非高风险等级及警告文本。它不是用户回答真实运行时授权提示的记录；仍要求请求提供 `always`，且无法绕过原生策略。Agent 不应为了隐藏授权提示而自行执行此命令。

### 6. 验证与排查

```bash
node --test tests/*.test.mjs
```

离线测试仅使用临时目录、合成 MCP 消息和伪运行时，不读取真实授权或认证数据。测试覆盖授权范围、拒绝与取消、上下文变化、无关表单、CLI 预授权与撤销边界、消息分帧及 `--check` 的运行时选择和不启动行为。它们不能验证真实安装的签名、认证或应用能力。

人工验证需在合法安装的 Mac 上单独进行：

1. 确认宿主连上官方运行时，能显示包含作用范围的授权表单。先拒绝一次，确认没有获得访问。
2. 针对测试应用接受 `session`，观察 AX；重新建立连接后确认再次询问。需要测永久授权时再移除 `off`，验证 `always` 和新连接复用。
3. 使用临时文档，观察动作前后 AX 和结果，确认前台应用与物理指针不受干扰。不要用重要文档做关闭或输入测试。
4. 检查本地撤销后的再次请求；若原生服务仍缓存同意，使用其官方权限控制并记录这个边界，不能宣称已即时撤销。

常见故障：

- 找不到插件或环境变量：检查官方安装是否完整，以及 `CODEX_HOME` 是否指向正确目录；不要下载不明二进制来填补缺失文件。
- 认证或原生策略拒绝：回到官方软件完成认证或查看策略，不能靠 `allow` 解决。
- 宿主不显示授权卡片：检查 form elicitation 支持及实际配置来源；加载 skill 不等于注册服务。
- 授权后仍重复提示：检查实际作用范围、`off`、风险或警告变化以及状态目录可写性。写入失败时回退到 session；诊断走 stderr，stdout 保留为 MCP 协议。
- 应用状态不完整：按最新 AX 与运行时文档判断窗口或标签页是否可达，说明具体限制，避免前台回退。

## English

### 1. Prerequisites

Only a local macOS native desktop is supported. First legitimately install the signed OpenAI Computer Use service and matching plugin through official channels, complete normal authentication, and grant the required macOS permissions. This repository supplies none of those components and does not change signing, authentication, or `getAppPolicy`. Official software and services have separate licensing and fees.

Use Node.js 22 or later; no `npm install` is needed. Pi's MCP host must support stdio and form elicitation, including displaying empty consent forms. With `pi-mcp-adapter`, its `/mcp` interface and configuration may replace Pi's built-in MCP support; follow the installed host's rules. Paseo is an optional interface, not the desktop backend. Tool calls alone, without form handling, are insufficient for initial consent.

### 2. Read-only path check

Assuming the repository is at `$HOME/codex-computer-use`:

```bash
cd "$HOME/codex-computer-use"
node skills/codex-computer-use/scripts/launch.mjs --check
```

The launcher searches `${CODEX_HOME:-$HOME/.codex}/plugins/cache/openai-bundled/unified-computer-use/`, sorting version directory names in descending numeric-aware order. It selects the newest usable `.mcp.json` definition for `mcpServers.cua_repl`, checking the executable, first argument, and paths in two runtime environment variables. It preserves the official command and environment, enabling only the `computer` surface. See the [integration reference](../skills/codex-computer-use/references/integration.md).

`--check` does not start the service or create the approval bridge. It does not validate signatures, sign-in, host forms, or app access. Output contains local paths; redact them before sharing. Only use a trusted official plugin tree; file checks do not verify provenance.

### 3. Register the server and load the skill

**Merge** the following definition into the MCP configuration used by your host, keeping other servers. Replace the placeholder paths with absolute paths to your local `node` and clone; inspect them using `command -v node` and `pwd` inside the clone. JSON does not expand `$HOME` as a shell would; do not enter it literally.

```json
{
  "mcpServers": {
    "codex_computer_use": {
      "command": "/absolute/path/to/node",
      "args": [
        "/absolute/path/to/codex-computer-use/skills/codex-computer-use/scripts/launch.mjs"
      ],
      "env": {
        "CUA_ALWAYS_ALLOW": "off"
      }
    }
  }
}
```

The example starts with session consent using `off`; remove it to restore default persistent reads and writes. Standard Pi uses `$HOME/.pi/agent/mcp.json` for user configuration and `.pi/mcp.json` for projects, but extension adapters may have their own overrides. Avoid duplicate servers. Restart the host and confirm the server and form support in its MCP interface before performing app operations.

Load the skill for the current Pi process without copying it into global skills:

```bash
pi --skill "$HOME/codex-computer-use/skills/codex-computer-use"
```

In Paseo, load the same path through the Pi agent's launch configuration and start or restart the agent. Tool names and direct exposure vary by host. Discover the actual JavaScript execution and reset tools on `codex_computer_use`. Some integrations expose `codex_computer_use_js` and `codex_computer_use_js_reset` directly; this repository does not register those aliases.

### 4. First call

Have the agent read [SKILL.md](../skills/codex-computer-use/SKILL.md). The first invocation in a fresh or reset CUA session must contain exactly one entry call, optionally assigning its result:

```javascript
await cua.getState();
```

Or, for an app specified by the user:

```javascript
var app = await cua.getApp("<bundle-id>");
```

Do not combine other APIs, logging, waits, or screenshots in that invocation. Read the returned documentation and initial state, handle the genuine consent form, and then use only supported APIs. Observe current AX state before actions and observe again afterward. Prefer background AX operations, with no physical mouse or foreground activation fallback.

Use a separately configured isolated browser for websites. No browser APIs or configuration are bundled. Windows, tabs, accessibility exposure, and sandbox file access may be limited; a successful launch does not establish that every app operation works.

### 5. Consent and local management

| Setting or behavior | Meaning |
| --- | --- |
| `session` | Current MCP connection only; expires when the connection ends or is cleared |
| `always` | Local state; reused only when the current request offers `always` and risk is neither `high` nor `critical` |
| Default acceptance | Persists when eligible; an explicit client choice of `session` stays session-only |
| `CUA_ALWAYS_ALLOW=off` | Disables persistent reuse and writes; accepted session grants are still cached |
| `CUA_APPROVALS_PATH` | Overrides the full consent file path |
| `XDG_STATE_HOME` | Without a file override, stores records under its `codex-computer-use/approved.json` |
| `CODEX_HOME` | Official plugin search root; defaults to `$HOME/.codex` |

Default state is `$HOME/.local/state/codex-computer-use/approved.json`. File writes use mode `0600`; newly created parent directories use `0700`. Records are local state, not account credentials or automatically account-bound permissions. Invalid JSON is preserved as `.bad` when possible and treated as empty. Normal grants match app, risk, and warning; changes ask again. Decline, cancellation, and unrelated forms never grant access. Native `getAppPolicy` can still refuse access.

These commands operate on the selected local records, independently of the bridge's `CUA_ALWAYS_ALLOW=off` setting:

```bash
cd "$HOME/codex-computer-use"
node skills/codex-computer-use/scripts/session-approvals.mjs path
node skills/codex-computer-use/scripts/session-approvals.mjs list
node skills/codex-computer-use/scripts/session-approvals.mjs revoke org.example.Editor
```

Revocation prefers an exact bundle ID, and also accepts display names or unique fragments. Ambiguity is refused with candidate names. The bridge reloads on subsequent eligible requests after at most about two seconds. **Revocation does not remove current session grants or clear consent the native service may have cached.** To stop access immediately, stop the connection and use the official software's permission controls, then verify access has stopped.

Only use this when explicit local preauthorization is intended:

```bash
node skills/codex-computer-use/scripts/session-approvals.mjs allow org.example.Editor
```

`allow` writes a wildcard risk record for any non-high-risk level and warning for that app. It is not an answer to a genuine runtime prompt; the request must still offer `always`, and native policy cannot be bypassed. Agents must not run it simply to hide consent prompts.

### 6. Validation and troubleshooting

```bash
node --test tests/*.test.mjs
```

Offline tests use only temporary directories, synthetic MCP messages, and fake runtimes. They do not read real consent or authentication data. Coverage includes consent scope, decline and cancellation, context changes, unrelated forms, CLI preauthorization and revocation boundaries, message framing, and `--check` selection without starting a runtime. They cannot validate a real installation's signing, authentication, or app capabilities.

Perform manual validation separately on a Mac with a legitimate installation:

1. Confirm host connection to the official runtime and a visible consent form explaining scope. Decline first and confirm access is not granted.
2. Accept `session` for a test app and observe AX. Reconnect and confirm a new prompt. To test persistence, remove `off`, then verify `always` and reuse after reconnecting.
3. Use a disposable document, compare AX before and after an action, and verify the foreground app and physical pointer remain undisturbed. Do not test closing or input with important documents.
4. Check subsequent requests after local revocation. If native consent remains cached, use official permission controls and record that boundary instead of claiming immediate revocation.

Common failures:

- Missing plugin or environment paths: check the official installation and `CODEX_HOME`; do not fill gaps with untrusted binaries.
- Authentication or native policy refusal: resolve it in the official software. CLI `allow` cannot fix it.
- No consent card: check form elicitation support and the active configuration source. Loading a skill does not register a server.
- Repeated prompts: inspect scope, `off`, risk or warning changes, and state-directory write access. A failed write falls back to session consent. Diagnostics use stderr; stdout is reserved for MCP.
- Incomplete app state: use current AX and runtime documentation to determine reachable windows or tabs; report the obstruction without foreground fallback.
