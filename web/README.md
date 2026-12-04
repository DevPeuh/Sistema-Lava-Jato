# Frontend do lava-jato

React + TypeScript + Vite. Login, contas/cargos e dispositivos usam a API Identity e PostgreSQL reais. O acesso normal exige login e aprovação do navegador. Pátio, lavagens, cadastros operacionais e financeiro ainda compartilham dados fictícios em memória, reiniciados ao recarregar. Não há processamento de pagamento ou impressão real.

## Inicialização

Primeiro inicie banco e API conforme o [README principal](../README.md) e [README da API](../server/README.md). Com Node.js 24.x e npm, dentro de `web/`, execute:

```sh
npm ci
npm run dev
```

Abra **http://127.0.0.1:5173/**. Porta estrita e acesso local. Para o build, execute `npm run build` e depois `npm run preview` (http://127.0.0.1:4173/). Esses comandos não publicam o projeto nem disponibilizam acesso remoto no estabelecimento.

## Acesso e contas

Use o email e a senha fornecidos pelo administrador. A senha temporária precisa ser trocada no primeiro acesso. Marque **Manter conectado por 30 dias** para persistir a sessão no navegador; a aplicação não salva a senha. A validade é absoluta e logout/bloqueio/troca de cargo ou senha/revogação de dispositivo invalidam os acessos correspondentes. Sem marcar, o cookie é de sessão e o servidor limita o acesso a 12 horas.

O administrador encontra **Administração → Funcionários e dispositivos** no menu esquerdo, onde cria contas, escolhe Administrador/Caixa/Lavador, altera ativação/cargo, redefine senha e aprova/revoga navegadores. Ações privilegiadas confirmam sua senha. Um funcionário com navegador novo fica pendente; o primeiro navegador do administrador inicial é aprovado uma única vez pelo bootstrap local.

O cargo no acesso real vem do servidor; o seletor de perfil não aparece. Produção usa cookies HttpOnly/Secure/SameSite Strict, CSRF e permissão verificada pela API. Nenhuma senha/token vai para localStorage ou sessionStorage. A preferência de tema é a única chave persistida pelo código da UI.

## Menu e fluxo operacional demonstrativo

No preview explícito de desenvolvimento `/?demo=1`, o perfil inicial é **Administrador**, para explorar todas as telas. No computador, o menu fica à esquerda. No celular, os atalhos de operação ficam embaixo; **Menu** abre o painel esquerdo com os mesmos grupos.

| Grupo | Áreas e ações |
| --- | --- |
| Operação | Pátio com busca/filtros; Nova lavagem em três etapas; Dashboard operacional e financeiro |
| Gestão | Faturamento por período; Financeiro com recebimentos/despesas; Relatórios de lavagens, recebimentos e despesas com exportação CSV |
| Cadastros | Clientes, Veículos, Lavadores e Serviços: criar, editar, buscar, ativar e inativar |
| Administração (acesso real) | Funcionários e dispositivos, somente administrador aprovado |

1. Cadastre cliente e veículo, relacionando ambos quando necessário. Cadastre os serviços/preços e os lavadores.
2. Em **Nova lavagem**, use os cadastros ou informe placa/modelo e nome opcional. Selecione serviços ativos e registre explicitamente o checklist.
3. Confirme e encontre a placa no **Pátio**. Campos e etapa permanecem ao navegar antes da confirmação; salvar com sucesso limpa o rascunho. Edição de cadastro vinculado exige conferir os dados atualizados novamente.
4. Escolha **Lavador** no perfil de demonstração, abra o atendimento, selecione o responsável ativo e inicie. Concluir exige uma ação independente; duplo clique em iniciar não conclui.
5. Após concluir, escolha **Caixa** ou **Administrador**. No detalhe, informe Dinheiro/Pix/Cartão e confirme o **recebimento integral manual**. Não há cobrança externa ou captura de dados de cartão. Repetição na mesma sessão não gera dois recebimentos para a lavagem.
6. Em **Financeiro**, registre despesas pagas. Cancelar exige motivo e mantém o lançamento no histórico. Em **Relatórios**, selecione tipo/período e baixe o CSV correspondente.
7. Use o botão no canto superior direito para alternar claro/escuro. Sem preferência anterior, segue o tema do sistema.

