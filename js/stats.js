// Dates, schedule lookups, streaks and badges. No page code here.
const pad = (n) => String(n).padStart(2, '0');
export const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const add = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const today = () => key(new Date());
export const monday = (d) => add(d, -((d.getDay() + 6) % 7));
export const fmt = (k, o = { weekday: 'short', month: 'short', day: 'numeric' }) => parse(k).toLocaleDateString(undefined, o);
export const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);

export const isRest = (s) => /^rest/i.test(s?.w || '');
export function planDay(plan, k) {
  const i = daysBetween(plan.start, k);
  return plan.days[i] ? { n: i + 1, ...plan.days[i] } : null;
}
export function phaseAt(plan, k) {
  const i = daysBetween(plan.start, k);
  return plan.phases.filter((p) => i >= p.start).pop() || plan.phases[0];
}

// Rest days and optional days never break a streak.
function skippable(member, plan, k) {
  const s = planDay(plan, k);
  return member.days[k]?.status === 'rest' || isRest(s) || !!s?.opt;
}

export function stats(member, plan) {
  const { days } = member, t = today(), m = monday(new Date()), from = key(m), to = key(add(m, 7));
  const done = Object.keys(days).filter((k) => days[k].status === 'done').sort();
  let streak = 0, d = parse(t);
  if (days[t]?.status !== 'done') d = add(d, -1);
  for (; done.length && key(d) >= done[0]; d = add(d, -1)) {
    if (days[key(d)]?.status === 'done') streak++;
    else if (!skippable(member, plan, key(d))) break;
  }
  const items = Object.values(days).flatMap((e) => e.items);
  return {
    streak, done, items, total: done.length,
    week: done.filter((k) => k >= from && k < to).length,
    min: items.reduce((a, x) => a + (x.min || 0), 0),
  };
}

export function badges(member, plan) {
  const s = stats(member, plan), byWeek = {};
  let best = 0, run = 0;
  if (s.total) {
    for (let d = parse(s.done[0]); key(d) <= s.done.at(-1); d = add(d, 1)) {
      if (member.days[key(d)]?.status === 'done') best = Math.max(best, ++run);
      else if (!skippable(member, plan, key(d))) run = 0;
    }
  }
  s.done.forEach((k) => { const w = key(monday(parse(k))); byWeek[w] = (byWeek[w] || 0) + 1; });
  const has = (re) => s.items.some((x) => re.test(x.w));
  return [
    ['👟', 'First sweat', 'Log 1 workout', s.total >= 1],
    ['🔥', 'On fire', '3 in a row', best >= 3],
    ['⭐', 'Full week', '5 in one week', Object.values(byWeek).some((n) => n >= 5)],
    ['🚀', 'Unstoppable', '10 in a row', best >= 10],
    ['🔟', 'Double digits', '10 workouts', s.total >= 10],
    ['🥈', 'Quarter century', '25 workouts', s.total >= 25],
    ['🥇', 'Half a hundred', '50 workouts', s.total >= 50],
    ['💯', 'The hundred', '100 workouts', s.total >= 100],
    ['⏱️', 'Time flies', '500 minutes', s.min >= 500],
    ['🤯', 'Nothing left', 'One all-out effort', s.items.some((x) => x.effort === 5)],
    ['🌳', 'Fresh air', 'Walk, run, hike or bike', has(/^(walk|run|hike|bike)/i)],
    ['🧘', 'Bendy', 'Log a stretch', has(/stretch/i)],
  ].map(([icon, name, how, got]) => ({ icon, name, how, got }));
}

// Minutes per Monday-based week, oldest first: from the first log, at least 6 weeks and at most 12.
export function weeklyMinutes(member) {
  const now = monday(new Date()), first = Object.keys(member.days).sort()[0];
  const since = first ? Math.round((now - monday(parse(first))) / 6048e5) + 1 : 0;
  const n = Math.min(12, Math.max(6, since));
  return Array.from({ length: n }, (_, i) => {
    const start = add(now, (i - n + 1) * 7);
    const min = Array.from({ length: 7 }, (_, d) => member.days[key(add(start, d))]?.items || []).flat().reduce((a, x) => a + (x.min || 0), 0);
    return { start: key(start), min };
  });
}

// Weight baseline: Day 1 if weighed then, else up to 3 days before, else the first weigh-in after.
export function weightSummary(weights, plan) {
  const keys = Object.keys(weights).sort();
  if (!keys.length) return null;
  const { start } = plan, early = key(add(parse(start), -3));
  const base = keys.includes(start) ? start
    : keys.filter((k) => k >= early && k < start).pop() || keys.find((k) => k >= start) || keys.at(-1);
  const diff = (k) => Math.round((weights[k].lb - weights[base].lb) * 10) / 10;
  return { keys, diff, base: weights[base].lb, latest: weights[keys.at(-1)].lb, change: diff(keys.at(-1)) };
}
export const signed = (v) => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(1);
