# Pastor Blood

**Português (Brasil)** · [English](README.en.md) · [Instalação](docs/INSTALACAO.md) · [Testes](docs/VALIDACAO.md)

O **Pastor Blood** é a nova edição do sistema de orquestração de agentes de IA da **AD3 Digital**.
Reúna as conversas do Herdr, escolha um agente para executar a tarefa e peça a outro que revise
a resposta. Você confere o que cada um recebe antes de enviar.

Estamos reescrevendo o Pastor em Blood. O servidor e a janela Linux já rodam como executáveis
nativos. As duas telas de navegador usam Blood compilado para WebAssembly. Esta edição tem
instalação e diretório de dados próprios.

> [!IMPORTANT]
> Esta prévia para Linux x86-64 e Herdr Core usa [Blood](https://blood-lang.org/) em pré-alfa.
> Comece em um projeto de teste. Quem já tem o endereço privado da turma pode ir direto ao
> [guia do celular](docs/INSTALACAO.md#iphone-e-estações-privadas).

## No celular

1. Abra o endereço privado da estação. Quem já estava pareado nessa origem normalmente pode usar o mesmo ícone. Para uma instalação nova, veja [Instalação](docs/INSTALACAO.md).
2. Escolha uma conversa. Para mudar de modelo, toque no modelo do topo ou em **Rápido → Modelos**. Os comandos `/models` e `/model` abrem o seletor de acordo com o programa ativo. No OpenCode a lista de abas fica no contador no canto. A busca aceita nome ou número.
3. Para passar trabalho a outro agente, escreva **sem enviar** e use **⋯ → Passar tarefa a outro agente**. Escolha uma conversa do projeto ou um perfil de execução. Revise a prévia, toque em **Inserir no rascunho** e confira o destino antes de enviar.
4. Para uma segunda opinião, use **⋯ → Revisar com outro agente**. O Pastor cita a resposta mais recente da página aberta e pede evidências. O histórico completo, o raciocínio privado e as saídas das ferramentas ficam de fora. O agente recebe o pedido quando você confirma o envio. A instrução para revisar sem editar é um pedido ao agente. As permissões continuam a cargo do programa escolhido.
5. Na lupa, filtre a página ou use **Buscar nas anteriores**. **Ver no contexto** abre as mensagens em volta do resultado. **Ir para o final** retoma as mensagens recentes. Os arquivos e as alterações aparecem no menu da conversa quando disponíveis.

O pedido original continua no aparelho. Uma prévia expira em cinco minutos. Um rascunho existente no destino fica protegido. A transferência de tarefa aceita texto simples e recusa anexos, comandos e alguns padrões de dados sensíveis. Revise sempre o conteúdo antes de enviar. Uma nova aba inicia o programa com o perfil escolhido e pode usar a conta que já está configurada nele.

## No dia a dia

- A faixa de uso mostra os dados fornecidos pelo agente, como limites de cinco horas e da semana, horário de renovação, contexto e velocidade. O traço indica informação ausente. O sinal `≈` indica uma estimativa.
- O indicador de atividade mostra a ferramenta e, quando disponível, o arquivo atual. Toque na ferramenta para ver os detalhes. A partir de quatro ações concluídas em sequência, toque no contador para abrir o grupo. Erros e pedidos pendentes continuam visíveis. O tema vermelho suave e o azul ficam em **Opções → Aparência**. O navegador respeita a preferência por reduzir movimento.
- **⋯ → Renomear neste aparelho** grava um título local. Os rascunhos de texto ficam separados por conversa. Um arquivo selecionado precisa ser escolhido de novo depois de recarregar.
- **Opções → Blood Native UI** abre a mesma interface da janela Linux em uma superfície do navegador. A tela padrão oferece seleção de texto, leitura semântica, entrada em várias linhas e acesso às APIs do aparelho.
- **Opções → Novidades** mostra a versão instalada. Ao mudar a versão da interface no servidor, o navegador identifica a atualização. A recarga automática espera a lista de conversas livre. Ao entrar na versão nova, o aviso fica disponível até ser aberto ou dispensado.
- **Opções → Trocar de estação** abre outra origem HTTPS cadastrada. Cada estação exige seu próprio pareamento. Para levar o texto, use **Copiar pedido**, vá para a estação de destino e cole no chat escolhido.

## O que roda onde

| Componente | Implementação |
| --- | --- |
| Servidor e CLI | `src/host` em Blood nativo no Linux. Acessa o socket do Herdr, arquivos de histórico e SQLite localmente. |
| Modelo, ações, efeitos e protocolos | `src/common` e `src/client` em Blood. Estado, roteamento, seleção, busca, confirmações e sincronização. |
| Tela móvel | `src/mobile` em Blood para WebAssembly. O módulo cria a marcação semântica. O navegador apresenta o documento. |
| Janela Linux | `src/desktop` em Blood Native UI com `ui.app`. |
| Janela no navegador | `src/surface` em Blood com `ui.web.Surface`. Compila as mesmas telas de `src/desktop/view_*.blood`. |
| Integração com o navegador | HTML, CSS, JavaScript e o runtime do SDK fazem a conexão com DOM, canvas, layout, armazenamento, rede, service worker, WebRTC e WebAuthn. |
| Compilação e testes | Shell para empacotar e iniciar os binários, Python e Node com Playwright para validar integrações. |

O servidor e as telas dispensam React, Bun, TypeScript, Go e o servidor da versão anterior. Há dependências de sistema e código de plataforma do SDK. O atalho do iPhone continua sendo um aplicativo web do Safari. Não há pacote iOS assinado.

## Limites desta edição

- O operador escolhe a estação, o programa, o modelo e o momento do envio. Os perfis não comparam preços nem encaminham tarefas automaticamente entre computadores.
- O histórico depende dos dados publicados por cada agente. Em conversas longas o Pastor traz páginas, com limites de memória. Uma ferramenta ausente do registro original pode aparecer somente no terminal.
- A ligação pelo microfone do celular depende da tela padrão, HTTPS, WebRTC e da conta do Codex no computador. Em outros programas o ícone pode acionar a voz do próprio computador. Veja [Instalação](docs/INSTALACAO.md).
- A edição cobre Linux e acesso por navegador. Instalação Windows, transcrição de arquivos de áudio, emissor de push com o app fechado e distribuição de atualizações para instalações independentes ainda não estão disponíveis neste pacote.

[Instalar e configurar](docs/INSTALACAO.md) · [Conferir os testes](docs/VALIDACAO.md) · [Contrato de plataforma](docs/platform.md) · [Licença](LICENSE) · [Marcas](TRADEMARKS.md)
