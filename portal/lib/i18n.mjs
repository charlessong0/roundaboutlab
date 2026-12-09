// Portal strings (the sim inside the iframe has its own, sim/src/i18n.js).
export const STR = {
  zh: {
    brand: 'Roundabout Lab', brandSub: '', // the name is not translated
    invite: '切换设计，看排队能不能消掉？',
    findNearby: '找你家附近的环岛', share: '分享', more: '看结论', langOther: 'EN', langOtherName: 'English',
    nearShort: '附近环岛', aboutShort: '说明', homeHint: '往下滑：这个仿真说明了什么？你家附近的环岛呢？', packHint: '往下滑：为什么会堵？换个设计会怎样？', backToSim: '↑ 回到仿真', unfold: '展开',
    readDown: '↓ 解读', readUp: '↑ 仿真', back: '返回', close: '关闭',
    dataSub: (n) => `${['', '一', '两', '三', '四', '五', '六', '七', '八'][n] || `${n} `}种设计的数字、数据来源、模型没算什么`,
    loading: '正在加载实时仿真…', play: '开始仿真', sharedScene: '这是分享给你的那一刻 · 现在换个设计试试',
    videoScene: (code) => `这是视频 ${code} 结束的那一刻 · 现在换个设计试试`, restoring: '正在还原这个场景…',
    restartScene: '从头玩', noWebgl: '这个浏览器跑不了实时 3D 仿真。下面是视频和结论。', loadFailed: '仿真没加载出来。下面是视频和结论，也可以刷新重试。',
    oldRel: '这个链接来自旧版本，已用当前版本打开。',
    sections: { question: '这个路口的问题', verdict: '一句话结论', designs: '四种设计对比', numbers: '这些数字从哪来', faq: '常见问题', nearby: '附近的环岛', cta: '想看你家门口那个？' },
    th: { design: '设计', delay: '平均每车多等', worst: '最堵的方向', queue: '高峰平均排队', calls: '险情/小时' },
    am: '早高峰', pm: '晚高峰', sec: '秒', cars: '辆',
    disclaimer: '示意性仿真，部分数据是模拟值，不是工程研究，与任何交通部门和市政府无关。',
    updated: (d, v) => `更新于 ${d} · 模型版本 ${v}`,
    footer: { method: '方法与数据', about: '关于', privacy: '隐私', osm: '路网与环岛目录 © OpenStreetMap 贡献者（ODbL）' },
    shareSheet: {
      // {placeholders} are filled in the browser (portal/static/share.js); every text works for any place
      title: '分享这一刻', to: '发到', making: '正在生成…', more: '更多',
      copy: '复制链接', copied: '已复制', copyText: '复制配文', textCopied: '配文已复制', edit: '配文可以改',
      shareImage: '分享图片', saveImage: '保存图片', system: '用系统分享…', postTo: '发到{app}',
      longPress: '长按图片保存，再发给朋友',
      done: { image: '配文已复制：在{app}里选这张图，粘贴配文。', saved: '图片已保存，配文已复制：去{app}发布吧。', longPress: '长按上面的图片保存；配文已复制，去{app}发布吧。', link: '已在新窗口打开{app}。' },
      // the card
      now: '现在', swap: '同一批车换成', at: '{time} 这一刻', label: '示意仿真 · 同一批车 · {time}', average: '高峰平均',
      tryIt: '换个设计，自己试试 →', search: '搜索「Roundabout Lab」，自己换个设计试试', scan: '扫码打开这一刻', brand: 'Roundabout Lab', qrOn: '加上二维码', qrOff: '去掉二维码',
      rush: { AM: '早高峰', PM: '晚高峰' }, sec: '约 {n} 秒', min: '约 {n} 分钟',
      // the takeaway ({A}/{B}: designs; {a}/{b}: rounded waits; {d}: rounded difference; {n}: cars in line)
      head: { better: '同一批车换成{B}，每车少等{d}', worse: '同一批车换成{B}，每车反而多等{d}', same: '换成{B}，差别不大', alone: '每车多等{a}，{n} 辆车在排队' },
      cmp: { diff: '同一批车，{A}每车多等{a}，换成{B}{b}。', same: '同一批车，{A}和{B}都是每车多等{a}左右，差别不大。', alone: '{A}：每车多等{a}，{n} 辆车在排队。' },
      // in the sender's voice, per destination
      caption: {
        wechat: '有人把{place}做成了能动的模拟器。{time}这一刻：{cmp}跟你平时走的时候像吗？{url}',
        xhs: '{place}，换个设计会怎样？\n\n{question}拿{time}的车流跑了一下：{cmp}\n走过这个路口的人，你平时看到的也差不多吗？\n\n想自己换个设计试试，搜索「Roundabout Lab」。\n{tags}',
        weibo: '{question}拿{time}的车流做了个模拟对比：{cmp}{url}',
        link: '{question}{place}，{time}：{cmp}自己试试：{url}',
      },
      apps: { wechat: '微信', xhs: '小红书', weibo: '微博', x: 'X', whatsapp: 'WhatsApp', telegram: 'Telegram', facebook: 'Facebook', instagram: 'Instagram', reddit: 'Reddit', threads: 'Threads', bluesky: 'Bluesky', linkedin: 'LinkedIn', other: '其他' },
      // whoever opens the link
      tryAlt: '换成{B}看看 →',
    },
    explore: {
      title: '找你家附近的环岛', placeholder: '输入 ZIP（如 98033）或城市（如 贝尔维尤）', go: '搜索',
      hint: '目前覆盖华盛顿州的 871 个环岛（来自 OpenStreetMap）。', zipNotCovered: '这个 ZIP 不在华盛顿州。目前先覆盖 WA，我们记下了你想要的地区。',
      zipUnknown: '没找到这个 ZIP。试试城市名？', noResults: '附近没有环岛。', widened: (mi) => `附近没有，已扩大到 ${mi} 英里`,
      results: (n) => `${n} 个环岛`, cityAll: (c, n) => `${c} 的全部 ${n} 个环岛`, list: '列表', map: '地图',
      filters: { status: '状态', type: '类型', sort: '排序', all: '全部' },
      status: { live: '可以玩', selected: '已入选', wished: '有人想看', none: '还没建' },
      type: { single: '单车道', multi: '多车道', interchange: '立交匝道', odd: '异形' },
      sort: { dist: '最近', votes: '最多人想看' },
      miles: (d) => `${d.toFixed(1)} 英里`, votes: (n) => `${n} 人想看`, unnamed: (c) => `${c || '无名'}的环岛`,
      play: '打开仿真 →', mapLoading: '地图加载中…', back: '返回列表',
    },
    vote: {
      plus: '+1 想看它怎么改', done: (n) => `已 +1 · ${n} 人想看`, pending: '已 +1 · 待提交', undo: '撤回',
      peak: '最堵的时段', issue: '问题是', peakOpts: { am: '早高峰', pm: '晚高峰', we: '周末' },
      issueOpts: { queue: '排队太长', confusing: '不知道怎么开', danger: '危险', redesign: '想看它改成别的' },
      thanks: '收到了。票数高的会优先考虑；建好会在首页"最近上线"发布。', limit: '今天投得有点多了，明天再来吧。',
      howPicked: '怎么选：票数高的优先考虑，再看有没有好故事、几何能不能做、地理上是否分散。',
    },
    city: {
      title: (c) => `${c}的环岛`, intro: (c, n, live) => `${c} 共有 ${n} 个环岛（OpenStreetMap）${live ? `，其中 ${live} 个可以直接玩` : ''}。点一个看它的形状，或者 +1 让我们优先做成仿真。`,
      onMap: '在地图上看', rich: {
        h: '在华盛顿州开环岛',
        p: [
          '进环岛前减速，让环岛里已经在转的车先走（它们从你的左边来）；有行人时先让行人。',
          '双车道环岛：右转和直行走右车道，左转和掉头走左车道，按地面箭头选道；环岛里不要变道，出口前打右转灯。',
          '遇到大货车：它可能同时占用两条车道，不要和它并排进出环岛。',
        ],
      },
    },
    notFound: { h: '这个页面不存在', p: '可能链接打错了，或者这个场景已经下线。', home: '回首页' },
  },
  en: {
    brand: 'Roundabout Lab', brandSub: '', // an English page shows no Chinese (the language menu names 中文 in its own script)
    invite: 'Switch designs. Does the queue clear?',
    findNearby: 'Find a roundabout near you', share: 'Share', more: 'Read the verdict', langOther: '中文', langOtherName: '中文',
    nearShort: 'Near you', aboutShort: 'About', homeHint: 'Scroll down: what does it show? What about the roundabout near you?', packHint: 'Scroll down: why does it jam? What would another design do?', backToSim: '↑ Back to the sim', unfold: 'More',
    readDown: '↓ Read', readUp: '↑ Sim', back: 'Back', close: 'Close',
    dataSub: () => 'every design in numbers, the data, what the model leaves out',
    loading: 'Loading the live simulation…', play: 'Start the simulation', sharedScene: 'This is the moment someone shared · now try another design',
    videoScene: (code) => `This is where video ${code} ends · now try another design`, restoring: 'Restoring this scene…',
    restartScene: 'Start over', noWebgl: 'This browser can’t run the live 3D simulation. The video and verdict are below.', loadFailed: 'The simulation didn’t load. The video and verdict are below; you can also reload.',
    oldRel: 'This link came from an older version; it opened in the current one.',
    sections: { question: 'The question here', verdict: 'Verdict in one line', designs: 'The four designs compared', numbers: 'Where the numbers come from', faq: 'Questions', nearby: 'Roundabouts nearby', cta: 'Want to see the one near you?' },
    th: { design: 'Design', delay: 'Extra wait per car', worst: 'Worst approach', queue: 'Avg. peak queue', calls: 'Close calls/h' },
    am: 'Morning rush', pm: 'Evening rush', sec: 's', cars: 'cars',
    disclaimer: 'An illustrative simulation with partly synthetic data. Not an engineering study; not affiliated with any transportation agency or city.',
    updated: (d, v) => `Updated ${d} · model version ${v}`,
    footer: { method: 'Method & data', about: 'About', privacy: 'Privacy', osm: 'Road network and roundabout catalog © OpenStreetMap contributors (ODbL)' },
    shareSheet: {
      // {placeholders} are filled in the browser (portal/static/share.js); every text works for any place
      title: 'Share this moment', to: 'Post to', making: 'Making the card…', more: 'More',
      copy: 'Copy link', copied: 'Copied', copyText: 'Copy text', textCopied: 'Text copied', edit: 'You can edit the text',
      shareImage: 'Share image', saveImage: 'Save image', system: 'Share…', postTo: 'Post to {app}',
      longPress: 'Press and hold the image to save it, then send it',
      done: { image: 'Text copied: pick this image in {app} and paste the text.', saved: 'Image saved and text copied: post it in {app}.', longPress: 'Press and hold the image to save it; the text is copied. Then post it in {app}.', link: 'Opened {app} in a new tab.' },
      // the card
      now: 'Now', swap: 'Same cars with', at: 'At {time}', label: 'Illustrative simulation · same cars · {time}', average: 'Rush-hour average',
      tryIt: 'Try other designs →', search: 'Search "Roundabout Lab" to try other designs', scan: 'Scan to open this moment', brand: 'Roundabout Lab', qrOn: 'Add QR code', qrOff: 'Remove QR code',
      rush: { AM: 'morning rush', PM: 'evening rush' }, sec: '~{n} s', min: '~{n} min',
      // the takeaway ({A}/{B}: designs; {a}/{b}: rounded waits; {d}: rounded difference; {n}: cars in line)
      head: { better: 'Same cars with {B}: {d} less wait per car', worse: 'Same cars with {B}: {d} more wait per car', same: '{B} would barely change it', alone: '{a} extra per car, {n} cars in line' },
      cmp: { diff: 'Same cars: {a} extra per car with {A}, {b} with {B}.', same: 'Same cars: about {a} extra per car with {A} or {B}.', alone: '{A}: {a} extra per car, {n} cars in line.' },
      // in the sender's voice, per destination
      caption: {
        x: '{place}, {time}, in a traffic simulation. {cmp} Try other designs: {url}',
        reddit: 'Traffic simulation of {place} at {time}. {cmp}',
        chat: 'A traffic simulation of {place}, {time}. {cmp} You can try other designs here: {url}',
        instagram: '{place}, {time}, in a traffic simulation. {cmp} Try other designs at {typeable}\n{tags}',
        link: '{place}, {time}, in a traffic simulation. {cmp} {url}',
      },
      apps: { wechat: 'WeChat', xhs: 'Xiaohongshu', weibo: 'Weibo', x: 'X', whatsapp: 'WhatsApp', telegram: 'Telegram', facebook: 'Facebook', instagram: 'Instagram', reddit: 'Reddit', threads: 'Threads', bluesky: 'Bluesky', linkedin: 'LinkedIn', other: 'Other' },
      // whoever opens the link
      tryAlt: 'Try {B} →',
    },
    explore: {
      title: 'Find a roundabout near you', placeholder: 'ZIP (e.g. 98033) or city (e.g. Bellevue)', go: 'Search',
      hint: 'Covers Washington State’s 871 roundabouts (from OpenStreetMap) for now.', zipNotCovered: 'That ZIP isn’t in Washington. We cover WA first, and we’ve noted the request.',
      zipUnknown: 'We couldn’t find that ZIP. Try a city name?', noResults: 'No roundabouts nearby.', widened: (mi) => `None close by; widened to ${mi} miles`,
      results: (n) => `${n} roundabouts`, cityAll: (c, n) => `All ${n} roundabouts in ${c}`, list: 'List', map: 'Map',
      filters: { status: 'Status', type: 'Type', sort: 'Sort', all: 'All' },
      status: { live: 'Playable', selected: 'Selected', wished: 'Wanted', none: 'Not built' },
      type: { single: 'Single-lane', multi: 'Multi-lane', interchange: 'Interchange', odd: 'Odd shape' },
      sort: { dist: 'Nearest', votes: 'Most wanted' },
      miles: (d) => `${d.toFixed(1)} mi`, votes: (n) => `${n} want it`, unnamed: (c) => `Roundabout in ${c || 'WA'}`,
      play: 'Open the simulation →', mapLoading: 'Loading the map…', back: 'Back to the list',
    },
    vote: {
      plus: '+1 I want to see this one', done: (n) => `+1 sent · ${n} want it`, pending: '+1 · waiting to send', undo: 'Undo',
      peak: 'Worst time', issue: 'The problem', peakOpts: { am: 'Morning', pm: 'Evening', we: 'Weekends' },
      issueOpts: { queue: 'Long queues', confusing: 'Confusing', danger: 'Feels dangerous', redesign: 'Try another design' },
      thanks: 'Got it. The most-wanted ones are considered first; new ones are announced on the home page.', limit: 'That’s a lot of votes for one day. Come back tomorrow.',
      howPicked: 'How we pick: most-wanted first, then whether there’s a good story, whether the geometry is doable, and spread across places.',
    },
    city: {
      title: (c) => `Roundabouts in ${c}`, intro: (c, n, live) => `${c} has ${n} roundabouts (OpenStreetMap)${live ? `, ${live} of them playable` : ''}. Tap one to see its shape, or +1 it so we build it next.`,
      onMap: 'See them on the map', rich: {
        h: 'Driving a roundabout in Washington',
        p: [
          'Slow down on the way in and yield to traffic already circulating (it comes from your left); yield to people in the crosswalk.',
          'Two-lane roundabouts: right turns and straight-through use the right lane, left turns and U-turns the left lane; follow the pavement arrows, don’t change lanes inside, and signal right before your exit.',
          'Large trucks may use both lanes: don’t ride beside one into or out of the roundabout.',
        ],
      },
    },
    notFound: { h: 'Page not found', p: 'The link may be mistyped, or this scene was taken down.', home: 'Home' },
  },
};
