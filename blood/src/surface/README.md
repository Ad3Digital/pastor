# Pastor no navegador com Blood Native UI

A página `/native/` usa `ui.web.Surface` do Blood 0.0.19. O módulo WebAssembly compila as mesmas telas de `src/desktop/view_*.blood` e o mesmo controlador de `src/client`. O endereço da conversa aparece no fragmento da URL, como `/native/#/pane/t7`, para manter os arquivos estáticos no caminho da janela.

A origem do servidor é a mesma da interface padrão. O controlador compartilhado define as chaves da sessão, dos rascunhos e do tema em `localStorage`. O código de pareamento é transitório. Para entrar por chave de acesso ou usar a leitura semântica das mensagens com VoiceOver, abra a página padrão em `/`. Depois de parear, a janela em `/native/` usa a sessão já armazenada.

## Compilação

Com o SDK e os pacotes do projeto já instalados, execute na raiz do repositório.

```sh
src/surface/build.sh check
src/surface/build.sh lint
src/surface/build.sh build
```

A saída padrão é `dist/www/native/`. Para produzir um pacote isolado, use `SURFACE_OUT="$PWD/.build/surface-check/www/native" src/surface/build.sh`. O script usa pacotes de `sdk/package.lock`, sem baixar dependências. O servidor oferece `surface.wasm.gz` em resposta ao pedido por `surface.wasm` quando o navegador aceita gzip.

## Integração com o SDK

`runtime.sh` prepara uma cópia dos módulos oficiais do `ui.web`. Os pontos de integração permitem iniciar e encerrar os serviços do navegador e receber efeitos após cada quadro. O CSS padrão do SDK vai para `surface.css` para funcionar com a política de segurança do servidor.

`platform.js` executa os efeitos de rede, armazenamento, arquivos e área de transferência. A extensão do renderizador em `strokes.js` desenha os traços vetoriais estáticos e distribui as linhas com as métricas de `ui.OutlineText`. As fontes e quebras de linha podem variar em relação à janela Linux. O editor de resposta é de uma linha. A rolagem aceita toque, roda do mouse e teclas de página.

## Verificação isolada

`tests/surface.mjs` usa Playwright com uma estação sintética. Todas as requisições são interceptadas antes da rede. O teste verifica o arquivo gzip, a ausência de imports no WebAssembly e os fluxos de pareamento, histórico, rascunho, anexo, envio, controles e arquivos. Defina `PLAYWRIGHT_MODULE` se o Playwright estiver fora da resolução padrão do Node. Os caminhos dos navegadores podem ser fornecidos em `WEBKIT_BIN` e `CHROMIUM_BIN`.

```sh
for browser in chromium webkit
do
    node tests/surface.mjs "$browser" 390
    node tests/surface.mjs "$browser" 1100
done
```

O teste lê `SURFACE_OUT` com o mesmo padrão da build. `SHOTS` indica um diretório opcional para as capturas sintéticas. O protocolo de interceptação do WebKit omite o corpo de arquivos em algumas versões. Por isso o teste verifica também os bytes do arquivo no navegador antes do envio.
