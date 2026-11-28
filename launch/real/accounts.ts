import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Gives each made-up company a verified account on the local cloud and links
// that side's machine to it, the way a person would in a browser.
//   bun accounts.ts <cloud origin> <outbox> <parley.mjs> <home>=<email> ...

const [origin, outbox, parley, ...sides] = process.argv.slice(2) as [string, string, string, ...string[]];

function lastCode(email: string): string {
  const mails = readdirSync(outbox).sort().map((f) => JSON.parse(readFileSync(join(outbox, f), 'utf8')) as { to: string; text: string });
  const mail = mails.filter((m) => m.to === email).at(-1);
  const code = mail && /\b\d{6}\b/.exec(mail.text)?.[0];
  if (!code) throw new Error(`no sign-in code for ${email}`);
  return code;
}

function browser(ip: string) {
  let cookie = '';
  return async (path: string, form?: Record<string, string>) => {
    const res = await fetch(origin + path, {
      method: form ? 'POST' : 'GET',
      redirect: 'manual',
      headers: { 'x-forwarded-for': ip, origin, ...(cookie ? { cookie } : {}), ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) },
      body: form ? new URLSearchParams(form) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0] ?? '';
    return { status: res.status, text: await res.text() };
  };
}

let n = 0;
for (const side of sides) {
  const [home, email] = side.split('=') as [string, string];
  const go = browser(`10.9.0.${++n}`);
  const asked = await go('/login', { email });
  const ticket = /name="ticket" value="([^"]+)"/.exec(asked.text)?.[1];
  if (!ticket) throw new Error(`the cloud gave no sign-in form for ${email}`);
  if ((await go('/login/code', { ticket, code: lastCode(email) })).status !== 303) throw new Error(`could not sign in ${email}`);
  const printed = execFileSync('node', [parley, 'cloud', 'link', '--url', origin], { env: { ...process.env, PARLEY_HOME: home }, encoding: 'utf8' });
  const short = printed.trim().split('\n').at(-1)?.trim();
  if (!short) throw new Error(`parley printed no link for ${home}`);
  const hop = await fetch(short, { redirect: 'manual' });
  const long = new URL(hop.headers.get('location') ?? short, short);
  const linked = await go('/link', Object.fromEntries(long.searchParams));
  if (linked.status !== 303) throw new Error(`linking ${home} to ${email} answered ${linked.status}`);
  console.log(`linked ${home} to ${email}`);
}
