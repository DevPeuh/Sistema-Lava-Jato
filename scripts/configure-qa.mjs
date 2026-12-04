import './configure-local.mjs';
import { readFile, writeFile, chmod } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = await readFile(join(root, '.local', 'api.env'), 'utf8');
if (!source.includes('Host=127.0.0.1;Port=55432;Database=lava_jato_auth;')) throw new Error('O QA automático exige a configuração PostgreSQL local isolada deste projeto.');
const file = join(root, '.local', 'e2e.env');
const password = () => `${randomBytes(20).toString('base64url')}!aA5`;
const text = source.replace('Database=lava_jato_auth;', 'Database=lava_jato_auth_e2e;')
  .replace(/DataProtection__KeysPath=.+/u, `DataProtection__KeysPath=${join(root, '.local', 'e2e-keys')}`)
  + `Bootstrap__Email=qa-admin@example.invalid\nBootstrap__Name=Administrador QA\nBootstrap__Password=${password()}\nLAVA_E2E_ADMIN_PASSWORD=${password()}\nLAVA_E2E_STAFF_PASSWORD=${password()}\nLAVA_E2E_STAFF_NEW_PASSWORD=${password()}\n`;
try { await writeFile(file, text, { flag: 'wx', mode: 0o600 }); }
catch (error) { if (error.code !== 'EEXIST') throw error; }
if (process.platform !== 'win32') await chmod(file, 0o600);
console.log('Configuração QA isolada preparada; credenciais e arquivo anterior preservados, sem exibir valores.');
