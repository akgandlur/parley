#!/bin/sh
# Builds a throwaway sandbox for two made-up companies, Hooli and its
# payments vendor Initech, and opens one real Claude Code session for each
# side by side in a private tmux. Each side has its own parley identity and a
# verified account on a local cloud. Nothing in it names the machine it runs on.
set -eu
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
REPO=$(cd "$(dirname "$0")/../.." && pwd)
CLOUD=$(cd "$REPO/../parley-cloud" && pwd)
D=/tmp/demo
PIDS=/tmp/demo.pids
T="tmux -L parleydemo -f /tmp/demo.tmux.conf"
RELAY=ws://127.0.0.1:8799
ORIGIN=http://127.0.0.1:8798

printf 'set -g status off\nset -g focus-events on\nset -g pane-border-status top\nset -g pane-border-style fg=colour240\nset -g pane-active-border-style fg=colour240\nset -g pane-border-format " #[bold]#{@label} "\n' > /tmp/demo.tmux.conf
$T kill-server 2>/dev/null || true
[ -f "$PIDS" ] && xargs kill 2>/dev/null < "$PIDS" || true
for port in 8798 8799; do lsof -ti tcp:$port -sTCP:LISTEN 2>/dev/null | xargs kill 2>/dev/null || true; done
sleep 0.5
rm -rf "$D" "$PIDS" "$HOME"/.claude/projects/-private-tmp-demo-*
mkdir -p "$D/cloud" "$D/initech/webhooks/src" "$D/hooli/checkout/src" "$D/hooli/checkout/test/fixtures"
cp "$REPO/bin/parley.mjs" "$D/parley.mjs"

cd "$D/initech/webhooks"
cat > CHANGELOG.md <<'EOF'
# Initech webhooks

## 3.0.0

- Breaking: `amount_cents` and the top-level `currency` are gone. A charge now
  carries `amount: { value, currency }`.
- Signatures move to the `Initech-Signature-V3` header.

## 2.4.0

- Added `metadata` to every charge event.
EOF
cat > src/amount.js <<'EOF'
// ISO 4217 currencies with no minor unit.
const ZERO_DECIMAL = new Set(['JPY', 'KRW', 'VND', 'CLP', 'ISK']);

// value is in the currency's smallest unit: cents for USD and EUR, but whole
// yen, won and so on for zero-decimal currencies.
export function toWire(major, currency) {
  const code = currency.toUpperCase();
  const value = ZERO_DECIMAL.has(code) ? Math.round(major) : Math.round(major * 100);
  return { value, currency: code.toLowerCase() };
}
EOF
cat > src/charge.js <<'EOF'
import { toWire } from './amount.js';

export function chargeSucceeded(charge) {
  return {
    type: 'charge.succeeded',
    api_version: '3.0',
    data: {
      id: charge.id,
      amount: toWire(charge.amount, charge.currency),
      metadata: charge.metadata ?? {},
    },
  };
}
EOF
git init -q -b main
git config user.name initech
git config user.email dev@initech.example
git add -A
git commit -qm "webhooks 3.0.0: amounts move to amount { value, currency }"

cd "$D/hooli/checkout"
cat > package.json <<'EOF'
{
  "name": "checkout",
  "type": "module",
  "scripts": { "test": "node --test" }
}
EOF
cat > src/initech.js <<'EOF'
// Turns an Initech webhook into an update for our order.
export function orderUpdate(event) {
  if (event.type !== 'charge.succeeded') return null;
  const charge = event.data;
  return {
    orderId: charge.metadata.order_id,
    status: 'paid',
    total: charge.amount_cents / 100,
    currency: charge.currency.toUpperCase(),
  };
}
EOF
cat > test/fixtures/charge-usd.json <<'EOF'
{ "type": "charge.succeeded", "api_version": "3.0", "data": { "id": "ch_81f2", "amount": { "value": 2500, "currency": "usd" }, "metadata": { "order_id": "A-1042" } } }
EOF
cat > test/fixtures/charge-jpy.json <<'EOF'
{ "type": "charge.succeeded", "api_version": "3.0", "data": { "id": "ch_81f3", "amount": { "value": 3200, "currency": "jpy" }, "metadata": { "order_id": "A-1043" } } }
EOF
cat > test/initech.test.js <<'EOF'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { orderUpdate } from '../src/initech.js';

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));

test('a US dollar charge marks the order paid', () => {
  assert.deepEqual(orderUpdate(fixture('charge-usd')), { orderId: 'A-1042', status: 'paid', total: 25, currency: 'USD' });
});

test('a yen charge marks the order paid', () => {
  assert.deepEqual(orderUpdate(fixture('charge-jpy')), { orderId: 'A-1043', status: 'paid', total: 3200, currency: 'JPY' });
});
EOF
git init -q -b main
git config user.name hooli
git config user.email dev@hooli.example
git add -A
git commit -qm "initech: refresh webhook fixtures from their v3 sandbox"

