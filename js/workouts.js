// Workout names, icons, effort levels and video links.
const delta = [1, 2, 3].flatMap((n) =>
  ['Cardio', 'Dynamic Core', 'Lower Focus', 'Upper Focus', 'Total Body'].map((w) => `W${n} - ${w}`));

export const WORKOUTS = {
  'T25 Alpha': ['Cardio', 'Speed 1.0', 'Total Body Circuit', 'Ab Intervals', 'Lower Focus', 'Stretch'],
  'T25 Beta': ['Core Cardio', 'Speed 2.0', "Rip't Circuit", 'Dynamic Core', 'Upper Focus'],
  'T25 Gamma': ['Speed 3.0', "Rip't Up", 'Extreme Circuit', 'Pyramid', 'Gamma Stretch'],
  'Delta Super Block': [...delta, 'Finisher', 'Challenge'],
  'Walk, run and more': ['Walk', 'Run', 'Bike', 'Hike', 'Swim', 'Other'],
};

// First match wins.
const ICONS = [
  [/^rest/i, '😴'], [/stretch/i, '🧘'], [/speed/i, '⚡'], [/core|ab /i, '🎯'], [/cardio/i, '❤️‍🔥'],
  [/total body/i, '🤸'], [/lower/i, '🦵'], [/upper/i, '💪'], [/rip/i, '🏋️'], [/extreme/i, '🌋'],
  [/pyramid/i, '🔺'], [/finisher/i, '🏁'], [/challenge/i, '🏆'], [/walk/i, '🚶'], [/run/i, '🏃'],
  [/bike/i, '🚴'], [/hike/i, '🥾'], [/swim/i, '🏊'],
];
// Workouts the organiser added: [{ w, icon, min }].
let custom = [];
export const setCustom = (list) => { custom = list; };
export function workoutGroups() {
  const all = Object.values(WORKOUTS).flat(), own = custom.map((x) => x.w).filter((w) => !all.includes(w));
  return own.length ? { 'Our workouts': own, ...WORKOUTS } : WORKOUTS;
}
export const iconFor = (w) => custom.find((x) => x.w === w)?.icon || (ICONS.find(([re]) => re.test(w || '')) || [0, '✨'])[1];

export const EFFORT = [
  { v: 1, name: 'Easy', face: '😌', color: '#00A2E8' },
  { v: 2, name: 'Moderate', face: '🙂', color: '#B5E61D' },
  { v: 3, name: 'Hard', face: '😤', color: '#FFC90E' },
  { v: 4, name: 'Very hard', face: '🥵', color: '#FF7F27' },
  { v: 5, name: 'All out', face: '🤯', color: '#ED1C24' },
];
export const effort = (v) => EFFORT.find((e) => e.v === v);

// Profile icons and their disc colours.
export const AVATARS = {
  'dumbbell': '#334155', 'flame': '#b4451f', 'zap': '#8a6100', 'mountain-snow': '#3f6212',
  'anchor': '#1e4e79', 'compass': '#0f5f63', 'shield': '#44403c', 'swords': '#7f1d1d',
  'target': '#9f1239', 'trophy': '#7a5200', 'crown': '#5b3a8c', 'gem': '#155e75',
  'rocket': '#3730a3', 'bike': '#166534', 'footprints': '#6b4423', 'waves': '#075985',
  'wind': '#475569', 'sun': '#a04a00', 'moon': '#312e81', 'star': '#854d0e',
  'tree-pine': '#14532d', 'coffee': '#5c3a21', 'guitar': '#86320f', 'activity': '#9d174d',
};

// Length of the whole workout when it's known, or null.
export const fullMinutes = (w, plan) => custom.find((x) => x.w === w)?.min || plan?.days.find((d) => d.w === w && d.min)?.min || null;
// Walks and runs have no set length, so people enter minutes for those.
export const hasSetLength = (w) => !!w && (custom.some((x) => x.w === w) || !WORKOUTS['Walk, run and more'].includes(w));

const DM = 'https://www.dailymotion.com/';
const VIDEOS = {
  'Cardio': 'video/x8spwsk', 'Speed 1.0': 'video/x8spxs6', 'Total Body Circuit': 'video/x8spxs8',
  'Ab Intervals': 'video/x8spwso', 'Lower Focus': 'video/x8spxsa', 'Core Cardio': 'video/x8spy6e',
  'Dynamic Core': 'video/x81tgtb', 'Upper Focus': 'video/x81tgyw', "Rip't Up": 'video/x81thgc',
  'Speed 3.0': 'video/x81thlh', 'Stretch': 'playlist/x74kys',
};
// data/plan.json can override any link in its "videos" map.
export function videoFor(w, plan) {
  const own = plan?.videos?.[w];
  if (/^https:\/\//.test(own || '')) return own;
  return VIDEOS[w] ? DM + VIDEOS[w] : null;
}
// Dailymotion only embeds through a Player ID from your own Dailymotion Studio account.
// While this is empty, Dailymotion links open on their site instead.
const DAILYMOTION_PLAYER = '';

// Address of the site's own embedded player for a video page, or null if it can't play inside the app.
export function embedFor(url) {
  const dm = /^https:\/\/(?:www\.)?dailymotion\.com\/(video|playlist)\/(\w+)/.exec(url);
  if (dm) return DAILYMOTION_PLAYER && `https://geo.dailymotion.com/player/${DAILYMOTION_PLAYER}.html?${dm[1]}=${dm[2]}`;
  const gd = /^https:\/\/drive\.google\.com\/(?:file\/d\/|open\?(?:.*&)?id=)([\w-]+)/.exec(url);
  if (gd) return `https://drive.google.com/file/d/${gd[1]}/preview`;
  const yt = /^https:\/\/(?:(?:www|m)\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/.exec(url);
  return yt ? `https://www.youtube-nocookie.com/embed/${yt[1]}` : null;
}
