# Pastor Blood

[Português (Brasil)](README.md) · **English** · [Install Blood](blood/docs/INSTALLATION.md) · [Classic Pastor](#classic-pastor)

**Ask one agent to build. Ask another to review. Follow both from your phone.**

Pastor puts the conversations running on your computer in one inbox. Open a chat in OpenCode,
check the files it changed and ask Codex for a second opinion. You pick the destination and
review the text before sending it. Each conversation keeps its own draft.

![Pastor Blood shows an Antigravity chat and the choice of a worker and reviewer. The phones show sample data in Portuguese.](assets/pastor-blood.png)

## What you can do

- **Open a chat directly.** Read message bubbles with highlighted code, expand a tool call or
  switch to the terminal. Pick soft red or blue and keep your device's reduced motion setting.
- **Find one chat among hundreds.** Search OpenCode tabs by number or name. Give a chat a local
  title, search older messages and open a match with the surrounding conversation.
- **See what is happening.** A gear shows the current tool and file. Completed actions fold into
  groups. Errors and approval requests stay visible.
- **Choose a model and track usage.** Tap **Rápido → Modelos** or type `/models`. See five-hour
  and weekly limits, reset times, context and tokens per second when the agent reports them.
- **Mix models, tools and computers.** Set up work and review profiles, for example DeepSeek in
  OpenCode and Astra in Codex. Preview each handoff and pair each computer separately. Model
  availability, permissions and charges depend on your accounts.
- **Move between phone and desktop.** Attach files, inspect changes and, with a compatible
  account, talk to Codex through the phone's microphone. The Linux window uses Blood Native UI.

[User guide](blood/README.en.md) · [Profiles](blood/docs/INSTALLATION.md#choose-a-worker-reviewer-and-station) · [Voice](blood/docs/INSTALLATION.md#voice) · [Server source](blood/src/host) · [Mobile source](blood/src/mobile)

## How fast does a chat open?

In a local test with **40 messages**, this build opened a chat **4.1× faster in WebKit**
and **2.7× faster in Chromium** than the previous React and Blood preview.

| Browser | Previous preview | Pastor Blood | Speedup |
| --- | ---: | ---: | ---: |
| WebKit | 272 ms | 67 ms | **4.1×** |
| Chromium | 128 ms | 48 ms | **2.7×** |

These are medians of 11 trials per build and browser on Linux with simulated data. Timing
starts with the click and ends when all 40 bubbles are on the page. The comparison excludes
model response time, a cellular connection and a physical iPhone.

[Method, builds and limits](blood/docs/VALIDATION.md) · [Individual runs](blood/docs/medicoes-main.json)

<details>
<summary>See the first benchmark with 4× and 3× speedups</summary>

The first build (`blood-fa42acd99d6c`) used the same scenario. The table above shows a
second measurement using the build published here (`blood-36055ad84fad`).

![First run. Median opening time fell from 303 to 76 ms in WebKit and from 143 to 47 ms in Chromium.](assets/pastor-blood-benchmark.png)

[First benchmark data](blood/docs/medicoes.json)

</details>

## Choose an edition

| I want to | Start here |
| --- | --- |
| Try Blood with Herdr Core on Linux x86-64 | [Prepare the computer](blood/docs/INSTALLATION.md) |
| Open Blood on my phone over a private network | [Connect through Tailscale](blood/docs/INSTALLATION.md#access-through-tailscale) |
| Keep the stable installers and updater | [Classic Pastor](#classic-pastor) |

Blood is an **opt-in preview** on `main`. The server and CLI are native Blood executables.
The browser runs Blood compiled to WebAssembly with HTML, CSS and JavaScript for platform
access. This edition runs without React or Bun. The in-app labels are in Brazilian Portuguese.

> [!IMPORTANT]
> [Blood](https://blood-lang.org/) is in early pre-alpha. Start with a test project on a
> private computer. This installation is separate from classic Pastor. `pastor update`
> continues to follow stable releases.

After installing the [prerequisites](blood/docs/INSTALLATION.md#prerequisites), run these
commands on Linux as your regular user, without `sudo`.

```bash
git clone --depth 1 --branch main https://github.com/Ad3Digital/pastor.git pastor-blood
cd pastor-blood/blood
./scripts/setup-linux.sh
~/.local/bin/pastor-blood-native pair
PASTOR_PORT=18798 ~/.local/bin/pastor-blood-native serve
```

Open [127.0.0.1:18798](http://127.0.0.1:18798/) **on the same computer** and enter the code.
Keep the terminal open. Start an agent in [Herdr Core](https://herdr.dev/core/) to see a chat.
If your class already has a private address, follow the [phone guide](blood/docs/INSTALLATION.md#iphone-and-private-stations).

## Classic Pastor

The existing installers follow the latest stable release. Use the
[Windows instructions](README.md#instalar-no-windows) or the [installation guide](docs/install.md)
for Linux, Windows and other installation options. The stable CLI is `pastor`.
Each address has its own pairing. Follow the command shown on that address.

[Documentation](docs/) · [Changelog](CHANGELOG.md) · [License](LICENSE) · [Trademarks](TRADEMARKS.md)

Pastor is an independent fork of [ColliePWA](https://github.com/AltanS/collie) by Altan Sarisin,
maintained by AD3 Digital under the MIT license.
