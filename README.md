# Sistema Lava-Jato

Sistema web de gestão para lava-jato: abertura de atendimentos, pátio de lavagens, cadastros, financeiro e controle de acesso por cargo (administrador, caixa e lavador).

> **Estado do projeto:** em desenvolvimento. Login, contas, cargos, dispositivos e sessões já usam API real com PostgreSQL. Pátio, lavagens, cadastros operacionais e financeiro ainda usam dados fictícios em memória, que reiniciam ao recarregar a página. Não há impressora real conectada nem processamento de pagamentos.

## Telas

| Pátio | Nova lavagem |
| --- | --- |
| ![Pátio com as lavagens aguardando, em andamento e prontas](screenshots/patio.png) | ![Abertura de uma nova lavagem em três etapas](screenshots/nova-lavagem.png) |

![Dashboard operacional com faturamento, recebido e a receber](screenshots/dashboard.png)


## Funcionalidades

- **Autenticação real:** ASP.NET Core Identity, cookies HttpOnly, proteção CSRF, bloqueio após tentativas falhas e sessão de 12 horas ou 30 dias (opção "Manter conectado").
- **Aprovação de dispositivos:** um navegador novo só acessa o sistema depois de aprovado por um administrador.
- **Cargos:** Administrador, Caixa e Lavador, verificados pelo servidor a cada requisição.
- **Administração:** criação de funcionários, troca de cargo, redefinição de senha e revogação de dispositivos.
- **Operação (demonstração):** pátio com filtros e busca, nova lavagem em três etapas com checklist, início e conclusão do serviço, recebimento manual.
- **Gestão (demonstração):** dashboard, faturamento, financeiro com despesas, relatórios com exportação CSV e cadastros de clientes, veículos, lavadores e serviços.
- **Tema claro e escuro.**

## Tecnologias

| Camada | Tecnologia |
| --- | --- |
| Frontend | React 19, TypeScript, Vite |
| API | ASP.NET Core (.NET 10), Identity, Entity Framework Core |
| Banco de dados | PostgreSQL 17 |
| Testes | Vitest, Testing Library, Playwright, xUnit |
| Publicação | Docker, Render e Supabase (preparado, ainda não publicado) |

## Estrutura do repositório

```text
server/        API ASP.NET Core (autenticação, administração, migrations)
web/           Aplicação React
scripts/       Scripts Node para configurar, migrar e iniciar a API local
infra/         Scripts SQL (bancos locais de desenvolvimento e schema privado do Supabase)
screenshots/   Capturas de tela usadas neste README
```

## Como executar localmente

### Requisitos

- Node.js 24.x
- SDK .NET 10.0.403
- Docker com Compose

### 1. Banco de dados e API

Na raiz do projeto:

```sh
node scripts/configure-local.mjs
docker compose -f compose.auth.yml up -d db
node scripts/api.mjs migrate
node scripts/api.mjs bootstrap
node scripts/api.mjs serve
```

- `configure-local` gera credenciais aleatórias em `.local/`, pasta ignorada pelo Git.
- `bootstrap` deve rodar **apenas na primeira instalação**. Ele cria o administrador inicial com senha aleatória em `.local/acesso-inicial.txt` e recusa uma segunda execução.
- Mantenha o terminal da API aberto. Se o SDK .NET não for encontrado, informe o executável em `LAVA_DOTNET`.
- Não use `source` nos arquivos `.env` de `.local/`, porque as connection strings contêm `;`.

### 2. Frontend

Em outro terminal:

```sh
cd web
npm ci
npm run dev
```

Abra **http://127.0.0.1:5173/**. A API escuta em `127.0.0.1:5080` e o banco em `127.0.0.1:55432`, sem exposição pública.

### 3. Primeiro acesso

1. Leia o email e a senha temporária em `.local/acesso-inicial.txt` e entre.
2. Troque a senha temporária. A nova senha precisa ter de 7 a 128 caracteres, com maiúscula, minúscula, número e símbolo.
3. Em **Administração → Funcionários e dispositivos**, use **Novo funcionário** para criar contas de caixa ou lavador.
4. O funcionário entra, troca a senha e aguarda a aprovação do navegador pelo administrador.

Detalhes de segurança, configuração de produção e recuperação do acesso estão no [README da API](server/README.md). O fluxo das telas e as regras dos valores financeiros estão no [README do frontend](web/README.md).

## Testes do frontend

Dentro de `web/`:

```sh
npm test
npm run test:coverage
npm run build
npm run test:e2e
```

Os testes E2E de autenticação exigem um ambiente QA isolado, criado por `scripts/configure-qa.mjs`, e não alteram o administrador principal.

## Fluxo de atendimento

```mermaid
flowchart TD
    A[Login em dispositivo autorizado] --> B[Caixa abre Nova lavagem]
    B --> C[Identifica cliente e veículo, escolhe serviços e registra o checklist]
    C --> D[Ordem aparece no Pátio]
    D --> E[Lavador inicia o serviço]
    E --> F[Lavador conclui e o sistema registra a duração]
    F --> G[Caixa registra o recebimento]
```

## Arquitetura e impressão

A arquitetura prevista é híbrida: aplicação e banco online, com um agente local autenticado no Windows para imprimir comandas e comprovantes não fiscais em impressora térmica. O agente de impressão ainda não foi implementado.

## Publicação

O projeto tem `Dockerfile` e `render.yaml` preparados para **Render + Supabase** (planos gratuitos), ainda sem publicação. Resumo:

1. No Supabase, crie o projeto, **desative a Data API** e execute `infra/supabase/private-schema.sql` para criar o schema privado `lava_jato`.
2. No Render, crie um Web Service Docker a partir deste repositório. O `render.yaml` define o health check `/api/health` e a porta 8080.
3. Preencha no painel do Render as variáveis marcadas como secretas no `render.yaml`: conexão do banco, certificado de proteção de dados e dados do primeiro administrador. Use `node scripts/prepare-deploy-certificate.mjs` para gerar o certificado.

Segredos ficam apenas no painel do provedor, nunca no repositório. As variáveis da API estão descritas no [README da API](server/README.md).

## Próximos passos

- Persistir pátio, lavagens, cadastros e financeiro na API e no banco.
- Implementar a fila de impressão e o agente local no Windows.
- Homologar a impressora térmica real.
- Publicar a aplicação.

## Documentação

- [API: login, sessões, funcionários e configuração](server/README.md)
- [Frontend: execução, fluxo e limites](web/README.md)
