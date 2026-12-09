<div align="center">

# 环岛实验室 Roundabout Lab

**同一批车，换一种路口设计，在浏览器里实时看它堵还是不堵。**

[**打开 Kirkland 实时仿真 →**](https://roundaboutlab.com/zh/r/wa-kirkland/ne-85th-st-114th-ave-ne/) &nbsp;·&nbsp; [roundaboutlab.com](https://roundaboutlab.com/zh/) &nbsp;·&nbsp; [English](README.md) &nbsp;·&nbsp; [原理（英文）](docs/how-it-works.md)

![Kirkland 晚高峰 5:40：同一批车、同一分钟，切换 I-405 堵不堵](docs/media/kirkland.gif)

<sub>Kirkland 晚高峰 5:40。打开「I-405 不堵」：从 120th 来的车每车多等从 2:34 降到 26 秒；Kirkland Way 几乎不动，那是环岛自己的问题。</sub>

</div>

环岛实验室把真实路口里的每一辆车都仿真出来：跟车、刹车、在让行线前等空档。换一种设计，同一批车重新开一遍，变的只有设计，不是车流。全部在浏览器里运行，不需要服务器：原生 ES 模块加 three.js。

## 第一个路口：Kirkland 的「花生环岛」

2026 年 5 月，华盛顿州 Kirkland 的 I-405 桥下、NE 85th 街上开了一个花生形状的环岛，往西 140 米是 114th 大道和 Kirkland Way 路口新建的双车道环岛。晚高峰变得很长，本地人吵到底该怪谁。实验室用 2022 年的实测车流，把四种设计放在同一批车上：

| 晚高峰（2022 年实测车流） | 平均每车多等 | 最堵的方向 |
|---|---|---|
| 红绿灯 + 苜蓿叶（2022，改造前） | 1:36 | Kirkland Way · 4:22 |
| 临时环岛（2026，现在） | 2:32 | Kirkland Way · 14:26 |
| 双环岛建成（2027，规划） | 2:32 | Kirkland Way · 14:26 |
| 全改红绿灯（假想） | 8:24 | Kirkland Way · 43:54 |

它要回答的问题：**是环岛的锅，还是 I-405 的锅？** 两个都有，各管一段。I-405 入口不堵时，从 120th 来的车每车只多等 28 秒（现在 3:13）；Kirkland Way 还要等 12 分钟左右，那是 114th 环岛自己的问题。

<sub>三组随机到达的平均，10% 问题司机，版本 2026.12.09。I-405 有多堵、120th 的信号配时是假设，页面上写明了。这是仿真，不是工程预测。</sub>

## 可以玩什么

- **切换设计**：四种设计在后台同步运行，用的是同一批车，切换不用等。
- **I-405 不堵**：同一分钟，换到一个高速入口不堵的世界。
- **并排对比**：两种设计，同一批车，同一时刻。
- **跟车**：点任意一辆车（或一条排队），跟着它走完全程。
- **制造事故**、加车流、加问题司机（犹豫的、激进的、走神的）。
- **分享这一刻**：链接会一辆不差地重放同一批车。

## 本地运行

```bash
git clone https://github.com/charlessong0/roundaboutlab.git
cd roundaboutlab
npm install
npm start            # http://localhost:8085
```

没有构建步骤：`npm start` 在 8085 端口提供 `sim/`，任何指向 `sim/` 的静态服务器也都行。`npm run snapshots`（约一分钟）会预先算好开场时刻，首次打开就不用快进。

## 你家门口的环岛？

在[地图](https://roundaboutlab.com/zh/map/)上找到它点 +1，或者[提一个 issue](../../issues/new/choose)，写清路口和本地人在争什么。引擎和地点正在拆开（Kirkland 是第 1 个地点），以后加一个新路口就是加一个包，不用改引擎。见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 数据和致谢

车流：Kirkland 市政府路口转向计数。匝道流量：WSDOT Ramp & Roadway Report。环岛目录：© OpenStreetMap 贡献者（ODbL）。城市和邮编：美国人口普查局。用到 [three.js](https://threejs.org)、[MapLibre GL](https://maplibre.org) 和 [OpenFreeMap](https://openfreemap.org) 地图瓦片。详见 [data/README.md](data/README.md)。

独立项目，与 WSDOT 和 Kirkland 市政府无关。代码使用 [MIT](LICENSE) 许可。
