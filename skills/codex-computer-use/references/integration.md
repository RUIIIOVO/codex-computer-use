# Integration reference

## Runtime selection

`scripts/launch.mjs` searches:

```text
${CODEX_HOME:-$HOME/.codex}/plugins/cache/openai-bundled/unified-computer-use/<version>/.mcp.json
```

It sorts version directory names in descending numeric-aware order, then selects the first usable `mcpServers.cua_repl` stdio definition. It checks the executable, absolute or `file:` runtime arguments, an optional `CUA_REPL_NODE_REPL_PATH`, and `SKY_CUA_SERVICE_PATH`. Option arguments such as `--require-browser-access` remain arguments and are not treated as file paths. It inherits the process environment, overlays the official definition's environment, and sets `CUA_REPL_ENABLED_SURFACES=computer`.

The launcher trusts the local official installation. Its checks establish file accessibility, not signatures, provenance, authentication, or API compatibility. Do not point `CODEX_HOME` at an untrusted plugin tree. Do not copy the official runtime into this skill or replace its authentication flow.

`node scripts/launch.mjs --check` prints the selected paths without starting the runtime or creating the approval bridge. Without `--check`, stdin/stdout carry newline-delimited JSON MCP messages; diagnostics go to stderr. Keep stdout free of logging. The launcher relays process signals and clears connection-local consent when the child closes.

## Consent contract

The bridge recognizes an empty object form with Computer Use app-access metadata: connector `computer-use`, approval kind `mcp_tool_call`, a bundle-like `tool_params.app`, a string risk level, and a `persist` array offering `session`. URL requests, audio requests without an app, nonempty forms, and other connectors pass through unchanged.

An accepted matching form grants the same app/risk/warning context. `session` is held in memory for this connection. When `always` is offered and risk is neither `high` nor `critical`, default acceptance persists locally unless the client explicitly selects `session` or persistence is disabled. A client's explicit `always` cannot promote a session-only or high-risk request. If writing fails, consent falls back to session scope.

Persistent records are written by atomic replacement with file mode `0600`; newly created parent directories use `0700`. Existing parent-directory permissions are not changed. The records are local state, not an account credential or proof of an account-bound permission. Invalid JSON is moved to a `.bad` file when possible, then treated as an empty store. Nonmatching records never grant access.

`CUA_ALWAYS_ALLOW=off` disables the bridge's persistent grant reuse and writes, but retains accepted session grants. Management CLI commands operate independently of that setting. CLI `allow` writes a wildcard risk record for a named app. This is deliberate local preauthorization across non-high-risk levels and warning changes, not a genuine runtime prompt acceptance. It still requires the runtime to offer `always`, and does not lift native policy restrictions.

The bridge rereads persistent state on subsequent eligible requests at intervals of at least two seconds. `revoke` only removes local records. It does not remove in-memory session grants, affect an action already in progress, or clear consent that the native service may already have cached. If immediate revocation is required, stop the connection and use the official software's supported permission controls; verify the resulting behavior before continuing.

## Host and app checks

The MCP host must support form elicitation and show the augmented consent message to the user. Missing elicitation support is a setup failure; never substitute preauthorization to hide it. Tool names and exposure depend on the host. Discover them rather than assuming the server name alone makes direct tools available.

Use exactly one `cua.getApp(...)` or `cua.getState()` entry call on the first invocation of a fresh/reset session, and read its returned documentation. Use current AX state for actions and keep operations in the background. App-specific window/tab limitations must be established from observations on the target host.

Repository-level setup, environment variables, offline checks, and a manual validation checklist are in [docs/setup.md](../../../docs/setup.md).
