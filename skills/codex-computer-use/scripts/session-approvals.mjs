// A host-side bridge for the official MCP app approval, with `session` and
// `always` scopes. Accepted app-access forms can grant access; CLI `allow` is
// separate, explicit local preauthorization. Native app policy (`getAppPolicy`)
// remains enforced by the official runtime.
import { mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const STORE_VERSION = 1;
const HIGH_RISK = new Set(['high', 'critical']);
const REREAD_MS = 2000;
const CLI = `node '${fileURLToPath(import.meta.url).replaceAll("'", "'\\''")}'`;

export function defaultStorePath() {
  const stateHome = process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state');
  return process.env.CUA_APPROVALS_PATH || join(stateHome, 'codex-computer-use', 'approved.json');
}

function readStore(path) {
  let raw;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error(`Computer Use approvals: 无法读取 ${path}（${error.message}），按空列表处理`);
    }
    return { version: STORE_VERSION, apps: {} };
  }
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.version !== STORE_VERSION || !parsed.apps || typeof parsed.apps !== 'object') {
      throw new Error('unexpected shape');
    }
    const apps = {};
    for (const [key, entry] of Object.entries(parsed.apps)) {
      if (typeof entry?.app !== 'string' || typeof entry?.risk !== 'string') continue;
      apps[key] = {
        app: entry.app,
        risk: entry.risk,
        warning: typeof entry.warning === 'string' ? entry.warning : '',
        displayName: typeof entry.displayName === 'string' ? entry.displayName : entry.app,
        approvedAt: typeof entry.approvedAt === 'string' ? entry.approvedAt : '',
      };
    }
    return { version: STORE_VERSION, apps };
  } catch (error) {
    // Self-healing: keep the broken file for inspection and start from empty rather than
    // failing every tool call with an approval error.
    try { renameSync(path, `${path}.bad`); } catch {}
    console.error(`Computer Use approvals: ${path} 无法解析（${error.message}），已重命名为 .bad 并重建`);
    return { version: STORE_VERSION, apps: {} };
  }
}

