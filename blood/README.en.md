# Pastor Blood

[Português (Brasil)](README.md) · **English** · [Installation](docs/INSTALLATION.md) · [Tests](docs/VALIDATION.md)

**Pastor Blood** is the new edition of **AD3 Digital**'s system for orchestrating AI agents.
Bring your Herdr conversations together, choose one agent to work on a task and ask another
to review the answer. Check what each agent will receive before you send it.

We're rewriting Pastor in Blood. The server and Linux window already run as native executables.
Both browser views use Blood compiled to WebAssembly. This edition has its own installation
and data directory. The steps below use the Brazilian Portuguese labels shown in the app.

> [!IMPORTANT]
> This Linux x86-64 preview uses [Blood](https://blood-lang.org/) in early pre-alpha.
> Start with a private test project. If you already have a station, go to the
> [phone guide](docs/INSTALLATION.md#iphone-and-private-stations).

## Try a two-agent workflow

Use a test project with a conversation open in Herdr Core. Choose models that are available
on your own accounts.

1. Open **Conversas** and select a chat. Tap the model at the top or **Rápido → Modelos**.
   The `/models` and `/model` shortcuts open the selector supported by the active CLI. In
   OpenCode, tap the tab count in the corner and search by name or number.
2. Type a task and leave it unsent. Choose **⋯ → Passar tarefa a outro agente** to hand
   it off. Pick an existing conversation in the project or a work profile. Check the preview
   and tap **Inserir no rascunho**. Verify the destination before sending.
3. To ask for a second opinion, open an answer and choose **⋯ → Revisar com outro agente**.
   Pastor quotes the most recent answer on that page and asks the reviewer for evidence.
   The full chat, private reasoning and tool output stay out of the handoff. The reviewer
   receives the request when you confirm the send. A request to review without editing is an
   instruction to the agent. The destination CLI still controls its permissions.
4. Use the magnifier to search the page or **Buscar nas anteriores** to search older pages.
   **Ver no contexto** shows the surrounding messages. **Ir para o final** takes you back to
   the latest ones. Files and changes are available from the conversation menu when supported.

A preview expires after five minutes. The original draft stays on your device. Pastor protects
existing destination drafts. Task handoffs accept plain text and reject attachments, commands
and some common sensitive patterns. Always check the content yourself. Starting a new tab can
start a program with its existing account.

## Everyday controls

The mobile view keeps the conversation in front while the agent works.

- The usage strip shows available five-hour and weekly limits, reset time, context and speed.
  A dash means the provider did not report the value. `≈` marks an estimate.
- The activity line shows the current tool and file when available. Tap a tool for details.
  Tap the counter to expand a run of four or more completed actions. Errors and pending
  requests stay visible. Choose soft red or blue under **Opções → Aparência**. The browser
  honors reduced motion.
- **⋯ → Renomear neste aparelho** saves a local title. Each conversation keeps its own text
  draft. Select attachments again after a reload.
- **Opções → Blood Native UI** opens the Linux window's interface in the browser.
  The default view supports text selection, semantic markup, multiline input and device APIs.
- **Opções → Novidades** shows the installed interface version. On a server update, automatic
  reload waits for an idle inbox. The notice stays available until opened or dismissed.
- **Opções → Trocar de estação** opens a saved HTTPS station. Each station needs its own
  pairing. To move a task across computers, use **Copiar pedido**, switch stations and paste
  the text into the destination chat.

## What runs where

The same Blood state and action code serves the different screens.

| Part | Implementation |
| --- | --- |
| Server and CLI | Native Blood in `src/host`. Reads the Herdr Core socket, local history and SQLite. |
| State and behavior | `src/common` and `src/client` handle navigation, search, actions, confirmations and synchronization. |
| Mobile | Blood in `src/mobile` compiles to WebAssembly and creates semantic markup. |
| Linux window | Blood Native UI with `ui.app` in `src/desktop`. |
| Browser window | `ui.web.Surface` in `src/surface` uses the same `src/desktop/view_*.blood` views. |
| Browser adapter | HTML, CSS, JavaScript and SDK code connect to the DOM, canvas, layout, storage, networking, service workers, WebRTC and WebAuthn. |
| Build and tests | Shell packages and launches the binaries. Python, Node and Playwright run integration tests. |

The application runs independently of the classic server, React, Bun, TypeScript and Go.
System libraries and SDK platform code are still required. On iPhone the icon opens a Safari web app.

## Limits of the preview

Check these before choosing an installation for your project.

- You choose the station, CLI, model and when to send. Profiles do not compare prices or
  automatically dispatch jobs between computers.
- History depends on what each CLI records. Long conversations load in pages. Some tools may
  be visible only in the terminal.
- Phone voice requires the default view, HTTPS, WebRTC and a compatible Codex account on the
  computer. Other voice commands may use the computer's microphone.
- The preview covers Linux and browser access. The Windows installer, audio file transcription,
  push delivery while the app is closed and distribution of updates to independent computers
  remain outside this edition.

[Install and configure](docs/INSTALLATION.md) · [Validation](docs/VALIDATION.md) ·
[Platform contract in Portuguese](docs/platform.md) · [License](LICENSE) · [Trademarks](TRADEMARKS.md)
