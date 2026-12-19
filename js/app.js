import { createBackend } from './backend.js';
import { $, h, show, say, plural } from './dom.js';
import { createOrganiser, planProblem } from './organiser.js';
import { workoutGroups, setCustom, EFFORT, AVATARS, effort, iconFor, videoFor, embedFor, fullMinutes, hasSetLength } from './workouts.js';
import { icon } from './icons.js';
import { columns, line, bars } from './charts.js';
import { key, parse, add, today, monday, fmt, daysBetween, isRest, planDay, phaseAt, stats, badges, weightSummary, weeklyMinutes, signed } from './stats.js';

const avatar = (name) => h('span', { class: 'disc', style: `background:${AVATARS[name] || AVATARS.dumbbell}` }, icon(name));
const REACTIONS = ['🙌', '🔥', '💪', '😂'];

let backend, db, plan = null, original = null;
let user = null, authed = false, joined = false, loaded = false, failed = '';
let members = {}, weights = {}, cheers = {}, comments = {}, editing = false, admin = false, organiser = null;
let tab = 'today', month = null, weekOff = 0;
const me = () => user && members[user.uid];

/* ---------- which screen ---------- */
let screen = '';
function render() {
  const next = failed || !authed || (joined && !loaded) ? 'loading' : !user ? 'auth' : !me() || editing ? 'profile' : 'app';
  $('loading-msg').textContent = failed || 'Warming up…';
  if (next !== screen) {
    screen = next;
    ['loading', 'auth', 'profile', 'app'].forEach((v) => show('v-' + v, v === next));
    if (next === 'profile') openProfile();
    if (next !== 'app') ['sheet', 'talk', 'peek', 'player'].forEach((d) => { if ($(d).open) $(d).close(); });
    scrollTo(0, 0);
  }
  if (!plan) return;
  const t = today();
  document.title = plan.title || 'Workout challenge';
  document.documentElement.style.setProperty('--hot', phaseAt(plan, t).color);
  if (screen !== 'app') return;
  $('nav-me').replaceChildren(avatar(me().icon));
  document.querySelectorAll('.tabs button').forEach((b) => {
    const on = b.dataset.tab === (tab === 'org' ? 'me' : tab);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    show('tab-' + b.dataset.tab, b.dataset.tab === tab);
  });
  show('tab-org', tab === 'org');
  ({ today: renderToday, cal: renderCal, group: renderGroup, me: renderMe, org: () => organiser.drawPeople() })[tab]();
  renderUnread();
  if (thread) renderTalk();
}
document.querySelectorAll('.tabs button').forEach((b) => { b.onclick = () => { tab = b.dataset.tab; render(); scrollTo(0, 0); }; });

/* ---------- accounts ---------- */
let creating = false;
function setAuthMode(c) {
  creating = c;
  $('auth-h').textContent = $('auth-go').textContent = c ? 'Create account' : 'Log in';
  $('auth-swap').textContent = c ? 'Have an account? Log in' : 'New here? Create an account';
  $('a-pass').autocomplete = c ? 'new-password' : 'current-password';
  show('auth-reset', !c); say('auth-msg');
}
const AUTH_ERRORS = {
  'auth/invalid-credential': 'That email and password don’t match.',
  'auth/user-not-found': 'That email and password don’t match.',
  'auth/wrong-password': 'That email and password don’t match.',
  'auth/email-already-in-use': 'That email already has an account. Log in instead.',
  'auth/weak-password': 'Use a password with at least 6 characters.',
  'auth/invalid-email': 'Check the email address.',
  'auth/missing-email': 'Type your email first.',
  'auth/missing-password': 'Type a password.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes and try again.',
  'auth/network-request-failed': 'No connection. Try again.',
};
const authError = (e) => AUTH_ERRORS[e.code] || `That didn’t work (${e.code || e.message}).`;
$('auth-swap').onclick = () => setAuthMode(!creating);
$('auth-form').onsubmit = async (ev) => {
  ev.preventDefault(); say('auth-msg'); $('auth-go').disabled = true;
  try {
    await backend[creating ? 'signUp' : 'signIn']($('a-email').value.trim(), $('a-pass').value);
    $('a-pass').value = '';
  } catch (e) { say('auth-msg', authError(e), true); } finally { $('auth-go').disabled = false; }
};
$('auth-reset').onclick = async () => {
  try {
    await backend.resetPassword($('a-email').value.trim());
    say('auth-msg', 'If that email has an account, a reset link is on its way. Check spam too.');
  } catch (e) { say('auth-msg', authError(e), true); }
};
function logOut() { stopWatching(); backend.signOut(); }

