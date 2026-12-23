// The owner's real 7-day plan (sent 2026-12-02). 
// x(id, name, sets, reps, options). Same id on two days = one shared record.
// options: unit 'sec' | 'min' | 'm' (default reps), per 'leg' | 'arm' | 'side' | 'direction', cue, ab 'A' | 'B' (slot = the pair),
//   parts (a circuit: sets = rounds),
//   prog: 'tempo' the weight stays, seconds per rep go up by `step` to `max` once every set has `need` reps (starts at `start`)
//       | 'lb' add `step` lb | 'reps' add reps | 'sec' add seconds | 'max' beat last time (to failure)
//       | 'effort' reps and weight stay, log how hard/fast 1-10 (explosive work) | 'speed' change mph | 'manual' weight/level changes only when the owner changes it | 'none' mobility, just tick off
//   small: true = small lift. Every weight goes up 5 lb (the owner has no 2.5 lb jumps). drop = taken off per missed day after the first (default: step).
// reps 'fail' = to failure. No start weights were sent: the first logged weight becomes the start.
// The prog and step values are Claude's choices. The sets, reps and cues are the owner's.
const x = (id, name, sets, reps, o = {}) => ({id, name, sets, reps, unit: 'reps', prog: 'lb', step: 5, ...o});
const small = {small: true};
const none = {prog: 'none'};

