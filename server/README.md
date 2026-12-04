# API (autenticação e administração)

ASP.NET Core Identity + EF Core + PostgreSQL 17. Implementa login, sessões, cargos, dispositivos e funcionários; operação financeira, pátio e cadastros do frontend ainda usam dados demonstrativos. Não há cadastro público nem bootstrap HTTP.

## Executar localmente

Na raiz do projeto, use o SDK .NET 10.0.403 e os scripts locais:

```sh
node scripts/configure-local.mjs
docker compose -f compose.auth.yml up -d
node scripts/api.mjs migrate
node scripts/api.mjs bootstrap
node scripts/api.mjs serve
```

`configure-local` gera configuração e credenciais aleatórias privadas em `.local/`. O script `api.mjs` carrega esses arquivos como dotenv, sem shell. **Não use `source .local/*.env`: connection strings contêm `;`.** O comando `bootstrap` lê `Bootstrap__Email`, `Bootstrap__Name` e `Bootstrap__Password`; a API normal não lê o arquivo de bootstrap. Credenciais iniciais ficam em `.local/acesso-inicial.txt`, nunca neste README. A senha precisa ter 7 a 128 caracteres, maiúscula, minúscula, número e símbolo.

A API escuta `http://localhost:5080` no ambiente Development fornecido pela configuração local. PostgreSQL escuta apenas `127.0.0.1:55432`. Por padrão, migrations são explícitas: iniciar o servidor não cria nem modifica o schema. `migrate` aplica as migrations oficiais geradas pelo EF; não usa `EnsureCreated`. A hospedagem pode habilitar a inicialização controlada descrita abaixo.

## Configuração e durabilidade

- `ConnectionStrings__DefaultConnection`: conexão PostgreSQL, obrigatória.
- `DataProtection__Provider`: `FileSystem` por padrão, ou `Postgres` para hospedagem com disco efêmero.
- `DataProtection__KeysPath`: diretório durável e privado, obrigatório no modo `FileSystem`. Proteja com permissões `0700` e acesso apenas ao usuário da API. Não remova ao reiniciar; a perda das chaves invalida os cookies existentes.
- `DataProtection__CertificateBase64` e `DataProtection__CertificatePassword`: PFX RSA com chave privada e sua senha, necessários no modo `Postgres`. O framework oficial persiste o XML na tabela `DataProtectionKeys`, criptografado com o certificado. Chave privada carregada com `EphemeralKeySet`; não grava keyring/certificado no disco. Certificado ausente, inválido ou sem chave privada impede inicialização. Guarde banco, certificado e senha com cópias protegidas.
- `ASPNETCORE_ENVIRONMENT=Development`: permite cookies sem Secure somente para HTTP de desenvolvimento. Em produção, HTTPS é obrigatório; somente GET `/api/health` aceita HTTP para a sonda interna e retorna status mínimo.
- `ASPNETCORE_URLS`: endereço de escuta, localmente configurado para loopback.
- `ForwardedHeaders__Enabled=true`: habilita leitura de `X-Forwarded-For`/`X-Forwarded-Proto` antes da verificação HTTPS, somente de `ForwardedHeaders__KnownProxies__0` (IP) ou `ForwardedHeaders__KnownNetworks__0` (CIDR) explicitamente configurados, além dos padrões locais do ASP.NET Core. Ambos os headers precisam ter a mesma quantidade de valores. `ForwardedHeaders__ForwardLimit` aceita 1–5, padrão 1. IPs de saída do provedor não comprovam os endereços de entrada. Listas vazias, CIDR irrestrito e a opção global `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true` são recusados.
- `Deployment__InitializeDatabase=true`: opt-in para aplicar migrations ao iniciar e criar o primeiro administrador, com as mesmas validações e lock transacional do comando `bootstrap`. Banco sem administrador exige `Bootstrap__Email`, `Bootstrap__Name` e `Bootstrap__Password`; banco que já tem administrador não precisa mais desses segredos e não sofre alteração de senha, conta ou aprovação inicial. Sem o flag, o servidor não migra nem cria conta.
- `ConnectionStrings__DefaultConnection` pode definir `Search Path=lava_jato` para instalação nova em schema privado. Identity, chaves e `__EFMigrationsHistory` respeitam o Search Path; não há alteração do schema padrão no modelo existente. Crie o schema com permissões restritas antes das migrations.

O [guia Render/Supabase](../docs/deployment/render-supabase.md) detalha os pré-requisitos de publicação, schema privado e desativação da Data API Supabase. Os arquivos de chave de desenvolvimento usam a proteção de acesso do sistema de arquivos, sem certificado de criptografia em repouso. 

Quando `wwwroot/index.html` existe no artefato publicado, a API serve o build React e suas rotas de navegação na mesma origem. URLs `/api` e arquivos ausentes continuam 404, sem fallback HTML. O CSP permite scripts/requests somente da própria origem, sem `unsafe-eval` ou scripts inline. `style-src 'unsafe-inline'` é uma compatibilidade temporária com larguras dinâmicas dos gráficos F2; deve ser removida quando esses estilos forem convertidos em classes ou outra estratégia CSP. A inicialização de tema é um arquivo externo.

O bootstrap cria exatamente um administrador com senha inicial obrigatória e uma única oportunidade de aprovar seu primeiro dispositivo. Tentativas posteriores do comando são recusadas. Cada novo navegador recebe uma credencial aleatória em cookie HttpOnly; o banco armazena apenas SHA-256 dessa credencial. O dispositivo fica pendente até aprovação. Dispositivo revogado não é reativado por login nem pela rota de aprovação: deve haver novo pareamento pendente.