/* ---------- profile ---------- */
const invite = new URLSearchParams(location.hash.slice(1)).get('join') || '';
if (invite) setAuthMode(true);
$('p-icons').append(...Object.keys(AVATARS).map((a) => h('label', {}, h('input', { type: 'radio', name: 'icon', value: a, 'aria-label': a.replace('-', ' ') }), h('span', {}, avatar(a)))));
$('p-icons').onchange = (e) => { $('p-face').replaceChildren(avatar(e.target.value)); };
function openProfile() {
  const m = me(), names = Object.keys(AVATARS);
  const pick = names.includes(m?.icon) ? m.icon : names[Math.floor(Math.random() * names.length)];
  $('profile-h').textContent = m ? 'Edit your profile' : 'Set up your profile';
  $('profile-go').textContent = m ? 'Save' : 'Join the group';
  $('p-name').value = m?.name || '';
  $('p-face').replaceChildren(avatar(pick));
  document.querySelectorAll('[name=icon]').forEach((r) => { r.checked = r.value === pick; });
  $('p-code').value = invite;
  show('p-code-box', !joined && !backend.preview); show('profile-cancel', !!m); say('profile-msg');
}
$('profile-cancel').onclick = () => { editing = false; render(); };
$('profile-out').onclick = logOut;
$('profile-form').onsubmit = async (ev) => {
  ev.preventDefault();
  const name = $('p-name').value.trim(), pick = document.querySelector('[name=icon]:checked').value;
  if (!name) { say('profile-msg', 'Type a display name.', true); return; }
  $('profile-go').disabled = true; say('profile-msg');
  try {
    if (me()) await saveMember((d) => { d.name = name; d.icon = pick; });
    else {
      if (!joined) await backend.joinGroup(user.uid, $('p-code').value.trim());
      await db.doc('members/' + user.uid).set({ name, icon: pick, joined: new Date().toISOString(), days: {} });
      watchGroup(); confetti();
    }
    editing = false; render();
  } catch (e) {
    say('profile-msg', e.code === 'permission-denied' ? 'That group code didn’t work. Check it with the organiser.' : 'That wasn’t saved. Check your connection and try again.', true);
  } finally { $('profile-go').disabled = false; }
};

/* ---------- today ---------- */
function renderToday() {
  const t = today(), before = t < plan.start, s = planDay(plan, t), shown = before ? planDay(plan, plan.start) : s;
  const mine = me().days[t], done = mine?.status === 'done', video = shown && videoFor(shown.w, plan);
  $('hero').replaceChildren(
    h('p', {}, fmt(t, { weekday: 'long', month: 'long', day: 'numeric' })),
    h('div', { class: 'big', 'aria-hidden': 'true' }, done ? '🎉' : before ? '⏳' : s ? iconFor(s.w) : '🏅'),
    h('div', { class: 'name' }, done ? 'Nailed it!' : before ? plural(daysBetween(t, plan.start), 'day') + ' to go' : s ? s.w : 'Plan complete'),
    h('p', {}, before ? `Day 1 is ${shown.w}, ${fmt(plan.start)}` : s
      ? [phaseAt(plan, t).name, `Day ${s.n} of ${plan.days.length}`, done && s.w, s.min && s.min + ' min', s.opt && 'optional'].filter(Boolean).join(' · ')
      : 'Keep logging whatever you do.'),
    s ? h('div', { class: 'bar' }, h('i', { style: `width:${(s.n / plan.days.length) * 100}%` })) : '',
    h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: () => openSheet(t) }, mine ? '✏️ Edit today' : before ? '💪 Log a warm-up' : isRest(s) ? '😴 Log today' : '💪 I did it!'),
      video && h('a', { class: 'btn alt', href: video, target: '_blank', rel: 'noopener' }, before ? '▶ Peek at Day 1' : '▶ Play video')));

  const st = stats(me(), plan);
  $('tiles').replaceChildren(...[['🔥', st.streak, 'streak'], ['✅', st.week, 'this week'], ['⏱️', st.min, 'minutes']]
    .map(([i, n, l]) => h('div', { class: 'tile' }, h('b', {}, `${i} ${n}`), l)));

  const all = Object.values(members).sort((a, b) => a.name.localeCompare(b.name)), is = (m, x) => m.days[t]?.status === x;
  $('done-h').textContent = `Done today: ${all.filter((m) => is(m, 'done')).length} of ${all.length}`;
  $('crew').replaceChildren(...all.map((m) => h('div', {},
    h('span', { class: 'av' + (is(m, 'done') ? ' done' : '') }, avatar(m.icon),
      is(m, 'done') ? h('i', { role: 'img', 'aria-label': 'done' }, '✅') : is(m, 'rest') && h('i', { role: 'img', 'aria-label': 'resting' }, '😴')),
    m.name)));
  const n = planDay(plan, key(add(new Date(), 1)));
  show('next', !!n && !before);
  if (n) $('next').replaceChildren(h('b', {}, 'Tomorrow: '), `${iconFor(n.w)} ${n.w}${n.opt ? ' (optional)' : ''}`);
}

