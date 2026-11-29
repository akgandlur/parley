import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

// Plays the person joining parley for the first time. The browser step, signing
// in and confirming the link, is done by parley-signin.ts with the demo's
// own AgentMail inbox, off screen.

const D = '/tmp/demo-onboard';
const CC = join(homedir(), '.parley-demo', 'claude');
const PANE = 'd:0.0';
const tmux = (...args: string[]) => execFileSync('tmux', ['-L', 'parleydemo', ...args], { encoding: 'utf8' });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const screen = () => tmux('capture-pane', '-p', '-J', '-t', PANE);
const marks: Record<string, number> = {};
const mark = (name: string) => {
  marks[name] = Date.now();
  console.log(new Date().toISOString().slice(11, 19), name);
};

async function type(text: string) {
  for (const c of text) {
    tmux('send-keys', '-t', PANE, '-l', c);
    await sleep(30 + Math.random() * 60);
  }
  await sleep(500);
  tmux('send-keys', '-t', PANE, 'Enter');
}

async function settles(quiet: number, ms = 300_000) {
  const end = Date.now() + ms;
  let last = screen();
  let since = Date.now();
  while (Date.now() < end && Date.now() - since < quiet) {
    await sleep(400);
    const now = screen();
    if (now !== last) {
      last = now;
      since = Date.now();
    }
  }
}

async function until(check: () => boolean, ms: number) {
  const end = Date.now() + ms;
  while (Date.now() < end && !check()) await sleep(500);
  return check();
}

const installed = () => {
  const f = join(CC, 'plugins', 'installed_plugins.json');
  return existsSync(f) && readFileSync(f, 'utf8').includes('parley@parley');
};
const linked = () => {
  const ids = join(D, '.parley', 'ids');
  return existsSync(ids) && readdirSync(ids).some((a) => existsSync(join(ids, a, 'attest.json')));
};

await sleep(Number(process.env.DRIVER_START_MS ?? 4000));
mark('start');
await type('Set up parley: https://parley.codes');
const approving = async () => {
  const end = Date.now() + 240_000;
  while (Date.now() < end && !installed()) {
    if (/Do you want to proceed\?/.test(screen())) {
      await sleep(1500);
      tmux('send-keys', '-t', PANE, 'Enter');
      mark('approved');
      await sleep(2000);
    }
    await sleep(400);
  }
  return installed();
};
if (!(await approving())) throw new Error('the plugin was never installed');
await settles(5000);
mark('installed');

await sleep(1200);
await type('/reload-plugins');
await settles(3000);
await sleep(1200);
await type('/parley:to');

let link = '';
await until(() => {
  link = /https:\/\/parley\.codes\/l\/\w+/.exec(screen())?.[0] ?? '';
  return !!link;
}, 120_000);
if (!link) throw new Error('parley never printed a sign-in link');
await settles(3000);
mark('link');
writeFileSync(join(D, 'link.txt'), link);
execFileSync('bun', [join(import.meta.dir, 'parley-signin.ts'), 'confirm', link], { stdio: 'inherit' });

if (!(await until(linked, 15 * 60_000))) throw new Error('the machine was never linked');
mark('linked');
await sleep(1500);
await type('/parley:to');
await settles(5000);
mark('done');

await sleep(4000);
writeFileSync(join(D, 'marks.json'), JSON.stringify(marks));
if (process.env.DRIVER_DETACH !== '0') tmux('detach-client', '-s', 'd');
mark('end');
writeFileSync(join(D, 'marks.json'), JSON.stringify(marks));
