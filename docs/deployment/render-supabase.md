# Hospedagem gratuita: Render + Supabase

Decisão confirmada em 29/10/2026: manter ASP.NET Core Identity, PostgreSQL e a arquitetura híbrida. O Supabase fornecerá somente o banco; não haverá troca para Supabase Auth. Frontend e API ficam na mesma origem HTTPS no Render. Agente de impressão continua futuro, local e somente com conexões de saída.

## Criar as contas

1. [GitHub](https://github.com/signup): criar conta e repositório privado vazio `sistema-lava-jato`. Guarde apenas a URL para informar depois; não compartilhe senha/token.
2. [Supabase](https://supabase.com/dashboard): entrar, criar organização Free e projeto Free. Guardar a senha do banco; o projeto pode levar alguns minutos para iniciar.
3. [Render](https://dashboard.render.com/): criar conta e workspace Hobby. Não contratar assinatura Pro. Depois que o código estiver no repositório, conectar o GitHub ao Render e escolher Web Service Free.


## Pré-requisitos de publicação

É necessário ter contas próprias Supabase/Render e um repositório GitHub/GitLab/Bitbucket acessível ao Render, ou um registro de imagem. O Dockerfile e o render.yaml são arquivos preparatórios; sua existência não significa que o sistema esteja online.

## Banco Supabase

1. Criar projeto **Free**, em região próxima da escolhida para a API. Guardar senha do banco em gerenciador privado.
2. Desativar **Data API**, pois o navegador usará exclusivamente a API .NET. Não utilizar chaves publishable/service_role no frontend.
3. Executar `infra/supabase/private-schema.sql` no SQL Editor antes das migrations. O schema `lava_jato` não deve constar em schemas expostos. As tabelas de Identity/sessões/chaves nunca devem ficar acessíveis pela API automática.
4. Copiar a conexão PostgreSQL pelo painel Connect. Para uma API persistente usar conexão direta quando houver IPv6 disponível, ou **Session pooler** (porta 5432) quando necessário IPv4. Não copiar parâmetros do transaction pooler sem validar as restrições de sessão.
5. Configurar no Render a variável secreta `ConnectionStrings__DefaultConnection` no formato Npgsql:

```text
Host=<host>;Port=5432;Database=postgres;Username=<usuario>;Password=<senha>;Search Path=lava_jato;SSL Mode=VerifyFull
```

Substituir campos pelo painel, incluindo usuário com referência do projeto no pooler. Não salvar valores reais em arquivo versionado. O certificado TLS do banco precisa ser validado; não habilitar Trust Server Certificate. Este procedimento cria um banco novo de hospedagem e não transfere automaticamente as contas locais. Se desejar conservar contas existentes, é preciso planejar migração de dados e das chaves locais separadamente.

## Render

Use o repositório no GitHub, sem enviar `.local/` ou arquivos de credenciais. No Render, conectar esse repositório e criar **Web Service**, runtime Docker, plano **Free** e workspace sem assinatura paga. Usar Dockerfile da raiz, health check `/api/health` e porta 8080. O Blueprint `render.yaml` não cria banco pago ou disco. Autodeploy está desativado para permitir revisão antes de publicar novas versões.

Antes de preencher os segredos, execute localmente `node scripts/prepare-deploy-certificate.mjs`. O gerador usa OpenSSL, preserva o certificado existente e escreve os valores privados em `.local/deployment/render-secrets.env`, ignorado pelo Git. Copie-os somente para o painel do Render; não para o repositório ou chat.

Variáveis secretas exigidas: conexão do banco; certificado PFX em base64 e senha do certificado para criptografar as chaves de sessão; email/nome/senha inicial do administrador. Nunca enviar esses segredos pelo chat. O certificado é de proteção de dados, não o certificado HTTPS do site.

Configurações: `DataProtection__Provider=Postgres`, `Deployment__InitializeDatabase=true` e `ForwardedHeaders__Enabled=true`. As redes/IPs de proxy confiáveis precisam ser confirmados para o serviço e preenchidos em `ForwardedHeaders__KnownNetworks__0` ou KnownProxies. **Não usar lista vazia com confiança irrestrita; não confundir IP de saída com proxy de entrada.** Sem essa confirmação, o encaminhamento HTTPS não está homologado. Preencher `AllowedHosts` com o domínio exato mostrado no painel Render, sem `https://` nem caminho (ex.: `nome-do-servico.onrender.com`), antes da publicação; não usar `*`.

Inicialização aplica a migration e cria o administrador apenas quando não existe administrador. Depois da primeira inicialização bem-sucedida, retirar as variáveis Bootstrap de produção e desativar InitializeDatabase; atualizações posteriores terão migração controlada. Reiniciar não deve trocar senha nem remover contas. Nenhum endpoint público de bootstrap é permitido.

## Validação antes de liberar

Verificar no domínio Render: HTTPS, cookie Secure/HttpOnly/SameSite, login, troca inicial, conta de funcionário/cargo, aprovação/revogação de navegador,401/403 e saída. Reiniciar o contêiner e confirmar que uma sessão persistente continua válida com o mesmo banco e certificado. Conferir que as tabelas privadas não são acessíveis pela Data API Supabase. Build de produção deve ignorar `?demo=1`.

As operações de pátio/lavagens/financeiro ainda são demonstração em memória. Esta implantação é inicialmente um ambiente de validação de login, sem impressão real. Não liberar como sistema comercial completo.

## Limites e recuperação

Render Free pode dormir após 15 minutos e perder todo arquivo local em reinício; dados e chaves devem ficar no PostgreSQL, nunca em SQLite ou keyring temporário. Supabase Free tem quotas e pode pausar com baixa atividade. Conferir limites e cobrança no painel, sem habilitar upgrades automáticos ou recursos pagos. Programar exportações seguras do banco; o Free não inclui a mesma política de backup automático dos planos pagos.

Guardar cópia segura do certificado e senha: perder esse material invalida o acesso às chaves persistidas e às sessões. Rollback deve manter banco/certificado e usar imagem anterior compatível. A migration é aditiva; não executar Down em banco com dados reais sem análise/backup. A sessão existente só sobreviverá se banco, certificado e application name continuarem compatíveis.

Fontes oficiais verificadas em 29/10/2026: [Render Free](https://render.com/docs/free), [Blueprint](https://render.com/docs/blueprint-spec), [Supabase PostgreSQL](https://supabase.com/docs/guides/database/connecting-to-postgres), [segurança Data API](https://supabase.com/docs/guides/api/securing-your-api), [DataProtection EF Core](https://learn.microsoft.com/aspnet/core/security/data-protection/implementation/key-storage-providers).