Se o administrador perder seu navegador aprovado, ele pode entrar em um novo navegador, mantendo-o pendente. Um operador com acesso local ao servidor informa o ID pendente e executa explicitamente:

```sh
Device__Id='<ID do dispositivo pendente do administrador>' node scripts/api.mjs approve-device
```

Esse comando aprova somente um dispositivo pendente de administrador ativo e registra auditoria. Não reabre o bootstrap nem aceita um dispositivo já revogado. O ID pode ser lido por quem opera o banco ou na sessão pendente retornada pela API, sem copiar cookies. Nenhuma senha é argumento de CLI.

## Segurança da API

Todos os POST/PUT/DELETE/PATCH exigem antiforgery ASP.NET Core, inclusive login. Primeiro obtenha `/api/auth/csrf`; envie o `token` em `X-CSRF-Token`, junto aos cookies de mesma origem. Atualize o token após login, logout ou mudança de identidade. Erros previstos retornam `{ "message": "..." }`; credenciais e corpos não são registrados.

O cookie `lava.auth` é HttpOnly e SameSite Strict. Optar por lembrar cria expiração absoluta de 30 dias; sem optar, o cookie não tem atributo Expires e o servidor limita a sessão a 12 horas. Não há renovação deslizante. A cada pedido autenticado, o servidor consulta sessão, expiração, usuário ativo, SecurityStamp, cargo Identity e dispositivo/credencial no PostgreSQL. Nenhum cargo vem do cliente. O estado pending continua visível em `/auth/me`, sem acesso administrativo.

Trocar senha revoga todas as sessões e emite uma nova para o pedido atual, conservando expiração e opção de lembrar. Não aprova dispositivo pendente. Alterar cargo/ativação, redefinir senha ou revogar dispositivo invalida sessões anteriores. Ações administrativas exigem cargo admin, dispositivo aprovado, senha inicial trocada e confirmação da senha atual; a própria conta não pode ser desativada/rebaixada e o último administrador ativo é preservado. PostgreSQL advisory locks de transação serializam bootstrap, inscrição inicial e alterações administrativas.

Identity aplica hash de senha e lockout de 15 minutos após 5 falhas. O servidor também limita login a 20 pedidos por IP/15 minutos e API a 240 pedidos por IP/minuto, por processo. Contadores de lockout são duráveis; os limitadores de tráfego reiniciam com o processo. Cookies usam o keyring persistente; sessões, revogações, dispositivos e auditoria ficam no banco. Auditoria registra ações e IDs, sem senhas ou credenciais de dispositivo.

## Testes e manutenção

```sh
node scripts/api.mjs test --no-restore
dotnet restore server.Tests/LavaJato.Api.Tests.csproj --locked-mode
dotnet build server/LavaJato.Api.csproj --no-restore
dotnet tool restore
dotnet tool run dotnet-ef migrations has-pending-model-changes --project server
```

Use o binário instalado de `dotnet` se não estiver no PATH; `api.mjs` já o encontra. Para comandos EF, exporte a configuração por um carregador dotenv equivalente e defina `DOTNET_ROOT` para a instalação do SDK quando necessário. As versões e dependências transitivas estão fixadas nos `packages.lock.json`; ferramenta EF está em `.config/dotnet-tools.json`.

Os testes usam WebApplicationFactory e PostgreSQL real, sem SQLite/InMemory. Exigem banco com nome terminado em `_test` e criam/removem somente schemas aleatórios próprios. Cada fixture tem keyring isolado e TimeProvider controlado; a reinicialização usa o mesmo schema/keyring para validar cookies duráveis. A suíte também cobre keyring PostgreSQL criptografado sem disco, schema privado incluindo histórico EF, bootstrap no startup, IPs/CIDRs de proxy confiável, rejeição de headers de origem desconhecida, CSP e frontend/404 API. O usuário de teste precisa criar e remover schemas nesse banco. Não aponte a suíte ao banco principal.

A migration `20261029133518_PersistEncryptedDataProtectionKeys` é aditiva e cria somente `DataProtectionKeys`.

A suíte cobre migrations, bootstrap único, hash, CSRF, cookies, expiração/reinício, logout, lockout, cargos, funcionários, troca/redefinição de senha, aprovação/revogação e acesso direto à API.

Versões estáveis verificadas em 27/10/2026: [Identity EF 10.0.14](https://www.nuget.org/packages/Microsoft.AspNetCore.Identity.EntityFrameworkCore/10.0.14), [EF Design 10.0.14](https://www.nuget.org/packages/Microsoft.EntityFrameworkCore.Design/10.0.14), [Npgsql EF 10.0.3](https://www.nuget.org/packages/Npgsql.EntityFrameworkCore.PostgreSQL/10.0.3), [MVC Testing 10.0.14](https://www.nuget.org/packages/Microsoft.AspNetCore.Mvc.Testing/10.0.14), [xUnit v3 3.2.2](https://www.nuget.org/packages/xunit.v3/3.2.2), [Test SDK 18.11.0](https://www.nuget.org/packages/Microsoft.NET.Test.Sdk/18.11.0) e [runner 4.0.1](https://www.nuget.org/packages/xunit.runner.visualstudio/4.0.1).
