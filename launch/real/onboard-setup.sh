#!/bin/sh
# Opens a brand-new Claude Code for the onboarding video: its own config with
# no parley plugin, a machine parley has never seen, and the real parley.codes.
# Needs a one-time login: CLAUDE_CONFIG_DIR=~/.parley-demo/claude claude, /login,
# and the AgentMail key in ~/.parley-demo/agentmail.key for the demo's account.
set -eu
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
REPO=$(cd "$(dirname "$0")/../.." && pwd)
D=/tmp/demo-onboard
CC="$HOME/.parley-demo/claude"
T="tmux -L parleydemo -f /tmp/demo.tmux.conf"

printf 'set -g status off\nset -g focus-events on\nset -g pane-border-status top\nset -g pane-border-style fg=colour240\nset -g pane-active-border-style fg=colour240\nset -g pane-border-format " #[bold]#{@label} "\n' > /tmp/demo.tmux.conf
$T kill-server 2>/dev/null || true
CLAUDE_CONFIG_DIR="$CC" claude plugin uninstall parley@parley >/dev/null 2>&1 || true
CLAUDE_CONFIG_DIR="$CC" claude plugin marketplace remove parley >/dev/null 2>&1 || true
rm -rf "$D" "$CC"/projects/-private-tmp-demo-onboard-*
mkdir -p "$D/hooli/checkout"
cd "$D/hooli/checkout"
printf '{ "name": "checkout", "type": "module" }\n' > package.json
git init -q -b main
git config user.name hooli
git config user.email dev@hooli.example
git add -A
git commit -qm "checkout"

(cd "$REPO" && bun launch/real/parley-signin.ts signin && bun launch/real/parley-signin.ts clean) >&2
PARLEY_HOME="$D/.parley" bun -e "import { newIdentity } from '$REPO/src/crypto.ts'; import { writeJson } from '$REPO/src/home.ts'; writeJson('$D/.parley', 'machine.json', newIdentity('hooli-laptop'), true)"

cat > "$D/run.sh" <<EOF
#!/bin/sh
cd "$D/hooli/checkout"
exec env -u REX_SESSION -u REX_BLOCK -u REX_SERVER -u REX_CLIENT -u CLAUDECODE -u CLAUDE_CODE_SESSION_ID \\
  -u CLAUDE_CODE_MESSAGING_SOCKET -u CLAUDE_CODE_MESSAGING_TOKEN -u CLAUDE_CODE_ENTRYPOINT \\
  CLAUDE_CONFIG_DIR="$CC" PARLEY_HOME="$D/.parley" PARLEY_DAEMON=off DISABLE_AUTOUPDATER=1 \\
  claude -n hooli-checkout --model sonnet --effort low --permission-mode manual --no-chrome \\
  --disallowedTools SendMessage AskUserQuestion \\
  --allowedTools "WebFetch(domain:parley.codes)" mcp__plugin_parley_parley
EOF

$T new-session -d -s d -x 200 -y 50 "sh $D/run.sh"
$T set -p -t d:0.0 @label 'Hooli'

calm=0
for i in $(seq 160); do
  s=$($T capture-pane -p -t d:0.0)
  case "$s" in
    *"trust this folder"*) $T send-keys -t d:0.0 Down Enter; calm=0; sleep 2 ;;
    *"Enter to confirm"* | *"Esc to cancel"*) $T send-keys -t d:0.0 Escape; calm=0; sleep 1.5 ;;
    *"Claude Code v"*) calm=$((calm + 1)); [ "$calm" -ge 6 ] && { $T send-keys -t d:0.0 C-l; echo ready; exit 0; } ;;
  esac
  sleep 0.5
done
echo "the session never came up" >&2
exit 1
