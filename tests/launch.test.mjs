import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const launcher = fileURLToPath(new URL('../skills/codex-computer-use/scripts/launch.mjs', import.meta.url));
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'cua-launch-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const root = join(dir, 'plugins/cache/openai-bundled/unified-computer-use');
  mkdirSync(root, { recursive: true });
  const marker = join(dir, 'runtime-started');
  const approvalsPath = join(dir, 'must-not-read-or-write.json');
  // The normal approval reader repairs corrupt JSON. --check must leave it alone.
  writeFileSync(approvalsPath, '{synthetic corrupt consent data');
  const fakeRuntime = join(dir, 'fake-runtime.mjs');
  writeFileSync(fakeRuntime, `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(marker)}, 'unexpected');`);
  const config = {
    command: process.execPath, args: [fakeRuntime],
    env: { CUA_REPL_NODE_REPL_PATH: fakeRuntime, SKY_CUA_SERVICE_PATH: fakeRuntime },
  };
  function version(name, value = config) {
    const path = join(root, name);
    mkdirSync(path);
    writeFileSync(join(path, '.mcp.json'), JSON.stringify({ mcpServers: { cua_repl: value } }));
    return join(path, '.mcp.json');
  }
  function check() {
    return spawnSync(process.execPath, [launcher, '--check'], {
      encoding: 'utf8', env: {
        ...process.env, CODEX_HOME: dir, CUA_APPROVALS_PATH: approvalsPath,
        CUA_REPL_NODE_REPL_PATH: '', SKY_CUA_SERVICE_PATH: '',
      },
    });
  }
  return { dir, root, marker, config, version, check };
}

test('--check selects newest usable version numerically, enables computer and never runs it', t => {
  const f = fixture(t);
  f.version('2.9');
  const expected = f.version('2.10');
  f.version('2.11', { ...f.config, command: join(f.dir, 'missing-node') });
  const before = readdirSync(f.dir, { recursive: true }).sort();
  const result = f.check();
  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.source, expected);
  assert.equal(output.surfaces, 'computer');
  assert.equal(output.command, process.execPath);
  assert.equal(existsSync(f.marker), false);
  assert.deepEqual(readdirSync(f.dir, { recursive: true }).sort(), before);
});

test('--check fails clearly for missing or unusable synthetic installations', t => {
  const f = fixture(t);
  assert.equal(f.check().status, 1);
  f.version('1', { ...f.config, command: 'relative-node' });
  let result = f.check();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Missing official cua_repl stdio definition/);
  f.version('2', { ...f.config, env: {} });
  result = f.check();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Missing SKY_CUA_SERVICE_PATH/);
  assert.equal(existsSync(f.marker), false);
});

test('accepts current node_repl option arguments without a legacy node path', t => {
  const f = fixture(t);
  const currentConfig = {
    command: process.execPath,
    args: ['--require-browser-access'],
    env: { SKY_CUA_SERVICE_PATH: f.config.env.SKY_CUA_SERVICE_PATH },
  };
  const expected = f.version('26.1120.50957', currentConfig);
  const result = f.check();
  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.source, expected);
  assert.deepEqual(output.args, ['--require-browser-access']);
  assert.equal(output.surfaces, 'computer');
  assert.equal(existsSync(f.marker), false);
});
