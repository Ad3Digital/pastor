# Validação de Pastor Blood

[Português (Brasil)](VALIDACAO.md) · [English](VALIDATION.md)

Versão da interface na publicação `blood-36055ad84fad`. Testes de 23 de dezembro de 2026 em Linux x86-64, com Blood 0.0.19, WebKit 26.5 e Chromium 159.0.8154.58.

## Abertura em navegador

As tabelas mostram medianas de 11 rodadas por versão em cada navegador. Todas as comparações usam como referência a prévia híbrida React e Blood. A versão estável clássica não participou. O ganho é o tempo da prévia dividido pelo tempo do Blood, arredondado depois da divisão.

### Compilação da publicação

Em `blood-36055ad84fad` o chat abriu 4,1× mais rápido no WebKit e 2,7× no Chromium. A lista abriu em cerca de metade do tempo. Veja os [dados individuais](medicoes-main.json).

| Ambiente | Versão | Lista | Conversa de 40 mensagens | Corpos gzip até 200 ms depois da conversa |
| --- | --- | ---: | ---: | ---: |
| WebKit | Anterior, React e Blood | 222 ms | 272 ms | 903.391 bytes |
| WebKit | Blood | 112 ms | 67 ms | 499.563 bytes |
| Chromium | Anterior, React e Blood | 152 ms | 128 ms | 908.770 bytes |
| Chromium | Blood | 79 ms | 48 ms | 500.985 bytes |

### Primeira medição

Em `blood-fa42acd99d6c` os ganhos arredondados foram 4× e 3×. Os [dados da primeira medição](medicoes.json) e da repetição são independentes. A integração com o navegador mudou entre as duas compilações. As medições variam entre execuções.

| Ambiente | Versão | Lista | Conversa de 40 mensagens | Corpos gzip até 200 ms depois da conversa |
| --- | --- | ---: | ---: | ---: |
| WebKit | Anterior, React e Blood | 240 ms | 303 ms | 903.391 bytes |
| WebKit | Blood | 134 ms | 76 ms | 499.505 bytes |
| Chromium | Anterior, React e Blood | 175 ms | 143 ms | 908.770 bytes |
| Chromium | Blood | 86 ms | 47 ms | 500.927 bytes |

### Método

`tests/compare.mjs` serve as duas interfaces localmente por HTTP, com compressão gzip e respostas sintéticas equivalentes para os dois protocolos. Cada rodada abre um contexto novo de 390 × 844 com toque, tour concluído, pareamento fictício, service worker desativado e cache HTTP desativado. O processo do navegador é reutilizado. A ordem das versões alterna. Uma rodada de aquecimento por versão é descartada.

A lista é medida desde a navegação até o quadro seguinte ao desenho do cartão do projeto. A medida da conversa começa no evento `click` do cartão e termina no quadro seguinte à presença de todos os 40 balões com o texto esperado no último. A observação ocorre no navegador, sem envio de mensagens a um provedor. O tamanho considera o `Content-Length` das respostas recebidas até 200 ms depois, sem o tráfego de cabeçalhos.

Os números descrevem a experiência neste cenário local das duas versões do Pastor. As compilações têm componentes, dados auxiliares, animações e estratégias de carregamento diferentes. O teste não isola o efeito da linguagem, nem simula o rádio do iPhone ou a latência do Tailscale. Em produção, o servidor Blood comprime os módulos Wasm, e o servidor do teste aplica gzip a todos os recursos.

## Cobertura

Os testes a seguir usam dados descartáveis. As verificações de rotas privadas e as leituras locais foram feitas na primeira compilação. As suítes do repositório foram repetidas na compilação da publicação.

