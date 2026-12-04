import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const action = process.argv[2] ?? 'serve';
if (!['serve', 'migrate', 'bootstrap', 'approve-device', 'test'].includes(action)) throw new Error('Ação inválida. Use serve, migrate, bootstrap, approve-device ou test.');
const envFile = process.env.LAVA_ENV_FILE ? resolve(root, process.env.LAVA_ENV_FILE) : join(root, '.local', action === 'test' ? 'test.env' : 'api.env');
if (!existsSync(envFile)) throw new Error('Primeiro execute node scripts/configure-local.mjs e inicie o PostgreSQL.');
process.loadEnvFile(envFile);
if (action === 'bootstrap' && (!process.env.Bootstrap__Email || !process.env.Bootstrap__Password)) process.loadEnvFile(join(root, '.local', 'bootstrap.env'));
const installed = join(homedir(), '.local', 'share', 'lava-jato-dotnet', 'dotnet');
const dotnet = process.env.LAVA_DOTNET ?? (existsSync(installed) ? installed : 'dotnet');
const args = action === 'test'
  ? ['test', join(root, 'server.Tests'), ...process.argv.slice(3)]
  : ['run', '--project', join(root, 'server'), '--no-launch-profile', '--', ...(action === 'serve' ? [] : [action]), ...process.argv.slice(3)];
const child = spawn(dotnet, args, { cwd: root, env: { ...process.env, DOTNET_NOLOGO: '1', DOTNET_CLI_TELEMETRY_OPTOUT: '1' }, stdio: 'inherit', shell: false });
child.on('error', () => { console.error('Não foi possível iniciar o SDK .NET 10. Verifique a instalação ou LAVA_DOTNET.'); process.exitCode = 1; });
child.on('exit', (code) => { process.exitCode = code ?? 1; });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
