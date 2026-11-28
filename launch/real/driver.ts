import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

// Plays the two people: the Hooli developer who asks, and the person at
// Initech who says yes when their agent checks first. Everything else on
// screen is the two Claude Code sessions and parley doing it for real.

const D = '/tmp/demo';
const tmux = (...args: string[]) => execFileSync('tmux', ['-L', 'parleydemo', ...args], { encoding: 'utf8' });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const SHOP = 'd:0.0';
const PAY = 'd:0.1';
const screen = (pane: string) => tmux('capture-pane', '-p', '-t', pane);
const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function type(pane: string, text: string) {
  for (const c of text) {
    tmux('send-keys', '-t', pane, '-l', c);
    await sleep(25 + Math.random() * 50);
  }
  await sleep(500);
  tmux('send-keys', '-t', pane, 'Enter');
}

async function settles(pane: string, quiet: number, ms = 300_000) {
  const end = Date.now() + ms;
  let last = screen(pane);
  let since = Date.now();
  while (Date.now() < end && Date.now() - since < quiet) {
    await sleep(400);
    const now = screen(pane);
    if (now !== last) {
      last = now;
      since = Date.now();
    }
  }
}

// Counted from the receiving session's own transcript, and only what parley
// delivered, so a message sent any other way never counts.
function arrived(side: string, from: string): number {
  const id = readFileSync(`${D}/${side}.session`, 'utf8').trim();
  const root = join(homedir(), '.claude', 'projects');
  for (const dir of readdirSync(root)) {
    const file = join(root, dir, `${id}.jsonl`);
    if (!existsSync(file)) continue;
    return readFileSync(file, 'utf8')
      .split('\n')
      .filter((line) => line.includes('"operation":"enqueue"') && line.includes(`parley message from \\"${from}\\"`)).length;
  }
  return 0;
}

const testsPass = () => spawnSync('node', ['--test'], { cwd: `${D}/hooli/checkout`, stdio: 'ignore' }).status === 0;

async function until(check: () => boolean, ms = 240_000) {
  const end = Date.now() + ms;
  while (Date.now() < end && !check()) await sleep(400);
  return check();
}

const vendor = readFileSync(`${D}/initech.id`, 'utf8').trim();

await sleep(Number(process.env.DRIVER_START_MS ?? 4000));
log('Hooli asks');
await type(SHOP, `Our Initech webhook tests broke after their v3 release. Their integrations agent is ${vendor} on parley. Ask it what changed in the payload. When it answers, fix our handler.`);

if (!(await until(() => arrived('pay', 'hooli-checkout') >= 1))) throw new Error('the question never reached Initech over parley');
log('it landed at Initech');

let approvedPay = false;
while (arrived('shop', 'initech-integrations') < 1) {
  await settles(PAY, 6000);
  if (arrived('shop', 'initech-integrations') >= 1) break;
  if (approvedPay) {
    if (!(await until(() => arrived('shop', 'initech-integrations') >= 1))) throw new Error('Initech never answered');
    break;
  }
  log('Initech checked first; its person says yes');
  await sleep(1500);
  await type(PAY, 'Yes, answer them fully. Our payload format is public anyway.');
  approvedPay = true;
}
log('the answer landed at Hooli');

await settles(SHOP, 8000);
if (!testsPass()) {
  log('Hooli checked first; its person says yes');
  await sleep(1500);
  await type(SHOP, 'Yes, fix it.');
  await until(testsPass);
  await settles(SHOP, 8000);
}
log(testsPass() ? 'tests pass' : 'tests still fail');

await sleep(4000);
if (process.env.DRIVER_DETACH !== '0') tmux('detach-client', '-s', 'd');
log('finished');
