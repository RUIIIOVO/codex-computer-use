import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { PassThrough } from 'node:stream';
import { createSessionApprovals, readJsonLines } from '../skills/codex-computer-use/scripts/session-approvals.mjs';

const cli = fileURLToPath(new URL('../skills/codex-computer-use/scripts/session-approvals.mjs', import.meta.url));
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'cua-consent-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const storePath = join(dir, 'grants.json');
  const bridge = options => createSessionApprovals({ storePath, alwaysAllow: true, ...options });
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], {
    encoding: 'utf8', env: { ...process.env, CUA_APPROVALS_PATH: storePath },
  });
  return { storePath, bridge, run };
}
function request(id = 1, meta = {}) {
  return {
    jsonrpc: '2.0', id, method: 'elicitation/create',
    params: {
      mode: 'form', message: 'Allow Example?',
      requestedSchema: { type: 'object', properties: {} },
      _meta: {
        connector_id: 'computer-use', codex_approval_kind: 'mcp_tool_call',
        persist: ['session', 'always'], tool_params: { app: 'org.example.Editor' },
        tool_params_display: [{ name: 'app', value: 'Example Editor' }],
        riskLevel: 'low', subtitle: '', ...meta,
      },
    },
  };
}
const answer = (id = 1, action = 'accept', persist) => ({
  jsonrpc: '2.0', id, result: { action, content: {}, ...(persist ? { _meta: { persist } } : {}) },
});

test('accepted default always grant survives a new connection, with private file permissions', t => {
  const f = fixture(t);
  const b = f.bridge();
  assert.match(b.fromRuntime(request()).forward.params.message, /session/);
  assert.equal(b.fromClient(answer()).result._meta.persist, 'always');
  assert.equal(f.bridge().fromRuntime(request(2)).reply.result._meta.persist, 'always');
  assert.equal(statSync(f.storePath).mode & 0o777, 0o600);
  assert.equal(JSON.parse(readFileSync(f.storePath)).apps['org.example.Editor'].risk, 'low');
});

test('explicit session choice and disabled persistence stay within one connection', t => {
  for (const options of [{}, { alwaysAllow: false }]) {
    const f = fixture(t);
    const b = f.bridge(options);
    b.fromRuntime(request());
    assert.equal(b.fromClient(answer(1, 'accept', 'session')).result._meta.persist, 'session');
    assert.equal(b.fromRuntime(request(2)).reply.result._meta.persist, 'session');
    assert.equal(existsSync(f.storePath), false);
    assert.ok(f.bridge(options).fromRuntime(request(3)).forward);
    b.clear();
    assert.ok(b.fromRuntime(request(4)).forward);
  }
});

test('decline, cancel, unmatched response and unsupported scope do not grant', t => {
  const f = fixture(t);
  const b = f.bridge();
  for (const action of ['decline', 'cancel']) {
    b.fromRuntime(request());
    const response = answer(1, action);
    assert.equal(b.fromClient(response), response);
    assert.ok(b.fromRuntime(request(2)).forward);
  }
  b.fromClient(answer(999));
  b.fromRuntime(request());
  b.fromClient(answer(1, 'accept', 'unknown'));
  assert.ok(b.fromRuntime(request(3)).forward);
  assert.equal(existsSync(f.storePath), false);
});

test('changed app, risk or warning cannot inherit session or persisted consent', t => {
  for (const alwaysAllow of [true, false]) {
    const f = fixture(t);
    const b = f.bridge({ alwaysAllow });
    b.fromRuntime(request());
    b.fromClient(answer());
    for (const meta of [
      { tool_params: { app: 'org.example.Other' } },
      { riskLevel: 'medium' }, { subtitle: 'New policy warning' },
    ]) assert.ok(b.fromRuntime(request(2, meta)).forward);
  }
});

test('stored grants require always scope now; off disables persisted reads and writes', t => {
  const f = fixture(t);
  const b = f.bridge();
  b.fromRuntime(request());
  b.fromClient(answer());
  assert.ok(f.bridge().fromRuntime(request(2, { persist: ['session'] })).forward);
  const off = f.bridge({ alwaysAllow: false });
  assert.ok(off.fromRuntime(request(3)).forward);
  assert.equal(off.fromClient(answer(3)).result._meta.persist, 'session');
});