/* ---------- calendar ---------- */
const shiftMonth = (n) => { month = new Date(month.getFullYear(), month.getMonth() + n, 1); render(); };
$('cal-prev').onclick = () => shiftMonth(-1);
$('cal-next').onclick = () => shiftMonth(1);
$('cal-now').onclick = () => { month = new Date(); render(); };
$('cal-key').append('Squares show how hard it felt:', ...EFFORT.map((e) => h('span', {}, h('i', { style: 'background:' + e.color }), e.name)));
function calDay(k) {
  const s = planDay(plan, k), e = me().days[k], items = e?.items || [], done = e?.status === 'done';
  let icon = '', name = '';
  if (e?.status === 'missed') [icon, name] = ['🙈', 'Missed'];
  else if (items.length) [icon, name] = [iconFor(items[0].w), items.map((x) => x.w + (x.min ? ` ${x.min}m` : '') + (x.full ? ' ✓' : '')).join(', ')];
  else if (e?.status === 'rest') [icon, name] = ['😴', 'Rest'];
  else if (s) [icon, name] = [iconFor(s.w), s.w + (s.opt ? ' (optional)' : '')];
  const n = Object.values(members).filter((x) => x.days[k]?.status === 'done').length;
  const c = s && !isRest(s) ? phaseAt(plan, k).color : null;
  const starts = plan.phases.find((p) => daysBetween(plan.start, k) === p.start), wt = weights[k];
  return h('button', {
    class: `day${isRest(s) ? ' rest' : ''}${k === today() ? ' today' : ''}`,
    style: (c ? `background:color-mix(in srgb,${c} ${done ? 60 : 20}%,var(--bg));` : '') + (done ? `border-color:${c || 'var(--ink)'}` : ''),
    'aria-label': fmt(k, { weekday: 'long', month: 'long', day: 'numeric' }) + (name ? ', ' + name : '') + (e ? ', you logged ' + e.status : ''),
    onclick: () => openSheet(k),
  },
  h('span', { class: 'n' }, parse(k).getDate() + (done ? ' ✓' : ''), wt && h('span', { class: 'wt', title: signed(weightSummary(weights, plan).diff(k)) + ' lb' }, wt.lb.toFixed(1) + ' lb')),
  h('span', { class: 'em' }, icon),
  starts && h('span', { class: 'tx meta' }, starts.name + ' starts'),
  h('span', { class: 'tx' }, name),
  h('span', { class: 'sq' }, ...items.filter((x) => x.effort).map((x) => h('i', { style: 'background:' + effort(x.effort).color })), n > 0 && h('span', { class: 'tx' }, n + ' done')));
}
function renderCal() {
  month ||= today() < plan.start ? parse(plan.start) : new Date();
  const y = month.getFullYear(), m = month.getMonth(), first = new Date(y, m, 1);
  $('cal-h').textContent = first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  $('cal-lead').textContent = 'Tap a day to log it, or a day ahead to see its video. ' + (plan.note || '');
  $('month').replaceChildren(
    ...['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => h('div', { class: 'dow' }, d)),
    ...Array.from({ length: (first.getDay() + 6) % 7 }, () => h('div')),
    ...Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => calDay(key(new Date(y, m, i + 1)))));
}