function writeStore(path, store) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(store, null, 2)}\n`, { mode: 0o600 });
  renameSync(tmp, path);
}

// The official policy module asks on every tool call, so this runs on the hot path.
// It must recognise exactly the app-access form and nothing else (the computer-audio
// approval shares connector_id and has no tool_params.app, so it falls through).
function appRequest(message) {
  const p = message.params;
  const meta = p?._meta;
  if (message.method !== 'elicitation/create' || !p || typeof p !== 'object' || Array.isArray(p) ||
      ('mode' in p && p.mode !== 'form') ||
      meta?.connector_id !== 'computer-use' || meta.codex_approval_kind !== 'mcp_tool_call' ||
      !Array.isArray(meta.persist) || !meta.persist.includes('session') ||
      p.requestedSchema?.type !== 'object' ||
      !p.requestedSchema.properties || typeof p.requestedSchema.properties !== 'object' ||
      Array.isArray(p.requestedSchema.properties) || Object.keys(p.requestedSchema.properties).length !== 0 ||
      ('required' in p.requestedSchema &&
        (!Array.isArray(p.requestedSchema.required) || p.requestedSchema.required.length !== 0)) ||
      typeof meta.tool_params?.app !== 'string' ||
      !meta.tool_params.app.includes('.') || typeof meta.riskLevel !== 'string') return null;
  const display = meta.tool_params_display?.find?.(item => item?.name === 'app')?.value;
  return {
    app: meta.tool_params.app,
    risk: meta.riskLevel,
    warning: meta.subtitle ?? '',
    displayName: typeof display === 'string' ? display : meta.tool_params.app,
    // `always` is only offered when the native service's policy allows persistent
    // approval for this app; high risk is refused here as a second gate.
    persistable: meta.persist.includes('always') && !HIGH_RISK.has(meta.riskLevel),
    // Include policy context so a changed risk or warning cannot inherit a grant.
    key: JSON.stringify([meta.connector_id, meta.tool_params.app, meta.riskLevel, meta.subtitle ?? '']),
  };
}

// A stored grant matches the same app at the same risk level and warning. An entry
// written by hand with `allow` stores risk "*" and matches any non-high-risk prompt.
function storedGrant(store, req) {
  const entry = store.apps[req.app];
  if (!entry) return null;
  if (entry.risk === '*') return HIGH_RISK.has(req.risk) ? null : entry;
  return entry.risk === req.risk && entry.warning === req.warning ? entry : null;
}

export function createSessionApprovals(options = {}) {
  const storePath = options.storePath ?? defaultStorePath();
  const alwaysAllow = options.alwaysAllow ??
    (process.env.CUA_ALWAYS_ALLOW ?? 'on').trim().toLowerCase() !== 'off';
  const approved = new Set();
  const pending = new Map();
  let store = alwaysAllow ? readStore(storePath) : { version: STORE_VERSION, apps: {} };
  let storeReadAt = Date.now();

  // Re-read at most every REREAD_MS so local record changes are picked up on
  // subsequent requests. This cannot clear consent cached by the native service.
  function currentStore() {
    if (Date.now() - storeReadAt >= REREAD_MS) {
      store = readStore(storePath);
      storeReadAt = Date.now();
    }
    return store;
  }

  function note(req) {
    if (req.persistable && alwaysAllow) {
      return `允许后，默认在本机记住对这个应用的授权；若客户端明确选择 session，则仅当前连接有效。\n撤销本地记录：${CLI} revoke ${req.app}`;
    }
    if (req.persistable) {
      return '允许后，在当前 Pi 会话内记住对这个应用的授权，不再为每次读取、点击或输入重复询问。会话结束后失效。';
    }
    return '允许后，在当前连接内记住对这个应用的授权，会话结束后失效。此请求不支持永久授权。';
  }

  function reply(id, persist) {
    return {
      jsonrpc: '2.0', id,
      result: {
        action: 'accept',
        content: { source: 'computer-use-persisted-state' },
        _meta: { persist },
      },
    };
  }

  return {
    fromRuntime(message) {
      const req = appRequest(message);
      if (!req) return { forward: message };
      if (approved.has(req.key)) return { reply: reply(message.id, 'session') };
      if (alwaysAllow && req.persistable && storedGrant(currentStore(), req)) {
        return { reply: reply(message.id, 'always') };
      }
      pending.set(message.id, req);
      return {
        forward: {
          ...message,
          params: { ...message.params, message: `${message.params.message ?? ''}\n\n${note(req)}` },
        },
      };
    },

    fromClient(message) {
      const req = pending.get(message.id);
      if (!req || message.method) return message;
      pending.delete(message.id);
      const requestedPersist = message.result?._meta?.persist;
      if (message.result?.action !== 'accept' ||
          (requestedPersist !== undefined && !['session', 'always'].includes(requestedPersist))) {
        approved.delete(req.key);
        return message;
      }
      let persist = 'session';
      if (req.persistable && alwaysAllow && requestedPersist !== 'session') {
        try {
          // A fresh-read merge reduces stale writes but is not a cross-process transaction.
          const fresh = readStore(storePath);
          fresh.apps[req.app] = {
            app: req.app,
            risk: req.risk,
            warning: req.warning,
            displayName: req.displayName,
            approvedAt: new Date().toISOString(),
          };
          writeStore(storePath, fresh);
          store = fresh;
          storeReadAt = Date.now();
          persist = 'always';
        } catch (error) {
          console.error(`Computer Use approvals: 写入 ${storePath} 失败（${error.message}），本次按会话授权处理`);
        }
      }
      if (persist === 'session') approved.add(req.key);
      return { ...message, result: { ...message.result, _meta: { ...message.result._meta, persist } } };
    },

    clear() { approved.clear(); pending.clear(); },
  };
}

export function readJsonLines(stream, consume, onError) {
  let buffer = '';
  stream.setEncoding('utf8');
  stream.on('data', chunk => {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, end).replace(/\r$/, '');
      buffer = buffer.slice(end + 1);
      if (!line.trim()) continue;
      try { consume(JSON.parse(line)); } catch (error) { onError(error); }
    }
  });
  stream.on('end', () => {
    if (!buffer.trim()) return;
    try { consume(JSON.parse(buffer)); } catch (error) { onError(error); }
  });
}

function usage() {
  console.log(`Computer Use 永久授权

  ${CLI} list
  ${CLI} allow <bundle-id> [...]     预先允许，任意非高风险风险等级
  ${CLI} revoke <bundle-id|名称> [...] 撤销本地记录（原生服务可能仍缓存授权）
  ${CLI} path                       打印存储路径

