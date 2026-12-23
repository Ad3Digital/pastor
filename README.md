# Pastor

**Português (Brasil)** · [English](README.en.md) · [Instalação do Blood](blood/docs/INSTALACAO.md) · [Pastor clássico](#pastor-clássico)

**Um agente implementa. Outro revisa. Você decide.**

O **Pastor** é um sistema de orquestração de agentes de IA desenvolvido pela **AD3 Digital**.
Pelo celular ou pelo desktop, você acompanha o OpenCode, o Codex e o Antigravity em uma
só caixa de entrada. Escolha o modelo de cada agente e alterne entre seus computadores.

![Pastor Blood em vermelho com uma conversa do Antigravity e a escolha de executor e revisor no celular. Dados de exemplo.](assets/pastor-blood.png)

## Pastor Blood

Estamos reescrevendo o Pastor em [Blood](https://blood-lang.org/) e redesenhando a forma
de trabalhar com vários agentes. A nova edição já tem [servidor e linha de comando](blood/src/host)
próprios, [interface móvel em WebAssembly](blood/src/mobile) e uma
[janela Linux com Blood Native UI](blood/src/desktop).

Imagine que a busca do seu app parou de funcionar. Você pede ao OpenCode que corrija o problema,
confere os arquivos alterados e toca em **Revisar com outro agente**. Escolha o Codex,
leia o pedido com a resposta mais recente e toque em **Inserir no rascunho**. Você decide
quando enviar. O histórico completo fica na conversa de origem.

[Conheça o Pastor Blood](blood/README.md) · [Escolha sua edição](#qual-versão-instalar) · [Veja a arquitetura](ARCHITECTURE.md)

## O que muda no dia a dia

- **Abra o chat direto nos balões.** Veja o código em cores, expanda uma ferramenta ou mude para
  o terminal. Escolha o vermelho suave ou o azul e use a preferência de movimento do aparelho.
- **Encontre uma conversa entre centenas.** Pesquise as abas do OpenCode por número ou nome.
  Renomeie no aparelho, busque mensagens antigas e abra o trecho com o contexto em volta.
- **Acompanhe o trabalho sem perder a pergunta.** A engrenagem indica a atividade e o arquivo
  em uso. Ações concluídas ficam agrupadas. Erros e pedidos de aprovação continuam à vista.
- **Escolha o modelo e acompanhe o consumo.** Use **Rápido → Modelos** ou `/models`. A faixa
  mostra limites de cinco horas e da semana, renovação, contexto e tokens por segundo quando
  o agente fornece esses dados.
- **Combine ferramentas e computadores.** Abra perfis de execução e revisão, como DeepSeek no
  OpenCode e Astra no Codex. Confira a prévia antes de encaminhar. Cada estação tem seu próprio
  pareamento. Os modelos, permissões e custos dependem das suas contas.
- **Use o celular ou a janela Linux.** Abra anexos, confira mudanças e, com uma conta compatível,
  fale com o Codex pelo microfone do celular. A janela Linux usa Blood Native UI.

[Configurar perfis e estações](blood/docs/INSTALACAO.md#escolher-executor-revisor-e-estação) · [Usar a voz](blood/docs/INSTALACAO.md#voz)

## Quanto tempo leva para abrir uma conversa?

Ao abrir uma conversa de **40 mensagens**, a versão desta publicação ficou **4,1× mais
rápida no WebKit** e **2,7× no Chromium** em relação à prévia anterior feita com React e Blood.

| Navegador | Prévia anterior | Pastor Blood | Ganho |
| --- | ---: | ---: | ---: |
| WebKit | 272 ms | 67 ms | **4,1×** |
| Chromium | 128 ms | 48 ms | **2,7×** |

São medianas de 11 rodadas locais por versão e navegador em Linux com dados simulados.
A medição vai do toque na conversa até a exibição dos 40 balões. O tempo para o modelo
responder, a rede móvel e um iPhone físico ficaram fora do teste.

[Método, versões e limites](blood/docs/VALIDACAO.md) · [Dados das rodadas](blood/docs/medicoes-main.json)

<details>
<summary>Ver também a primeira medição, com ganhos de 4× e 3×</summary>

A primeira compilação testada (`blood-fa42acd99d6c`) usou o mesmo cenário.
A tabela acima mostra a repetição com a compilação desta publicação (`blood-36055ad84fad`).

![Primeira medição. O WebKit passou de 303 para 76 ms e o Chromium de 143 para 47 ms.](assets/pastor-blood-benchmark.png)

[Dados da primeira medição](blood/docs/medicoes.json)

</details>

## Qual versão instalar?

| Seu objetivo | Caminho |
| --- | --- |
| Testar o Blood com Herdr Core em Linux x86-64 | [Preparar o computador](blood/docs/INSTALACAO.md) |
| Abrir o Blood no celular pela rede privada | [Conectar pelo Tailscale](blood/docs/INSTALACAO.md#acesso-pelo-tailscale) |
| Usar os instaladores e o atualizador da versão estável | [Windows](#instalar-no-windows) ou [Linux](#instalar-no-linux) |

O Pastor Blood está na `main` como **prévia opcional**. Ele roda sem React ou Bun.
O navegador usa HTML, CSS e JavaScript para conectar o WebAssembly aos recursos do aparelho.
A interface está em português.

> [!IMPORTANT]
> [Blood](https://blood-lang.org/) está em pré-alfa. Comece com um projeto de teste, em uma
> estação privada. A instalação fica separada do Pastor clássico. O comando `pastor update`
> continua na edição estável.

Com os [pré-requisitos](blood/docs/INSTALACAO.md#pré-requisitos) instalados, execute no Linux
como seu usuário, sem `sudo`.

```bash
git clone --depth 1 --branch main https://github.com/Ad3Digital/pastor.git pastor-blood
cd pastor-blood/blood
./scripts/setup-linux.sh
~/.local/bin/pastor-blood-native pair
PASTOR_PORT=18798 ~/.local/bin/pastor-blood-native serve
```

Abra [127.0.0.1:18798](http://127.0.0.1:18798/) **no mesmo computador** e digite o código.
Deixe o terminal aberto. Para ver uma conversa, inicie um agente no [Herdr Core](https://herdr.dev/core/).
Se a turma já recebeu um endereço privado, use o [guia do celular](blood/docs/INSTALACAO.md#iphone-e-estações-privadas).

---

## Pastor clássico

Esta é a edição estável para quem usa o comando `pastor`. Com o [Tailscale](https://tailscale.com),
você acompanha os agentes do computador pelo celular e responde a eles de onde estiver.
Se você mantém duas instalações, cada endereço tem seu próprio pareamento. Use o comando
indicado na tela, `pastor pair` no principal ou `pastor-next pair` na prévia clássica separada.

<p align="center">
  <img src="assets/social-card.png" alt="Pastor clássico, edição da AD3 Digital com o cajado azul." width="640">
</p>

### Recursos da edição clássica

- **Pareamento por passkey.** Um aparelho já pareado registra uma passkey e depois entra sozinho,
  sem digitar código de novo.
- **Ligação ao vivo com o Codex e o OMP.** Você fala no celular, o agente trabalha no PC e a
  resposta volta falada. Veja [Ligação ao vivo](#ligação-ao-vivo-fale-com-o-codex-pelo-celular).
- **Atualização pelo aplicativo.** O atualizador acompanha as versões estáveis deste repositório.
- **Funciona com o Herdr app.** O Pastor mostra no celular os terminais do Herdr app, no Windows
  e no Linux, sem precisar do Herdr de terminal.
- **Em português do Brasil.** O app segue o idioma do celular, e o instalador e os comandos do
  dia a dia (`start`, `status`, `pair`, `update`) falam português no terminal.

### Compilar a prévia clássica

`VITE_PASTOR_BUNDLED_LOCALE=pt bun run build` inclui o português na abertura. Os outros
idiomas são baixados quando usados. Sem essa variável, o idioma incluído é o inglês.
A seleção feita no celular tem prioridade. Use `VITE_PASTOR_NEXT_COMMAND=1` somente se
o PC tiver o atalho `pastor-next` apontado para a instância da prévia.

## Instalar no Windows

Você precisa do Windows 11, do [Herdr](https://herdr.dev) e do [Tailscale](https://tailscale.com),
a rede particular entre os seus aparelhos por onde o celular chega ao PC. O Pastor funciona com os
dois jeitos de rodar o Herdr:

| Herdr | Quando usar |
| --- | --- |
| **Herdr app** | O padrão: a janela do Herdr. |
| **Herdr de terminal** | PC antigo ou fraco, em que o app pesa. Roda dentro do terminal do Windows e gasta bem menos. |

> **Para a IA que está instalando.** Rode os passos na ordem. O login do Tailscale, o painel do
> Tailscale e o celular são da pessoa: diga o que ela tem que fazer e espere ela avisar. Um terminal
> aberto antes de uma instalação não acha o programa novo; nele, chame pelo caminho completo:
> `& "$env:ProgramFiles\Tailscale\tailscale.exe"` e `& "$env:LOCALAPPDATA\pastor\current\bin\pastor.exe"`.

1. Instale o Tailscale no PC e entre na sua conta:

   ```powershell
   winget install --id Tailscale.Tailscale -e --accept-source-agreements --accept-package-agreements
   tailscale up
   ```

   O `tailscale up` mostra um link de login e fica esperando. Abra o link, entre com a sua conta
   (Google, Microsoft...) e autorize: o comando termina sozinho. Confira com `tailscale status`.

2. No celular, instale o app Tailscale (Play Store ou App Store) e entre com a **mesma conta**.

3. No painel do Tailscale, em [DNS](https://login.tailscale.com/admin/dns), ligue **MagicDNS** e
   **Enable HTTPS**.

4. Deixe o Herdr aberto, com o seu agente (Codex, Claude Code) numa aba. Escolha um dos dois:

   - **Herdr app:** abra e deixe aberto.
   - **Herdr de terminal:** instale, abra um terminal **novo**, rode `herdr` e deixe essa janela
     aberta. Abra o seu agente numa aba dentro dele.

     ```powershell
     irm https://herdr.dev/install.ps1 | iex
     ```

5. Instale o Pastor:

   ```powershell
   irm https://raw.githubusercontent.com/Ad3Digital/pastor/main/scripts/install.ps1 | iex
   ```

6. Abra um terminal **novo** (ou uma aba nova no Herdr) e ligue o Pastor. Ele acha o Herdr sozinho,
   app ou terminal:

   ```powershell
   pastor start
   ```

   Com os dois Herdr abertos ao mesmo tempo, o `pastor start` pergunta qual mostrar. Para escolher
   sem a pergunta: `$env:PASTOR_MUX = "herdr"; pastor start` (terminal) ou
   `$env:PASTOR_MUX = "herdr-app"; pastor start` (app).

7. Publique o Pastor na sua rede do Tailscale (copie o bloco inteiro):

   ```powershell
   tailscale serve --bg --set-path=/ 8787
   $nome = (tailscale status --json | ConvertFrom-Json).Self.DNSName.TrimEnd('.')
   $arq = (pastor config show --json | ConvertFrom-Json).files | Where-Object layer -eq 'instance'
   $cfg = Split-Path $arq.path
   New-Item -ItemType Directory -Force $cfg | Out-Null
   Add-Content "$cfg\.env" "PASTOR_PUBLIC_HOSTS=$nome`nPASTOR_PUBLIC_URL=https://$nome"
   pastor restart
   pastor url
   ```

8. Abra no celular o endereço que o `pastor url` mostrou e adicione à tela inicial.

9. Pareie o celular: rode `pastor pair` no PC e digite o código (ou leia o QR) no celular.

O Windows pode avisar que o `pastor.exe` não é assinado. Clique em **Mais informações** e depois em
**Executar assim mesmo**. Detalhes e problemas comuns: [docs/windows.md](docs/windows.md).

> **Note.** Deixe o PC ligado e o Herdr aberto. Os espaços e as abas que você cria pelo celular
> aparecem no Pastor. A janela do Herdr app mantém a própria organização.

## Instalar no Linux

```bash
curl -fsSL https://raw.githubusercontent.com/Ad3Digital/pastor/main/scripts/install.sh | sh
pastor start
pastor pair
```

O `pastor start` já publica o endereço no Tailscale. Se o Herdr for o seu multiplexador, também dá
para instalar como plugin:

```bash
herdr plugin install Ad3Digital/pastor
herdr plugin action invoke start --plugin ad3.pastor
```

No macOS, instale o Pastor como plugin do Herdr seguindo os comandos acima. O [guia de instalação](docs/install.md) apresenta as outras opções.

## Usar pelo celular

- **Encontrar um agente.** Em **Agentes**, pesquise pelo nome ou projeto. **Pendentes**
  mostra o que precisa da sua atenção. Entre em **Espaços** para navegar por projeto.
- **Identificar conversas.** A lista mostra a logo do agente e o título da conversa.
  Um nome escolhido no Herdr tem prioridade. O Codex também pode fornecer o nome salvo
  da sessão. Enquanto o título não chega, as abas do Herdr App usam um identificador
  curto, como **Conversa t6v**. A busca aceita palavras do título.
- **Acompanhar os limites.** A faixa no topo de **Agentes** e da conversa mostra o
  percentual restante de **5 h** e da **Semana**. Toque nela para conferir a conversa,
  a última leitura e a hora da renovação. A lista dá preferência à leitura mais recente
  do Codex. Dentro do chat, os valores são do agente aberto. Um traço indica que o
  provedor ainda não informou aquele valor ou que a janela já venceu.
- **Ver a velocidade.** Cada agente com uma medição mostra os tokens de saída por
  segundo (**tok/s**). O símbolo **≈** indica uma média do último intervalo ou uma
  estimativa pelo texto gerado. Toque na faixa para conferir o método e a hora da medição.
- **Enviar agora.** Quando o agente permite adiantar uma mensagem, toque em **Enviar
  agora** no cartão da fila, mesmo com o teclado recolhido. No Codex isso pode interromper
  a tarefa atual. Se houver várias mensagens para o próximo turno, o botão adianta a
  última. Confira o texto mostrado no cartão antes de tocar.
- **Conferir o envio.** Se o PC não confirmar, o celular mantém o rascunho. Um texto
  que ficou na caixa do agente pode ser enviado com **Enviar agora**, que pressiona
  apenas Enter. Se aparecer **Envio não confirmado**, confira a conversa antes de
  repetir o envio. Uma confirmação atrasada preserva o que você escreveu depois.
- **Iniciar um agente.** Em **Agentes**, toque em **+ Novo → Agente**, escolha um programa instalado
  no PC, confira a pasta e toque em **Iniciar**. Você também pode abrir outra aba no mesmo espaço.
- **Ver as cores.** Use **Terminal** no topo da conversa para ver a tela original. Toque em
  **Chat** para voltar ao histórico. O Chat preserva as cores que o agente grava na saída dos
  comandos. Se o histórico falhar, o Pastor continua mostrando o terminal enquanto tenta de novo.
- **Recolher o teclado.** Toque no texto ou no fundo do Chat ou Terminal. A caixa de mensagem
  se recolhe sem enviar nada. Toque em **Continuar rascunho** ou **Escrever** para voltar.
- **Ditar uma mensagem.** Em **Configurações → Voz**, escolha onde transcrever. Abra o endereço HTTPS
  do Pastor, toque no microfone, permita o acesso e fale. Toque em **OK**, revise e envie.
  Com um rascunho aberto, use o clipe e escolha **Gravar mensagem de voz**.
- **Transcrever um áudio do iPhone.** No app Gravador, compartilhe a gravação e escolha
  **Salvar em Arquivos**. No Pastor, toque no clipe, escolha **Transcrever áudio** e selecione
  o M4A. O texto entra no rascunho mesmo com o modo mãos livres ligado. Cada arquivo pode ter
  até 8 MiB. O limite é de cinco minutos, ou quatro com o Whistle no PC.

Ao escolher o ChatGPT, o Pastor envia a gravação à OpenAI usando o login do Codex no PC.
O Whistle também permite transcrever no próprio celular. Veja [as opções de voz](docs/voice-and-push.md).

## Receber avisos no celular

1. No **iPhone ou iPad**, abra o endereço HTTPS do Pastor. Os [avisos pelo ícone](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)
   exigem iOS ou iPadOS 16.4 ou posterior.
   - **Brave ou Chrome já pareado.** Em **Configurações → Instalar o app**, toque em
     **Conectar no Safari**. Cole o link de uso único na barra do Safari no mesmo aparelho
     em até 2 minutos. Espere aparecer **Navegador conectado**. Não compartilhe o link.
   - **Safari já pareado.** Toque em **Instalar o app → Preparar Tela de Início**.
   - **Primeiro acesso.** Use **Copiar link para o Safari** para abrir o endereço. Deixe o
     primeiro pareamento para o app instalado.

   No Safari, toque em **⋯ → Compartilhar → Adicionar à Tela de Início**. Se faltar a opção,
   consulte **Editar Ações**. Ative **Abrir como App da Web** se aparecer e toque em
   **Adicionar**. No [iOS ou iPadOS 17.2 ou posterior](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/),
   abra o novo ícone em até 5 minutos para aproveitar o acesso. Se o ícone já existia ou a
   sessão não veio junto, gere outro link no navegador pareado e use **Colar link de acesso**
   na tela de pareamento do ícone. Use o mesmo endereço do Pastor em todo o processo.
2. No **Android**, abra o link HTTPS em uma aba normal. Toque em **Instalar** se o Pastor
   oferecer o botão. No Brave, procure **⋮ → Instalar app** ou **Adicionar à tela inicial**.
   No Chrome, procure **⋮ → Instalar e criar atalho → Instalar**. Algumas versões mostram
   **Adicionar à tela inicial**. Confira as permissões de
   notificação do navegador no Android e [as permissões do site no Chrome](https://support.google.com/chrome/answer/3220216?co=GENIE.Platform%3DAndroid&hl=pt-br).
3. Após parear, toque no **sino → Avisos neste aparelho** e permita as notificações.
   **Testar neste aparelho** mostra um aviso local. Para testar a entrega pela rede,
   deixe o PC ligado e conectado, ponha o Pastor em segundo plano e espere um agente pedir
   sua atenção. O navegador e o sistema controlam a entrega e o que aparece na tela bloqueada.
4. **Precisa de você** e **Atualizações do app** começam ativos. Habilite **Resposta pronta**
   se quiser um aviso ao fim da tarefa. Os tipos e o horário silencioso valem para todos os
   aparelhos inscritos no mesmo computador. Cada pessoa ativa ou desativa o recebimento
   no próprio aparelho. Sem suporte a Web Push, os avisos internos continuam com o Pastor aberto.

Se a tela pedir para ativar o envio no computador, execute `pastor push-keys` uma vez e depois
`pastor restart` no terminal. Siga os comandos mostrados no celular para uma prévia lado a lado.
Em uma turma, cada aluno deve parear com o próprio computador. O código e o link de acesso dão
acesso aos agentes daquele computador. Revogar o aparelho encerra também os acessos vinculados
a ele. Os alertas podem mostrar nomes de projetos.

## Ligação ao vivo: fale com o Codex pelo celular

Abra um painel do Codex no Pastor e toque em **Ligação ao vivo** e depois em **Começar ligação**.
Você fala o que quer, o Codex faz no computador e a voz conta o resultado quando ele termina.

- Funciona no Windows, no Linux e no macOS. O áudio vai do celular direto para a OpenAI; o PC só
  digita o seu pedido no painel do Codex e lê a resposta final dele.
- Usa o login do ChatGPT que o Codex já tem no PC (`codex login`). Nada de chave de API.
- Deixe a tela do celular aberta durante a ligação. Com o celular bloqueado a ligação pode cair.

Para o OMP, ligue a extensão uma vez e abra um OMP novo no Herdr:

```bash
bash omp/enable.sh
```

No Windows: `.\omp\enable.ps1`. Para desligar: `bash omp/enable.sh --off`.

> **Note.** A ligação usa o mesmo canal de voz em tempo real que o Codex Desktop e o `/live` do OMP
> usam, com a sua conta do ChatGPT.

## Atualizar e remover

Quando sai uma versão, cada aparelho pareado vê um aviso no Pastor. Toque na faixa para
abrir **Atualizações** e confirmar. Fechar o aviso vale só para esse aparelho e essa versão.
A faixa funciona mesmo com as notificações do navegador desligadas. O app aguarda você
terminar de gravar, transcrever ou editar o rascunho antes de recarregar automaticamente.

```bash
pastor update
pastor uninstall
```

## Documentação

A documentação técnica, em inglês, está em [docs/](docs/): instalação, Windows, segurança,
configuração e solução de problemas.

## Origem e créditos

O Pastor começou como um fork do [ColliePWA](https://github.com/AltanS/collie), criado por
Altan Sarisin. A AD3 Digital conduz o desenvolvimento do Pastor de forma independente,
com design, arquitetura e planos de evolução próprios.

## Licença

[Licença MIT](LICENSE) · [Marcas](TRADEMARKS.md) · [Histórico de versões](CHANGELOG.md)