/* ---------- group ---------- */
$('wk-prev').onclick = () => { weekOff--; render(); };
$('wk-next').onclick = () => { weekOff++; render(); };
$('wk-now').onclick = () => { weekOff = 0; render(); };
function describe(e) {
  if (e.status === 'missed') return 'missed it';
  const time = (x) => [x.full ? 'all of it' : x.full === false && 'part', x.min && x.min + ' min'].filter(Boolean).join(', ');
  const what = e.items.map((x) => x.w + (time(x) && ` (${time(x)})`) + (x.effort ? ' ' + effort(x.effort).face : '')).join(' + ');
  return e.status === 'done' ? 'did ' + what : 'took a rest day' + (what && ', plus ' + what);
}
function renderGroup() {
  const { uid } = user, t = today();
  const rows = Object.entries(members).map(([id, m]) => ({ id, m, s: stats(m, plan) }))
    .sort((a, b) => b.s.week - a.s.week || b.s.streak - a.s.streak || b.s.total - a.s.total);
  $('board').replaceChildren(...rows.map(({ id, m, s }, i) => h('li', { class: id === uid ? 'me' : null },
    h('span', { class: 'rank' }, (s.week && ['🥇', '🥈', '🥉'][i]) || String(i + 1)),
    h('span', { class: 'ic' }, avatar(m.icon)),
    h('div', {}, h('b', {}, m.name + (id === uid ? ' (you)' : '')), h('div', { class: 'meta' },
      [`🔥 ${s.streak}`, plural(s.total, 'workout'), s.min + ' min', typeof m.chg === 'number' && `⚖️ ${signed(m.chg)} lb`].filter(Boolean).join(' · '))),
    h('div', { class: 'score' }, String(s.week), h('small', {}, 'this week')))));

  const m0 = add(monday(new Date()), weekOff * 7), ks = [...Array(7)].map((_, i) => key(add(m0, i)));
  $('wk-h').textContent = weekOff ? 'Week of ' + fmt(ks[0], { month: 'short', day: 'numeric' }) : 'This week';
  $('week').replaceChildren(
    h('tr', {}, h('th'), ...ks.map((k) => h('th', { style: k === t ? 'color:var(--ink);font-weight:700' : null }, fmt(k, { weekday: 'short' }), h('br'), String(parse(k).getDate())))),
    h('tr', {}, h('td', {}, 'Plan'), ...ks.map((k) => { const s = planDay(plan, k); return h('td', { class: 'plan', title: s?.w }, s ? iconFor(s.w) : ''); })),
    ...rows.map(({ m }) => h('tr', {}, h('td', {}, avatar(m.icon), m.name), ...ks.map((k) => {
      const e = m.days[k], min = e?.items.reduce((a, x) => a + (x.min || 0), 0);
      return h('td', {}, h('span', { class: 'cell' + (e?.status === 'done' ? ' y' : ''), title: e && describe(e) },
        !e ? '' : e.status === 'done' ? String(min || '✓') : e.status === 'rest' ? '😴' : '🙈'));
    }))));

  const feed = Object.entries(members)
    .flatMap(([id, m]) => Object.entries(m.days).filter(([, e]) => e.status !== 'missed').map(([k, e]) => ({ id, m, k, e })))
    .sort((a, b) => b.e.at.localeCompare(a.e.at)).slice(0, 30);
  $('feed').replaceChildren(...feed.map(({ id, m, k, e }) => {
    const got = Object.values(cheers).filter((c) => c.to === id && c.day === k), talk = commentsOn(id, k);
    const buttons = REACTIONS.map((r) => {
      const by = got.filter((c) => c.e === r), mine = by.some((c) => c.from === uid);
      if (id === uid && !by.length) return null;
      const names = by.map((c) => members[c.from]?.name).filter(Boolean).join(', ');
      return h('button', {
        class: 'react', disabled: id === uid, 'aria-pressed': String(mine), title: names || null,
        'aria-label': `React ${r} to ${m.name}, ${by.length} so far`, onclick: () => react(id, k, r, mine),
      }, r, by.length > 0 && String(by.length));
    });
    return h('li', {}, h('span', { class: 'ic' }, avatar(m.icon)),
      h('div', { class: 'body' }, h('b', {}, m.name), ' ' + describe(e), h('div', { class: 'meta' }, fmt(k) + (e.note ? ` · “${e.note}”` : '')),
        ...talk.slice(-2).map((c) => h('div', { class: 'said' }, h('b', {}, nameOf(c.from)), ' ' + c.text)),
        h('div', { class: 'row reacts' }, ...buttons,
          h('button', { class: 'react talk', onclick: () => openTalk(id, k) }, '💬 ', talk.length ? plural(talk.length, 'comment') : 'Comment'))));
  }));
  if (!feed.length) $('feed').append(h('li', { class: 'empty' }, 'No check-ins yet. Go first! 🏁'));
}
async function react(to, day, e, undo) {
  const ref = db.doc(`cheers/${to}_${day}_${user.uid}`);
  try { await (undo ? ref.delete() : ref.set({ to, day, from: user.uid, e })); } catch { toast('That didn’t go through. Try again.'); }
}

/* ---------- comments ---------- */
const nameOf = (id) => members[id]?.name || 'Someone';
const commentsOn = (to, day) => Object.entries(comments).map(([id, c]) => ({ id, ...c }))
  .filter((c) => c.to === to && c.day === day).sort((a, b) => a.at.localeCompare(b.at));
let thread = null;
function openTalk(to, day) {
  thread = { to, day };
  $('t-text').value = ''; say('t-msg');
  renderTalk(); $('talk').showModal();
}
function renderTalk() {
  const { to, day } = thread, e = members[to]?.days[day], list = commentsOn(to, day);
  $('talk-about').replaceChildren(h('b', {}, nameOf(to)), e ? ' ' + describe(e) : '', h('div', { class: 'meta' }, fmt(day)));
  $('talk-list').replaceChildren(...list.map((c) => h('li', {}, h('span', { class: 'ic' }, avatar(members[c.from]?.icon)),
    h('div', { class: 'body' }, h('b', {}, nameOf(c.from)), h('div', {}, c.text)),
    (c.from === user.uid || to === user.uid || admin) && armedDelete(h('button', { class: 'link', type: 'button' }), 'Delete', () => db.doc('comments/' + c.id).delete()))));
  if (!list.length) $('talk-list').append(h('li', { class: 'empty' }, 'No comments yet. Say something nice, or talk some trash. 😏'));
}
$('talk-x').onclick = () => $('talk').close();
$('talk').onclick = (e) => { if (e.target === $('talk')) $('talk').close(); };
$('talk').onclose = () => { thread = null; };
$('talk-form').onsubmit = async (ev) => {
  ev.preventDefault();
  const text = $('t-text').value.trim(), at = new Date().toISOString();
  if (!text) return;
  $('t-go').disabled = true; say('t-msg');
  try {
    await db.doc(`comments/${user.uid}_${crypto.randomUUID()}`).set({ ...thread, from: user.uid, text, at });
    $('t-text').value = '';
  } catch { say('t-msg', 'That wasn’t sent. Check your connection and try again.', true); } finally { $('t-go').disabled = false; }
};
// New comments on your check-ins since you last opened the Group tab on this device.
const seenKey = () => 'comments-seen-' + user.uid;
function renderUnread() {
  const mine = Object.values(comments).filter((c) => c.to === user.uid && c.from !== user.uid).map((c) => c.at).sort();
  if (tab === 'group' && mine.length) localStorage.setItem(seenKey(), mine.at(-1));
  const n = mine.filter((at) => at > (localStorage.getItem(seenKey()) || '')).length;
  show('unread', n > 0); $('unread').textContent = n; $('unread').setAttribute('aria-label', plural(n, 'new comment'));
}

