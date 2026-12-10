// The place's text in the sim frame, zh and en. The frame lays these over its generic UI text (sim/src/i18n.js,
// sim/strings.js), one level deep: give every key below for both languages; ids must match pack.js.
//   place                      the place line (also the frame's document title)
//   designs { id: [name, sub] } the design cards; designsShort: the same for phones (keep names to ~10 characters)
//   nodes { design: { node: [title, line] } }  the callouts that fade in over each node when a design is shown
//   approach { origin }        queue tag and ride-card names ("from ..."); dest { destination } ("to ...")
//   fix { key }, fixOnlyFor    fix chip labels and the tooltip on a disabled chip (no fixes in the starter)
//   tags { queueTagId: { name, jam, tip, band } }   extra queue tags (view.queueTags): label, "held back" note, tooltip,
//                              timeline band title (band only if the tag has band: true)
//   decor { decorId }          toggle labels of decorative layers (view.decor)
//   variant { name }, varLbl, varTip, varOff, cmpWorld, notYet(t)   the what-if switch (config.variants)
//   explain.wait               what "extra wait per car" includes here; endSub: the end-of-rush card's subline
//   cmpDesign { design }       places that open on the contrast (config.openSingle): names the shown design at the start
//                              of the status card's "today -> this design" line (default: the design's name)
//   trafficStops               the Lab's traffic slider label at 0%: the data rung (the frame's default is neutral).
//                              Synthetic here; zh 估算 / en Estimated for AADT-based demand, 实测 / Counted for counts
const zh = {
  place: '__NAME__',
  designs: { today: ['环岛', '现在'], lights: ['改红绿灯', '假设'] },
  designsShort: { today: ['环岛', '现在'], lights: ['红绿灯', '假设'] },
  nodes: {
    today: { A: ['单车道环岛', '一条环道 · 四个路口'] },
    lights: { A: ['红绿灯路口', '四个方向轮流放行'] },
  },
  approach: { N: '从北边来', E: '从东边来', S: '从南边来', W: '从西边来' },
  dest: { N: '往北', E: '往东', S: '往南', W: '往西' },
  fix: {}, fixOnlyFor: '',
  tags: { eastQ: { name: '东边红绿灯前', jam: '红灯排队', tip: '往东 250 米有一组红绿灯（假设配时），红灯时车往回排。点一下：跟着队尾的车排一次队' } },
  decor: {},
  variant: { noSignal: '东边没有红绿灯（假设）' },
  varLbl: '东边没灯', varTip: '同一批车切到东边没有红绿灯的平行世界（假设），再点切回现实', varOff: '这个时段没有可切换的',
  cmpWorld: '东边没灯时', notYet: (t) => `要到 ${t} 两边才不一样`,
  explain: { wait: '每车多等：比路上没车时，每辆车整趟多花的时间（含东边红绿灯前的等待）。' },
  cmpDesign: { lights: '改红绿灯时' },
  trafficStops: ['合成'],
  endSub: '同一批车、同一批司机，两种设计各跑了一遍',
};
const en = {
  place: '__NAME__',
  designs: { today: ['Roundabout', 'today'], lights: ['Lights instead', 'what if'] },
  designsShort: { today: ['Today', 'roundabout'], lights: ['Lights', 'what if'] }, // phones: ~8 characters
  nodes: {
    today: { A: ['Single-lane roundabout', 'one circulating lane · four legs'] },
    lights: { A: ['Traffic lights', 'each direction gets its own green'] },
  },
  approach: { N: 'From the north', E: 'From the east', S: 'From the south', W: 'From the west' },
  dest: { N: 'north', E: 'east', S: 'south', W: 'west' },
  fix: {}, fixOnlyFor: '',
  tags: { eastQ: { name: 'Before the east signal', jam: 'red light', tip: 'A signal 250 m east (assumed timing) backs cars up on red. Click: ride along with the last car in line' } },
  decor: {},
  variant: { noSignal: 'No east signal (what if)' },
  varLbl: 'No east signal', varTip: 'Send the same cars into a world without the signal east of here (what if); tap again for real life', varOff: 'Nothing to switch in this rush',
  cmpWorld: 'Without the east signal', notYet: (t) => `The two worlds only differ from ${t}`,
  explain: { wait: 'Extra wait per car: how much longer each car takes for its whole trip than on an empty road (including the wait at the signal east of here).' },
  cmpDesign: { lights: 'With lights' },
  trafficStops: ['Synthetic'],
  endSub: 'The same cars and drivers went through both designs',
};
export const STRINGS = { zh, en };
