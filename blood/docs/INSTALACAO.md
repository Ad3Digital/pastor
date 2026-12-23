# Instalação e operação

[Português (Brasil)](INSTALACAO.md) · [English](INSTALLATION.md) · [Guia de uso](../README.md)

Se você já tem uma estação privada preparada, vá para [iPhone e estações privadas](#iphone-e-estações-privadas). Para montar sua própria estação, siga a sequência abaixo. Escolha um projeto de teste sem contas de produção, segredos ou arquivos confidenciais.

> [!WARNING]
> A linguagem [Blood](https://blood-lang.org/) está em pré-alfa. O projeto informa que sua criptografia e seu TLS ainda não passaram por auditoria. Mantenha o servidor em loopback e use a prévia somente para testes privados. Um aparelho pareado pode operar os agentes com as permissões do usuário da estação. Cada aluno deve usar sua própria conta e estação isolada.

## Pré-requisitos

Use Linux x86-64 com glibc. O navegador pode estar em outro aparelho. Para servir uma conversa real, instale o [Herdr Core](https://herdr.dev/core/) e pelo menos um agente compatível. A versão do Core usada nos testes foi a 0.1.23.

- Ferramentas de compilação e instalação incluem Bash, coreutils, util-linux, Git, curl, tar, gzip, unzip, awk, sed, pkg-config, compilador C, Clang com `-std=c23` e LLD com `wasm-ld`.
- Instale as bibliotecas de desenvolvimento de OpenSSL, SQLite, libfido2, xkbcommon, XCB, XCB RandR, Wayland, Fontconfig, FreeType e HarfBuzz. Para abrir a janela local, use Wayland ou X11 e um driver Vulkan. Para escolher anexos na janela, instale Zenity ou KDialog.
- Em Arch Linux, os pacotes de compilação são `base-devel git curl unzip clang lld openssl sqlite libfido2 libxkbcommon libxcb wayland fontconfig freetype2 harfbuzz`. Em distribuições que separam os cabeçalhos, procure os pacotes `-dev` ou `-devel`.

## Instalar a partir da main

Execute no computador, em uma pasta onde ainda não exista `pastor-blood`. Se já baixou o repositório, entre na pasta `blood` dele e comece pela verificação.

```bash
git clone --depth 1 --branch main https://github.com/Ad3Digital/pastor.git pastor-blood
cd pastor-blood/blood
./scripts/setup-linux.sh --check
./scripts/setup-linux.sh
export PATH="$HOME/.local/bin:$PATH"
pastor-blood-native version
```

O instalador baixa [Blood 0.0.19](https://github.com/anomalyco/blood/releases/tag/v0.0.19) e [wgpu-native v29.0.1.1](https://github.com/gfx-rs/wgpu-native/releases/tag/v29.0.1.1), confere os hashes SHA-256 e verifica as dependências de `sdk/package.lock`. Ele compila em uma pasta temporária, instala no seu usuário e exibe um identificador `blood-…`. O SDK fica em `~/.local/share/pastor-blood-native/toolchain-0.0.19-29.0.1.1` na configuração padrão. A instalação preserva o Pastor clássico, a rede e os serviços do sistema.

Para testar com o OpenCode já configurado, entre em um projeto de teste, abra uma conversa e confira se o Core a lista. Você também pode usar o seu agente habitual.

```bash
hc run --bg opencode
hc ls
```

Agora escolha o [servidor local](#servidor-local-independente), o [acesso pelo celular](#acesso-pelo-tailscale) ou a [janela Linux](#janela-linux).

## Instalar de um pacote já compilado

Este passo só se aplica a quem recebeu um arquivo Linux do `scripts/package-linux.sh` e conferiu sua procedência. Para o código baixado do GitHub, use a instalação acima.

A distribuição inclui o servidor, o programa da janela e os dois clientes web compilados. A instalação é local ao usuário e não cria rotas de rede. O instalador usa Bash, coreutils, util-linux e `flock`. Os binários dependem das versões de glibc, SQLite, libcrypto e libfido2 da máquina que fez a compilação. Se o sistema tiver outras versões das bibliotecas, compile a partir do código-fonte.

A janela usa Wayland ou X11, xkbcommon, XCB e RandR, Fontconfig, FreeType, HarfBuzz, um driver Vulkan e `libwgpu_native.so`. Disponibilize a biblioteca do wgpu-native no sistema ou em `$PBHOME/wgpu/lib`. O seletor de arquivos usa Zenity ou KDialog. Para listar agentes, inicie o Herdr Core do usuário e deixe seus programas no PATH. A versão testada do Core foi a 0.1.23.

Extraia a pasta do pacote para um diretório privado. Na raiz da pasta execute os comandos abaixo.

```bash
./scripts/install-linux.sh
export PATH="$HOME/.local/bin:$PATH"
pastor-blood-native version
```

## Janela Linux

O atalho **Pastor Blood** abre a janela local. Na primeira vez, gere um código de uso único em um terminal pessoal.

```bash
pastor-blood-native --desktop pair
pastor-blood-native desktop
```

Digite o código na janela. Ele é válido por dez minutos. Só a janela usa a base `desktop`. Seu servidor acompanha a vida da janela e escuta em `127.0.0.1:18797`.

## Servidor local independente

Use um terminal privado. O código funciona uma vez e expira em dez minutos. Deixe o processo aberto enquanto usa o navegador. A janela e o navegador têm pareamentos separados.

```bash
pastor-blood-native pair
PASTOR_PORT=18798 pastor-blood-native serve
```

Abra [127.0.0.1:18798](http://127.0.0.1:18798/) na mesma máquina e informe o código. Para parar, pressione Ctrl+C no terminal. Em uma instalação privada já gerenciada pelos serviços `main` e `next`, use os endereços configurados. O comando `serve` do lançador recusa iniciar um segundo servidor sobre o registro privado gerenciado.

| Operação | Comando |
| --- | --- |
| Gerar código para a origem principal | `pastor-blood-native pair` |
| Gerar código para a segunda origem | `pastor-blood-native --next pair` |
| Ver aparelhos da segunda origem | `pastor-blood-native --next devices` |
| Revogar o aparelho na origem principal | `pastor-blood-native revoke "Nome do aparelho"` |
| Ver a versão local | `pastor-blood-native version` |

As opções `--main`, `--next` e `--desktop` selecionam a base dos comandos administrativos. Um número opcional depois de `pair` define o prazo de acesso do aparelho em dias. Sem esse número o cadastro permanece válido até a revogação. Evite enviar o código por mensagem, compartilhar credenciais ou colocar informações de acesso em arquivos distribuídos.

## iPhone e estações privadas

Abra no celular o endereço HTTPS privado da sua estação com o Tailscale conectado. Confirme o nome da máquina, a porta e o usuário. Faça o pareamento individual e adicione a página à Tela de Início pelo menu de compartilhamento do Safari. Se o atalho pedir um novo código, gere outro na mesma estação. O endereço `127.0.0.1` no celular aponta para o próprio celular.

O atalho do Safari abre a mesma origem que foi salva no iPhone, incluindo a porta. Entre pelo ícone de sempre. Para receber uma versão recém-instalada, volte a **Conversas** ou use **Opções → Atualização disponível**. A versão aparece no fim de **Opções**. A imagem que o iOS guardou no atalho antigo pode continuar azul mesmo com o tema vermelho no aplicativo.

Use a origem padrão `/` para a chave de acesso, comandos de voz pelo celular e os controles nativos do Safari. Em `/native/`, o SDK Blood renderiza a janela em canvas. As duas páginas da mesma origem compartilham o token, o tema e os rascunhos no navegador. Não envie links com códigos ou tokens.

## Acesso pelo Tailscale

Use uma máquina de teste só sua e uma porta HTTPS livre. Confira as rotas com `tailscale serve status`. O exemplo usa `9443` e deixa as rotas existentes em paz. A estação e o celular precisam ter acesso à mesma rede privada. Consulte [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve) e a [referência da CLI](https://tailscale.com/docs/reference/tailscale-cli/serve).

1. Pare o servidor de teste local com Ctrl+C se ele já estiver usando a porta 18798. Substitua os dois valores de exemplo pelo endereço HTTPS completo do seu computador e pelo login Tailscale exato do usuário do celular. Mantenha a porta e omita a barra final. Use um terminal pessoal.

```bash
export PATH="$HOME/.local/bin:$PATH"
export PASTOR_ORIGIN='https://workstation.example:9443'
export PASTOR_TRUSTED_USER='student@example.com'
pastor-blood-native pair
PASTOR_PORT=18798 pastor-blood-native serve
```

2. Aguarde o servidor iniciar. Em outro terminal, abra a rota temporária. Confira se a origem HTTPS exibida é a mesma configurada acima antes de digitar o código no celular.

```bash
tailscale serve --https=9443 http://127.0.0.1:18798
```

3. Siga o [guia do celular](#iphone-e-estações-privadas). Ao terminar, encerre o Serve primeiro e o Pastor depois, com Ctrl+C em cada terminal. Para voltar ao teste local, abra um novo terminal sem as duas variáveis.

O proxy fornece o cabeçalho de identidade `Tailscale-User-Login`. Se aparecer 403, confira o login, a origem e a porta. Evite máquinas compartilhadas com usuários não confiáveis, que também teriam acesso ao loopback. Nunca publique o servidor na internet com Funnel. A opção de teste acima usa um servidor por estação e a base `main`. Para manter dois servidores simultâneos, separe as origens, portas e diretórios de estado.

## Configuração do servidor

O executável `dist/pastor serve` considera estas variáveis. O modelo `scripts/private.service.in` parte de uma origem privada e de um diretório de estado já criados. É necessário preencher os marcadores de título, escopo e caminho da versão. O instalador não ativa esse modelo nem altera Tailscale. O servidor deve ficar em loopback. Para acesso de rede use um proxy privado que termine HTTPS e defina a identidade verificada. Um valor de identidade fornecido pelo próprio cliente não autentica ninguém.

| Variável | Finalidade |
| --- | --- |
| `PASTOR_PORT` | Porta local entre 1024 e 65535. Padrão 18797. |
| `PASTOR_ORIGIN` | Origem externa exata com esquema e porta, sem barra final. Sem proxy, o padrão é o loopback HTTP. |
| `PASTOR_TRUSTED_USER` | Quando definida, exige o login correspondente no cabeçalho de identidade do Tailscale. |
| `PASTOR_STATE_DIR` | Diretório absoluto do usuário, permissão 0700, separado por origem. |
| `PASTOR_IMPORT_DIR` | Registro opcional da origem anterior, somente para leitura. As revogações também valem no Pastor Blood. |
| `PASTOR_PAIR_SCOPE` | Nome da base de pareamento para o texto de ajuda do cliente. |
| `PASTOR_STATION` | Nome curto exibido na lista e na seleção de estação. |
| `PASTOR_ASSETS` | Diretório da interface da mesma versão do servidor. Padrão `dist/www`. |
| `HC_SOCKET` | Socket do Herdr Core do usuário. |
| `PASTOR_READ_ONLY=1` | Bloqueia ações de escrita e o pareamento por POST. Pareie antes de ativar. |
| `PASTOR_CODEX_VOICE=1` | Permite oferecer ligação no celular. Requer microfone, HTTPS, WebRTC e uma conta compatível no Codex. |

As origens podem ver os mesmos processos quando usam o mesmo socket. Os registros de aparelhos, acessos e rascunhos continuam separados. As operações com anexos criam arquivos na área privada do servidor. O limite do pedido HTTP é de 8 MiB. Formatos aceitos incluem texto UTF-8, PDF, PNG, JPEG, GIF, HEIC, AVIF e WebP.

## Escolher executor, revisor e estação

Cada diretório de estado pode conter um arquivo `profiles.json` de até 64 KiB. O lançador usa `~/.local/state/pastor-blood-native/{main,next,desktop}/` quando não há substituição XDG. Exemplo com duas configurações de programas e uma estação fictícia.

```json
{
  "profiles": [
    { "title": "DeepSeek Flash", "agent": "opencode", "model": "opencode/deepseek-v4.1-flash-free", "role": "work" },
    { "title": "Astra", "agent": "codex", "model": "gpt-6.3-astra", "role": "review" }
  ],
  "stations": [
    { "title": "Outra estação", "origin": "https://workstation.example:8443" }
  ]
}
```

Os identificadores dependem do catálogo, da conta e do provedor da máquina. Verifique o modelo ativo e o custo aplicável antes de enviar. Um nome que inclui `free` não garante gratuidade. O programa deve estar instalado e disponível no PATH do serviço. O Pastor aceita até 20 perfis e 16 estações HTTPS. A URL de estação não aceita caminho, credenciais, consulta ou fragmento.

No OpenCode 2, um perfil usa uma instância `--standalone` com `OPENCODE_CONFIG_CONTENT` restrito àquele processo. O primeiro envio no chat mostra o modelo solicitado e o nome que o terminal exibe. Se a tela mudar antes da confirmação, confira de novo. Nos outros programas compatíveis, o lançador passa `--model` como argumento separado. Variantes de raciocínio e menus dependem do programa. As sessões existentes não recebem alterações globais de configuração.

## Voz

No Codex, o botão de telefone permite a ligação no aparelho quando os requisitos estiverem presentes. A permissão de microfone é do navegador. O computador consulta a conta em `$CODEX_HOME/auth.json` ou `~/.codex/auth.json` para abrir a sessão no provedor. A ligação transmite áudio ao provedor e pode consumir a franquia da conta. O texto de uma tarefa precisa de confirmação. A opção do computador usa F8. No Antigravity os comandos `/voice live` e `/voice stop` controlam o microfone do computador.

## Atualizar e voltar

Na pasta `blood` de um clone sem alterações locais, registre a versão atual e atualize somente por avanço direto. Se o Git indicar divergência, preserve suas alterações e use um clone novo.

```bash
git rev-parse HEAD
git pull --ff-only origin main
./scripts/setup-linux.sh
~/.local/bin/pastor-blood-native version
```

Para usar novamente uma revisão anterior, crie uma cópia separada com `git worktree add --detach ../pastor-anterior <commit>` a partir da raiz do repositório e rode `./scripts/setup-linux.sh` na pasta `blood` dessa cópia. Em um clone raso, preserve a revisão anotada localmente. Reinicie o servidor com a mesma origem e verifique o pareamento. Para voltar ao Pastor clássico, encerre a prévia e use o atalho e o comando da instalação clássica.

O instalador confere o conteúdo com SHA-256, guarda versões em `~/.local/share/pastor-blood-native/releases/` e troca o link `current`. Para a janela, feche e reabra. Um serviço apontado para um diretório específico permanece nele até o administrador trocar a unidade e reiniciar o respectivo serviço. Ao trocar um serviço privado, valide a origem, saúde, pareamento e permissões. Preserve a versão anterior para retorno. Mantenha o processo original e o diretório de estado separados.

O aviso interno é entregue por estação quando o cliente lê a nova versão. Para computadores independentes, cada administrador deve instalar a versão aprovada no seu próprio servidor. O pacote não inclui um serviço de distribuição, credenciais ou assinatura de publicação.

## Compilar do código-fonte

Para desenvolvimento, use o diretório de ferramentas criado pelo instalador acima ou ajuste `PBHOME` se o SDK estiver em outro lugar. A compilação local usou Blood 0.0.19, o compilador C do sistema, LLD com `wasm-ld`, os cabeçalhos das bibliotecas acima e wgpu-native v29.0.1.1. O código-fonte contém o arquivo de versões `sdk/package.lock`. O comando `sdk` baixa os pacotes do SDK. Os demais passos trabalham com as cópias preparadas.

```bash
export PBHOME="${XDG_DATA_HOME:-$HOME/.local/share}/pastor-blood-native/toolchain-0.0.19-29.0.1.1"
export PATH="$PBHOME/sdk/bin:$PBHOME/lld/usr/bin:$PATH"
export LD_LIBRARY_PATH="$PBHOME/wgpu/lib:$PBHOME/lld/usr/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
blood --version
./build.sh sdk
./build.sh all build
./scripts/install-linux.sh
```

Disponibilize `webgpu.h` e `wgpu.h` em `$PBHOME/wgpu/include/webgpu/` e `libwgpu_native.so` em `$PBHOME/wgpu/lib/`. O compilador e o vinculador também podem estar no PATH do sistema. O SDK completo e o wgpu-native não são redistribuídos no arquivo de fontes. Em modo `build`, cada destino recebe um cache temporário vazio do compilador Blood, separado do cache de desenvolvimento. A compilação de `surface` precede a de `mobile` para que o identificador inclua os recursos das duas telas. O manifesto de instalação inclui também os executáveis. Veja os avisos de terceiros em `docs/blood/` e a licença da fonte em `docs/LICENSE-geist.txt`.

## Guardar uma cópia

Após uma compilação completa, `./scripts/package-linux.sh` cria os arquivos de fontes, Linux x86-64 e `SHA256SUMS.txt` em `.build/packages/<versão>/`. Para outro destino, acrescente o caminho de uma pasta nova. No diretório que contém os dois pacotes, execute `sha256sum -c SHA256SUMS.txt` antes de extrair. O resumo detecta diferenças de conteúdo. Confira que a lista de hashes veio de uma origem confiável.