/* ---------- me ---------- */
// Card padding and border take 40px.
const chartWidth = (id) => Math.max(220, $(id).clientWidth - 40);
function openOrganiser() {
  organiser = createOrganiser({
    db, uid: user.uid, original, plan: () => plan, members: () => members, comments: () => comments, cheers: () => cheers,
    toast, avatar, armedDelete, back: () => { tab = 'me'; render(); scrollTo(0, 0); },
  });
  tab = 'org'; render(); scrollTo(0, 0);
}
$('claim-form').onsubmit = async (ev) => {
  ev.preventDefault(); say('claim-msg');
  try {
    await backend.claimAdmin(user.uid, $('claim-code').value.trim());
    $('claim-code').value = ''; admin = true; openOrganiser();
  } catch (e) {
    say('claim-msg', e.code === 'permission-denied' ? 'That organiser code didn’t work.' : 'That didn’t go through. Check your connection and try again.', true);
  }
};
const shortDay = (k) => fmt(k, { month: 'short', day: 'numeric' });
function renderCharts(s) {
  const box = $('charts');
  if (!s.items.length) { box.replaceChildren(h('p', { class: 'empty' }, 'Log a workout and your charts start here. 📈')); return; }
  const wk = weeklyMinutes(me()), count = {};
  s.items.forEach((x) => { count[x.w] = (count[x.w] || 0) + 1; });
  const top = Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 5);
  box.replaceChildren(
    columns('Minutes per week', `This week ${wk.at(-1).min}, last week ${wk.at(-2).min}`, 'min',
      wk.map((w) => ({ n: w.min, tick: shortDay(w.start), name: 'week of ' + shortDay(w.start) })), chartWidth('charts')),
    bars('How hard it felt', 'Workouts at each effort level', EFFORT.map((e) => ({ name: `${e.face} ${e.name}`, n: s.items.filter((x) => x.effort === e.v).length }))),
    bars('Your most-done workouts', 'Times logged', top.map(([w, n]) => ({ name: `${iconFor(w)} ${w}`, n }))));
}
addEventListener('resize', () => { if (tab === 'me') render(); });
function renderMe() {
  const m = me(), s = stats(m, plan), b = badges(m, plan), w = weightSummary(weights, plan);
  $('me-head').replaceChildren(
    h('div', { class: 'ic' }, avatar(m.icon)),
    h('div', {}, h('h2', {}, m.name), h('p', { class: 'lead' }, `${plural(s.total, 'workout')} · ${s.min} min · ${plural(b.filter((x) => x.got).length, 'badge')}`)),
    h('div', { class: 'row' },
      h('button', { class: 'btn small', onclick: () => { editing = true; render(); } }, '✏️ Edit'),
      admin && h('button', { class: 'btn small', id: 'open-org', onclick: openOrganiser }, '🛠️ Organiser'),
      h('button', { class: 'btn small', onclick: logOut }, 'Log out')));
  show('claim', !admin);
  $('badges').replaceChildren(...b.map((x) => h('div', { class: 'badge' + (x.got ? '' : ' no') }, h('span', {}, x.icon), h('b', {}, x.name), x.got ? 'Earned!' : x.how)));
  renderCharts(s);
  if (!w) $('weight').replaceChildren(h('p', { class: 'empty' }, 'Add a weight when you log a day to start tracking.'));
  else {
    $('weight').replaceChildren(
      h('div', { class: 'tiles' }, ...[['Start', w.base.toFixed(1)], ['Latest', w.latest.toFixed(1)], ['Change', signed(w.change)]]
        .map(([l, v]) => h('div', { class: 'tile' }, h('b', {}, v), l + ' (lb)'))),
      w.keys.length > 1 ? line('Weight trend', 'Every weigh-in, in pounds', 'lb', w.keys.map((k) => ({ n: weights[k].lb, t: daysBetween(w.keys[0], k), tick: shortDay(k), name: fmt(k) })), chartWidth('weight')) : '',
      h('ul', { class: 'feed', style: 'margin-top:8px' }, ...w.keys.toReversed().map((k) => h('li', {},
        h('div', { class: 'body' }, h('b', {}, weights[k].lb.toFixed(1) + ' lb'), h('div', { class: 'meta' }, fmt(k))),
        armedDelete(h('button', { class: 'link' }), 'Delete', () => db.doc(`weights/${user.uid}/days/${k}`).delete())))));
  }
  const ks = Object.keys(m.days).sort().reverse();
  $('mylog').replaceChildren(...ks.map((k) => {
    const e = m.days[k];
    return h('li', {}, h('span', { class: 'ic' }, e.status === 'missed' ? '🙈' : iconFor(e.items[0]?.w || 'Rest')),
      h('div', { class: 'body' }, h('b', {}, fmt(k)), ' ' + describe(e), e.note && h('div', { class: 'meta' }, e.note)),
      h('button', { class: 'btn small', onclick: () => openSheet(k) }, 'Edit'));
  }));
  if (!ks.length) $('mylog').append(h('li', { class: 'empty' }, 'Nothing logged yet.'));
}
// A delete button that asks once before acting.
function armedDelete(b, label, act) {
  let armed = false;
  b.textContent = label;
  b.onclick = async () => {
    if (!armed) { armed = true; b.textContent = 'Delete for good?'; return; }
    try { await act(); } catch { toast('That wasn’t deleted. Try again.'); }
  };
  return b;
}

