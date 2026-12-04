import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, writeFile, readFile, chmod } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, '.local', 'deployment');
await mkdir(dir, { recursive: true, mode: 0o700 });
const pfx = join(dir, 'data-protection.pfx');
const pass = join(dir, 'certificate-password.txt');
const key = join(dir, 'data-protection.key.pem');
const cert = join(dir, 'data-protection.cert.pem');
function openssl(args) {
  const result = spawnSync('openssl', args, { stdio: 'pipe', shell: false });
  if (result.status !== 0) throw new Error('OpenSSL não concluiu. Verifique a instalação e os arquivos privados; segredos não foram exibidos.');
}
if (!existsSync(pfx)) {
  if (existsSync(key) || existsSync(cert) || existsSync(pass)) throw new Error('Preparação anterior incompleta. Preserve os arquivos privados e revise antes de gerar outro certificado.');
  await writeFile(pass, randomBytes(32).toString('base64url'), { flag: 'wx', mode: 0o600 });
  openssl(['req', '-x509', '-newkey', 'rsa:3072', '-noenc', '-keyout', key, '-out', cert, '-days', '730', '-subj', '/CN=LavaJato-DataProtection']);
  openssl(['pkcs12', '-export', '-out', pfx, '-inkey', key, '-in', cert, '-passout', `file:${pass}`]);
}
if (!existsSync(pass)) throw new Error('Senha do certificado existente ausente. Não gere nova chave sobre a anterior.');
const output = join(dir, 'render-secrets.env');
await writeFile(output, `DataProtection__CertificateBase64=${(await readFile(pfx)).toString('base64')}\nDataProtection__CertificatePassword=${(await readFile(pass, 'utf8')).trim()}\n`, { mode: 0o600 });
if (process.platform !== 'win32') {
  await chmod(dir, 0o700);
  for (const file of [pfx, pass, key, cert, output]) if (existsSync(file)) await chmod(file, 0o600);
}
console.log('Certificado de proteção de sessões preparado em .local/deployment/. Valores não exibidos. Preserve o certificado e a senha entre implantações.');
