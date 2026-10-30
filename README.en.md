<div align="center">

# codex-computer-use

Connect Pi to OpenAI macOS Computer Use already installed on your Mac.

[简体中文](README.md) · **English**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Platform: macOS](https://img.shields.io/badge/platform-macOS-lightgrey.svg)](docs/setup.md)

</div>

This repository provides a skill and two Node.js scripts with no third-party dependencies. They launch the installed official runtime, relay stdio MCP messages, and cache app consent. The runtime can read native apps' accessibility trees, take screenshots, and perform background clicks, typing, and scrolling. Available capabilities depend on the installed official runtime and the target app.

This is a community integration, not an official OpenAI project. It includes no desktop driver, official binaries, account data, or browser backend. MIT covers only this repository's code and documentation; official software has separate licensing, availability, and service charges. See [NOTICE](NOTICE).

## Prerequisites

- A local macOS desktop with the legitimately installed, signed OpenAI Computer Use service and matching plugin runtime, using normal official authentication.
- Node.js 22 or later for the bridge scripts and offline tests. The actual CUA process uses the command from the official plugin configuration.
- Pi with a host integration that handles stdio MCP **form elicitation (consent forms)**, such as a properly configured `pi-mcp-adapter`. Paseo is an optional interface.
- The macOS permissions required by the official software. Cloning this repository alone does not provide desktop control without the official runtime.

## Quick start

```bash
git clone https://github.com/RUIIIOVO/codex-computer-use.git "$HOME/codex-computer-use"
cd "$HOME/codex-computer-use"
node skills/codex-computer-use/scripts/launch.mjs --check
node --test tests/*.test.mjs
```

`--check` only checks installation paths and file accessibility. It does not start the service, read consent records, or validate sign-in or app permissions. Follow the [setup guide](docs/setup.md) to add the `codex_computer_use` MCP server, then load the skill:

```bash
pi --skill "$HOME/codex-computer-use/skills/codex-computer-use"
```

Ask the agent in Pi to read [SKILL.md](skills/codex-computer-use/SKILL.md) and discover the tools actually exposed by the host. The first call in a fresh CUA session must execute only one `await cua.getState();` or one `await cua.getApp("<bundle-id>");`. Read the returned API documentation and state before proceeding. Loading the skill does not register the MCP server.

## Consent and operating limits

- The host displays the initial app consent request. Acceptance defaults to `always` when that scope is offered; an explicit client choice of `session` lasts only for the current connection. High-risk or session-only requests are never persisted.
- `CUA_ALWAYS_ALLOW=off` disables the bridge's reads and writes of persistent grants; management CLI commands remain available. The default file is `$HOME/.local/state/codex-computer-use/approved.json`; override it with `CUA_APPROVALS_PATH` or `XDG_STATE_HOME`.
- Normal records match the same app, risk level, and warning text. CLI `allow` is **explicit local preauthorization**: it matches any non-high-risk level and warning for that app, while still requiring `always` to be offered on the current request. It is not evidence that a user answered an actual runtime prompt.
- `revoke` deletes local records. The bridge reloads them on subsequent requests after at most about two seconds. It does not withdraw current session grants or clear consent cached by the native service. Native `getAppPolicy` checks remain in force.
- Prefer background accessibility operations, with no physical mouse or foreground activation fallback. Accessibility varies by app, window, and tab. Websites require a separately configured isolated browser; this bridge enables only the `computer` surface.

```bash
node skills/codex-computer-use/scripts/session-approvals.mjs list
node skills/codex-computer-use/scripts/session-approvals.mjs revoke org.example.Editor
```

See the [setup guide](docs/setup.md) for all environment variables, preauthorization commands, troubleshooting, and manual validation steps.

## Validation scope

Offline tests use temporary directories and fake runtime fixtures. They cover consent scope, decline and cancellation, risk and warning changes, unrelated forms, revocation boundaries, and read-only path checks. They do not access real consent or authentication files or start the official service. Signing, authentication, host consent cards, and background behavior in real apps still require manual validation on a Mac with a legitimate installation.
