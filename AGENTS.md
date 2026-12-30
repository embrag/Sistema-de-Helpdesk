# Manutenção do Helpdesk

Quando o usuário solicitar a equipe de agentes, atribua a coordenação a `techlead`. As definições estão em `.codex/agents/`. Não inicie agentes adicionais para uma pergunta simples ou uma tarefa individual.

## Coordenação

1. O Tech Lead registra o escopo, reproduz o problema e distribui o diagnóstico entre `gestor_ti` e `arquiteto`. Cada hipótese deve indicar uma observação que permita confirmá-la ou descartá-la.
2. O Tech Lead atribui cada arquivo a um único responsável entre `backend`, `frontend` e `banco`. Mudanças que se cruzam em App.tsx, firebase.ts ou firestore.rules precisam de uma ordem de integração.
3. `qa` verifica as correções e os cenários que já funcionavam. `seguranca` revisa de forma independente os controles de acesso com dados sintéticos. Nenhum dos dois deve aprovar uma mudança com base apenas na descrição de quem a implementou.
4. O Tech Lead integra as alterações, revisa o diff final e informa os efeitos, os testes executados e o que continua pendente. Execute os papéis em rodízio quando não houver vagas simultâneas. Se o ambiente limitar a delegação aninhada, o agente principal pode lançar os especialistas conforme as atribuições do Tech Lead.

## Verificação

- Confira `git status --short` antes das edições e preserve as mudanças do usuário.
- No Windows, execute `npm.cmd run lint`, `node tests/helpdesk.test.mjs`, `node tests/sheets.test.mjs` e `npm.cmd run build` conforme os módulos afetados.
- Use `tests/firestore-isolation.mjs` com o projeto fictício `demo-helpdesk` no emulador em `127.0.0.1:8193`. A versão do Java, o arquivo de regras e o comando estão em `.github/workflows/ci.yml`.
- Ao mudar contratos de dados, verifique compatibilidade entre versões e registre a ordem de implantação. O fluxo da Hostinger envia o conteúdo de dist e não publica regras do Firestore.
- Mantenha os testes fora de produção. Não inclua dados pessoais, chaves ou credenciais nos relatórios. A publicação depende de autorização do usuário e das verificações da branch protegida.
