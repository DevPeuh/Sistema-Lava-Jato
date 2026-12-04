# API do Sistema Lava-Jato

API em **ASP.NET Core (.NET 10)** com Identity, Entity Framework Core e PostgreSQL 17. Ela cuida de login, sessões, cargos, funcionários e aprovação de dispositivos.

Pátio, lavagens, cadastros operacionais e financeiro do frontend ainda usam dados de demonstração e não passam por esta API. Não existe cadastro público: as contas são criadas pelo administrador.

## Sumário

- [Executar localmente](#executar-localmente)
- [Configuração](#configuração)
- [Autenticação e dispositivos](#autenticação-e-dispositivos)
- [Segurança](#segurança)
- [Publicação em produção](#publicação-em-produção)
- [Manutenção](#manutenção)

## Executar localmente

Requisitos: SDK .NET 10.0.403, Node.js 24.x e Docker com Compose. Na raiz do projeto:

```sh
node scripts/configure-local.mjs                 # gera configuração e credenciais em .local/
docker compose -f compose.auth.yml up -d db      # sobe o PostgreSQL
node scripts/api.mjs migrate                     # aplica as migrations
node scripts/api.mjs bootstrap                   # cria o administrador inicial (só na primeira vez)
node scripts/api.mjs serve                       # inicia a API
```

| Item | Valor |
| --- | --- |
| API | `http://localhost:5080` |
| PostgreSQL | `127.0.0.1:55432` (somente local) |
| Credenciais do administrador | `.local/acesso-inicial.txt` |

Observações:

- A pasta `.local/` é privada e ignorada pelo Git. Nunca versione credenciais.
- `bootstrap` cria um único administrador, com senha temporária obrigatória a trocar, e recusa uma segunda execução. Ele lê `Bootstrap__Email`, `Bootstrap__Name` e `Bootstrap__Password`.
- Não use `source .local/*.env`: as connection strings contêm `;`. O script `api.mjs` carrega os arquivos sem passar pelo shell.
- Se o SDK .NET não estiver no `PATH`, informe o executável em `LAVA_DOTNET`.
- Iniciar o servidor não altera o schema. As migrations são aplicadas por `migrate`, com as migrations oficiais do EF (sem `EnsureCreated`).

## Configuração

| Variável | Descrição |
| --- | --- |
| `ConnectionStrings__DefaultConnection` | Conexão PostgreSQL. Obrigatória. Aceita `Search Path=lava_jato` para usar um schema privado. |
| `ASPNETCORE_ENVIRONMENT` | `Development` permite cookies sem `Secure` apenas em HTTP local. Em produção, HTTPS é obrigatório. |
| `ASPNETCORE_URLS` | Endereço de escuta. Localmente fica em loopback. |
| `DataProtection__Provider` | `FileSystem` (padrão) ou `Postgres`, indicado para hospedagem com disco efêmero. |
| `DataProtection__KeysPath` | Diretório privado e durável das chaves, obrigatório no modo `FileSystem`. |
| `DataProtection__CertificateBase64` | Certificado PFX (RSA, com chave privada) em base64. Obrigatório no modo `Postgres`. |
| `DataProtection__CertificatePassword` | Senha do certificado PFX. |
| `ForwardedHeaders__Enabled` | Habilita `X-Forwarded-For` e `X-Forwarded-Proto` de proxies confiáveis. |
| `ForwardedHeaders__KnownProxies__0` / `ForwardedHeaders__KnownNetworks__0` | IP ou CIDR do proxy confiável. |
| `ForwardedHeaders__ForwardLimit` | De 1 a 5. Padrão 1. |
| `Deployment__InitializeDatabase` | Com `true`, aplica as migrations ao iniciar e cria o primeiro administrador. |

### Chaves de sessão (Data Protection)

As chaves protegem os cookies de sessão. Perdê-las invalida todas as sessões.

- **`FileSystem`:** guarde as chaves em um diretório com permissão `0700`, acessível só ao usuário da API, e não o apague ao reiniciar.
- **`Postgres`:** o XML das chaves fica na tabela `DataProtectionKeys`, criptografado com o certificado informado. A chave privada é carregada em memória e nada é gravado em disco. Certificado ausente, inválido ou sem chave privada impede a inicialização. Faça cópias protegidas do banco, do certificado e da senha.

### Proxy reverso

Com `ForwardedHeaders__Enabled=true`, a API só confia nos proxies listados em `KnownProxies` ou `KnownNetworks`, além dos padrões locais do ASP.NET Core. Os dois cabeçalhos precisam ter a mesma quantidade de valores. Listas vazias, CIDR irrestrito e `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true` são recusados.

## Autenticação e dispositivos

1. O administrador inicial é criado pelo `bootstrap`, com senha temporária. A senha nova precisa ter de 7 a 128 caracteres, com maiúscula, minúscula, número e símbolo.
2. Cada navegador novo recebe uma credencial aleatória em cookie HttpOnly. O banco guarda apenas o SHA-256 dessa credencial.
3. O dispositivo fica **pendente** até um administrador aprovar. O primeiro navegador do administrador inicial é aprovado uma única vez pelo `bootstrap`.
4. Um dispositivo revogado não volta por login nem pela rota de aprovação. É preciso um novo pareamento, que também fica pendente.

### Recuperar o acesso do administrador

Se o administrador perder seu navegador aprovado, ele entra por um navegador novo, que fica pendente. Quem tem acesso local ao servidor aprova esse dispositivo informando o ID:

```sh
Device__Id='<ID do dispositivo pendente>' node scripts/api.mjs approve-device
```

O comando aprova só um dispositivo pendente de administrador ativo, registra auditoria e não reabre o `bootstrap`. Nenhuma senha é passada como argumento.

## Segurança

**Requisições**

- Todo POST, PUT, PATCH e DELETE exige token antiforgery, inclusive o login. Obtenha o token em `GET /api/auth/csrf`, envie-o no cabeçalho `X-CSRF-Token` e renove-o após login, logout ou mudança de identidade.
- Erros previstos retornam `{ "message": "..." }`. Senhas e corpos de requisição não são registrados.
- Limites por processo e por IP: 20 tentativas de login a cada 15 minutos e 240 requisições por minuto na API. Esses contadores reiniciam com o processo.

**Sessões**

- O cookie `lava.auth` é HttpOnly e SameSite Strict.
- Com "Manter conectado", a sessão expira em 30 dias. Sem a opção, o cookie é de sessão e o servidor limita o acesso a 12 horas. Não há renovação deslizante.
- A cada requisição autenticada o servidor consulta no PostgreSQL a sessão, a expiração, o usuário ativo, o `SecurityStamp`, o cargo e o dispositivo. Nenhum cargo vem do cliente.
- Trocar a senha revoga todas as sessões e abre uma nova para a requisição atual. Alterar cargo ou ativação, redefinir senha e revogar dispositivo também invalidam as sessões anteriores.

**Contas**

- Identity aplica hash de senha e bloqueia a conta por 15 minutos após 5 falhas.
- Ações administrativas exigem cargo de administrador, dispositivo aprovado, senha inicial já trocada e confirmação da senha atual.
- A própria conta não pode ser desativada nem rebaixada, e o último administrador ativo é sempre preservado. Locks transacionais do PostgreSQL serializam essas alterações.
- A auditoria registra ações e IDs, sem senhas nem credenciais de dispositivo.

## Publicação em produção

- A API serve o build React (`wwwroot/index.html`) na mesma origem. URLs `/api` e arquivos inexistentes retornam 404, sem fallback para HTML.
- O CSP permite scripts e requisições apenas da própria origem, sem `unsafe-eval` e sem scripts inline. `style-src 'unsafe-inline'` permanece temporariamente por causa das larguras dinâmicas dos gráficos.
- Em produção, somente `GET /api/health` aceita HTTP, para a sonda interna, e retorna um status mínimo.
- Com `Deployment__InitializeDatabase=true`, a API aplica as migrations ao iniciar e cria o primeiro administrador, com as mesmas validações do `bootstrap`. Em um banco que já tem administrador, os segredos `Bootstrap__*` não são usados e nada é alterado. Sem a variável, o servidor não migra nem cria conta.
- Para um schema privado (`Search Path=lava_jato`), crie o schema com permissões restritas antes das migrations:

```sql
CREATE SCHEMA IF NOT EXISTS lava_jato;
REVOKE ALL ON SCHEMA lava_jato FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA lava_jato
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA lava_jato
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;
```

Não adicione `lava_jato` aos schemas expostos do Supabase.
- Em Supabase, desative a Data API: o navegador usa apenas esta API.

O `Dockerfile` e o `render.yaml` na raiz preparam a publicação no Render. As variáveis secretas são preenchidas no painel do provedor.

## Manutenção

```sh
dotnet restore server/LavaJato.Api.csproj --locked-mode
dotnet build server/LavaJato.Api.csproj --no-restore
dotnet tool restore
dotnet tool run dotnet-ef migrations has-pending-model-changes --project server
```

- As versões dos pacotes estão fixadas em `packages.lock.json`. A ferramenta do EF está em `.config/dotnet-tools.json`.
- A migration `PersistEncryptedDataProtectionKeys` é aditiva e cria apenas a tabela `DataProtectionKeys`.
- Para comandos do EF, exporte a configuração por um carregador dotenv equivalente ao do `api.mjs` e defina `DOTNET_ROOT` quando necessário.
