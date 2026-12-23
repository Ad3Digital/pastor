#!/usr/bin/env bash
# Compile an isolated transport harness. Production cannot redirect account
# traffic and these substitutions never touch src or dist.
set -euo pipefail
cd "$(dirname -- "$0")/.."
PBHOME="${PBHOME:-$HOME/.local/share/pastor-blood}"
export PATH="$PBHOME/sdk/bin:$PBHOME/lld/usr/bin:$PATH"
export LD_LIBRARY_PATH="$PBHOME/lld/usr/lib:${LD_LIBRARY_PATH:-}"
./build.sh host stage
tmp="${PASTOR_VOICE_TEST_DIR:?Use scripts/test.sh voice}"
[[ "$tmp" =~ ^/tmp/voice-blood-[[:alnum:]]{8}$ && -d "$tmp" && -O "$tmp" && ! -L "$tmp" ]]
[[ -z "$(find "$tmp" -mindepth 1 -print -quit)" ]]
cp -R .build/host/{workspace.blood,pkg} "$tmp/"
cd "$tmp"
v="pkg/pastor/voice_provider.blood"
sed -i 's|const LIVE_API: str = .*|const LIVE_API: str = "http://127.0.0.1:19467/offer"|;s|const LIVE_SOCKET: str = .*|const LIVE_SOCKET: str = "ws://127.0.0.1:19467/live/"|;s|if !home.starts_with("/")|if !home.starts_with("/tmp/pastor-voice-") \|\| !home.starts_with("/")|' "$v"
sed -i 's|http.ClientFetchConfig.default()|http.ClientFetchConfig {allow_http:true,allow_private_ips:true}|;s|http.WsDialConfig {connect_timeout_ms|http.WsDialConfig {allow_private_ips:true,allow_insecure:true,connect_timeout_ms|' pkg/pastor/voice.blood
grep -F '/tmp/pastor-voice-' "$v"
if grep -E 'api\.openai\.com|chatgpt\.com' "$v"; then exit 2;fi
blood --db "$tmp/cache" build pastor.main -o "$tmp/test-host"
