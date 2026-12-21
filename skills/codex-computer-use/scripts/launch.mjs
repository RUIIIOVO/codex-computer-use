import { spawn } from 'node:child_process';
import { access, readFile, readdir } from 'node:fs/promises';
import { constants } from 'node:fs';
import { homedir } from 'node:os';
import { join, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSessionApprovals, readJsonLines } from './session-approvals.mjs';

// Reuse the installed OpenAI runtime and its normal authentication unchanged.
const codexHome = process.env.CODEX_HOME || join(homedir(), '.codex');
const pluginRoot = join(codexHome, 'plugins/cache/openai-bundled/unified-computer-use');

async function resolveRuntime() {
  const versions = (await readdir(pluginRoot, { withFileTypes: true }))
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  const failures = [];
  for (const version of versions) {
    try {
      const configPath = join(pluginRoot, version, '.mcp.json');
      const config = JSON.parse(await readFile(configPath, 'utf8')).mcpServers?.cua_repl;
      if (!config || !isAbsolute(config.command) || !Array.isArray(config.args)) {
        throw new Error('Missing official cua_repl stdio definition');
      }
      await access(config.command, constants.X_OK);
      for (const arg of config.args) {
        if (isAbsolute(arg)) await access(arg, constants.R_OK);
        else if (arg.startsWith('file:')) await access(fileURLToPath(arg), constants.R_OK);
      }
      const env = { ...process.env, ...config.env, CUA_REPL_ENABLED_SURFACES: 'computer' };
      if (env.CUA_REPL_NODE_REPL_PATH) await access(env.CUA_REPL_NODE_REPL_PATH);
      if (!env.SKY_CUA_SERVICE_PATH) throw new Error('Missing SKY_CUA_SERVICE_PATH');
      await access(env.SKY_CUA_SERVICE_PATH);
      return { configPath, command: config.command, args: config.args, env };
    } catch (error) {
      failures.push(`${version}: ${error.message}`);
    }
  }
  throw new Error(`No usable installed OpenAI CUA runtime. ${failures.join('; ')}`);
}

try {
  const runtime = await resolveRuntime();
  if (process.argv.includes('--check')) {
    console.log(JSON.stringify({
      source: runtime.configPath,
      command: runtime.command,
      args: runtime.args,
      surfaces: runtime.env.CUA_REPL_ENABLED_SURFACES,
      service: runtime.env.SKY_CUA_SERVICE_PATH,
    }, null, 2));
  } else {
    const child = spawn(runtime.command, runtime.args, { env: runtime.env, stdio: ['pipe', 'pipe', 'inherit'] });
    const approvals = createSessionApprovals();
    const send = (stream, message) => stream.write(`${JSON.stringify(message)}\n`);
    const protocolError = error => {
      console.error(`Computer Use protocol error: ${error.message}`);
      child.kill('SIGTERM');
      process.exitCode = 1;
    };
    readJsonLines(process.stdin, message => send(child.stdin, approvals.fromClient(message)), protocolError);
    readJsonLines(child.stdout, message => {
      const routed = approvals.fromRuntime(message);
      if (routed.reply) send(child.stdin, routed.reply);
      else send(process.stdout, routed.forward);
    }, protocolError);
    process.stdin.on('end', () => child.stdin.end());
    child.stdin.on('error', error => {
      if (error.code !== 'EPIPE') protocolError(error);
    });
    process.stdout.on('error', () => child.kill('SIGTERM'));
    const handlers = new Map(['SIGINT', 'SIGTERM', 'SIGHUP'].map(signal => {
      const handler = () => child.kill(signal);
      process.on(signal, handler);
      return [signal, handler];
    }));
    child.once('error', error => {
      console.error(`Official Computer Use could not start: ${error.message}`);
      process.exitCode = 1;
    });
    child.once('close', (code, signal) => {
      approvals.clear();
      process.stdin.pause();
      for (const [name, handler] of handlers) process.off(name, handler);
      if (signal) process.kill(process.pid, signal);
      else process.exitCode = code ?? 1;
    });
  }
} catch (error) {
  console.error(`Codex Computer Use: ${error.message}`);
  process.exitCode = 1;
}