| Etapa | Resultado |
| --- | --- |
| Compilação | `check` nos quatro destinos, `lint` sem avisos ou erros bloqueantes, com sugestões do compilador. Servidor e janela Linux nativos, dois módulos Wasm. |
| Reprodutibilidade | Duas compilações limpas em diretórios distintos produziram os mesmos 35 arquivos, incluindo executáveis, Wasm e recursos web. |
| Testes Blood | 67 no servidor, 59 no cliente móvel e 61 no desktop. Total de 187 execuções aprovadas. As suítes recompilam testes do código compartilhado. |
| Servidor | 8 testes de acesso, arquivos e dispositivos, 13 fluxos ponta a ponta e 3 de chave de acesso. Chromium com autenticador virtual ES256 confirmou cadastro, saída e nova entrada. |
| Celular | WebKit e Chromium com larguras de 320 e 390 px. Temas, preenchimento do editor, teclado reduzido, rolagem, movimento reduzido, uploads, atalhos, filtro, ferramentas e retorno ao fim. |
| Histórico | 1.341 registros sintéticos. Navegação de 16 páginas para trás e 16 para a frente. Resultado de busca 14 páginas antes, destaque e vizinhança. |
| Abas e ferramentas | 300 abas simuladas com SQLite e Herdr de teste. Quatro mudanças por busca e rascunhos independentes. Sequências de ações concluídas abrem e fecham nas duas telas. Ações pendentes e falhas permanecem visíveis. |
| Integração OpenCode | OpenCode 2.0.29 e Herdr Core 0.1.23 reais em rede isolada, com provedor de teste. Três abas, modelos, pesquisa, cancelamento, troca de modelo e preservação do rascunho do computador. |
| Execução e revisão | Duas instâncias do OpenCode com modelos locais diferentes, uma única abertura de terminal e confirmação cancelada sem enviar o pedido. Transferência para revisor Codex simulada, inclusive colisão de rascunhos. |
| Envio e resposta | No WebKit e no Chromium, três terminais reais do OpenCode com provedor local de teste. O executor recebeu uma tarefa, o revisor recebeu uma citação e as instruções de revisão. Um envio por destino e rascunho de origem preservado. O primeiro envio passou a esperar a identidade da nova conversa antes de atualizar o histórico. |
| Native UI | WebKit e Chromium em 390 e 1100 px. Janela de produção executada no Xvfb, inclusive seletor de arquivos e fechamento com requisição em andamento. |
| Instalação | Duas instalações iguais geram uma única versão. Validação do atalho e dos três pareamentos separados. O servidor temporário do desktop termina ao fechar a janela. |
| Atualização | O aplicativo web anterior em execução passou para esta versão sem toque em 60 s no WebKit e 62 s no Chromium, com token fictício, tema e rascunho preservados. Atualização entre versões Blood aguardou a lista livre e entregou o aviso interno. |
| Voz | Sinalização local, dois pares WebRTC com áudio sintético, permissão recusada e concedida, confirmação, um único envio ao Herdr de teste, resposta, silenciar, desligar e preservação do rascunho. |
| Rotas privadas | Duas origens HTTPS verificadas com perfis limpos em cada navegador. Identidade, restrição de origem, bloqueio das APIs privadas sem pareamento, manifesto, service worker, Wasm e tela nativa conferidos. |

Também houve leitura de sete conversas locais por uma instância efêmera em modo de leitura. Os dois navegadores exibiram mensagens em todas elas sem extrapolar a largura. Os textos, identificadores e registros de pareamento dessas conversas não fazem parte do pacote.

A verificação no aparelho físico, a chamada com conta real e uma tarefa paga ou gratuita com o provedor externo permanecem em aberto. Não se mediu economia de tokens, custo ou bateria.

## Repetir

Após [compilar manualmente](INSTALACAO.md#compilar-do-código-fonte), execute os grupos desejados no Linux. É preciso ter permissão local para criar namespaces de usuário e rede. Os testes de integração usam `unshare -Urn`, `ip`, `setsid`, Python com `cryptography`, Node, Playwright, WebKit e Chromium. A suíte de voz usa também `ws`. A janela usa Xvfb, XTest, Zenity e `desktop-file-validate`. A suíte de terminais precisa de `hc` e `opencode` instalados. A configuração do teste usa credenciais fictícias e perfis temporários.

```bash
./build.sh sdk
./build.sh all build
./scripts/test.sh unit host mobile native opencode voice
```

Se os navegadores estiverem em caminhos diferentes, defina `WEBKIT_BIN` e `CHROMIUM_BIN`. Para módulos instalados fora da resolução padrão do Node, defina `PLAYWRIGHT_MODULE` e `WS_MODULE` com os caminhos absolutos dos arquivos de entrada dos módulos.

A transição e a comparação usam uma cópia local da versão anterior com `index.html`, `build-info.json`, `surface.wasm`, `sw.js` e demais recursos. Coloque o módulo de dados sintéticos `phone-handlers.mjs` no diretório pai dessa cópia. Esse material da versão antiga é opcional e fica fora da distribuição nova.

```bash
export PASTOR_PREVIOUS_WEB="/caminho/para/copia/phone"
./scripts/test.sh upgrade
SAMPLES=11 ./scripts/test.sh compare
```

Os dados da nova medição ficam em `.build/results/compare.json`. O aviso experimental de `localStorage` vem da importação do módulo de testes da interface antiga no Node.
