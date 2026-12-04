# Direção visual e contrato do frontend

**Revisão F2 — 26/10/2026.** O usuário autorizou ampliar a interface com Gestão, Cadastros e tema escuro no cabeçalho. A F1 operacional permanece; a ampliação usa o mesmo adaptador fictício em memória. [ADR híbrida](../adr/0001-arquitetura-hibrida.md).

## Acesso real — E2/E3, 27/10/2026

A entrada normal usa login real, com email/senha e opção de manter a sessão por 30 dias. Senha temporária exige troca; navegador novo aguarda aprovação com opção de atualizar status/sair. O administrador vê o grupo Administração com Funcionários e dispositivos, formulário inline para contas/cargos e ações confirmadas por sua senha. O header mostra nome/cargo reais e Sair, sem seletor de perfil. Labels, estados, foco, tema e reflow seguem os tokens existentes.

Contas e acessos persistem no PostgreSQL; a operação F2 continua demonstrativa e o banner distingue esses estados. O preview com seletor existe somente em desenvolvimento por `?demo=1`; o build de produção exige login..

## Público e identidade

Recepção no computador, lavador no celular e gestor nos indicadores. Nome provisório **Lava-jato**. Petróleo e verde, superfícies sóbrias e placa com largura estável. Ações e valores por extenso; estados sempre acompanhados de texto. Sem imagens decorativas, movimento gratuito ou menus que abrem páginas vazias.

## Navegação e telas

| Grupo à esquerda | Conteúdo |
| --- | --- |
| Operação | Pátio, Nova lavagem, Dashboard |
| Gestão | Faturamento, Financeiro, Relatórios |
| Cadastros | Clientes, Veículos, Lavadores, Serviços |

No computador e tablet acima de 700 px, sidebar à esquerda com rolagem própria. Até 700 px, atalhos inferiores de operação e botão **Menu** abrem painel esquerdo com os mesmos grupos. O painel contém foco, fecha por Escape, impede interação no fundo e devolve foco ao botão. A navegação marca a área atual; detalhe pertence ao Pátio. Cabeçalho mantém seletor de perfil demonstrativo e botão de tema no canto superior direito.

```mermaid
flowchart TD
    C[Cadastros: cliente e veiculo] --> N[Nova lavagem]
    S[Servicos e precos ativos] --> N
    N --> K[Checklist e revisao]
    K --> P[Patio]
    P --> D[Detalhe]
    L[Lavadores ativos] --> I[Iniciar]
    D --> I
    I --> F[Concluir e registrar duracao]
    F --> R[Recebimento manual integral]
    R --> G[Faturamento e financeiro]
    E[Despesa paga / cancelamento com motivo] --> G
    G --> RL[Relatorios por periodo e CSV]
    G --> DB[Dashboard]
    R -. integracao futura .-> IM[Fila e comprovante nao fiscal]
```

Cadastros oferecem criação, edição, busca e ativação/inativação. O formulário é inline, sem modal desnecessário. Rascunhos sobrevivem à mudança de área, somente na memória. Alterações no cliente/veículo vinculado devolvem Nova lavagem à primeira etapa e explicam a necessidade de conferir novamente. Serviços e preços de ordens já criadas permanecem históricos; recebimentos não se confundem com conclusão.

## Temas e tokens

Fonte de runtime: [styles.css](../../web/src/styles.css), com tokens documentados em [design-tokens.json](design-tokens.json). Todas as superfícies, formulários, estados, tabelas, sidebar e drawer usam cores semânticas. O tema escuro não aplica filtro de inversão. `color-scheme` acompanha o tema para controles nativos.

| Papel | Claro | Escuro |
| --- | --- | --- |
| Fundo | `#F5F7F4` | `#111D22` |
| Superfície | `#FFFFFF` | `#192A30` |
| Texto | `#172B32` | `#EBF3EF` |
| Texto secundário | `#52636B` | `#B4C5BE` |
| Ação | `#0F5B55` | `#91D8C2` |
| Texto sobre ação | `#FFFFFF` | `#102F2D` |
| Borda de campo | `#7A9087` | `#6E8D8E` |
| Foco | `#A35800` | `#FFD177` |

Preferência inicial acompanha o sistema. O botão alterna claro/escuro e grava somente `lava-jato-theme`; falha no armazenamento mantém a troca na sessão. Não se armazenam login, cadastros ou valores reais. `index.html` aplica a preferência antes do React para reduzir mudança de cor no carregamento.

Fonte Segoe UI/sistema, corpo e campos de 16 px, títulos de 24–28 px, números tabulares e placas destacadas. Espaços 4/8/12/16/24/32 px; controles de pelo menos 44 px. Foco com contorno próprio e margens de rolagem para manter botões visíveis acima da barra inferior.

## Responsividade, estados e acessibilidade

Alvos: 1440×900, 768×1024 e 375×812; reflow adicional a 320 px. Pátio em três colunas no desktop e lista filtrada no celular. Formulários e indicadores quebram de linha. Tabelas de gestão viram registros empilhados no celular; conteúdo longo quebra dentro da largura. Relatórios extensos podem usar rolagem da região, sem rolagem horizontal da página.

| Estado | Resposta |
| --- | --- |
| Carregamento | Texto, estrutura estável e `aria-busy` |
| Vazio / busca sem resultados | Explicação e próximo passo permitido |
| Erro | Texto, foco pertinente, rascunho preservado e nova tentativa |
| Parcial | Dados disponíveis mantidos; catálogo indisponível identificado |
| Sucesso | Região de status e dados atualizados no mesmo snapshot |
| Acesso restrito | Conteúdo não renderizado; seletor apenas demonstrativo |

Labels visíveis, HTML nativo, feedback textual e contraste nos dois temas. Duplo clique não atravessa início/conclusão nem desfaz inativação. Cancelar despesa exige motivo e conserva histórico. Filtrar período inválido preserva os resultados aplicados e leva foco à data inicial. CSV exporta os registros do filtro e neutraliza textos que poderiam ser fórmulas ([OWASP](https://github.com/OWASP/www-community/blob/master/pages/attacks/CSV_Injection.md)).

Capturas, axe e testes por teclado fazem parte da suíte E2E (`web/e2e`). Não se declara certificação WCAG, inspeção com leitor de tela ou homologação em telefone físico. A página estática `design-preview.html` registra a proposta F1 histórica; a prévia atual executável está em `web/`.

## Valores e evolução

Faturamento usa conclusões; recebido usa recebimentos; a receber consulta pagamentos de todo o histórico; saldo desconta somente despesas válidas, sem se apresentar como lucro. Datas inclusivas no calendário America/Maceio. Os números decorrem dos mesmos dados usados nos detalhes e relatórios.

Login, contas/cargos, autorização administrativa, sessões e dispositivos já usam API/banco na E2/E3. Persistência do domínio operacional, backup/restauração de produção, fila e impressão real continuam nas próximas fatias. O frontend é explicitamente demonstrativo, sem prometer funcionamento comercial offline. A homologação física da térmica Windows permanece pendente em E7. Metas, comissões, estoque e integrações financeiras precisam de regras próprias antes da implementação.