/* ---------- video player ---------- */
// Video links play inside the app when the site has an embedded player; otherwise they open normally.
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]'), src = a && !a.dataset.out && embedFor(a.href);
  if (!src || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  $('player-frame').replaceChildren(h('iframe', { src, title: 'Workout video', allow: 'autoplay; fullscreen; picture-in-picture; encrypted-media', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin' }));
  $('player-out').href = a.href;
  show('player-did', !!a.closest('#hero') && today() >= plan.start && me().days[today()]?.status !== 'done');
  $('player').showModal();
});
$('player').onclose = () => $('player-frame').replaceChildren(); // stops the video
$('player-x').onclick = () => $('player').close();
$('player-did').onclick = () => { $('player').close(); openSheet(today()); };

/* ---------- log sheet ---------- */
let rowId = 0;
function addItem(x = {}) {
  const n = ++rowId, groups = workoutGroups(), known = Object.values(groups).flat();
  const sel = h('select', { 'aria-label': 'Workout' }, h('option', { value: '' }, 'Pick a workout'),
    ...Object.entries(groups).map(([g, ws]) => h('optgroup', { label: g }, ...ws.map((w) => h('option', { value: w }, `${iconFor(w)} ${w}`)))),
    x.w && !known.includes(x.w) && h('option', { value: x.w }, x.w));
  sel.value = x.w || '';
  const link = h('a', { target: '_blank', rel: 'noopener', class: 'meta' }, '▶ Video');
  const min = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: 600, placeholder: 'How many?', value: x.min });
  const minBox = h('label', {}, 'Minutes you did', min);
  const radio = (v) => h('input', { type: 'radio', name: 'full' + n, value: v, onchange: () => { if (v === 'part') min.value = ''; sync(); if (v === 'part') min.focus(); } });
  const all = radio('all'), part = radio('part'), allText = h('span', {});
  const choice = h('div', { class: 'seg two-up', role: 'radiogroup', 'aria-label': 'How much did you do?' }, h('label', {}, all, allText), h('label', {}, part, h('span', {}, '⏱️ Part of it')));
  (x.full === false ? part : all).checked = true;
  function sync() {
    const w = sel.value, v = videoFor(w, plan), set = hasSetLength(w);
    link.hidden = !v; if (v) link.href = v;
    allText.textContent = v ? '✅ Full video' : '✅ Full workout';
    choice.hidden = !set; minBox.hidden = !w || (set && all.checked);
  }
  sel.onchange = sync; sync();
  const row = h('div', { class: 'item' },
    sel, choice, minBox,
    h('div', { class: 'faces', role: 'radiogroup', 'aria-label': 'How hard was it?' }, ...EFFORT.map((e) => h('label', { style: '--c:' + e.color },
      h('input', { type: 'radio', name: 'ef' + n, value: e.v, checked: x.effort === e.v }), h('span', {}, e.face), e.name))),
    h('div', { class: 'row between' }, link, h('button', { type: 'button', class: 'link', onclick: () => row.remove() }, 'Remove')));
  $('l-items').append(row);
  return sel;
}
const readItems = () => [...document.querySelectorAll('.item')].map((r) => {
  const w = r.querySelector('select').value, typed = Math.round(+r.querySelector('input[type=number]').value);
  const item = { w, min: typed > 0 ? Math.min(typed, 600) : null, effort: +r.querySelector('.faces input:checked')?.value || null };
  if (hasSetLength(w)) {
    item.full = r.querySelector('[value=all]').checked;
    if (item.full) item.min = fullMinutes(w, plan);
  }
  return item;
}).filter((x) => x.w);
const status = () => document.querySelector('[name=st]:checked').value;
// A day ahead: what's planned, and its video.
function openPeek(k, s) {
  const v = s && videoFor(s.w, plan);
  $('peek-body').replaceChildren(
    h('div', { class: 'face', 'aria-hidden': 'true' }, s ? iconFor(s.w) : '📅'),
    h('h2', { id: 'peek-h' }, s ? s.w : 'Nothing planned'),
    h('p', { class: 'lead' }, [fmt(k, { weekday: 'long', month: 'long', day: 'numeric' }), s && phaseAt(plan, k).name, s?.min && s.min + ' min', s?.opt && 'optional'].filter(Boolean).join(' · ')),
    v ? h('a', { class: 'btn go', href: v, target: '_blank', rel: 'noopener' }, '▶ Play video') : '',
    h('p', { class: 'meta' }, isRest(s) ? 'Enjoy the day off.' : 'You can log it when the day comes.'));
  $('peek').showModal();
}
$('peek-x').onclick = () => $('peek').close();
$('peek').onclick = (e) => { if (e.target === $('peek')) $('peek').close(); };
function openSheet(k) {
  const e = me().days[k], s = planDay(plan, k);
  // Days ahead can't be logged. An entry already there can still be opened, to delete it.
  if (k > today() && !e) {
    if ($('sheet').open) { $('l-date').value = today(); toast('You can log that day when it comes.'); } else openPeek(k, s);
    return;
  }
  $('l-date').max = today();
  const st = e?.status || (isRest(s) ? 'rest' : 'done');
  $('l-date').value = k; $('l-items').replaceChildren(); say('l-msg');
  document.querySelectorAll('[name=st]').forEach((r) => { r.checked = r.value === st; });
  if (e) e.items.forEach((x) => addItem(x));
  else if (st === 'done') addItem(s ? { w: s.w } : {});
  $('l-note').value = e?.note || ''; $('l-lb').value = weights[k]?.lb ?? '';
  show('l-work', st !== 'missed'); show('l-del', !!e);
  armedDelete($('l-del'), 'Delete this entry', async () => { await saveMember((d) => { delete d.days[k]; }); $('sheet').close(); toast('Deleted.'); });
  if (!$('sheet').open) $('sheet').showModal();
}
$('sheet-x').onclick = () => $('sheet').close();
$('sheet').onclick = (e) => { if (e.target === $('sheet')) $('sheet').close(); };
$('l-date').onchange = () => { if ($('l-date').value) openSheet($('l-date').value); };
$('l-status').onchange = () => { show('l-work', status() !== 'missed'); if (status() === 'done' && !document.querySelector('.item')) addItem(); };
$('l-add').onclick = () => addItem().focus();
const CHEERS = { done: ['Boom! 💥', 'Crushed it! 💪', 'Sweat well spent! 💦', 'That’s the way! 🔥'], rest: ['Rest up. 😴'], missed: ['Tomorrow’s a new day. 🌅'] };
$('log-form').onsubmit = async (ev) => {
  ev.preventDefault();
  const k = $('l-date').value, st = status(), items = st === 'missed' ? [] : readItems();
  const lbText = $('l-lb').value, lb = Math.round(+lbText * 10) / 10, note = $('l-note').value.trim() || null;
  const problem = !/^\d{4}-\d\d-\d\d$/.test(k) ? 'Pick a date.' : k > today() ? 'You can’t log a day that hasn’t happened yet.'
    : st === 'done' && !items.length ? 'Pick the workout you did.'
    : items.some((x) => x.full === false && !x.min) ? 'Enter how many minutes you did, or choose the full workout.'
    : lbText && !(lb >= 60 && lb <= 500) ? 'Weight should be between 60 and 500 lb.' : '';
  say('l-msg', problem, true);
  if (problem) return;
  $('l-save').disabled = true;
  try {
    const had = badges(me(), plan).filter((b) => b.got).map((b) => b.name);
    if (lbText) await db.doc(`weights/${user.uid}/days/${k}`).set({ lb, at: new Date().toISOString() });
    const saved = await saveMember((d) => { d.days[k] = { status: st, items, note, at: new Date().toISOString() }; });
    $('sheet').close();
    const won = badges(saved, plan).filter((b) => b.got && !had.includes(b.name)), say1 = CHEERS[st];
    if (st === 'done') confetti();
    toast(won.length ? `New badge: ${won.map((b) => `${b.icon} ${b.name}`).join(', ')}!` : say1[Math.floor(Math.random() * say1.length)]);
  } catch { say('l-msg', 'That wasn’t saved. Check your connection and try again.', true); } finally { $('l-save').disabled = false; }
};

