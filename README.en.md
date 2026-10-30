<div align="center">

# codex-computer-use

Connect Pi to OpenAI macOS Computer Use already installed on your Mac.

[中文](README.md) · [English](README.en.md)

[![License: MIT](https://img.shields.io/badge/license-MIT-64748b)](LICENSE)
[![Platform: macOS](https://img.shields.io/badge/platform-macOS-64748b)](docs/setup.md)

</div>

A skill and two Node.js scripts with no additional npm dependencies. They reuse the installed official runtime, relay stdio MCP messages, and cache app consent. The runtime reads native app elements, takes screenshots, and performs background clicks, typing, and scrolling. Support depends on the runtime and target app.

This is a community integration. MIT covers this repository's code and documentation; the official OpenAI runtime requires separate installation and has its own licensing and service terms. Official binaries are not distributed here. See [NOTICE](NOTICE).

## Prerequisites

- **macOS** with the signed OpenAI Computer Use service and matching plugin installed, authenticated, and granted the required permissions.
- **Node.js 22+** for the bridge and tests. The actual CUA process uses the command configured by the official plugin.
- **Pi and an MCP host that supports consent forms**, such as a properly configured `pi-mcp-adapter`. The host must handle stdio MCP form elicitation; Paseo is an optional interface.

## Quick start

```bash
git clone https://github.com/RUIIIOVO/codex-computer-use.git "$HOME/codex-computer-use"
cd "$HOME/codex-computer-use"
node skills/codex-computer-use/scripts/launch.mjs --check
node --test tests/*.test.mjs
```

`--check` checks paths and file accessibility only. It does not start the service, read consent records, or verify sign-in or app permissions.

Follow the [setup guide](docs/setup.md) to add the `codex_computer_use` MCP server, then load the skill:

```bash
pi --skill "$HOME/codex-computer-use/skills/codex-computer-use"
```

Loading the skill does not register the server. [SKILL.md](skills/codex-computer-use/SKILL.md) requires exactly one entry call in the first invocation, followed by reading the returned documentation and state before acting.

## Consent and background operation

- The host displays the initial consent request. Acceptance defaults to `always` only when the official request permits persistence and risk is not high. An explicit `session` choice lasts for the current connection only.
- `CUA_ALWAYS_ALLOW=off` limits the bridge to session consent caching. Persistent records default to `$HOME/.local/state/codex-computer-use/approved.json`, outside the repository.
- CLI `allow` is explicit local preauthorization. `revoke` deletes only local records; subsequent requests reload them after at most about two seconds. It does not clear existing session or native service caches. Native `getAppPolicy` remains in force.

Prefer background accessibility operations, without a physical mouse or foreground activation fallback. Reachable windows and tabs vary by app. Websites use a separately configured isolated browser; this bridge enables only the `computer` surface.

## Validation and license

Offline tests use temporary directories, synthetic messages, and fake runtimes. They do not access real consent or authentication files or start the official service. Signing, authentication, host consent cards, and background behavior in real apps still require manual validation.

[Setup, consent commands, and troubleshooting →](docs/setup.md) · [MIT](LICENSE)