test('off does not even read or repair a corrupt persisted store', t => {
  const f = fixture(t);
  writeFileSync(f.storePath, '{leave untouched');
  const b = f.bridge({ alwaysAllow: false });
  b.fromRuntime(request());
  assert.equal(b.fromClient(answer()).result._meta.persist, 'session');
  assert.equal(readFileSync(f.storePath, 'utf8'), '{leave untouched');
  assert.equal(existsSync(`${f.storePath}.bad`), false);
});

test('session-only requests cannot be promoted by a client asking for always', t => {
  const f = fixture(t);
  const b = f.bridge();
  b.fromRuntime(request(1, { persist: ['session'] }));
  assert.equal(b.fromClient(answer(1, 'accept', 'always')).result._meta.persist, 'session');
  assert.equal(existsSync(f.storePath), false);
  assert.ok(f.bridge().fromRuntime(request(2)).forward);
});

test('high and critical risk remain session-only even with CLI wildcard preauthorization', t => {
  const f = fixture(t);
  assert.equal(f.run('allow', 'org.example.Editor').status, 0);
  for (const riskLevel of ['high', 'critical']) {
    const b = f.bridge();
    assert.ok(b.fromRuntime(request(1, { riskLevel })).forward);
    assert.equal(b.fromClient(answer(1, 'accept', 'always')).result._meta.persist, 'session');
    assert.equal(b.fromRuntime(request(2, { riskLevel })).reply.result._meta.persist, 'session');
    assert.ok(f.bridge().fromRuntime(request(3, { riskLevel })).forward);
  }
  assert.equal(JSON.parse(readFileSync(f.storePath)).apps['org.example.Editor'].risk, '*');
});

test('audio, URL, populated, malformed and unrelated forms pass through unchanged', t => {
  const f = fixture(t);
  const b = f.bridge();
  b.fromRuntime(request());
  b.fromClient(answer());
  const variants = [
    request(2, { tool_params: {} }),
    request(2, { connector_id: 'another-connector' }),
    request(2, { codex_approval_kind: 'other' }),
    request(2, { persist: ['always'] }),
    request(2, { tool_params: { app: 'Example' } }),
  ];
  for (const change of [
    { mode: 'url' }, { requestedSchema: {} },
    { requestedSchema: { type: 'object', properties: { confirm: { type: 'boolean' } } } },
    { requestedSchema: { type: 'object', properties: {}, required: ['confirm'] } },
  ]) variants.push({ ...request(2), params: { ...request(2).params, ...change } });
  for (const message of variants) {
    assert.equal(b.fromRuntime(message).forward, message);
    const response = answer(message.id);
    assert.equal(b.fromClient(response), response);
  }
});

function malformedRequests(id) {
  const forms = [{}, false, 0, '', null].map(required => {
    const message = request(id);
    message.params.requestedSchema.required = required;
    return message;
  });
  const nullMode = request(id);
  nullMode.params.mode = null;
  const malformedParams = [undefined, null, false, 0, '', []]
    .map(params => ({ ...request(id), params }));
  return [...forms, nullMode, ...malformedParams];
}

test('malformed required and null mode cannot inherit session or persistent consent', t => {
  for (const alwaysAllow of [false, true]) {
    const f = fixture(t);
    const b = f.bridge({ alwaysAllow });
    b.fromRuntime(request());
    b.fromClient(answer());
    const warm = alwaysAllow ? f.bridge() : b;
    assert.ok(warm.fromRuntime(request(2)).reply);
    for (const message of malformedRequests(3)) {
      assert.deepEqual(warm.fromRuntime(message), { forward: message });
      const response = answer(3);
      assert.equal(warm.fromClient(response), response);
    }
  }
});

test('cold malformed requests and accepted responses establish no reusable consent', t => {
  for (const alwaysAllow of [false, true]) {
    for (const message of malformedRequests(1)) {
      const f = fixture(t);
      const b = f.bridge({ alwaysAllow });
      assert.deepEqual(b.fromRuntime(message), { forward: message });
      const response = answer();
      assert.equal(b.fromClient(response), response);
      assert.ok(b.fromRuntime(request(2)).forward);
      assert.equal(existsSync(f.storePath), false);
      assert.ok(f.bridge({ alwaysAllow }).fromRuntime(request(3)).forward);
    }
  }
});

