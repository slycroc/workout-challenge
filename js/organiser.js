// Organiser screen: schedule, workouts, group code and people.
// Edits go to a draft. Saving writes only schedule/plan (and keeps the old one in
// schedule/previous), so nobody's logs are ever touched.
import { $, h, plural } from './dom.js';
import { WORKOUTS, iconFor, videoFor } from './workouts.js';
import { key, parse, add, fmt } from './stats.js';

const ICONS = ['💪', '🏋️', '🏃', '🚶', '🚴', '🏊', '🥾', '🧘', '🥊', '🏀', '⚽', '🎾', '⛷️', '🛶', '🧗', '💃', '⚡', '🔥', '🎯', '❤️', '✨'];
const builtIn = Object.values(WORKOUTS).flat();

export function planProblem(p) {
  if (!/^\d{4}-\d\d-\d\d$/.test(p?.start || '')) return 'Pick a start date.';
  if (!Array.isArray(p.days) || !p.days.length || !p.days.every((d) => d && typeof d.w === 'string' && d.w)) return 'Every day needs a workout or Rest.';
  if (!Array.isArray(p.phases) || !p.phases.length || p.phases[0].start !== 0) return 'The first phase has to begin in week 1.';
  if (!p.phases.every((x) => x.name && /^#[0-9a-f]{6}$/i.test(x.color))) return 'Every phase needs a name.';
  if (new Set(p.phases.map((x) => x.start)).size < p.phases.length) return 'Two phases begin in the same week.';
  return '';
}

// ctx: { db, uid, original, plan(), members(), comments(), cheers(), toast, avatar, armedDelete, back }
export function createOrganiser(ctx) {
  const { db, toast } = ctx;
  let draft, dirty = false, code = '', openWeeks = new Set();
  const state = (text) => { $('org-state').textContent = text; };
  const touch = () => { dirty = true; $('org-save').disabled = false; state('You have unsaved changes.'); };
  const weeks = () => Math.ceil(draft.days.length / 7);
  const icon = (w) => draft.workouts.find((x) => x.w === w)?.icon || iconFor(w);
  const load = (p) => { draft = { workouts: [], videos: {}, note: '', title: '', ...structuredClone(p) }; };
  const button = (label, onclick, cls = 'link') => h('button', { class: cls, type: 'button', onclick }, label);

  /* ----- days ----- */
  function dayRow(i) {
    const d = draft.days[i], names = [...draft.workouts.map((x) => x.w).filter((w) => !builtIn.includes(w)), ...builtIn];
    if (d.w !== 'Rest' && !names.includes(d.w)) names.push(d.w);
    const min = h('input', {
      type: 'number', min: 1, max: 600, placeholder: 'Min', value: d.min, 'aria-label': 'Minutes',
      oninput: () => {
        const n = Math.round(+min.value);
        if (n > 0) d.min = Math.min(n, 600); else delete d.min;
        touch();
      },
    });
    const sel = h('select', {
      'aria-label': 'Workout',
      onchange: () => {
        d.w = sel.value;
        const own = draft.workouts.find((x) => x.w === d.w);
        if (d.w === 'Rest') delete d.min; else if (own?.min) d.min = own.min;
        min.value = d.min || '';
        touch();
      },
    }, ...['Rest', ...names].map((w) => h('option', { value: w }, `${icon(w)} ${w}`)));
    sel.value = d.w;
    const opt = h('input', { type: 'checkbox', checked: d.opt, onchange: () => { if (opt.checked) d.opt = true; else delete d.opt; touch(); } });
    return h('div', { class: 'oday' }, h('b', {}, fmt(key(add(parse(draft.start), i)))), sel, h('label', {}, min), h('label', { class: 'check' }, opt, 'Optional'));
  }
  function week(n) {
    const from = n * 7, phase = draft.phases.filter((p) => p.start <= from).pop() || draft.phases[0];
    const body = h('div', { class: 'stack' });
    const fill = () => body.replaceChildren(
      ...draft.days.slice(from, from + 7).map((_, i) => dayRow(from + i)),
      h('div', { class: 'row' },
        button('Duplicate week', () => changeWeeks(n, true), 'btn small'),
        weeks() > 1 && button('Remove week', () => changeWeeks(n, false), 'btn small')));
    const d = h('details', {
      class: 'card', open: openWeeks.has(n),
      ontoggle: () => { if (d.open) { openWeeks.add(n); if (!body.childElementCount) fill(); } else openWeeks.delete(n); },
    }, h('summary', {}, h('i', { class: 'swatch', style: 'background:' + phase.color }), h('b', {}, `Week ${n + 1}`),
      ` ${phase.name}, from ${fmt(key(add(parse(draft.start), from)), { month: 'short', day: 'numeric' })}`), body);
    if (openWeeks.has(n)) fill();
    return d;
  }
  function changeWeeks(n, grow) {
    const from = n * 7;
    if (grow) draft.days.splice(from + 7, 0, ...structuredClone(draft.days.slice(from, from + 7)));
    else draft.days.splice(from, 7);
    draft.phases.forEach((p) => { if (p.start > from) p.start += grow ? 7 : -7; });
    // A phase that lost its last week goes too.
    draft.phases = draft.phases.filter((p, i, all) => p.start < draft.days.length && all[i + 1]?.start !== p.start);
    openWeeks = new Set(grow ? [n + 1] : []);
    touch(); drawSchedule();
  }

  /* ----- phases ----- */
  function phaseRow(p, i) {
    const when = h('select', {
      'aria-label': 'Begins in week', disabled: i === 0,
      onchange: () => { p.start = +when.value * 7; draft.phases.sort((a, b) => a.start - b.start); touch(); drawSchedule(); },
    }, ...Array.from({ length: weeks() }, (_, n) => h('option', { value: n }, `From week ${n + 1}`)));
    when.value = Math.floor(p.start / 7);
    const color = h('input', { type: 'color', value: p.color, 'aria-label': 'Colour', onchange: () => { p.color = color.value; touch(); drawSchedule(); } });
    const name = h('input', { value: p.name, maxlength: 30, 'aria-label': 'Phase name', oninput: () => { p.name = name.value; touch(); }, onchange: () => drawSchedule() });
    return h('div', { class: 'ophase' }, color, h('label', {}, name), when,
      i > 0 && button('Remove', () => { draft.phases.splice(i, 1); touch(); drawSchedule(); }));
  }
  $('org-add-phase').onclick = () => {
    const used = draft.phases.map((p) => p.start / 7), free = Array.from({ length: weeks() }, (_, n) => n).filter((n) => !used.includes(n));
    if (!free.length) { toast('Every week already starts a phase. Add a week first.'); return; }
    draft.phases.push({ name: 'New phase', color: '#8e5bd0', start: free.at(-1) * 7 });
    draft.phases.sort((a, b) => a.start - b.start);
    touch(); drawSchedule();
  };
  function drawSchedule() {
    $('org-weeks').replaceChildren(...Array.from({ length: weeks() }, (_, n) => week(n)));
    $('org-phases').replaceChildren(...draft.phases.map(phaseRow));
    const end = key(add(parse(draft.start), draft.days.length - 1));
    $('org-length').textContent = `${plural(weeks(), 'week')}, ${fmt(draft.start)} to ${fmt(end, { month: 'short', day: 'numeric', year: 'numeric' })}`;
  }

  /* ----- workouts ----- */
  function drawWorkouts(edit) {
    const name = h('input', { maxlength: 40, value: edit?.w, placeholder: 'Kettlebell Friday' });
    const min = h('input', { type: 'number', min: 1, max: 600, value: edit?.min, placeholder: 'Optional' });
    const link = h('input', { type: 'url', value: edit && draft.videos[edit.w], placeholder: 'https:// (optional)' });
    const icons = h('div', { class: 'icons' }, ...ICONS.map((e) => h('label', {},
      h('input', { type: 'radio', name: 'wicon', value: e, checked: e === (edit?.icon || ICONS[0]), 'aria-label': e }), h('span', {}, e))));
    const msg = h('p', { class: 'msg bad', role: 'alert', hidden: true });
    const save = () => {
      const w = name.value.trim(), url = link.value.trim(), m = Math.round(+min.value), was = edit?.w;
      msg.textContent = !w ? 'Give it a name.'
        : /^rest/i.test(w) ? 'Names can’t start with “Rest”. The app treats those as rest days.'
          : url && !/^https:\/\/\S+$/.test(url) ? 'The video link has to start with https://' : '';
      msg.hidden = !msg.textContent;
      if (!msg.hidden) return;
      if (was && was !== w) { draft.days.forEach((d) => { if (d.w === was) d.w = w; }); delete draft.videos[was]; }
      draft.workouts = draft.workouts.filter((x) => x.w !== w && x.w !== was);
      draft.workouts.push({ w, icon: icons.querySelector(':checked').value, ...(m > 0 && { min: Math.min(m, 600) }) });
      setVideo(w, url);
      touch(); drawWorkouts(); drawVideos(); drawSchedule();
      toast(`${w} is ready. Pick it on any day, then save.`);
    };
    $('org-workouts').replaceChildren(
      h('ul', { class: 'feed' }, ...draft.workouts.map((x) => h('li', {}, h('span', { class: 'ic' }, x.icon),
        h('div', { class: 'body' }, h('b', {}, x.w), h('div', { class: 'meta' }, [x.min && x.min + ' min', draft.videos[x.w] && 'has video'].filter(Boolean).join(' · '))),
        button('Edit', () => drawWorkouts(x), 'btn small'),
        button('Remove', () => { draft.workouts = draft.workouts.filter((y) => y !== x); touch(); drawWorkouts(); drawVideos(); drawSchedule(); })))),
      h('div', { class: 'card stack' }, h('b', {}, edit ? 'Edit ' + edit.w : 'New workout'),
        h('label', {}, 'Name', name), h('div', { class: 'two' }, h('label', {}, 'Minutes', min), h('label', {}, 'Video link', link)), icons, msg,
        h('div', { class: 'row' }, button(edit ? 'Update workout' : '+ Add workout', save, 'btn'), edit && button('Cancel', () => drawWorkouts()))));
  }

  /* ----- video links for the built-in workouts ----- */
  // An empty link goes back to the original one.
  function setVideo(w, url) {
    const link = url || ctx.original.videos?.[w];
    if (link) draft.videos[w] = link; else delete draft.videos[w];
  }
  function videoRow(w) {
    const open = h('a', { target: '_blank', rel: 'noopener', 'data-out': '' }, 'Open');
    const input = h('input', { type: 'url', pattern: 'https://\\S+', title: 'Starts with https://', placeholder: 'https://', value: videoFor(w, draft), 'aria-label': 'Video link for ' + w });
    const show = () => { const v = videoFor(w, draft); open.hidden = !v; if (v) open.href = v; };
    input.oninput = () => { if (input.validity.valid) { setVideo(w, input.value.trim()); show(); } touch(); };
    input.onchange = () => { if (!input.value.trim()) input.value = videoFor(w, draft) || ''; };
    show();
    return h('div', { class: 'ovid' }, h('b', {}, `${icon(w)} ${w}`), input, open);
  }
  function drawVideos() {
    $('org-videos').replaceChildren(...Object.entries(WORKOUTS).map(([group, list]) =>
      h('details', { class: 'card' }, h('summary', {}, h('b', {}, group)), h('div', { class: 'stack' }, ...list.map(videoRow)))));
  }

  /* ----- people and code ----- */
  function drawPeople() {
    const list = Object.entries(ctx.members()).sort((a, b) => a[1].name.localeCompare(b[1].name));
    $('org-people').replaceChildren(...list.map(([id, m]) => h('li', {}, h('span', { class: 'ic' }, ctx.avatar(m.icon)),
      h('div', { class: 'body' }, h('b', {}, m.name), h('div', { class: 'meta' }, plural(Object.keys(m.days).length, 'day') + ' logged')),
      id === ctx.uid ? h('span', { class: 'meta' }, 'You')
        : ctx.armedDelete(h('button', { class: 'link', type: 'button' }), 'Remove', () => removePerson(id, m.name)))));
  }
  async function removePerson(id, name) {
    // Access goes first; the member goes last so a failed removal can be tried again.
    await db.doc('joins/' + id).delete();
    await db.doc('admins/' + id).delete();
    const theirs = (path, all) => Object.entries(all).filter(([, c]) => c.from === id || c.to === id).map(([k]) => db.doc(`${path}/${k}`).delete());
    await Promise.all([...theirs('comments', ctx.comments()), ...theirs('cheers', ctx.cheers())]);
    await db.doc('members/' + id).delete();
    toast(`${name} was removed. Change the group code so they can’t rejoin.`);
  }
  async function loadCode() {
    try { const s = await db.doc('config/invite').get(); code = (s.exists && s.data().code) || ''; } catch { code = ''; }
    $('org-code').value = code;
  }
  $('org-code-save').onclick = async () => {
    const c = $('org-code').value.trim();
    if (c.length < 4) { toast('Use at least 4 characters.'); return; }
    try { await db.doc('config/invite').update({ code: c }); code = c; toast('New group code saved. Old invite links no longer work.'); } catch { toast('The code wasn’t changed. Try again.'); }
  };
  $('org-copy').onclick = async () => {
    const link = `${location.origin}${location.pathname}#join=${encodeURIComponent(code)}`;
    try { await navigator.clipboard.writeText(link); toast('Invite link copied.'); } catch { toast(link); }
  };

  /* ----- save, undo, reset ----- */
  $('org-save').onclick = async () => {
    const bad = $('org-videos').querySelector('input:invalid');
    if (bad) bad.closest('details').open = true;
    const problem = bad ? `${bad.getAttribute('aria-label')} has to start with https://` : planProblem(draft);
    if (problem) { state(problem); return; }
    $('org-save').disabled = true;
    try {
      await db.doc('schedule/previous').set(structuredClone(ctx.plan()));
      await db.doc('schedule/plan').set(structuredClone(draft));
      dirty = false; state('No unsaved changes.'); toast('Schedule saved for everyone.');
    } catch { touch(); state('That wasn’t saved. Check your connection and try again.'); }
  };
  $('org-undo').onclick = async () => {
    try {
      const s = await db.doc('schedule/previous').get();
      if (!s.exists) { toast('There’s no earlier version yet.'); return; }
      load(s.data()); touch(); draw(); state('Earlier version loaded. Save to use it.');
    } catch { toast('The earlier version couldn’t be loaded.'); }
  };
  $('org-reset').onclick = () => { load(ctx.original); touch(); draw(); state('Original plan loaded. Save to use it.'); };
  $('org-add-week').onclick = () => changeWeeks(weeks() - 1, true);
  const back = $('org-back');
  let leaving = false;
  back.textContent = '‹ Back';
  back.onclick = () => {
    if (dirty && !leaving) { leaving = true; back.textContent = 'Leave without saving?'; return; }
    ctx.back();
  };

  function draw() {
    const title = h('input', { value: draft.title, maxlength: 60, oninput: () => { draft.title = title.value; touch(); } });
    const start = h('input', { type: 'date', value: draft.start, onchange: () => { if (start.value) { draft.start = start.value; touch(); drawSchedule(); } } });
    const note = h('input', { value: draft.note, maxlength: 300, oninput: () => { draft.note = note.value; touch(); } });
    $('org-basics').replaceChildren(h('label', {}, 'Challenge name', title), h('label', {}, 'Day 1', start), h('label', {}, 'Note above the calendar', note));
    drawWorkouts(); drawVideos(); drawSchedule(); drawPeople();
  }

  load(ctx.plan()); draw(); loadCode();
  $('org-save').disabled = true; state('No unsaved changes.');
  return { drawPeople };
}