// min and met = about how long and how hard each day is (for the calorie goal). Claude's estimates.
const PLAN = {
  unit: 'lb',
  days: [
    {day: 'Mon', min: 60, met: 4.5, title: 'Lower body strength & power', ex: [
      x('rdl', 'Barbell RDL', 5, 3, {drop: 10}),
      x('squat', 'Barbell back squat', 4, 6, {cue: '3-sec bottom pause on last rep', drop: 10}),
      x('hipthrust', 'Barbell hip thrusts', 3, 8, {cue: '10-sec iso squeeze on last rep', drop: 10}),
      x('wallsit', '1-legged wall sit', 2, 45, {unit: 'sec', per: 'leg', prog: 'sec', step: 5}),
      x('calf', 'Standing calf raises', 3, 12, {cue: '10-sec iso hold on last rep'}),
      x('deadhang', 'Dead hangs', 2, 'fail', {unit: 'sec', prog: 'max'}),
      x('core1', 'Core power', 2, 'round', {prog: 'manual', parts: ['Med ball slams x10', 'Wall slams x10/side', 'Side slams x10/side']}),
    ]},
    {day: 'Tue', min: 60, met: 4.5, title: 'Upper body strength', ex: [
      x('bench', 'Flat barbell bench press', 4, 6),
      x('row', 'Bent-over barbell row', 4, 6),
      x('pullup', 'Weighted pull-ups', 3, 6, {cue: '5-sec hold at the top on last rep'}),
      x('ohp', 'Standing overhead barbell press', 3, 8),
      x('bbcurl', 'Standing barbell curls', 3, 8, small),
      x('triext', 'DB lying triceps ext', 3, 8, {ab: 'A', slot: 'tri', ...small}),
      x('dips', 'Weighted dips', 3, 8, {ab: 'B', slot: 'tri'}),
      x('revcurl', 'Barbell reverse curls', 3, 8, {ab: 'A', slot: 'forearm2', ...small}),
      x('wristcurl', 'DB wrist curls', 3, 15, {ab: 'B', slot: 'forearm2', ...small}),
      x('core2', 'Core circuit', 2, 'round', {prog: 'manual', parts: ['Cable crunches x10', 'Weighted situps x10', 'Leg raises x10']}),
    ]},
    {day: 'Wed', min: 90, met: 9, title: 'Aerobic base run', ex: [
      x('run', 'Continuous zone 2 base run', 1, 90, {unit: 'min', cue: 'Conversational pace', prog: 'speed', step: 0.1}),
      x('balldrop', 'Tennis ball reaction drops (after the run)', 2, 10, {per: 'hand', prog: 'none', cue: 'Hold it at shoulder height, let go, snatch it before it hits the floor. Harder: start with your hand lower'}),
    ]},
    {day: 'Thu', min: 55, met: 5, title: 'Lower body hypertrophy & unilateral', ex: [
      x('clean', 'Power cleans', 5, 3),
      x('lunge', 'DB lunges', 3, 12, {per: 'leg', cue: 'Bottom iso pause on last rep'}),
      x('slrdl', 'Single-leg RDL', 3, 12, {per: 'leg'}),
      x('stepup', 'Dumbbell step-ups', 3, 12, {per: 'leg'}),
      x('slcalf', 'Single-leg calf raises', 3, 15, {per: 'leg'}),
      x('core4', 'Core power', 3, 'round', {prog: 'manual', parts: ['Pallof hold x15s/side', 'Pallof press x12/side', 'Good mornings x12']}),
    ]},
    {day: 'Fri', min: 70, met: 4.5, title: 'Upper body endurance & detail', ex: [
      x('incline', 'Incline DB bench press', 3, 12, {ab: 'A', slot: 'chest5'}),
      x('wpushup', 'Tempo push-ups (45 lb plate)', 3, 'fail', {ab: 'B', slot: 'chest5', prog: 'tempo', start: 10, step: 1, max: 15, need: 8, cue: 'Half the seconds down, half up. Get 8 or more reps in every set and it slows down 1 second next time'}),
      x('renegade', 'Renegade rows', 3, 12, {per: 'arm'}),
      x('pulldown', 'Single-arm lat pulldowns', 3, 15, {per: 'arm'}),
      x('dbpress', 'DB shoulder press', 3, 12, {ab: 'A', slot: 'delt5', per: 'arm'}),
      x('lateral', 'Lateral raises', 3, 12, {ab: 'B', slot: 'delt5', per: 'arm', ...small}),
      x('curl5', 'Cable / DB standing curls', 3, 15, small),
      x('pushdown', 'Single-arm cable triceps pushdowns', 3, 15, {per: 'arm', ...small}),
      x('fingercurl', 'Fingertip curls', 3, 15, {ab: 'A', slot: 'forearm5', ...small}),
      x('wristrot', 'Wrist rotations', 3, 15, {ab: 'B', slot: 'forearm5', ...small}),
      x('core5', 'Core circuit', 3, 'round', {prog: 'manual', parts: ['Hollow hold x45s', 'Dragon flags x8', 'Plank x45s']}),
      x('ropes', 'Battle ropes', 4, 30, {unit: 'sec', cue: '30s on / 30s off', prog: 'none'}),
    ]},
    {day: 'Sat', min: 40, met: 7, title: 'Speed, plyometrics & heavy grip', ex: [
      x('rope', 'Jump rope rhythm (warm-up)', 3, 60, {unit: 'sec', prog: 'none', cue: 'Basic bounce, then alternate feet, then side to side. No rope: quick-feet line hops'}),
      x('sprint', 'Treadmill incline sprints', 6, 10, {unit: 'sec', cue: '6-8% incline, max effort, 50s walk rest', prog: 'speed', step: 0.2}),
      x('shuffle', 'Lateral agility cone shuffles', 2, 30, {unit: 'sec', prog: 'none'}),
      x('skater', 'Skater jumps', 3, 6, {per: 'side', prog: 'effort', cue: 'Stick each landing on one leg for 2 sec (balance)'}),
      x('plyopush', 'Plyometric push-ups', 3, 5, {cue: 'Alternating hand position', prog: 'effort'}),
      x('kbcp', 'Around-the-world KB clean & press', 2, 8, {per: 'direction', prog: 'manual'}),
      x('plateatw', 'Plate around-the-world', 2, 10, {per: 'direction', cue: 'Core & shoulder stability', prog: 'manual'}),
      x('jumps', 'Jump circuit', 3, 'round', {prog: 'manual', parts: ['Box jumps x5', 'Depth jumps x5', 'Broad jumps x5']}),
      x('cossackw', 'Weighted Cossack squats', 2, 5, {per: 'side', cue: 'Goblet hold, kettlebell or dumbbell'}),
      x('vups', 'V-ups', 2, 10, {prog: 'reps', step: 1}),
      x('deadhang', 'Dead hangs', 2, 'fail', {unit: 'sec', prog: 'max', cue: 'Spinal decompression & grip'}),
    ]},
    {day: 'Sun', min: 25, met: 2.5, title: 'Active recovery', ex: [
      x('neckflex', 'Lying neck flexion & extension', 2, 15, none),
      x('neckrot', 'Controlled neck rotations & iso holds', 2, 5, {...none, cue: '5 circles / 10s hold'}),
      x('gmsuper', 'Bodyweight good mornings & superman holds', 2, 12, {...none, cue: 'Slow tempo: 3 sec down, 3 sec up, then a 30s superman hold'}),
      x('cossack', 'Cossack squats & adductor mobility', 2, 8, {...none, per: 'side'}),
      x('tib', 'Tibialis raises & ankle mobility', 2, 15, none),
      x('wallball', 'Tennis ball wall catches', 2, 60, {unit: 'sec', prog: 'none', cue: 'Throw and catch, alternating hands. Harder: one hand only, or stand on one leg'}),
      x('balance', 'Single-leg balance, eyes-closed holds', 2, 45, {...none, unit: 'sec', per: 'leg'}),
    ]},
  ],
};
if (typeof module !== 'undefined') module.exports = PLAN;