Alterar o catálogo afeta novas lavagens; serviços e preços das ordens existentes ficam preservados. Lavadores iniciados mantêm o nome histórico. Rascunhos de cadastro, despesa e cancelamento sobrevivem à navegação na sessão, sem gravar dados do cliente no armazenamento do navegador.

## Leitura dos valores

- **Faturamento:** soma dos serviços de lavagens concluídas no período, pela data de conclusão.
- **Recebido:** recebimentos registrados no período, pela data do recebimento.
- **A receber:** lavagens concluídas no período sem recebimento em todo o histórico.
- **Despesas válidas:** despesas pagas no período, excluindo canceladas do cálculo e preservando-as na consulta.
- **Saldo de caixa:** recebido menos despesas válidas. Não representa lucro, conciliação bancária ou fechamento de caixa.

Datas inclusivas no calendário `America/Maceio`. Valores individuais de R$ 0,01 a R$ 999.999,99, calculados com centavos inteiros. Não há pagamento parcial, desconto, estorno ou meta comercial presumidos. Relatórios de lavagens usam a data de **entrada**, conforme explicado na tela. CSV neutraliza fórmulas nos textos; use dados fictícios nesta demonstração.

## Perfis e limites

Administrador vê todas as áreas; Caixa abre/consulta lavagens, cadastra clientes/veículos e registra recebimentos; Lavador vê a operação e inicia/conclui sem preços. Contas/cargos/sessões já são reais. Os dados e fluxos operacionais continuam demonstrativos. Somente no preview de desenvolvimento existe o seletor de perfil; o build de produção não permite esse preview por query string. A API exige administrador, senha pessoal e dispositivo aprovado para gerenciar contas. A impressora depende do agente autenticado e da homologação Windows, previstos na ADR; nenhuma tela desta entrega emite papel.

## Cenários de QA

| URL | Estado |
| --- | --- |
| `/` | Login real e restauração de sessão |
| `/?demo=1` | Preview DEV com nove atendimentos e cadastros fictícios |
| `/?demo=1&scenario=empty` | Pátio vazio para construir o fluxo do início |
| `/?demo=1&scenario=loading` | Carregamento por 1,5 segundo |
| `/?demo=1&scenario=error` | Primeira leitura falha; Tentar novamente recupera |
| `/?demo=1&scenario=partial` | Pátio preservado com catálogo indisponível |
| `/?demo=1&scenario=permission` | Acesso indisponível sem expor ordens/formulários |

## Verificações e estrutura

Execute separadamente:

```sh
npm test
npm run test:coverage
npm run build
npm run test:e2e
```

E2E gera o build e usa Google Chrome instalado, em 1440×900, 768×1024 e 375×812, com reflow adicional a 320 px. Verifica fluxos completos, temas, teclado, permissões demonstrativas, CSV, ausência de overflow e axe. Não equivale a certificação WCAG ou teste em celular físico.

- `src/auth/`: cliente HTTP com CSRF, login, troca de senha, acesso pendente e administração.
- `src/main.tsx`: AuthGate no acesso normal e preview DEV explícito.
- `src/App.tsx`: composição e snapshot operacional demonstrativo compartilhado.
- `src/types.ts`, `management-types.ts`: contratos da porta `WashRepository`.
- `src/demo-repository.ts`: adaptador em memória, catálogos e operações auditadas; chave de operação válida somente nesta sessão.
- `src/model.ts`, `finance.ts`: validações, duração, calendário, seletores financeiros e CSV.
- `src/Navigation.tsx`, `ThemeToggle.tsx`, `styles.css`, `management.css`: navegação, temas e tokens.
- `src/CatalogPage.tsx`, `RevenuePage.tsx`, `FinancePage.tsx`, `ReportsPage.tsx`, `PaymentPanel.tsx`: áreas de gestão.

As próximas integrações devem substituir o adaptador operacional pela API, usando o ator já autenticado e acrescentando transações, idempotência persistente, controle concorrente e auditoria do domínio. Não transportar as garantias temporárias desta demonstração para produção.
