# Contrato de plataforma

O modelo, a navegação e cada ação estão no pacote Blood em `src/client` e `src/common`.
O host Linux e o adaptador WebAssembly só precisam chamar `handle(mut m: Model, s: Signal)` e esgotar `take_effects(mut m)` a cada entrada. Nenhuma interface grava sozinha em terminal.

## Entradas

- `kind=boot` uma vez com `now` epoch ms, `offset` minutos a leste de UTC, `seed` aleatório (mínimo 16 caracteres por instalação aberta), `value` rota inicial (`/` por padrão) e `build` hash da interface local se disponível.
- `kind=tick` com epoch ms a cada 400–700 ms enquanto visível. A política de consulta roda no modelo. `kind=hidden` suspende e `kind=visible` reconecta.
- `kind=stored` entrega `name` solicitado em `read` e `value` (vazio se não existe). `kind=response` entrega `id`, `status` HTTP (0 sem resposta), `value` body textual, `build` cabeçalho X-Pastor-Build.
- `kind=error` com `value` de erro local que não contenha segredos ou dados de rede.
- `kind=click` com `name` ação e `value` argumento, `kind=input` com `name` campo e `value` texto novo. `kind=back` para voltar. `kind=selected` com `value` nome curto de arquivo após escolha e `name` identificador temporário local. O servidor não recebe nome local.
- `now` em todas as respostas se disponível, os demais campos ausentes têm default. Nunca fazer log do modelo ou de efeitos.

## Efeitos

- `kind=read` lê chave `name` e responde `stored` sempre, `kind=save` grava `value` sob essa chave, `kind=remove` apaga a chave. Estado privado por origem, diretório 0700 e arquivo 0600 no Linux.
- `kind=http` com `path` iniciado por `/api/`, `name` GET ou POST, `id`, `body` JSON se POST, `token` opcional para Authorization Bearer. Origem única, sem redirecionamento. `kind=upload` POST octet-stream com `name` ID de arquivo local previamente escolhido, `value` cabeçalho X-Pane, `extra` X-Session. Entregar `response` até no erro, sem reenviar. `kind=file` abre seletor.
- `kind=focus` campo `name`, `kind=copy` texto `value`, `kind=navigate` URL relativa `path`, `kind=reload`, `kind=theme`, `kind=scroll` valor `end` ou `anchor`. Plataformas que não tenham barra de URL ou troca de versão ao vivo podem ignorar estes efeitos específicos. O modelo já mudou antes da emissão.

## Ações e estado visível

Campos de texto (input) `label` e `code` (parear), `query` (buscar na lista), `draft`, `search` (mensagens), `tabs` (buscar abas), `alias`, `launch_name`.
O campo `screen` vale `inbox`, `spaces`, `chat` ou `files`. Use `m.pairing`, `m.boot` e `m.connected` para a entrada. Se `panel` não for vazio, sobrepor painel `settings`, `quick`, `tabs`, `usage`, `models` (m.feed.menu, qualquer kind), `menu`, `rename`, `new`, `devices`, `confirm`, `search`, `document`. O modelo decide quando abrir o seletor ou confirmação.

Ações click (value entre parênteses)

- `pair`, `settings`, `back`, `dismiss` fechar sobreposição, `theme` (red/blue), `refresh`, `inbox`, `spaces`, `waiting`, `open` (Channel.id), `menu` (Channel.id), `rename`, `save_name`, `end`, `devices`, `revoke` (label), `logout`, `reload`.
- `send`, `file`, `detach`, `quick`, `command` (Pick.key de quick_actions), `usage`, `terminal` alterna, `tabs`, `tab` (OpenTab.id), `older`, `tool` (índice decimal), `key` (Escape, Enter, ctrl+c, Up, Down, Tab), `search`, `copy` (índice decimal).
- `option` (Pick.key de menu.options), `effort` (Pick.key de menu.efforts), `use` confirma item atual AGY, `reset` (limpar filtro), `cancel_menu`, `yes`, `no`.
- `new` nova sessão, `new_tab` abre no espaço atual, `launcher` (Pick.key de inbox.launchers), `create`, `files` (id ou vazio), `files_project` (id), `changes`, `folder` (path), `document` (path), `up`.

