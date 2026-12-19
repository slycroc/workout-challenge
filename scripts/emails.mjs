// Sends the "starts tomorrow" reminder and the Sunday recap. Run by .github/workflows/emails.yml.
// The workflow log is public: print counts only, never names, addresses or API replies.
import { createSign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { key, parse, add, today, monday, fmt, planDay, isRest, stats, weeklyMinutes } from '../js/stats.js';
import { planProblem } from '../js/organiser.js';
import { iconFor, setCustom } from '../js/workouts.js';

const APP = 'https://slycroc.github.io/workout-challenge/';
const { WHAT = '', TEST_EMAIL, RESEND_KEY, MAIL_FROM, FIREBASE_KEY } = process.env;
for (const [name, v] of Object.entries({ RESEND_KEY, MAIL_FROM, FIREBASE_KEY, ...(WHAT && { TEST_EMAIL }) })) {
  if (!v) { console.error(`The secret ${name} is missing.`); process.exit(1); }
}
const FIRESTORE = process.env.FIRESTORE_URL || 'https://firestore.googleapis.com';
const AUTH = process.env.AUTH_URL || 'https://identitytoolkit.googleapis.com';
const RESEND = process.env.RESEND_URL || 'https://api.resend.com';
let account;
try { account = JSON.parse(FIREBASE_KEY); } catch { console.error('FIREBASE_KEY has to be the whole contents of the .json file.'); process.exit(1); }

/* ---------- Firebase ---------- */
async function getToken() {
  if (process.env.TEST_TOKEN) return process.env.TEST_TOKEN;
  const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url'), now = Math.floor(Date.now() / 1000);
  const body = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({
    iss: account.client_email, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
    scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/identitytoolkit',
  });
  const assertion = body + '.' + createSign('RSA-SHA256').update(body).sign(account.private_key, 'base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  if (!r.ok) throw Error(`Google refused the Firebase key (${r.status}).`);
  return (await r.json()).access_token;
}
const token = await getToken();
async function google(url, options = {}) {
  const r = await fetch(url, { ...options, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' } });
  if (!r.ok) throw Error(`Firebase answered ${r.status}.`);
  return r.json();
}
const value = (v) => 'mapValue' in v ? fields(v.mapValue.fields) : 'arrayValue' in v ? (v.arrayValue.values || []).map(value)
  : 'integerValue' in v ? +v.integerValue : 'nullValue' in v ? null : Object.values(v)[0];
const fields = (f = {}) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, value(v)]));
const docs = `${FIRESTORE}/v1/projects/${account.project_id}/databases/(default)/documents`;
async function pages(url, list) {
  const all = [];
  for (let next = ''; ;) {
    const r = await google(url + (next && (list === 'users' ? '&nextPageToken=' : '&pageToken=') + encodeURIComponent(next)));
    all.push(...(r[list] || [])); next = r.nextPageToken;
    if (!next || !r[list]?.length) return all;
  }
}
const collection = async (path) => Object.fromEntries((await pages(`${docs}/${path}?pageSize=300`, 'documents')).map((d) => [d.name.split('/').pop(), fields(d.fields)]));

/* ---------- what to send ---------- */
const [members, schedule, prefs, state, users] = await Promise.all([
  collection('members'), collection('schedule'), collection('mail'), collection('mailstate'),
  pages(`${AUTH}/v1/projects/${account.project_id}/accounts:batchGet?maxResults=500`, 'users'),
]);
const saved = schedule.plan, plan = saved && !planProblem(saved) ? saved : JSON.parse(await readFile(new URL('../data/plan.json', import.meta.url), 'utf8'));
setCustom(plan.workouts || []);

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const title = plan.title || 'Workout challenge';
const dayLine = (k) => { const s = planDay(plan, k); return s && `${iconFor(s.w)} ${s.w}${s.min ? `, ${s.min} min` : ''}${s.opt && !isRest(s) ? ' (optional)' : ''}`; };

// Each email is a list of blocks, so the HTML and plain-text versions always match.
function layout(subject, blocks) {
  const off = 'Don’t want these? Open the app, go to the Me tab and turn emails off.';
  const html = blocks.map((b) => Array.isArray(b)
    ? `<table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 18px">${b.map(([l, r]) => `<tr><td style="padding:8px 12px 8px 0;border-bottom:1px solid #e8ddd2;color:#6b5d50;white-space:nowrap">${esc(l)}</td><td style="padding:8px 0;border-bottom:1px solid #e8ddd2">${esc(r)}</td></tr>`).join('')}</table>`
    : `<p style="margin:0 0 16px">${esc(b)}</p>`).join('');
  return {
    subject,
    html: `<!doctype html><html lang="en"><body style="margin:0;background:#fff9f3;padding:24px 12px"><div style="max-width:520px;margin:auto;background:#fff;border:2px solid #e8ddd2;border-radius:18px;padding:26px;font:16px/1.5 system-ui,Segoe UI,Arial,sans-serif;color:#1f1712"><h1 style="font-size:23px;line-height:1.25;margin:0 0 16px">${esc(subject)}</h1>${html}<p style="margin:24px 0 0"><a href="${APP}" style="display:inline-block;background:#ffc90e;color:#1f1712;font-weight:700;text-decoration:none;padding:13px 22px;border-radius:12px">Open the app</a></p><p style="margin:26px 0 0;font-size:13px;color:#6b5d50">${esc(off)}</p></div></body></html>`,
    text: [subject, ...blocks.map((b) => Array.isArray(b) ? b.map((r) => r.join(': ')).join('\n') : b), 'Open the app: ' + APP, off].join('\n\n'),
  };
}
function reminder(m) {
  const week = Array.from({ length: 7 }, (_, i) => key(add(parse(plan.start), i))).filter((k) => dayLine(k));
  return layout(`${title} starts ${WHAT ? fmt(plan.start) : 'tomorrow'}!`, [
    `Hi ${m.name}, Day 1 is ${fmt(plan.start, { weekday: 'long', month: 'long', day: 'numeric' })}. Here’s your first week:`,
    week.map((k) => [fmt(k), dayLine(k)]), 'Do the workout, then log it in the app so the group can cheer you on.']);
}
const from = monday(parse(today())), thisWeek = Array.from({ length: 7 }, (_, i) => key(add(from, i)));
const weekDone = (m) => thisWeek.filter((k) => m.days?.[k]?.status === 'done').length;
function weekly(m) {
  const s = stats(m, plan), mine = weekDone(m), min = weeklyMinutes(m).at(-1).min, everyone = Object.values(members);
  const total = everyone.reduce((a, x) => a + weekDone(x), 0), top = Math.max(0, ...everyone.map(weekDone));
  const leaders = everyone.filter((x) => top && weekDone(x) === top).map((x) => x.name);
  const next = Array.from({ length: 7 }, (_, i) => key(add(from, 7 + i))).filter((k) => dayLine(k));
  return layout(mine ? `You did ${count(mine, 'workout')} this week` : 'Your week, and what’s next', [
    mine ? `Nice work, ${m.name}! Here’s your week:` : `Hi ${m.name}, nothing logged this week. Next week is a fresh start.`,
    [['This week', `${count(mine, 'workout')}${min ? `, ${min} min` : ''}`], ['Streak', count(s.streak, 'workout')], ['So far', count(s.total, 'workout')],
      ['The group', count(total, 'workout')], ...(leaders.length ? [['Most this week', `${leaders.slice(0, 3).join(', ')}${leaders.length > 3 ? ` and ${leaders.length - 3} more` : ''} (${top})`]] : [])],
    ...(next.length ? ['Coming up:', next.map((k) => [fmt(k), dayLine(k)])] : ['That was the last week of the plan. Well done!'])]);
}

/* ---------- sending ---------- */
async function send(to, mail, id) {
  const r = await fetch(RESEND + '/emails', {
    method: 'POST', headers: { authorization: 'Bearer ' + RESEND_KEY, 'content-type': 'application/json', 'Idempotency-Key': id },
    body: JSON.stringify({ from: MAIL_FROM, to: [to], ...mail }),
  });
  await new Promise((ok) => setTimeout(ok, 600)); // stays under Resend's rate limit
  if (!r.ok) console.error(`Resend refused an email (${r.status}). See the Resend dashboard for why.`);
  return r.ok;
}
async function sendAll(kind, make, stamp, wanted) {
  if (state.sent?.[kind] === stamp) { console.log(`${kind}: already sent.`); return; }
  let sent = 0, failed = 0;
  for (const u of users) {
    const m = members[u.localId];
    if (!m || !u.email || u.disabled || prefs[u.localId]?.off || !wanted(m)) continue;
    if (await send(u.email, make(m), `${kind}-${stamp}-${u.localId}`)) sent++; else failed++;
  }
  console.log(`${kind}: ${sent} sent, ${failed} failed.`);
  if (failed) { process.exitCode = 1; return; }
  await google(`${docs}/mailstate/sent?updateMask.fieldPaths=${kind}`, { method: 'PATCH', body: JSON.stringify({ fields: { [kind]: { stringValue: stamp } } }) });
}

const t = today();
if (WHAT) {
  const u = users.find((x) => x.email?.toLowerCase() === TEST_EMAIL.trim().toLowerCase()), m = members[u?.localId] || { name: 'there', days: {} };
  const ok = await send(TEST_EMAIL.trim(), (/reminder/.test(WHAT) ? reminder : weekly)(m), `test-${Date.now()}`);
  console.log(ok ? 'Test email sent.' : 'Test email failed.');
  if (!ok) process.exitCode = 1;
} else {
  const last = key(add(parse(plan.start), plan.days.length - 1));
  if (key(add(parse(t), 1)) === plan.start) await sendAll('reminder', reminder, plan.start, () => true);
  const recent = key(add(parse(t), -13));
  if (parse(t).getDay() === 0 && t >= plan.start && t <= key(add(parse(last), 6))) {
    await sendAll('weekly', weekly, t, (m) => Object.entries(m.days || {}).some(([k, d]) => k >= recent && k <= t && d.status === 'done'));
  }
  console.log('Done.');
}
