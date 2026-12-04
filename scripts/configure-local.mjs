import { mkdir, readFile, writeFile, chmod } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const local = join(root, '.local');
await mkdir(local, { recursive: true, mode: 0o700 });
const privateWrite = async (name, text) => {
  try { await writeFile(join(local, name), text, { flag: 'wx', mode: 0o600 }); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
};
await privateWrite('postgres.env', `POSTGRES_USER=lava_jato\nPOSTGRES_PASSWORD=${randomBytes(32).toString('base64url')}\nPOSTGRES_DB=lava_jato_auth\n`);
const postgres = await readFile(join(local, 'postgres.env'), 'utf8');
const password = postgres.match(/^POSTGRES_PASSWORD=(.+)$/m)?.[1];
if (!password) throw new Error('A configuração local do PostgreSQL está incompleta.');
for (const [name, database] of [['api.env', 'lava_jato_auth'], ['test.env', 'lava_jato_auth_test']]) {
  await privateWrite(name, `ConnectionStrings__DefaultConnection=Host=127.0.0.1;Port=55432;Database=${database};Username=lava_jato;Password=${password}\nASPNETCORE_ENVIRONMENT=Development\nASPNETCORE_URLS=http://127.0.0.1:5080\nDataProtection__KeysPath=${join(local, 'keys')}\n`);
}
await privateWrite('bootstrap.env', `Bootstrap__Email=admin@lavajato.local\nBootstrap__Name=Administrador\nBootstrap__Password=${randomBytes(20).toString('base64url')}!aA5\n`);
const bootstrap = await readFile(join(local, 'bootstrap.env'), 'utf8');
const initialPassword = bootstrap.match(/^Bootstrap__Password=(.+)$/m)?.[1];
const email = bootstrap.match(/^Bootstrap__Email=(.+)$/m)?.[1];
if (!initialPassword || !email) throw new Error('A configuração do administrador inicial está incompleta.');
await privateWrite('acesso-inicial.txt', `Acesso inicial local — troque a senha no primeiro login.\nEmail: ${email}\nSenha temporária: ${initialPassword}\n\nUsar http://127.0.0.1:5173/ com API e banco iniciados.\nArquivo privado: não versionar nem compartilhar.\n`);
if (process.platform !== 'win32') {
  await chmod(local, 0o700);
  for (const name of ['postgres.env', 'api.env', 'test.env', 'bootstrap.env', 'acesso-inicial.txt']) await chmod(join(local, name), 0o600);
}
console.log('Configuração de desenvolvimento preparada em .local/. Arquivos existentes preservados; segredos não exibidos.');
