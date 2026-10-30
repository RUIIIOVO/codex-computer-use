---
name: codex-computer-use
description: Use the installed official OpenAI macOS Computer Use runtime from Pi to inspect native app accessibility state, capture screenshots, and perform background clicks, typing, and scrolling. Use when the user requests Codex Computer Use or background interaction with a native Mac app. Websites use a separately configured browser.
license: MIT
compatibility: macOS, legitimately installed signed OpenAI Computer Use runtime, Node.js 22+, and a stdio MCP host with form elicitation support.
---

# Codex Computer Use

Use the `codex_computer_use` MCP server backed by this skill's `scripts/launch.mjs`. Discover the exact JavaScript execution and reset tool names exposed by the host; some hosts expose `codex_computer_use_js` and `codex_computer_use_js_reset` directly. This skill supplies instructions and a bridge, not its own desktop backend. The official signed runtime must already be installed and authenticated.

If the server is missing, explain the setup requirement. Do not install a desktop driver, modify native authentication or app policy, or substitute a foreground automation tool. For setup and consent details, read [references/integration.md](references/integration.md).

## Start with one observation

On the first invocation in a fresh or reset CUA session, execute exactly one entry call, optionally assigning its result. Do not include another API call, logging, waiting, or a snapshot in that invocation. Read the documentation and initial state returned by the tool before continuing.

For an app named by the user, use its name or bundle ID:

```javascript
var app = await cua.getApp("<bundle-id>");
```

For an inventory:

```javascript
await cua.getState();
```

These are alternatives. Never run both in the first invocation. Use only APIs documented by the installed runtime. Do not invent methods from another automation library.

## Operate from current state

Read the current accessibility state before choosing action targets. Prefer element identifiers from that state, and observe again after an action before choosing the next target. Use screenshot coordinates only when necessary and supported by the returned API documentation.

The following are individual examples to check against the runtime's returned documentation, not a sequence to execute blindly:

```javascript
await app.getAXState();
await app.getAXStateAndScreenshot();
await app.click(42);
await app.setValue(42, "example");
await app.typeText("example");
await app.pressKey("super+w");
await app.scroll(42, "down", 1);
```

Prefer background accessibility operations. Do not activate apps, move the physical mouse, or switch to foreground automation as a fallback. If an app does not expose the needed state or action, report the specific obstruction.

Confirm the active window or document title before closing a tab or applying document-specific changes. A background document may not be reachable through the exposed window API. Stop and inspect save prompts or unexpected dialogs. Newlines in typed text can submit forms or send messages; follow the user's authorization and the observed UI state.

Report success only after observing the requested result. A launch, file-open request, or tool call completing is not by itself proof of the app's final state.

## Consent

Let the host present genuine app-access forms. The bridge caches accepted forms by app, risk level, and warning. Default acceptance uses `always` only if the runtime offers it; explicit `session` stays within this connection. High and critical risk never persist. `CUA_ALWAYS_ALLOW=off` disables persistent grant reads and writes.

Persistent records live in local user state, by default `$HOME/.local/state/codex-computer-use/approved.json`. Never claim that grants exist only in memory. Changed risk or warning asks again for normal grants. The `allow` CLI command is broader explicit local preauthorization, not an answer to a runtime consent prompt; do not invoke it merely to avoid asking the user.

Declines, cancellations, and unrelated forms do not grant access. Native authentication and `getAppPolicy` remain enforced; cached consent cannot lift `denied` or `forbidden` policy. Revoking a local record cannot guarantee revocation of a grant already cached by the native service or the current connection.

## Websites and limitations

This launcher enables only the `computer` surface. Use a separately configured isolated browser for websites and web debugging. No browser tool or driver is bundled here.

Treat available windows, tabs, screenshots, input methods, and sandbox file access as runtime- and app-specific. Inspect returned documentation and current state instead of assuming support from another installation. Use ordinary authorized file tools outside the CUA sandbox when the task requires file editing.