/* ---------- fun ---------- */
let toastTimer;
function toast(text) {
  clearTimeout(toastTimer);
  $('toast').textContent = text; show('toast', true);
  toastTimer = setTimeout(() => show('toast', false), 4000);
}
function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = $('confetti'), g = c.getContext('2d'), t0 = performance.now(), rnd = (a, b) => a + Math.random() * (b - a);
  c.hidden = false; c.width = innerWidth; c.height = innerHeight;
  const bits = Array.from({ length: 130 }, () => ({ x: c.width / 2, y: c.height * 0.6, vx: rnd(-8, 8), vy: rnd(-20, -6), r: rnd(5, 11), a: rnd(0, 6), c: EFFORT[Math.floor(rnd(0, 5))].color }));
  const frame = (t) => {
    g.clearRect(0, 0, c.width, c.height);
    for (const b of bits) {
      b.x += b.vx; b.y += b.vy; b.vy += 0.4; b.a += 0.15;
      g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.fillStyle = b.c; g.fillRect(-b.r, -b.r / 2, b.r * 2, b.r); g.restore();
    }
    if (t - t0 < 2200) requestAnimationFrame(frame); else c.hidden = true;
  };
  requestAnimationFrame(frame);
}

/* ---------- data ---------- */
let chain = Promise.resolve();
// Read, change, write, one at a time, so quick saves don't overwrite each other.
function saveMember(change) {
  const ref = db.doc('members/' + user.uid);
  const p = chain.then(async () => {
    const snap = await ref.get();
    if (!snap.exists) throw new Error('not a member');
    const d = structuredClone(snap.data());
    change(d);
    await ref.set(d);
    return d;
  });
  chain = p.catch(() => {});
  return p;
}
let subs = [], weightsReady = false;
// The group sees only the change since Day 1, stored on the member; keep it in step with the private weigh-ins.
function syncChange() {
  if (!me() || !weightsReady) return;
  const c = weightSummary(weights, plan)?.change ?? null;
  if ((me().chg ?? null) !== c) saveMember((d) => { if (c == null) delete d.chg; else d.chg = c; }).catch(() => {});
}
$('mail-on').onchange = async () => {
  const on = $('mail-on').checked;
  try { await db.doc('mail/' + user.uid).set({ off: !on }); toast(on ? 'Emails are on.' : 'Emails are off.'); }
  catch { $('mail-on').checked = !on; toast('That wasn’t saved. Try again.'); }
};
function stopWatching() { subs.forEach((f) => f()); subs = []; }
function usePlan(p) {
  plan = p && !planProblem(p) ? p : original;
  setCustom(plan.workouts || []);
}
// Being removed from the group looks like a permission error: go back to the join screen.
async function watchFailed(e) {
  const u = user;
  const still = e.code !== 'permission-denied' || !u || await backend.isJoined(u.uid).catch(() => true);
  if (user !== u) return;
  if (still) loadFailed(); else onUser({ ...u });
}
const loadFailed = () => { failed = 'The group couldn’t be loaded. Check your connection and reload.'; render(); };
function watchGroup() {
  if (subs.length) return;
  joined = true;
  const watch = (path, set, fail = watchFailed) => subs.push(db.collection(path).onSnapshot((s) => {
    set(Object.fromEntries(s.docs.map((d) => [d.id, d.data()])));
    render(); syncChange();
  }, fail));
  watch('members', (x) => { members = x; loaded = true; });
  watch(`weights/${user.uid}/days`, (x) => { weights = x; weightsReady = true; });
  // The built-in plan stays in use until an organiser saves one.
  watch('schedule', (x) => usePlan(x.plan), () => {});
  const u = user;
  backend.isAdmin(u.uid).then((yes) => { if (user === u) { admin = yes; render(); } }, () => {});
  // Hidden until we know the person's choice.
  show('mail-box', false);
  db.doc('mail/' + u.uid).get().then((s) => { if (user === u) { $('mail-on').checked = !(s.exists && s.data().off); show('mail-box', true); } }, () => {});
  watch('cheers', (x) => { cheers = x; });
  watch('comments', (x) => { comments = x; });
}
async function onUser(u) {
  stopWatching();
  user = u; failed = ''; tab = 'today';
  authed = joined = loaded = weightsReady = editing = admin = false;
  usePlan(null);
  members = {}; weights = {}; cheers = {}; comments = {};
  render();
  if (u) {
    try {
      const yes = await backend.isJoined(u.uid);
      if (user !== u) return;
      if (yes) watchGroup();
    } catch { if (user === u) loadFailed(); return; }
  }
  authed = true; render();
}

try {
  const [p, b] = await Promise.all([fetch('data/plan.json', { cache: 'no-cache' }).then((r) => r.json()), createBackend()]);
  original = p; usePlan(null); backend = b; db = b.db;
  show('preview', b.preview);
  b.onUser(onUser);
} catch (e) {
  console.error(e);
  failed = 'The app couldn’t start. Check your connection and reload.'; render();
}
