# Pastor Blood validation

[Português (Brasil)](VALIDACAO.md) · **English**

We tested interface build `blood-36055ad84fad` on December 23, 2026 on Linux x86-64 with
Blood 0.0.19, WebKit 26.5 and Chromium 159.0.8154.58.

## Opening a conversation

Each value is the median of 11 trials per build and browser. The baseline is the earlier
hybrid React and Blood preview. Classic stable Pastor was outside this comparison.
Speedup divides the baseline median by the Blood median, then rounds the result.

### Published build

In `blood-36055ad84fad`, the chat opened 4.1× faster in WebKit and 2.7× faster in Chromium.
The inbox opened in roughly half the time. See the [individual trials](medicoes-main.json).

| Browser | Build | Inbox | 40-message chat | Gzip bodies through 200 ms after chat |
| --- | --- | ---: | ---: | ---: |
| WebKit | Earlier React and Blood preview | 222 ms | 272 ms | 903,391 bytes |
| WebKit | Blood | 112 ms | 67 ms | 499,563 bytes |
| Chromium | Earlier React and Blood preview | 152 ms | 128 ms | 908,770 bytes |
| Chromium | Blood | 79 ms | 48 ms | 500,985 bytes |

### First benchmark

For `blood-fa42acd99d6c` the rounded speedups were 4× and 3×. The
[first benchmark](medicoes.json) and the repeat use independent trials.
The browser adapter changed between builds. Timings also vary between runs.

| Browser | Build | Inbox | 40-message chat | Gzip bodies through 200 ms after chat |
| --- | --- | ---: | ---: | ---: |
| WebKit | Earlier React and Blood preview | 240 ms | 303 ms | 903,391 bytes |
| WebKit | Blood | 134 ms | 76 ms | 499,505 bytes |
| Chromium | Earlier React and Blood preview | 175 ms | 143 ms | 908,770 bytes |
| Chromium | Blood | 86 ms | 47 ms | 500,927 bytes |

### Method

`tests/compare.mjs` serves both interfaces locally over HTTP with gzip compression and
equivalent synthetic data for their respective protocols. Each trial uses a fresh 390 × 844
touch context, completed tour, fake pairing, no service worker and no HTTP cache. We reuse
the browser process, alternate build order and discard one warm-up per build.

Inbox time runs from navigation to the frame after the project card appears. Chat time runs
from the card's `click` event to the frame after the test finds all 40 bubbles and the expected
text in the last one. The test sends no requests to a model provider. Size sums response
`Content-Length` values through 200 ms after display. It excludes headers.

These results describe the two complete Pastor interfaces in a local test. They have different
components, supporting data, animations and loading strategies. The test cannot isolate a
language effect or predict model latency, server throughput, cellular performance or physical
iPhone results. The deployed server compresses Wasm modules. The benchmark gzips all assets.

## Coverage

The public tests use disposable state. The private origin and local read-only checks below
were performed on the first build. The repository suites ran again on the published build.

| Area | Checks |
| --- | --- |
| Build | Checks and lint on four targets. The compiler offers suggestions. Two native Linux programs and two Wasm modules build successfully. |
| Reproducibility | Independent clean builds matched all 35 output files, including programs, Wasm and browser assets. |
| Blood tests | 67 server, 59 mobile, 61 desktop. All 187 executions passed. Shared tests run in more than one target. |
| Server | Eight access, file and device cases, 13 end-to-end flows and three passkey cases. Chromium registered a virtual ES256 authenticator, signed out and signed back in. |
| Mobile | WebKit and Chromium at 320 and 390 px. Themes, editor, small keyboard, scrolling, reduced motion, uploads, shortcuts, filters, tools and return to latest. |
| History | 1,341 synthetic records. Sixteen pages back and forward. A result 14 pages back with highlight and surrounding messages. |
| Tabs and tools | 300 simulated tabs using SQLite and a Herdr fixture. Four switches by search with separate drafts. Both views expand completed groups and keep pending actions and errors visible. |
| OpenCode | Real OpenCode 2.0.29 and Herdr Core 0.1.23 on an isolated network with a test provider. Three tabs, models, search, cancel, model switch and preservation of computer drafts. |
| Review | Different local models, one terminal launch and canceled confirmation without sending. Simulated handoff to a Codex reviewer, including draft conflicts. |
| Delivery | Three real OpenCode terminals with a local provider in WebKit and Chromium. The worker got one task and the reviewer got one quotation and review request. Original draft retained. |
| Native UI | WebKit and Chromium at 390 and 1100 px. Production Linux window under Xvfb, file picker and close during a request. |
| Installation | Two identical installs produced one release. Desktop entry, three independent pairing scopes and server shutdown on window close. |
| Updates | The previous web app switched in 60 s in WebKit and 62 s in Chromium with theme, fake token and draft preserved. Blood-to-Blood updates waited for an idle inbox and displayed the notice. |
| Voice | Local signaling, synthetic WebRTC audio, denied and granted microphone access, confirmation, one send, reply, mute, hangup and preserved draft. |
| Private origins | Two HTTPS origins with fresh profiles. Identity, origin checks, blocked unpaired private API access, manifest, service worker, Wasm and native view. |

The first build also displayed seven local conversations in a temporary read-only instance
in both browsers without horizontal overflow. No private conversation content, identifiers or
pairing records are distributed. Physical device validation, a live provider call and external
model tasks are still open. We did not measure token savings, cost or battery life.

## Repeat the checks

After a [manual build](INSTALLATION.md#build-manually), run the groups you need on Linux.
Integration tests require local permission to create user and network namespaces, `unshare -Urn`,
`ip`, `setsid`, Python with `cryptography`, Node, Playwright, WebKit and Chromium.
Voice tests also use `ws`. Desktop tests use Xvfb, XTest, Zenity and `desktop-file-validate`.
Terminal tests use `hc` and `opencode`. Tests use temporary profiles and fake credentials.

```bash
./build.sh sdk
./build.sh all build
./scripts/test.sh unit host mobile native opencode voice
```

Set `WEBKIT_BIN` and `CHROMIUM_BIN` for custom browser locations. If the test modules are
outside Node's normal resolution paths, set `PLAYWRIGHT_MODULE` and `WS_MODULE` to the
absolute paths of their entry files.

The optional upgrade and comparison checks need an offline copy of the previous hybrid
preview including `index.html`, `build-info.json`, `surface.wasm`, `sw.js` and other assets.
Place its synthetic `phone-handlers.mjs` fixture in the parent directory. This older
distribution is separate from the published source. Both sets of raw measurements above
are available without it.

```bash
export PASTOR_PREVIOUS_WEB="/path/to/previous/phone"
./scripts/test.sh upgrade
SAMPLES=11 ./scripts/test.sh compare
```

New measurements go to `.build/results/compare.json`. The experimental `localStorage` warning
comes from importing the older UI's test fixture in Node.