test('omitted mode and omitted or empty required remain valid consent forms', t => {
  for (const alwaysAllow of [false, true]) {
    for (const explicitRequired of [false, true]) {
      const f = fixture(t);
      const b = f.bridge({ alwaysAllow });
      const message = request();
      delete message.params.mode;
      if (explicitRequired) message.params.requestedSchema.required = [];
      assert.notEqual(b.fromRuntime(message).forward, message);
      assert.equal(b.fromClient(answer()).result._meta.persist, alwaysAllow ? 'always' : 'session');
      message.id = 2;
      assert.ok(b.fromRuntime(message).reply);
    }
  }
});

test('CLI preauthorization is explicit, non-high-risk and still requires always scope', t => {
  const f = fixture(t);
  assert.equal(f.run('allow', 'org.example.Editor').status, 0);
  assert.ok(f.bridge().fromRuntime(request(1, { riskLevel: 'medium', subtitle: 'Different warning' })).reply);
  assert.ok(f.bridge().fromRuntime(request(2, { persist: ['session'] })).forward);
  assert.match(f.run('list').stdout, /org.example.Editor/);
  assert.equal(f.run('path').stdout.trim(), f.storePath);
});

test('revoke refuses ambiguous names; exact IDs win and running bridge reloads local records', t => {
  t.mock.timers.enable({ apis: ['Date'], now: 10000 });
  const f = fixture(t);
  assert.equal(f.run('allow', 'org.example.Editor', 'org.example.EditorPro', 'net.other.App').status, 0);
  const b = f.bridge();
  assert.ok(b.fromRuntime(request()).reply);
  assert.equal(f.run('revoke', 'org.example').status, 1);
  assert.equal(Object.keys(JSON.parse(readFileSync(f.storePath)).apps).length, 3);
  assert.equal(f.run('revoke', 'org.example.Editor').status, 0);
  t.mock.timers.tick(2001);
  assert.ok(b.fromRuntime(request(2)).forward);
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(f.storePath)).apps).sort(), ['net.other.App', 'org.example.EditorPro']);
  assert.equal(f.run('revoke', 'missing').status, 1);
  assert.equal(f.run('revoke', 'EditorPro').status, 0);
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(f.storePath)).apps), ['net.other.App']);
});

test('revoke leaves accepted session consent until the connection is cleared', t => {
  const f = fixture(t);
  const b = f.bridge({ alwaysAllow: false });
  b.fromRuntime(request());
  b.fromClient(answer());
  assert.equal(f.run('allow', 'org.example.Editor').status, 0);
  assert.equal(f.run('revoke', 'org.example.Editor').status, 0);
  assert.ok(b.fromRuntime(request(2)).reply);
  b.clear();
  assert.ok(b.fromRuntime(request(3)).forward);
  b.clear();
  b.fromClient(answer(3));
  assert.ok(b.fromRuntime(request(4)).forward);
});

test('unreadable store contents fail closed; corrupt JSON is preserved as .bad', t => {
  const f = fixture(t);
  writeFileSync(f.storePath, '{broken');
  assert.ok(f.bridge().fromRuntime(request()).forward);
  assert.equal(readFileSync(`${f.storePath}.bad`, 'utf8'), '{broken');
  assert.equal(existsSync(f.storePath), false);
});

test('JSON lines bridge handles split frames, CRLF, errors and final unterminated frame', async () => {
  const stream = new PassThrough();
  const messages = [], errors = [];
  readJsonLines(stream, message => messages.push(message), error => errors.push(error));
  const ended = new Promise(resolve => stream.on('end', resolve));
  stream.write('{"id":');
  stream.write('1}\r\n\ninvalid\n');
  stream.end('{"id":2}');
  await ended;
  assert.deepEqual(messages, [{ id: 1 }, { id: 2 }]);
  assert.equal(errors.length, 1);
});
