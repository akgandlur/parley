import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

// The demo's parley.codes account: an AgentMail inbox nobody else uses.
//   bun parley-signin.ts signin           sign the inbox in, keep the cookie
//   bun parley-signin.ts confirm <link>   link the machine that printed <link>

const ORIGIN = 'https://parley.codes';
const MAIL = 'https://api.agentmail.to/v0';
const DIR = join(homedir(), '.parley-demo');
const key = readFileSync(join(DIR, 'agentmail.key'), 'utf8').trim();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function mail(path: string, init: RequestInit = {}) {
  const res = await fetch(MAIL + path, { ...init, headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', ...init.headers } });
  if (!res.ok) throw new Error(`AgentMail ${path} answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json() as Promise<any>;
}

async function inbox(): Promise<string> {
  const f = join(DIR, 'inbox.txt');
  if (existsSync(f)) return readFileSync(f, 'utf8').trim();
  const made = await mail('/inboxes', { method: 'POST', body: JSON.stringify({ display_name: 'parley demo' }) });
  const id = made.inbox_id ?? made.email;
  writeFileSync(f, id, { mode: 0o600 });
  return id;
}

async function codeSince(id: string, since: number): Promise<string> {
  for (let i = 0; i < 60; i++) {
    const list = await mail(`/inboxes/${encodeURIComponent(id)}/messages?limit=20&labels=received`);
    for (const m of list.messages ?? []) {
      // This inbox also holds the codes parley.codes sends to real people: only mail addressed to it counts.
      const to = ([] as string[]).concat(m.to ?? []).map((t) => (/<([^>]+)>/.exec(t)?.[1] ?? t).trim().toLowerCase());
      if (!to.includes(id.toLowerCase())) continue;
      if (Date.parse(m.timestamp) < since - 5000) continue;
      const full = await mail(`/inboxes/${encodeURIComponent(id)}/messages/${encodeURIComponent(m.message_id)}`);
      const code = /\b\d{6}\b/.exec(full.text ?? full.extracted_text ?? '')?.[0];
      if (code) return code;
    }
    await sleep(2000);
  }
  throw new Error('no sign-in code arrived');
}

async function web(path: string, form: Record<string, string>, cookie = '') {
  const res = await fetch(ORIGIN + path, {
    method: 'POST',
    redirect: 'manual',
    headers: { origin: ORIGIN, 'content-type': 'application/x-www-form-urlencoded', ...(cookie ? { cookie } : {}) },
    body: new URLSearchParams(form),
  });
  return { status: res.status, cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '', text: await res.text() };
}

const [command, link] = process.argv.slice(2);

const signedIn = async () => {
  const f = join(DIR, 'cookie');
  if (!existsSync(f)) return false;
  const res = await fetch(`${ORIGIN}/names`, { redirect: 'manual', headers: { cookie: readFileSync(f, 'utf8').trim() } });
  return res.status === 200;
};

if (command === 'signin' && (await signedIn())) {
  console.log('already signed in');
} else if (command === 'signin') {
  const id = await inbox();
  const since = Date.now();
  const asked = await web('/login', { email: id });
  const ticket = /name="ticket" value="([^"]+)"/.exec(asked.text)?.[1];
  if (!ticket) throw new Error(`parley.codes gave no sign-in form (${asked.status})`);
  const done = await web('/login/code', { ticket, code: await codeSince(id, since) }, asked.cookie);
  if (done.status !== 303 || !done.cookie) throw new Error(`signing in answered ${done.status}`);
  writeFileSync(join(DIR, 'cookie'), done.cookie, { mode: 0o600 });
  console.log(`signed in as ${id}`);
} else if (command === 'confirm' && link) {
  const cookie = readFileSync(join(DIR, 'cookie'), 'utf8').trim();
  const hop = await fetch(link, { redirect: 'manual' });
  const long = new URL(hop.headers.get('location') ?? link, link);
  const done = await web('/link', Object.fromEntries(long.searchParams), cookie);
  if (done.status !== 303) throw new Error(`linking answered ${done.status}`);
  console.log('linked');
} else if (command === 'clean') {
  const cookie = readFileSync(join(DIR, 'cookie'), 'utf8').trim();
  for (let round = 0; round < 5; round++) {
    const page = await (await fetch(`${ORIGIN}/names`, { headers: { cookie } })).text();
    const forms = [...new Set([...page.matchAll(/action="(\/(?:machines|names)\/[a-z-]+\/unlink)"/g)].map((m) => m[1]))];
    if (!forms.length) break;
    for (const f of forms) await web(f, {}, cookie);
  }
  console.log('account cleared');
} else {
  console.error('use: signin | clean | confirm <link>');
  process.exit(1);
}
