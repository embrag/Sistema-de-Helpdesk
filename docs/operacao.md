# Operação do Helpdesk

## Publicação

O merge autorizado na `main` aciona a publicação da mesma pasta nos dois sites. Antes do merge, confira o diff e o resultado de **Lint, Typecheck & Build**. No GitHub Actions, registre o SHA, o link da execução e o último deploy bem-sucedido. O pacote contém somente o build de `dist/`, incluindo o arquivo `.htaccess`. A retenção solicitada para os novos pacotes da `main` é de 14 dias.

Use os segredos do repositório. Não copie os valores em chamados, mensagens ou logs.

| Segredo | O que verificar |
|---|---|
| `FTP_SERVER` | IPv4 ou DNS indicado pelo hPanel, sem protocolo, porta ou caminho |
| `FTP_USERNAME` | Usuário completo da conta dedicada à pasta do Helpdesk |
| `FTP_PASSWORD` | Senha da mesma conta, atualizada também no GitHub após troca |
| `FTP_DIR` | Pasta relativa à raiz da conta, terminada em barra. Se a raiz já é a pasta de publicação, use `/` |

O fluxo valida o formato, sem testar as credenciais antes do envio. Ele confere o SHA-256 do pacote, serializa as publicações e verifica se a revisão ainda é a ponta da `main`. O envio FTPS pode atualizar arquivos parcialmente se for interrompido.

## Monitoramento

Após o envio, a verificação lê o HTML dos dois domínios e compara os caminhos e hashes do JS e CSS referenciados com os do pacote aprovado. O monitor horário, agendado para o minuto 17 UTC, compara os dois sites entre si. Ele detecta indisponibilidade e divergência, mas dois sites igualmente desatualizados podem passar. O monitor não faz login nem escreve no sistema.

Consulte **Actions → Disponibilidade do Helpdesk**. Acompanhe falhas pelas notificações de Actions do GitHub. O gestor de TI deve definir responsáveis por turno e destinatários antes de configurar canais externos. Em caso de falha, registre horário, domínio e etapa. Compare com a última publicação e verifique a disponibilidade da hospedagem antes de reenviar arquivos.

| Sinal | Ação |
|---|---|
| 530 | Conferir a conta dedicada e sincronizar a senha somente se necessário. Não insistir no login |
| ENOTFOUND | Conferir o formato do host e a resolução DNS |
| 550 | Conferir pasta e permissões da conta dedicada |
| Timeout | Confirmar que a transferência terminou e o serviço se recuperou antes de repetir |
| Arquivo divergente, HTML no lugar do JS ou CSS, 404 | Conferir pacote, cache da hospedagem, pasta de destino e regras de reescrita |
| Revisão superada | Acompanhar a execução mais recente da `main` |

Se o pacote continua válido e a revisão ainda está na ponta da `main`, reexecute apenas o job que falhou após corrigir a causa. Se o pacote expirou, execute o fluxo completo da `main` autorizada. Uma falha na conferência após o envio não desfaz a publicação.

## Recuperação

1. Interrompa novas integrações e registre o último SHA funcional. Verifique se o incidente afeta o site, a integração ou os dados. A reversão do site não restaura registros.
2. Em uma pasta vazia e isolada, baixe apenas o artefato da execução conhecida da `main`. No Git Bash, use os comandos abaixo após preencher as duas variáveis. Pare se qualquer etapa falhar.

   ```bash
   set -eu
   gh run download "${RUN_ID:?}" -n "helpdesk-${SHA:?}"
   sha256sum --check helpdesk.sha256
   mkdir recuperado
   tar -xzf helpdesk.tar.gz -C recuperado
   test -s recuperado/index.html
   test -s recuperado/.htaccess
   ```

3. Para voltar em produção, crie uma branch da `main` atual e reverta o commit problemático com `git revert` ou use **Revert** no PR integrado. Revise o diff para preservar correções posteriores. Não reexecute uma publicação antiga. O PR de reversão gera um novo build e passa pelas mesmas verificações e autorização.
4. Confirme o deploy e a verificação dos dois domínios. Registre o SHA restaurado, impacto e duração do incidente. Se a falha persistir, encaminhe o diagnóstico ao gestor de TI antes de outra intervenção.

Regras do Firestore têm implantação separada. Se houver mudança de contrato, valide clientes antigos e novos no emulador `demo-helpdesk` em `127.0.0.1:8193`. Planeje regras compatíveis antes do cliente, mantenha compatibilidade durante a reversão e só então remova suporte obsoleto.