(cd "$REPO"; nohup bun src/cli.ts relay --port 8799 --host 127.0.0.1 >"$D/relay.log" 2>&1 & echo $! >> "$PIDS")
(cd "$CLOUD"; PORT=8798 PARLEY_CLOUD_DB="$D/cloud/cloud.sqlite" nohup bun src/server.ts >"$D/cloud.log" 2>&1 & echo $! >> "$PIDS")
for i in $(seq 40); do curl -sf "$ORIGIN/api/issuer" >/dev/null && break; sleep 0.25; done

P="node $D/parley.mjs"
PARLEY_HOME="$D/.parley-shop" $P init --name hooli-checkout --relay $RELAY >/dev/null
PARLEY_HOME="$D/.parley-pay" $P init --name initech-integrations --relay $RELAY >/dev/null
(cd "$REPO" && bun launch/real/accounts.ts "$ORIGIN" "$D/cloud/outbox" "$D/parley.mjs" \
  "$D/.parley-shop=dev@hooli.example" "$D/.parley-pay=integrations@initech.example" >/dev/null)
ls "$D/.parley-pay/ids" > "$D/initech.id"

for s in shop pay; do
  uuidgen | tr 'A-Z' 'a-z' > "$D/$s.session"
done
node - "$D" <<'EOF'
const fs = require('fs'), p = require('path');
const D = process.argv[2];
const dirs = { shop: 'hooli/checkout', pay: 'initech/webhooks' };
for (const s of ['shop', 'pay']) {
  const home = p.join(D, `.parley-${s}`);
  const address = fs.readdirSync(p.join(home, 'ids'))[0];
  const session = fs.readFileSync(p.join(D, `${s}.session`), 'utf8').trim();
  fs.writeFileSync(p.join(home, 'claims.json'), JSON.stringify({ [address]: { pid: 1, session, dir: p.join(D, dirs[s]) } }));
  fs.writeFileSync(p.join(D, `mcp-${s}.json`), JSON.stringify({
    mcpServers: { parley: { command: 'node', args: [p.join(D, 'parley.mjs'), 'mcp'], env: {
      PARLEY_HOME: home, PARLEY_RELAY: 'ws://127.0.0.1:8799', PARLEY_CLOUD: 'http://127.0.0.1:8798', PARLEY_DAEMON: 'off', PARLEY_HOLD_SECONDS: '0' } } },
  }));
}
EOF

launcher() {
  cat > "$D/run-$1.sh" <<EOF
#!/bin/sh
cd "$D/$2"
exec env -u REX_SESSION -u REX_BLOCK -u REX_SERVER -u REX_CLIENT -u CLAUDECODE -u CLAUDE_CODE_SESSION_ID \\
  -u CLAUDE_CODE_MESSAGING_SOCKET -u CLAUDE_CODE_MESSAGING_TOKEN -u CLAUDE_CODE_ENTRYPOINT DISABLE_AUTOUPDATER=1 \\
  claude -n $3 --model sonnet --effort low --session-id $(cat "$D/$1.session") \\
  --strict-mcp-config --mcp-config "$D/mcp-$1.json" \\
  --settings '{"enabledPlugins":{"parley@parley":false}}' \\
  --disallowedTools SendMessage AskUserQuestion \\
  --allowedTools mcp__parley Edit Write "Bash(npm test*)" "Bash(npm run *)" "Bash(node --test*)" "Bash(git *)"
EOF
}
launcher shop hooli/checkout hooli-checkout
launcher pay initech/webhooks initech-integrations

$T new-session -d -s d -x 236 -y 50 "sh $D/run-shop.sh"
$T split-window -h -t d "sh $D/run-pay.sh"
$T set -p -t d:0.0 @label 'Hooli'
$T set -p -t d:0.1 @label 'Initech'
$T select-pane -t d:0.0

ready() {
  for i in $(seq 120); do
    s=$($T capture-pane -p -t "$1")
    case "$s" in
      *"trust this folder"*) $T send-keys -t "$1" Down Enter; sleep 2 ;;
      *"Claude Code v"*) return 0 ;;
    esac
    sleep 0.5
  done
  echo "the $1 session never came up" >&2
  return 1
}
ready d:0.0
ready d:0.1

proofs() { ls "$D"/.parley-*/ids/*/attest.json 2>/dev/null | wc -l | tr -d ' '; }
for i in $(seq 60); do
  [ "$(grep -c ' online ' "$D/relay.log" 2>/dev/null)" -ge 2 ] && [ "$(proofs)" -ge 2 ] && break
  sleep 0.5
done
[ "$(proofs)" -ge 2 ] || { echo "both sides did not get their account proofs" >&2; exit 1; }
echo ready