Use channel_name(m,c), current(m), harness_name(agent), quick_actions(agent), locked(m), busy(m, kind). Conteúdo de arquivos e histórico já redigidos no servidor. Preservar contraste, suporte a movimento reduzido, e nunca inventar dados para o estado vazio.

## Dispositivo e atualização

`boot` também recebe `scope`, `features` e `name=reduced` quando a preferência do dispositivo pede menos movimento. Os recursos negociados são `native`, `semantic`, `credentials` e `rtc`. O efeito `open` troca de interface na mesma origem e mantém o identificador da conversa. `navigate` com `name=replace` atualiza o endereço sem inserir uma entrada. `route` informa ao controlador uma navegação feita pelo navegador.

A versão inicial é a do módulo WebAssembly carregado. Uma resposta de dados com nova versão agenda o aviso de atualização. A lista sem consulta ativa, painel, erro ou ação de escrita pode atualizar automaticamente. O aviso de novidades é local à origem e só marca a versão como lida quando o operador abre ou dispensa o aviso. O efeito `reload` tem uma guarda por versão na sessão do navegador.

`prefix` importa nomes locais compatíveis. `purge` apaga os rascunhos da origem ao sair. `reset` sincroniza o valor de um campo mesmo que ele mantenha o foco. A plataforma deve preservar a seleção e a composição de texto durante as demais atualizações.

## Histórico e atividade

- `older`, `newer` e `latest` percorrem o histórico. `following` informa se o leitor está no fim. O efeito `scroll` aceita `end`, `start`, `follow`, `anchor` e `context`. Para `context`, `name` aponta o índice original do registro na página.
- `find_past` continua a pesquisa em páginas anteriores. `stop_find` descarta leituras em voo. A consulta e os filtros são aplicados localmente. Ao achar um resultado, `context` limpa os filtros, mostra a vizinhança e abre os detalhes se a ocorrência for uma ferramenta.
- `transcript_rows` cria a lista visível sem trocar a numeração. Quatro ou mais ações concluídas consecutivas podem compartilhar um botão `tool_group`. Erros, recusas, perguntas, exclusões e ações em curso ficam individuais. A consulta e o filtro de ferramentas mostram as linhas individuais.
- `live_work` usa o estado atual do agente, mesmo durante a leitura de uma página anterior. A engrenagem usa `ui.canvas.Drift.Spin` na janela e uma animação CSS na tela semântica. As transições usam curvas amostradas de `ui.motion`. A atividade ao vivo só mostra o nome da ferramenta e um resumo curto.

## Perfis e revisão

`station` mostra as origens HTTPS válidas, cada qual com sua própria identidade. `profile` seleciona uma revisão de perfil vinculada ao conteúdo atual do arquivo. O servidor recalcula a chave ao iniciar a sessão. Na primeira mensagem normal de um perfil OpenCode, o servidor também exige a confirmação com a mesma tela e o mesmo terminal.

`delegate` usa o texto do rascunho. `review` usa uma citação da resposta pública mais recente da página. `review_target` prepara o destino existente e `review_new` cria uma aba no mesmo projeto. O servidor recebe a solicitação de abertura sem o texto da tarefa. `review_insert` exige uma sessão válida e um rascunho livre. `review_copy` copia apenas o texto. A função `review_candidate` exige outro terminal do mesmo projeto.

## Chave e áudio

O efeito `credential` recebe as opções da cerimônia WebAuthn. O navegador converte os campos binários e retorna um sinal `credential` com o mesmo identificador. O servidor verifica origem, desafio, identidade e assinatura quando aplicável.

O efeito `media` permite à plataforma oferecer áudio, aplicar uma resposta, silenciar, retomar a reprodução ou liberar os canais WebRTC. A identificação de cada chamada vive no controlador. O servidor limita o acesso à sessão e ao dispositivo. O sinal `hidden` encerra a ligação. Cada solicitação de trabalho por voz passa por decisão do operador e tem identificador próprio. Uma ação confirmada ou recusada não deve ser repetida.