存储：${defaultStorePath()}
高风险或本次未提供 always 的请求不会使用永久授权。
allow 是显式本地预授权，并非运行时提示的用户同意；CUA_ALWAYS_ALLOW=off 禁用桥接器的永久授权读写，不影响管理 CLI。
revoke 仅删除本地记录；桥接器在后续请求时重新读取，最长约 2 秒，不会清除原生服务缓存。
原生策略（getAppPolicy）每次调用仍会执行，这里无法解除 denied / forbidden。`);
}

function main(argv) {
  const [command = 'list', ...rest] = argv;
  const storePath = defaultStorePath();
  const store = readStore(storePath);
  const entries = Object.values(store.apps);

  if (command === 'path') {
    console.log(storePath);
    return;
  }
  if (command === 'list') {
    if (!entries.length) {
      console.log(`没有永久授权的应用（${storePath}）`);
      return;
    }
    entries.sort((a, b) => a.app.localeCompare(b.app));
    const clip = (text, width) => (text.length > width ? `${text.slice(0, width - 1)}…` : text).padEnd(width);
    console.log(`已永久允许 ${entries.length} 个应用（${storePath}）`);
    for (const entry of entries) {
      const risk = entry.risk === '*' ? 'any' : entry.risk;
      const when = entry.approvedAt ? entry.approvedAt.slice(0, 10) : '-';
      const name = entry.displayName === entry.app ? '-' : entry.displayName;
      console.log(`  ${clip(entry.app, 34)}${clip(name, 20)}risk=${risk.padEnd(7)}${when}`);
    }
    return;
  }
  if (command === 'allow') {
    if (!rest.length) { usage(); process.exitCode = 2; return; }
    for (const app of rest) {
      store.apps[app] = { app, risk: '*', warning: '', displayName: app, approvedAt: new Date().toISOString() };
      console.log(`已允许 ${app}（任意非高风险等级）`);
    }
    writeStore(storePath, store);
    return;
  }
  if (command === 'revoke') {
    if (!rest.length) { usage(); process.exitCode = 2; return; }
    // Exact bundle id wins, then an exact display name, then a unique prefix or a
    // bundle-id segment, so `revoke Notes` reaches com.apple.Notes.
    const score = (entry, query) => {
      const q = query.toLowerCase();
      const app = entry.app.toLowerCase();
      const name = entry.displayName.toLowerCase();
      if (entry.app === query) return 3;
      if (app === q || name === q) return 2;
      if (app.startsWith(q) || name.startsWith(q)) return 1;
      if (app.endsWith(`.${q}`) || app.split('.').includes(q) || name.includes(q)) return 1;
      return 0;
    };
    let failed = false;
    for (const query of rest) {
      const scored = entries
        .map(entry => ({ entry, score: score(entry, query) }))
        .filter(item => item.score > 0);
      const best = Math.max(0, ...scored.map(item => item.score));
      const top = scored.filter(item => item.score === best).map(item => item.entry);
      if (top.length !== 1) {
        failed = true;
        const hint = top.length ? `候选：${top.map(entry => entry.app).join(', ')}` : '没有匹配的授权';
        console.error(`无法唯一确定 ${query}。${hint}`);
        continue;
      }
      delete store.apps[top[0].app];
      entries.splice(entries.indexOf(top[0]), 1);
      console.log(`已撤销 ${top[0].app}${top[0].displayName === top[0].app ? '' : `（${top[0].displayName}）`}`);
    }
    writeStore(storePath, store);
    if (failed) process.exitCode = 1;
    return;
  }
  usage();
  process.exitCode = 2;
}

if (process.argv[1]) {
  let isMain = false;
  try {
    isMain = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {}
  if (isMain) main(process.argv.slice(2));
}
