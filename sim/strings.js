// The frame's generic UI copy (beyond sim/src/i18n.js). A place pack lays its own text over these (pack.strings):
// Kirkland's what-if switch, end-card line and wait definition live in sim/packs/kirkland/strings.js.
export const SB = {
  zh: {
    lab: '实验室', labTitle: '实验室：自己改改看',
    period: '时段', speed: '速度', restartFrom: (t) => `从 ${t} 重来`, restartEmpty: (t) => `从 ${t} 空路开始`,
    camera: '视角', advanced: '更多', colourBad: '问题司机车顶上色', reroute: '队太长时有人绕路',
    allNumbers: '全部数字和方法', variant: {},
    trafficStops: ['基准'], // the Lab's traffic label at 0%; a place names its data rung in its own strings (实测 / 估算 / 合成)
    twoFinger: '两指拖动、缩放地图', perCar: '每车多等', inLine: '排队',
    endTitle: (p) => `${p}跑完了`, endSub: '同一批车、同一批司机，每种设计各跑了一遍', endWatching: '你在看的',
    endWait: '高峰每车多等', endQueue: '高峰平均排队', endAgain: '再来一局', endFinishing: '计算中',
    crashDone: '发生剪擦：两辆车停在原地 3 分钟',
    mk: { wait: '每车多等', queue: '总排队', close: '险情' }, mkShort: { wait: '每车多等', queue: '排队', close: '险情' }, perHourShort: '次/时',
    explain: {
      wait: '每车多等：比路上没车时，每辆车整趟多花的时间（含路段里和边界处的等待）。',
      queue: '总排队：整段路上停着或爬行的车，加上还没开进来、在外面排着的车。',
      close: '险情（模拟）：追尾前不到 1.5 秒且得急刹，或环岛汇入时离环里来车不到 0.5 秒。多是低速剪擦。',
    },
    varLbl: '假设世界', varTip: '同一批车切到假设的平行世界，再点切回现实', varOff: '这个时段没有可切换的假设世界',
    cmp: ['⇆ 并排对比', '⇆ 并排'], cmpOff: ['✕ 退出对比', '✕ 退出'], crash: ['💥 制造一起剪擦', '💥 剪擦'], labBtn: ['⚗ 实验室', '⚗ 实验室'],
    speedTip: '速度：点一下切换 1× / 5× / 20×',
    storyN: (i, n) => `情景 ${i}/${n}`, storyOpen: '看答案', storyFold: '收起 ▴', recenter: '回到全景', labTabs: { road: '路况', fix: '改进', view: '视角' }, labDone: '收起 ▾', cmpSame: '同一批车，同一时刻', cmpBetter: (n, d) => `${n} 每车少等 ${d}`, cmpBetterShort: (n, d) => `${n} 少等 ${d}`, cmpEven: '此刻两边差不多', cmpEvenShort: '同一批车 · 差不多', cmpCatch: '另一边追赶中…', cmpPick: '换一种设计', cmpSwapTag: '互换', cmpSide: ['左', '右'], vcRotate: '转 45°', vcTilt3d: '3D 斜看', vcTop: '俯视', vcNorth: '方向回正（指针指北）', storyMore: '为什么？', storyPill: '情景 ▸', storyGo: '看这一幕',
    cmpWorld: '假设世界里', real: '现实', notYet: (t) => `要到 ${t} 两个世界才开始不同，在那之前两边一样。拖时间轴看差别`,
  },
  en: {
    lab: 'Lab', labTitle: 'Lab: try your own changes',
    period: 'Rush', speed: 'Speed', restartFrom: (t) => `Restart at ${t}`, restartEmpty: (t) => `Empty roads at ${t}`,
    camera: 'Camera', advanced: 'More', colourBad: 'Colour the bad drivers', reroute: 'Drivers reroute around very long lines',
    allNumbers: 'All numbers and method', variant: {},
    trafficStops: ['Base'], // the Lab's traffic label at 0%; a place names its data rung in its own strings (Counted / Estimated / Synthetic)
    twoFinger: 'Use two fingers to move the map', perCar: 'extra wait per car', inLine: 'in line',
    endTitle: (p) => `${p} is over`, endSub: 'The same cars and drivers went through every design', endWatching: 'watching',
    endWait: 'Peak extra wait', endQueue: 'Cars in line', endAgain: 'Run it again', endFinishing: 'finishing',
    crashDone: 'A fender-bender: two cars stop for 3 minutes',
    mk: { wait: 'Extra wait / car', queue: 'Cars in line', close: 'Close calls' }, mkShort: { wait: 'Wait/car', queue: 'In line', close: 'Close calls' }, perHourShort: '/hr',
    explain: {
      wait: 'Extra wait per car: how much longer each car takes for its whole trip than on an empty road (including waits along the road and at its boundaries).',
      queue: 'Cars in line: cars stopped or crawling anywhere on the road, plus cars still waiting to get in.',
      close: 'Close calls (simulated): a rear-end less than 1.5 s away that needs hard braking, or a roundabout entry less than 0.5 s ahead of a circulating car. Mostly low-speed scrapes.',
    },
    varLbl: 'What if', varTip: 'Send the same cars into the what-if world; tap again for real life', varOff: 'No what-if world in this rush',
    cmp: ['⇆ Side by side', '⇆ Compare'], cmpOff: ['✕ Stop comparing', '✕ Stop'], crash: ['💥 Stage a crash', '💥 Crash'], labBtn: ['⚗ Lab', '⚗ Lab'],
    speedTip: 'Speed: tap to switch 1× / 5× / 20×',
    storyN: (i, n) => `Scenario ${i}/${n}`, storyOpen: 'Answer', storyFold: 'Fold ▴', recenter: 'Recenter', labTabs: { road: 'Traffic', fix: 'Fixes', view: 'View' }, labDone: 'Hide ▾', cmpSame: 'Same cars, same moment', cmpBetter: (n, d) => `${n}: ${d} less wait per car`, cmpBetterShort: (n, d) => `${n} −${d}/car`, cmpEven: 'Neck and neck right now', cmpEvenShort: 'Same cars · even', cmpCatch: 'Catching up…', cmpPick: 'Pick a design', cmpSwapTag: 'swap', cmpSide: ['Left', 'Right'], vcRotate: 'Turn 45°', vcTilt3d: '3D view', vcTop: 'Top-down', vcNorth: 'Straighten the view (needle points north)', storyMore: 'Why?', storyPill: 'Scenarios ▸', storyGo: 'See this moment',
    cmpWorld: 'In the what-if world', real: 'real', notYet: (t) => `The two worlds only differ from ${t}; until then they are the same. Drag the timeline to see the difference`,
  },
};
