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
export const iconFor = (w) => (ICONS.find(([re]) => re.test(w || '')) || [0, '✨'])[1];

export const EFFORT = [
  { v: 1, name: 'Easy', face: '😌', color: '#00A2E8' },
  { v: 2, name: 'Moderate', face: '🙂', color: '#B5E61D' },
  { v: 3, name: 'Hard', face: '😤', color: '#FFC90E' },
  { v: 4, name: 'Very hard', face: '🥵', color: '#FF7F27' },
  { v: 5, name: 'All out', face: '🤯', color: '#ED1C24' },
];
export const effort = (v) => EFFORT.find((e) => e.v === v);

export const AVATARS = ['💪', '🔥', '⚡', '🚀', '🦄', '🐯', '🦁', '🐻', '🐼', '🦊', '🐸', '🐙',
  '🦖', '🦈', '🐝', '🦋', '🥑', '🍕', '🌶️', '🍩', '🤖', '👽', '👑', '🎸'];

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
