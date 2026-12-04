# ADR-0001: Aplicação online com agente local de impressão

**Data:** 2026-10-23  
**Status:** accepted  
**Decisores:** responsável pelo projeto, com apoio técnico  
**Origem:** registro da decisão confirmada pelo usuário em 2026-10-23.

## Contexto

O lava-jato precisa acessar o mesmo sistema pelo computador do estabelecimento e por celulares autorizados, com login e permissões. Também precisa imprimir automaticamente comandas e comprovantes não fiscais em uma térmica local. O computador do estabelecimento usa Windows; o equipamento e seu driver ainda não foram identificados. Falhas de internet, agente ou impressora devem manter as ordens preservadas e as pendências visíveis, sem repetição automática de envios cujo resultado seja incerto.

## Decisão

A aplicação e o banco ficam online; o computador e os celulares acessam a aplicação por HTTPS, mediante login, autorização do dispositivo e permissões verificadas no servidor. Um agente local autenticado consome uma fila persistente e imprime na térmica por USB ou pela rede local, realizando somente conexões de saída. O funcionamento comercial totalmente offline, com sincronização posterior, fica adiado para uma versão futura.

### Estratégia de impressão

- Registrar a intenção de impressão na mesma transação do evento de negócio correspondente; o banco online é a fonte da fila persistente.
- Usar identificadores estáveis e restrições de unicidade para operações, documentos, trabalhos e vias, com idempotência de solicitações e confirmações.
- Consumir trabalhos mediante reserva e autorização de envio controladas no servidor. Reserva vencida não autoriza envio; uma tentativa já autorizada não é redistribuída automaticamente.
- Executar por interface desacoplada do driver. Validar o contrato em simulador antes de ligar regras de negócio a uma impressora específica; o caminho físico depende de homologação no Windows.
- Persistir no agente os dados mínimos de execução e de confirmação para reconciliar reinícios e falhas de conexão. O diário local não é um banco de atendimento offline.
- Reprocessar o mesmo trabalho automaticamente apenas quando houver certeza de que não começou uma submissão externa. Se puder ter ocorrido envio, manter resultado incerto, sem nova submissão automática.
- Exigir permissão, motivo, contenção da tentativa anterior e auditoria para reimpressão; emitir nova via identificada e vinculada ao documento original. Reimpressão não cria nova OS nem novo recebimento.
- Auditar eventos críticos, tentativas, resoluções, revogações e vias. Conservar os identificadores necessários à deduplicação mesmo quando o histórico for limpo segundo a retenção definida.

## Alternativas consideradas

### Aplicação e banco somente locais

- **Benefícios:** proximidade da impressora e possibilidade de operação interna sem internet, se projetada para isso.
- **Limitações:** acesso externo e pelo celular exige mecanismos adicionais; disponibilidade e recuperação dependem do computador e da rede do estabelecimento.
- **Motivo da rejeição:** limita o acesso externo centralizado solicitado e acrescenta manutenção de infraestrutura no estabelecimento.

### Aplicação exclusivamente online, com impressão apenas no navegador

- **Benefícios:** dados centralizados e pouca instalação local.
- **Limitações:** impressão pode depender de diálogo e permissões do navegador; não fornece o serviço automático com fila, inicialização no boot e recuperação exigidos.
- **Motivo da rejeição:** não resolve adequadamente a impressão automática na térmica local. Adicionar uma ponte local para satisfazer esse requisito corresponde à arquitetura híbrida adotada.

## Consequências

### Positivas

- Computador e celulares consultam os mesmos dados online, sob controle de acesso.
- Integração física concentrada em um agente de privilégio limitado; nenhuma publicação da impressora na internet.
- Ordem de serviço, recebimento e impressão têm estados independentes e rastreáveis.

### Negativas

- Exige instalação, configuração, atualização e suporte do agente no Windows.
- Novas operações de negócio dependem de internet no MVP; a fila já confirmada permanece preservada durante desconexões.
- Recursos e evidências do driver/impressora precisam ser homologados; alguns casos exigem conferência operacional.

### Riscos

- Aceitação pelo spooler não comprova necessariamente que o papel saiu. A aplicação não promete impressão física exatamente uma vez com qualquer térmica; mantém resultado incerto e resolução auditada quando faltar evidência. [Referência Microsoft](https://learn.microsoft.com/en-us/windows/win32/printdocs/job-info-2).
- Revogação de credencial ou ausência de heartbeat não desfaz bytes já enviados nem prova que um envio autorizado parou; verificar e conter a tentativa anterior antes de liberar nova via.
- O protótipo simulado valida o contrato e seus estados; não comprova USB/rede, impressão física, serviço de sistema ou recuperação real em produção.

## Segurança, backup e rollback

- **Acesso:** contas individuais, três perfis humanos, aprovação/revogação de dispositivos e autorização no servidor. Agente tem identidade própria, limitada à unidade/destino e aos endpoints necessários.
- **Menor privilégio:** serviço inicia com o Windows e roda com conta restrita. Elevação pode ser necessária para instalação; não é condição de execução diária. Segredos protegidos pelo mecanismo do sistema operacional e permissões locais.
- **Rede:** agente sem porta de escuta ou administração remota. Somente HTTPS de saída e conexão local com a impressora autorizada. Banco e portas de administração de infraestrutura não ficam públicos.
- **Backup:** backups automáticos do banco online, restauração ensaiada e política de retenção a definir antes de produção; metas de perda máxima e tempo de recuperação dependem do serviço contratado. Preservar/reconciliar diário local e fila.
- **Restauração:** pausar acessos/consumidores, reconciliar trabalhos que possam já ter sido enviados e invalidar ou revalidar sessões/dispositivos/credenciais restaurados. Não reenviar automaticamente uma impressão que reapareceu como pendente no backup.
- **Rollback:** pausar consumidores, retornar aplicações/agente a versões compatíveis e preservar OS, recebimentos, fila, auditoria e diário. Reconciliar tentativas em trânsito antes de reativar; não apagar histórico para recuperar o serviço.

## Evidências e pendências

- Arquitetura híbrida e Windows confirmados pelo usuário; cobrança ao finalizar, com abertura pelo caixa e início/conclusão por um lavador.
- Plano de etapas e descoberta inicial mantidos fora deste repositório.
- Modelo, driver, conexão e papel serão verificados na configuração/homologação física. Não é necessário ao usuário levantar todos esses detalhes para executar o simulador.
- Provedor online, orçamento, política de retenção, metas de recuperação e mecanismo final de distribuição/atualização do agente ainda serão definidos. Esta ADR não autoriza contratação ou publicação.
