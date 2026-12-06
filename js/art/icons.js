// 64x64 투명 아이콘, DESIGN-ART-CHARS.md A.4
(function () {
  'use strict';

  const icons = LW.ART.icons;
  const P = LW.ART.PAL;
  const INK = '#1a1012';
  const U = Object.assign({}, P, {
    frost: '#9cc9df',
    frostLight: '#e3f0f5',
    bolt: '#f6e58a',
    mire: '#a57ac4',
    mireDark: '#4a3168',
    leaf: '#b3cf5e',
    leafDark: '#44571f',
    thorn: '#83c494',
    iron: '#3a3436',
    ironLight: '#8a8082',
    cream: '#ead7bf',
  });
  const PASSIVE = {
    P1: '#ce6f55', // #d9694a
    P2: '#dcbc56', // #e8c24a
    P3: '#65b5dd', // #5ab8e8
    P4: '#d2be90', // #d8c08a
    P5: '#9fd3c6', // #9ad8c8
    P6: '#9c846e', // #a0846a
    P7: '#f47590', // #ff6a8a
    P8: '#9191e1', // #8a8ae8
    P9: '#7c8a94', // #7a8a96
    P10: '#d5a5e3', // #d8a0e8
  };
  const ash = '#b9a99a';

  // 좌표 쌍은 직선, 두 쌍은 이차 곡선, 세 쌍은 삼차 곡선이다.
  function path(ctx, points) {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) {
      if (point.length === 2) ctx.lineTo(...point);
      else if (point.length === 4) ctx.quadraticCurveTo(...point);
      else ctx.bezierCurveTo(...point);
    }
  }

  function stroke(ctx, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.stroke();
  }

  function paint(ctx, color, outline) {
    ctx.fillStyle = color;
    ctx.fill();
    if (outline) stroke(ctx, INK, 2.5);
  }

  function shape(ctx, color, points, outline = true) {
    path(ctx, points);
    ctx.closePath();
    paint(ctx, color, outline);
  }

  function line(ctx, color, points, width = 1.6) {
    path(ctx, points);
    stroke(ctx, color, width);
  }

  function rim(ctx, points, scale = 1) {
    ctx.save();
    ctx.globalAlpha *= 0.5;
    line(ctx, U.cream, points, 1.4 / scale);
    ctx.restore();
  }

  function oval(ctx, color, x, y, rx, ry, outline = true, angle = 0) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, angle, 0, 2 * Math.PI);
    paint(ctx, color, outline);
  }

  function arc(ctx, color, x, y, rx, ry, tilt, start, end, width) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, tilt, start, end);
    stroke(ctx, INK, width + 5);
    stroke(ctx, color, width);
  }

  function glow(ctx, color) {
    const radius = 28;
    const light = ctx.createRadialGradient(32, 32, 0, 32, 32, radius);
    light.addColorStop(0, color);
    light.addColorStop(0.65, color);
    light.addColorStop(1, 'transparent');
    ctx.save();
    ctx.globalAlpha *= 0.4;
    oval(ctx, light, 32, 32, radius, radius, false);
    ctx.restore();
  }

  // ?? ??? ?? ??? ?? ??? ???.
  function fit(ctx, scale) {
    ctx.save();
    ctx.translate(32, 32);
    ctx.scale(scale, scale);
    ctx.translate(-32, -32);
  }

  function diamond(ctx, color, x, y, rx, ry) {
    shape(ctx, color, [[x, y - ry], [x + rx, y], [x, y + ry], [x - rx, y]]);
  }

  function flame(ctx, x, y, scale, gold = false, tip = [13, -17]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    shape(ctx, gold ? U.flame : U.amber,
      [[-13, 10], [-22, -2, -6, -12], [-4, -5], [3, -13, ...tip],
        [7, -7, 15, -1], [21, 14, 3, 17], [-9, 17, -13, 10]]);
    shape(ctx, gold ? U.amber : U.emberDeep,
      [[-12, 9], [-3, 12, 12, 4], [11, 15, 1, 15], [-8, 15, -12, 9]], false);
    shape(ctx, U.flameCore, [[-6, 8], [0, 1, 6, -2], [10, 8, 3, 12], [-3, 13, -6, 8]], false);
    ctx.restore();
  }

  function lantern(ctx, x, y, scale, gold = false) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    oval(ctx, U.iron, 0, -15, 6, 5);
    shape(ctx, gold ? U.brass : U.iron,
      [[-12, -8], [-7, -14], [7, -14], [12, -8], [10, 9], [13, 14], [-13, 14], [-10, 9]]);
    shape(ctx, U.flame, [[-8, -6], [8, -6], [6, 8], [-6, 8]], false);
    shape(ctx, U.amber, [[4, -6], [8, -6], [6, 8], [-6, 8]], false);
    shape(ctx, U.flameCore, [[-5, -4], [0, -4], [-1, 5], [-5, 5]], false);
    rim(ctx, [[-9, -9], [-6, -12], [5, -12]], scale);
    ctx.restore();
  }

  function arrow(ctx, gold) {
    shape(ctx, gold ? U.brass : U.brown,
      [[11, 45], [14, 35], [23, 34], [39, 20], [47, 27], [33, 43], [30, 51], [22, 53], [21, 46]]);
    shape(ctx, gold ? U.flame : U.cream, [[13, 41], [16, 37], [24, 37], [40, 23], [42, 25], [25, 40]], false);
    line(ctx, gold ? U.amber : U.brownDark, [[27, 48], [28, 42], [41, 30]]);
    flame(ctx, 39, 28, 1, gold, [11, -13]);
  }

  icons.ember = function (ctx) {
    shape(ctx, U.emberDeep, [[6, 35], [12, 19], [30, 18], [24, 34], [12, 43]]);
    arrow(ctx, false);
  };

  icons.orbit = function (ctx) {
    fit(ctx, 0.908);
    arc(ctx, U.amber, 32, 33, 23, 15, -0.55, 3.05, 6.35, 7);
    lantern(ctx, 34, 29, 1.08);
    arc(ctx, U.flame, 32, 33, 23, 15, -0.55, 0.18, 2.72, 7);
    ctx.restore();
  };

  icons.halo = function (ctx) {
    fit(ctx, 0.978);
    arc(ctx, ash, 32, 32, 20, 19, -0.55, 0.03, 1.85, 10);
    arc(ctx, ash, 32, 32, 20, 19, -0.55, 2.15, 3.62, 10);
    arc(ctx, ash, 32, 32, 20, 19, -0.55, 3.91, 5.96, 10);
    line(ctx, U.ash, [[14, 41], [21, 53, 38, 49]], 4);
    rim(ctx, [[12, 26], [16, 17, 27, 14]]);
    diamond(ctx, U.ash, 19, 18, 4, 4);
    flame(ctx, 32, 33, 0.53);
    ctx.restore();
  };

  function scythe(ctx, closed) {
    shape(ctx, U.iron, [[11, 47], [29, 17], [41, 19], [22, 53]], true);
    rim(ctx, [[14, 45], [25, 27]]);
    shape(ctx, U.frost, closed
      ? [[19, 23], [33, 5, 45, 11], [58, 13, 57, 30], [54, 48, 35, 47], [43, 41, 42, 30], [29, 33], [31, 26]]
      : [[12, 23], [23, 5, 39, 9], [53, 10, 55, 28], [56, 39, 49, 47], [50, 37, 45, 33],
        [39, 45], [37, 30], [29, 38], [24, 28], [17, 27, 12, 23]]);
    shape(ctx, U.night2, [[32, 19], [48, 16, 54, 27], [54, 37, 49, 41],
      [49, 29, 42, 24], [39, 32], [39, 23]], false);
    shape(ctx, U.frostLight, [[21, 18], [33, 7, 46, 13], [51, 15, 53, 20], [39, 13, 21, 18]], false);
  }

  icons.scythe = function (ctx) {
    scythe(ctx, false);
  };

  function bell(ctx, x, y, tilt) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    oval(ctx, U.brass, 0, -17, 5, 5);
    oval(ctx, U.amber, 0, 12, 6, 6);
    shape(ctx, U.brass, [[-20, 8], [-15, 3, -14, -7], [-12, -18, 0, -18],
      [12, -18, 14, -7], [15, 3, 20, 8], [17, 13], [-17, 13]]);
    shape(ctx, U.brown, [[4, -16], [13, -14, 13, -4], [15, 4, 17, 7], [8, 7], [8, -10, 4, -16]], false);
    shape(ctx, U.flameCore, [[-12, 3], [-10, -13, -2, -14], [-5, -9, -6, 3]], false);
    line(ctx, U.brown, [[-16, 8], [16, 8]]);
    ctx.restore();
  }

  function bolt(ctx, points) {
    shape(ctx, U.bolt, points);
  }

  icons.bell = function (ctx) {
    ctx.save();
    ctx.translate(33, 31);
    ctx.scale(1.12, 1.12);
    bell(ctx, 0, 0, -0.28);
    ctx.restore();
    bolt(ctx, [[23, 36], [37, 37], [28, 45], [36, 45], [17, 54], [20, 47], [12, 47]]);
  };

  function rotor(ctx, x, y, radius, teeth, angle, long) {
    const points = [];
    const step = 2 * Math.PI / teeth;
    for (let i = 0; i < teeth; i++) {
      const a = angle + i * step;
      points.push(
        [x + radius * 0.74 * Math.cos(a), y + radius * 0.74 * Math.sin(a)],
        [x + radius * Math.cos(a + step * 0.38), y + radius * Math.sin(a + step * 0.38)],
        [x + radius * (long ? 0.62 : 0.78) * Math.cos(a + step * 0.64),
          y + radius * (long ? 0.62 : 0.78) * Math.sin(a + step * 0.64)]
      );
    }
    shape(ctx, U.thorn, points);
  }

  icons.disc = function (ctx) {
    ctx.save();
    ctx.translate(32, 32);
    ctx.rotate(-0.35);
    ctx.scale(1.06, 0.95);
    rotor(ctx, 0, 0, 24, 8, 0, false);
    oval(ctx, U.leafDark, 0, 0, 15, 15);
    oval(ctx, U.leaf, -2, -2, 9, 9, false);
    rim(ctx, [[-14, -3], [-12, -12, -3, -14]]);
    ctx.restore();
  };

  function bottle(ctx, liquid, shadow, broken = false) {
    shape(ctx, U.frost,
      [[-9, -14], broken ? [-3, -10] : [9, -14], [9, -6], [21, 1, 21, 14],
        [21, 24, 0, 25], [-21, 24, -21, 14], [-21, 2, -9, -6]]);
    shape(ctx, liquid,
      [[-17, 7], [-8, 2, 0, 7], [7, 12, 17, 7], [23, 24, 0, 22], [-21, 24, -17, 7]], false);
    shape(ctx, shadow, [[14, 11], [17, 17, 11, 20], [1, 24, -12, 18], [4, 19, 14, 11]], false);
    line(ctx, U.frostLight, [[-15, 11], [-14, 3, -8, 0]], 2.5);
    if (!broken) {
      shape(ctx, U.brown, [[-11, -21], [11, -21], [8, -12], [-8, -12]]);
      line(ctx, U.cream, [[-7, -19], [5, -19]]);
    }
  }

  icons.flask = function (ctx) {
    shape(ctx, U.mire, [[29, 21], [24, 11, 34, 9], [39, 7, 40, 12],
      [53, 12, 53, 17], [60, 24, 45, 26], [39, 29, 29, 21]]);
    shape(ctx, U.mireDark, [[33, 20], [43, 24, 52, 18], [54, 23, 45, 24], [38, 25, 33, 20]], false);
    line(ctx, U.frostLight, [[31, 15], [34, 11, 38, 12]]);
    ctx.save();
    ctx.translate(32.2, 29);
    ctx.rotate(0.46);
    ctx.scale(0.98, 0.95);
    bottle(ctx, U.mire, U.mireDark);
    ctx.restore();
  };

  function seed(ctx, gold) {
    shape(ctx, U.leaf, [[12, 45.8], [6, 26, 27, 19], [36, 14, 49.8, 14.2],
      [57, 27, 47, 42], [34, 59, 19, 53], [14, 52, 12, 45.8]]);
    shape(ctx, U.leafDark, [[16, 48], [44, 45, 50, 17], [56, 32, 43, 45], [27, 58, 16, 48]], false);
    shape(ctx, U.thorn, [[15, 37], [15, 23, 44, 16], [26, 25, 15, 37]], false);
    shape(ctx, gold ? U.flame : U.amber, [[41, 17], [37, 29], [44, 32], [27, 49], [33, 35], [25, 32]], false);
    line(ctx, U.flameCore, [[38, 22], [33, 31], [39, 33], [32, 41]]);
  }

  icons.seed = function (ctx) {
    seed(ctx, false);
  };

  icons.P1 = function (ctx) {
    fit(ctx, 0.965);
    shape(ctx, U.iron, [[7, 24], [7, 17, 32, 16], [57, 17, 57, 24],
      [56, 43], [53, 53, 32, 54], [11, 53, 8, 43]]);
    shape(ctx, PASSIVE.P1, [[8, 29], [32, 43, 56, 29], [55, 43], [50, 51, 32, 51], [14, 51, 9, 43]], false);
    oval(ctx, U.ironLight, 32, 23, 24, 12);
    oval(ctx, U.night0, 32, 24, 16, 5);
    rim(ctx, [[10, 21], [16, 12, 33, 12]]);
    for (const x of [17, 32, 47]) diamond(ctx, U.cream, x, x === 32 ? 44 : 41, 4, 4);
    ctx.restore();
  };

  icons.P2 = function (ctx) {
    const points = [];
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      for (const [offset, r] of [[-0.24, 20], [-0.15, 25], [0.15, 25], [0.24, 20]]) {
        points.push([32 + Math.cos(a + offset) * r, 32 + Math.sin(a + offset) * r]);
      }
    }
    shape(ctx, PASSIVE.P2, points);
    oval(ctx, U.brown, 32, 32, 16, 16);
    line(ctx, U.flameCore, [[12, 28], [16, 16, 28, 13]], 2.5);
    shape(ctx, PASSIVE.P2, [[28, 41], [28, 29], [20, 29], [20, 22], [44, 22],
      [44, 29], [36, 29], [36, 41], [41, 46], [23, 46]]);
    line(ctx, U.flameCore, [[23, 24], [37, 24]]);
  };

  icons.P3 = function (ctx) {
    fit(ctx, 0.98);
    shape(ctx, U.iron, [[25, 39], [39, 39], [39, 54], [36, 58], [28, 58], [25, 54]]);
    rim(ctx, [[27, 47], [27, 53]]);
    oval(ctx, U.ironLight, 32, 27, 23, 20);
    oval(ctx, PASSIVE.P3, 32, 27, 18, 15);
    shape(ctx, U.night2, [[48, 24], [49, 39, 32, 41], [23, 40, 20, 36], [38, 38, 48, 24]], false);
    shape(ctx, U.frostLight, [[16, 29], [20, 17, 31, 14], [37, 15], [20, 32]], false);
    ctx.restore();
  };

  icons.P4 = function (ctx) {
    shape(ctx, U.cream, [[12, 17], [52, 17], [50, 26, 39, 32], [50, 40, 52, 47],
      [12, 47], [14, 40, 25, 32], [14, 26, 12, 17]]);
    shape(ctx, U.brown, [[19, 24], [45, 24], [39, 30, 34, 33], [34, 39], [46, 46], [18, 46],
      [30, 39], [30, 33], [23, 28, 19, 24]], false);
    shape(ctx, PASSIVE.P4, [[15, 13], [49, 13], [53, 19], [46, 21], [45, 27, 40, 25], [37, 23, 37, 21],
      [26, 21], [24, 25, 21, 23], [18, 22, 18, 21], [11, 19]]);
    shape(ctx, PASSIVE.P4, [[11, 45], [53, 45], [49, 51], [15, 51]]);
    line(ctx, U.flameCore, [[16, 15], [44, 15]]);
  };

  function feather(ctx, color, shade, shine) {
    shape(ctx, color, [[26, 47], [11, 37, 16, 23], [20, 11, 33, 7],
      [49, 11, 51, 24], [52, 34, 42, 43], [36, 43], [43, 36],
      [35, 40], [32, 54], [25, 57]]);
    shape(ctx, shade, [[26, 44], [35, 30, 33, 11], [46, 14, 47, 24],
      [47, 33, 36, 40], [30, 51]], false);
    shape(ctx, shine, [[19, 32], [18, 20, 29, 14], [25, 21, 24, 32]], false);
    line(ctx, INK, [[28, 51], [33, 29, 33, 15]]);
  }

  icons.P5 = function (ctx) {
    arc(ctx, PASSIVE.P5, 32, 33, 22, 19, 0, 1.78, 3.65, 5);
    arc(ctx, U.frostLight, 33, 33, 21, 22, 0, 0.01, 1.33, 5);
    feather(ctx, PASSIVE.P5, U.night2, U.frostLight);
  };

  icons.P6 = function (ctx) {
    shape(ctx, PASSIVE.P6, [[21, 12], [47, 12], [47, 37], [52, 43], [49, 50],
      [15, 50], [9.5, 43.5], [8, 36], [14, 31], [21, 32]]);
    shape(ctx, U.brownDark, [[43, 17], [45, 17], [44, 39], [49, 44], [47, 48], [14, 48],
      [12, 45], [39, 44]], false);
    line(ctx, U.cream, [[26, 18], [43, 18]], 2.5);
    line(ctx, U.cream, [[29, 26], [36, 26]]);
    line(ctx, U.cream, [[27, 32], [34, 32]]);
    shape(ctx, U.cream, [[41, 28], [42, 16, 49, 13], [55, 18, 41, 28]]);
    line(ctx, U.brown, [[43, 24], [49, 17]]);
  };

  icons.P7 = function (ctx) {
    fit(ctx, 0.94);
    shape(ctx, PASSIVE.P7, [[32, 17], [16, 4, 8, 19], [0, 34, 32, 56],
      [63, 35, 56, 20], [50, 4, 32, 17]]);
    shape(ctx, '#ad3556', [[51, 18], [62, 28, 49, 41], [41, 48, 32, 54],
      [25, 48], [49, 31, 51, 18]], false);
    shape(ctx, '#ffc0c6', [[11, 25], [10, 13, 23, 15], [17, 18, 15, 27]], false);
    flame(ctx, 32, 34, 0.62, true);
    ctx.restore();
  };

  icons.P8 = function (ctx) {
    ctx.save();
    ctx.translate(32, 0);
    ctx.scale(0.86, 1);
    ctx.translate(-32, 0);
    shape(ctx, PASSIVE.P8, [[8, 36], [8, 15, 21, 11], [32, 6, 43, 11], [56, 15, 56, 36],
      [56, 47], [44, 47], [42, 29], [42, 22, 32, 22], [23, 22, 23, 29], [23, 47], [8, 47]]);
    shape(ctx, U.shade2, [[40, 15], [54, 19, 54, 34], [54, 45], [47, 45], [47, 28, 40, 15]], false);
    rim(ctx, [[10, 34], [10, 17, 27, 12]]);
    shape(ctx, U.frost, [[9, 39], [21, 39], [21, 46], [9, 46]], false);
    shape(ctx, U.frost, [[43, 39], [55, 39], [55, 46], [43, 46]], false);
    diamond(ctx, U.flame, 32, 44, 8, 11);
    line(ctx, U.flameCore, [[28, 44], [32, 38]]);
    ctx.restore();
  };

  icons.P9 = function (ctx) {
    fit(ctx, 0.906);
    shape(ctx, PASSIVE.P9, [[32, 7], [54, 14], [55, 36, 48, 45], [40, 54, 32, 57],
      [17, 49, 12, 41], [8, 32, 10, 14]]);
    shape(ctx, U.iron, [[50, 16], [53, 35, 46, 43], [40, 52, 32, 55],
      [24, 49], [42, 43, 50, 16]], false);
    shape(ctx, U.ironLight, [[14, 17], [31, 10], [30, 15], [15, 22]], false);
    rim(ctx, [[12, 16], [31, 9]]);
    line(ctx, INK, [[32, 13], [32, 52]]);
    line(ctx, INK, [[12, 24], [32, 32], [52, 24]]);
    line(ctx, INK, [[16, 39], [32, 44], [48, 39]]);
    ctx.restore();
  };

  function mirror(ctx, x, y, back) {
    shape(ctx, back ? U.mireDark : PASSIVE.P10,
      [[x - 4, y + 10], [x + 4, y + 10], [x + 5, y + 29], [x, y + 32], [x - 5, y + 29]]);
    oval(ctx, back ? U.mireDark : PASSIVE.P10, x, y, 15, 18);
    if (back) rim(ctx, [[x - 13, y - 6], [x - 11, y - 16, x, y - 16]]);
    oval(ctx, back ? U.ironLight : U.frost, x, y, 11, 14, false);
    shape(ctx, U.frostLight, [[x - 9, y], [x - 7, y - 11, x + 3, y - 11], [x - 7, y + 5]], false);
  }

  icons.P10 = function (ctx) {
    fit(ctx, 0.877);
    mirror(ctx, 22, 24, true);
    mirror(ctx, 41, 26, false);
    ctx.restore();
  };

  icons.sunlance = function (ctx) {
    glow(ctx, U.flame);
    fit(ctx, 0.797);
    shape(ctx, U.flame, [[11, 22], [30, 22], [18, 9], [36, 17], [38, 7],
      [48, 21], [54, 39], [57, 49], [42, 42], [44, 56], [30, 46], [18, 52], [22, 35], [7, 34]]);
    shape(ctx, U.amber, [[13, 33], [31, 27], [43, 20], [49, 36], [41, 44],
      [32, 39], [25, 45], [28, 35]], false);
    arrow(ctx, true);
    ctx.restore();
  };

  icons.lanternring = function (ctx) {
    glow(ctx, U.flame);
    fit(ctx, 0.945);
    arc(ctx, U.flame, 32, 33, 21, 16, -0.54, 0, 2 * Math.PI, 7);
    for (const [x, y] of [[45, 19], [17, 37]]) {
      shape(ctx, U.brass, [[x - 6, y - 5], [x - 3, y - 9], [x + 3, y - 9],
        [x + 6, y - 5], [x + 6, y + 7], [x - 6, y + 7]]);
      oval(ctx, U.flameCore, x, y, 3, 4, false);
    }
    lantern(ctx, 35, 38, 0.93, true);
    ctx.restore();
  };

  icons.sanctuary = function (ctx) {
    glow(ctx, U.flame);
    arc(ctx, U.flame, 32, 32, 19.35, 19.35, 0, 0, 2 * Math.PI, 10);
    line(ctx, U.flameCore, [[12, 26], [17, 13, 33, 12]], 2.5);
    shape(ctx, U.flameCore, [[28, 10], [36, 10], [41, 46], [32, 51], [23, 46]]);
    shape(ctx, U.amber, [[34, 16], [38, 45], [32, 48], [31, 40]], false);
  };

  icons.halfmoon = function (ctx) {
    glow(ctx, U.frost);
    fit(ctx, 0.85);
    arc(ctx, U.flame, 33, 32, 21, 22, 0, 1.03, 3.67, 4);
    scythe(ctx, true);
    diamond(ctx, U.frostLight, 12, 19, 4, 6);
    diamond(ctx, U.frostLight, 49, 49, 5, 7);
    ctx.restore();
  };

  icons.stormtower = function (ctx) {
    glow(ctx, U.flame);
    fit(ctx, 0.795);
    shape(ctx, U.iron, [[10, 48], [15, 16], [32, 7], [49, 16], [54, 48], [46, 48],
      [42, 21], [32, 16], [22, 21], [18, 48]]);
    rim(ctx, [[13, 38], [17, 17], [32, 9], [43, 15]]);
    line(ctx, U.flame, [[23, 17], [32, 12], [42, 17]], 4);
    ctx.save();
    ctx.translate(32, 7);
    ctx.scale(0.76, 0.76);
    bell(ctx, 0, 29, 0);
    ctx.restore();
    bolt(ctx, [[23, 34], [31, 36], [23, 43], [26, 45], [9, 55], [15, 43]]);
    bolt(ctx, [[31, 37], [39, 36], [34, 45], [39, 45], [27, 57], [28, 47]]);
    bolt(ctx, [[42, 33], [49, 36], [48, 42], [54, 42], [54, 55], [42, 44]]);
    ctx.restore();
  };

  icons.bladestorm = function (ctx) {
    glow(ctx, U.flame);
    fit(ctx, 0.925);
    arc(ctx, U.flame, 32, 32, 22, 20, -0.35, 0.21, 5.8, 5);
    rotor(ctx, 40, 23, 16, 6, -1, true);
    rotor(ctx, 23, 31, 16, 6, -0.5, true);
    oval(ctx, U.leafDark, 39, 21, 6, 6, false);
    rotor(ctx, 35, 40, 17, 8, 0.2, true);
    oval(ctx, U.leafDark, 35, 40, 9, 9);
    oval(ctx, U.leaf, 33, 38, 5, 5, false);
    ctx.restore();
  };

  icons.gluttonswamp = function (ctx) {
    glow(ctx, U.flame);
    fit(ctx, 0.89);
    shape(ctx, U.mireDark, [[7, 42], [9, 32, 24, 35], [42, 27, 55, 36], [62, 46, 48, 52],
      [36, 60, 22, 54], [7, 55, 7, 42]]);
    rim(ctx, [[9, 42], [13, 34, 24, 36], [35, 32, 42, 33]]);
    line(ctx, U.flame, [[10, 43], [9, 50, 23, 51], [40, 58, 52, 47]], 4);
    line(ctx, U.mire, [[52, 39], [39, 32, 25, 40], [17, 47, 36, 48], [47, 44, 35, 42], [29, 42]], 4);
    ctx.save();
    ctx.translate(26, 24);
    ctx.rotate(0.56);
    ctx.scale(0.75, 0.75);
    bottle(ctx, U.mire, U.mireDark, true);
    line(ctx, U.mireDark, [[3, -12], [0, -5], [7, -1], [2, 6]]);
    ctx.restore();
    ctx.restore();
  };

  icons.burstgarden = function (ctx) {
    glow(ctx, U.flame);
    fit(ctx, 0.831);
    seed(ctx, true);
    for (const [x, y] of [[16, 20], [44, 14], [49, 47]]) {
      shape(ctx, U.flame, [[x - 7, y + 2], [x - 7, y - 4, x - 2, y - 4], [x + 2, y - 8],
        [x + 2, y - 4, x + 6, y - 2], [x + 10, y + 6, x, y + 7], [x - 6, y + 7, x - 7, y + 2]]);
      oval(ctx, U.flameCore, x, y + 2, 2, 3, false);
    }
    ctx.restore();
  };

  icons.oil = function (ctx) {
    fit(ctx, 0.885);
    ctx.save();
    ctx.translate(32, 30);
    ctx.scale(1.15, 1.08);
    bottle(ctx, U.flame, U.amber);
    ctx.restore();
    ctx.restore();
  };

  icons.lock = function (ctx) {
    fit(ctx, 0.849);
    path(ctx, [[18, 29], [18, 20], [18, 11, 32, 11], [46, 11, 46, 20], [46, 29]]);
    stroke(ctx, INK, 12);
    stroke(ctx, U.iron, 7);
    rim(ctx, [[16, 22], [16, 10, 32, 10]]);
    shape(ctx, U.brass, [[9, 27], [55, 27], [55, 48], [55, 56, 47, 56], [17, 56], [9, 56, 9, 48]]);
    shape(ctx, U.brown, [[50, 30], [53, 30], [53, 48, 48, 54], [17, 54], [47, 47, 50, 30]], false);
    line(ctx, U.flameCore, [[13, 34], [13, 30], [39, 30]]);
    shape(ctx, INK, [[29, 42], [23, 37, 32, 34], [41, 37, 35, 42], [37, 49], [27, 49]], false);
    ctx.restore();
  };

  icons.skill_oren = function (ctx) {
    glow(ctx, U.flame);
    arc(ctx, U.amber, 32, 32, 21.85, 21.85, 0, 0, 2 * Math.PI, 5);
    arc(ctx, U.flameCore, 32, 32, 15, 15, 0, 0, 2 * Math.PI, 4);
    lantern(ctx, 32, 32, 1.02);
  };

  icons.skill_hanui = function (ctx) {
    glow(ctx, U.frost);
    fit(ctx, 0.79);
    shape(ctx, U.frostLight, [[31, 35], [26, 17, 6, 12], [7, 30, 17, 38],
      [11, 34], [14, 45, 25, 48], [32, 53], [48, 49, 53, 37], [46, 40],
      [57, 28, 58, 12], [39, 16, 31, 35]]);
    shape(ctx, U.frost, [[10, 19], [22, 29, 32, 43], [42, 30, 54, 19],
      [51, 39, 32, 49], [16, 42, 10, 19]], false);
    line(ctx, U.ironLight, [[16, 23], [23, 28, 28, 38]]);
    line(ctx, U.ironLight, [[49, 23], [42, 28, 36, 38]]);
    shape(ctx, U.frostLight, [[30, 7], [34, 7], [34, 13], [40, 10], [42, 14],
      [36, 17], [42, 20], [40, 24], [34, 21], [34, 27], [30, 27], [30, 21],
      [24, 24], [22, 20], [28, 17], [22, 14], [24, 10], [30, 13]]);
    ctx.restore();
  };

  icons.skill_sol = function (ctx) {
    glow(ctx, U.amber);
    fit(ctx, 0.949);
    shape(ctx, U.amber, [[7, 26], [29, 17], [24, 25], [12, 30]]);
    shape(ctx, U.emberDeep, [[7, 39], [29, 29], [27, 38], [10, 44]]);
    shape(ctx, U.flame, [[12, 54], [37, 39], [36, 47], [21, 55]]);
    ctx.save();
    ctx.translate(36, 30);
    ctx.rotate(0.63);
    ctx.scale(0.87, 0.87);
    ctx.translate(-32, -32);
    feather(ctx, U.cream, U.brown, U.flameCore);
    ctx.restore();
    ctx.restore();
  };

  icons.skill_miru = function (ctx) {
    glow(ctx, U.flame);
    fit(ctx, 0.873);
    oval(ctx, U.amber, 32, 46, 25, 11);
    oval(ctx, U.flame, 32, 45, 19, 7, false);
    oval(ctx, U.flameCore, 32, 44, 11, 4, false);
    shape(ctx, U.iron, [[28, 26], [36, 26], [35, 46], [31, 51]]);
    rim(ctx, [[30, 34], [32, 44]]);
    lantern(ctx, 32, 24, 0.93);
    ctx.restore();
  };

  // ===== 유물 아이콘 18개(DESIGN-160-RELICS.md 1.4). 이름은 r_<유물 id>이고 기존 id와 겹치지 않는다. =====
  const R = {
    wickLight: '#f3e9d6',
    wickShade: '#cdbd9f',
    char: '#2a2224',
    coal: '#4a3f40',
    stone: '#8d8587',
    stoneLight: '#aca3a4',
    stoneDark: '#6c6567',
    straw: '#d3b46f',
    strawDark: '#9a7a3c',
    glass: '#cfe4ec',
    glassShade: '#a8c9d6',
    cork: '#c08a52',
    clay: '#b8693b',
    clayDark: '#8a4a28',
    wax: '#b8322e',
    waxDark: '#8a2421',
    waxLight: '#d4524a',
    bone: '#f1e6cf',
    boneShade: '#d6c5a2',
    boneDark: '#b8a47e',
    feather: '#fbf6ec',
    apricot: '#f8b88c',
    magnet: '#c9443c',
    gem: '#4fa8e8'
  };

  // 끝이 그을린 짧은 흰 심지 한 가닥, 끝에 작은 주황 불티
  icons.r_ashwick = function (ctx) {
    shape(ctx, R.wickLight, [[27, 57], [27, 33], [30, 25], [36, 25], [39, 33], [39, 57]]);
    line(ctx, R.wickShade, [[28, 50], [38, 44]], 2);
    line(ctx, R.wickShade, [[28, 40], [38, 34]], 2);
    shape(ctx, U.iron, [[30, 26], [31, 15], [35, 15], [36, 26]]);
    flame(ctx, 33, 11, 0.5, true);
    oval(ctx, U.amber, 46, 19, 2.2, 2.2, false);
    oval(ctx, U.flame, 20, 15, 1.8, 1.8, false);
  };

  // 둥글납작한 회색 조약돌, 가운데에 은은한 주황 빛 무늬
  icons.r_warmstone = function (ctx) {
    oval(ctx, R.stone, 32, 36, 25, 17);
    oval(ctx, R.stoneLight, 24, 30, 11, 5, false, -0.4);
    oval(ctx, R.stoneDark, 40, 46, 13, 4, false, -0.1);
    oval(ctx, U.emberDeep, 33, 37, 11, 7, false);
    oval(ctx, U.amber, 33, 37, 7.5, 4.8, false);
    oval(ctx, U.flame, 33, 37, 3.6, 2.4, false);
    line(ctx, R.stoneDark, [[14, 40], [20, 44]], 1.4);
  };

  // 코르크 마개를 한 작은 유리병, 바닥에 금빛 기름 한 층
  icons.r_oilvial = function (ctx) {
    shape(ctx, R.glass, [[27, 24], [37, 24], [37, 30], [45, 38], [47, 52], [42, 58], [22, 58], [17, 52], [19, 38], [27, 30]]);
    shape(ctx, U.flame, [[19, 45], [45, 45], [46, 52], [42, 57], [22, 57], [18, 52]], false);
    shape(ctx, U.amber, [[18, 51], [46, 51], [42, 57], [22, 57]], false);
    line(ctx, U.flameCore, [[23, 38], [22, 47]], 2);
    line(ctx, R.glassShade, [[27, 26], [27, 31]], 1.4);
    shape(ctx, R.cork, [[26, 12], [38, 12], [37, 25], [27, 25]]);
    line(ctx, U.brown, [[28, 17], [36, 17]], 1.4);
  };

  // 끝이 살구빛으로 물든 흰 깃 하나, 비스듬히
  icons.r_dawnfeather = function (ctx) {
    const body = [[10, 56], [12, 34, 30, 14, 54, 8], [56, 28, 40, 50, 10, 56]];
    shape(ctx, R.feather, body);
    ctx.save();
    path(ctx, body);
    ctx.closePath();
    ctx.clip();
    shape(ctx, R.apricot, [[34, 20], [58, 2], [60, 30], [46, 36]], false);
    ctx.restore();
    line(ctx, R.wickShade, [[10, 56], [26, 38], [40, 22], [54, 8]], 1.8);
    line(ctx, U.brown, [[5, 61], [13, 52]], 2.6);
    line(ctx, R.wickShade, [[22, 44], [14, 40]], 1.2);
    line(ctx, R.wickShade, [[32, 33], [26, 24]], 1.2);
  };

  // 갈대를 엮은 짚신 한 짝, 옆에서 본 모습
  icons.r_reedsandal = function (ctx) {
    shape(ctx, R.straw, [[6, 46], [56, 44], [60, 50], [54, 56], [12, 57], [6, 52]]);
    shape(ctx, R.straw, [[14, 45], [15, 35], [26, 31], [40, 34], [52, 40], [55, 45]]);
    line(ctx, R.strawDark, [[20, 36], [22, 45]], 1.6);
    line(ctx, R.strawDark, [[28, 33], [30, 45]], 1.6);
    line(ctx, R.strawDark, [[36, 35], [38, 45]], 1.6);
    line(ctx, R.strawDark, [[44, 38], [46, 45]], 1.6);
    line(ctx, R.strawDark, [[9, 51], [56, 50]], 1.6);
    shape(ctx, U.leaf, [[8, 45], [6, 30], [10, 18], [13, 30], [14, 45]]);
    line(ctx, U.leafDark, [[10, 42], [10, 24]], 1.2);
  };

  // 검은 재 더미 위에 놓인 붉은 숯 한 알과 작은 불꽃
  icons.r_hearthember = function (ctx) {
    shape(ctx, R.char, [[6, 56], [14, 44], [24, 39], [40, 39], [50, 44], [58, 56]]);
    line(ctx, R.coal, [[14, 52], [22, 46]], 2);
    line(ctx, R.coal, [[44, 48], [52, 53]], 2);
    oval(ctx, U.emberDeep, 32, 41, 12, 8.5);
    oval(ctx, U.amber, 32, 42, 8, 5, false);
    oval(ctx, U.flame, 31, 41, 4, 2.4, false);
    flame(ctx, 32, 24, 0.85, true);
  };

  // 모난 회색 돌과 쇳조각이 부딪치며 금빛 불똥 세 개
  icons.r_flint = function (ctx) {
    shape(ctx, R.stone, [[8, 52], [8, 41], [20, 33], [37, 38], [39, 54], [24, 59]]);
    shape(ctx, R.stoneLight, [[12, 42], [20, 36], [27, 39], [16, 46]], false);
    shape(ctx, U.ironLight, [[39, 33], [49, 21], [58, 28], [49, 41]]);
    line(ctx, U.cream, [[43, 29], [50, 24]], 1.6);
    diamond(ctx, U.flame, 29, 24, 3.4, 5);
    diamond(ctx, U.flameCore, 20, 19, 2.6, 4);
    diamond(ctx, U.amber, 36, 14, 2.6, 4);
  };

  // 길쭉한 검은 숯 토막, 한쪽 끝만 붉게 달아 있다
  icons.r_longcoal = function (ctx) {
    ctx.save();
    ctx.translate(32, 34);
    ctx.rotate(-0.42);
    ctx.translate(-32, -34);
    shape(ctx, R.char, [[6, 31], [14, 26], [48, 26], [58, 30], [59, 38], [50, 43], [14, 43], [6, 38]]);
    shape(ctx, U.emberDeep, [[45, 26], [48, 26], [58, 30], [59, 38], [50, 43], [45, 43]], false);
    shape(ctx, U.amber, [[50, 28], [57, 31], [58, 37], [52, 41], [50, 41]], false);
    line(ctx, R.coal, [[12, 32], [38, 31]], 1.8);
    line(ctx, R.coal, [[10, 38], [34, 40]], 1.8);
    oval(ctx, U.flame, 54, 34, 2.4, 3, false);
    ctx.restore();
    oval(ctx, U.amber, 56, 14, 1.8, 1.8, false);
    oval(ctx, U.flame, 49, 9, 1.4, 1.4, false);
  };

  // 끈 달린 작은 놋쇠 방울, 양옆에 소리 줄 두 개
  icons.r_rattle = function (ctx) {
    line(ctx, U.brown, [[32, 24], [37, 14, 46, 10], [52, 8, 55, 11]], 2.4);
    ctx.beginPath();
    ctx.ellipse(32, 24, 5, 4, 0, 0, 2 * Math.PI);
    stroke(ctx, INK, 6.5);
    stroke(ctx, U.brass, 3);
    oval(ctx, U.brass, 32, 39, 15, 15);
    line(ctx, INK, [[19, 44], [32, 47, 45, 44]], 2.4);
    oval(ctx, INK, 32, 49, 2.4, 2.4, false);
    line(ctx, U.flameCore, [[23, 31], [27, 27]], 2);
    line(ctx, U.cream, [[9, 30], [5, 38, 9, 46]], 2);
    line(ctx, U.cream, [[55, 30], [59, 38, 55, 46]], 2);
  };

  // 뚜껑이 반쯤 열린 흙 단지, 안에서 주황 불꽃이 비친다
  icons.r_flamejar = function (ctx) {
    shape(ctx, R.clay, [[21, 27], [43, 27], [54, 38], [49, 54], [41, 59], [23, 59], [15, 54], [10, 38]]);
    shape(ctx, R.clayDark, [[44, 31], [53, 40], [49, 54], [41, 59], [38, 58], [45, 50]], false);
    line(ctx, U.amber, [[17, 42], [19, 52]], 1.8);
    line(ctx, U.amber, [[24, 36], [25, 54]], 1.8);
    oval(ctx, U.emberDeep, 32, 27, 13, 4.5);
    oval(ctx, U.amber, 32, 27, 9, 2.8, false);
    flame(ctx, 31, 21, 0.75, true);
    shape(ctx, R.clayDark, [[37, 19], [50, 8], [57, 14], [44, 26]]);
    line(ctx, R.clay, [[41, 20], [51, 12]], 1.6);
  };

  // 끈으로 묶은 마른 나뭇가지 다발
  icons.r_kindling = function (ctx) {
    const twig = (pts) => {
      path(ctx, pts);
      stroke(ctx, INK, 7.5);
      stroke(ctx, U.brown, 4.2);
    };
    twig([[12, 57], [20, 36], [24, 12]]);
    twig([[24, 58], [27, 36], [32, 8]]);
    twig([[36, 58], [36, 34], [40, 10]]);
    twig([[48, 56], [43, 36], [50, 14]]);
    line(ctx, U.cream, [[16, 40], [18, 28]], 1.2);
    line(ctx, U.cream, [[38, 40], [38, 24]], 1.2);
    shape(ctx, U.cream, [[16, 36], [45, 31], [47, 41], [17, 46]]);
    line(ctx, R.boneDark, [[18, 40], [45, 36]], 1.4);
    line(ctx, U.brown, [[30, 33], [36, 45], [30, 56]], 2);
    line(ctx, U.brown, [[34, 33], [29, 47], [34, 57]], 2);
  };

  // 부러진 말굽 자석의 한쪽 다리, 끝에 푸른 보석 조각 하나
  icons.r_lodestone = function (ctx) {
    shape(ctx, R.magnet, [[34, 24], [49, 24], [49, 46], [44, 57], [30, 62], [12, 58], [6, 47], [17, 45], [23, 49], [34, 50]]);
    shape(ctx, U.ironLight, [[33, 24], [50, 24], [50, 33], [33, 33]]);
    line(ctx, U.cream, [[36, 28], [47, 28]], 1.6);
    line(ctx, R.waxLight, [[38, 38], [38, 48]], 2);
    shape(ctx, R.gem, [[40, 7], [49, 15], [46, 24], [36, 22], [34, 13]]);
    shape(ctx, U.frostLight, [[40, 9], [44, 14], [39, 17]], false);
    line(ctx, U.cream, [[36, 20], [43, 22]], 1.2);
  };

  // 촛농이 흘러내린 아주 짧은 초, 작은 불꽃
  icons.r_candlestub = function (ctx) {
    shape(ctx, U.brass, [[10, 58], [54, 58], [52, 63], [12, 63]]);
    shape(ctx, R.bone, [[17, 56], [17, 33], [47, 33], [47, 56], [41, 59], [23, 59]]);
    shape(ctx, R.boneShade, [[41, 34], [47, 34], [47, 56], [41, 59]], false);
    oval(ctx, R.wickLight, 32, 33, 15, 4.5);
    shape(ctx, R.bone, [[17, 34], [17, 47], [22, 47], [22, 36]]);
    shape(ctx, R.bone, [[38, 36], [39, 51], [45, 51], [45, 34]]);
    line(ctx, U.brownDark, [[32, 33], [32, 27]], 2);
    flame(ctx, 32, 19, 0.65, true);
  };

  // 둥근 붉은 밀랍 도장 자국, 가운데에 등불 무늬
  icons.r_waxseal = function (ctx) {
    oval(ctx, R.wax, 32, 32, 22, 21);
    oval(ctx, R.wax, 12, 34, 5, 6);
    oval(ctx, R.wax, 51, 24, 5, 5);
    oval(ctx, R.wax, 44, 52, 6, 5);
    oval(ctx, R.wax, 20, 14, 5, 4);
    oval(ctx, R.wax, 32, 32, 22, 21, false);
    oval(ctx, R.waxDark, 32, 32, 16, 15.2, false);
    oval(ctx, R.wax, 32, 32, 14.2, 13.4, false);
    shape(ctx, R.waxDark, [[27, 26], [37, 26], [39, 42], [25, 42]], false);
    shape(ctx, U.flame, [[30, 31], [34, 31], [34, 38], [30, 38]], false);
    shape(ctx, U.amber, [[31, 33], [33, 33], [33, 38], [31, 38]], false);
    line(ctx, R.waxDark, [[27, 24], [32, 20], [37, 24]], 2);
    line(ctx, R.waxLight, [[19, 24], [24, 17]], 2);
  };

  // 낡은 놋쇠 열쇠, 머리에서 금빛 기름 한 방울이 떨어진다
  icons.r_oilkey = function (ctx) {
    shape(ctx, U.brass, [[29, 27], [35, 27], [35, 58], [29, 58]]);
    shape(ctx, U.brass, [[35, 44], [45, 44], [45, 49], [40, 49], [40, 53], [35, 53]]);
    shape(ctx, U.brass, [[35, 54], [43, 54], [43, 58], [35, 58]], false);
    oval(ctx, U.brass, 32, 17, 12, 12);
    oval(ctx, U.night0, 32, 17, 5.2, 5.2);
    line(ctx, U.flameCore, [[23, 12], [27, 8]], 2);
    line(ctx, U.brown, [[32, 30], [32, 56]], 1.2);
    shape(ctx, U.flame, [[52, 9], [59, 20, 57, 27, 52, 27], [47, 27, 45, 20, 52, 9]]);
    shape(ctx, U.amber, [[50, 21], [54, 21], [54, 25], [50, 25]], false);
    line(ctx, U.flameCore, [[50, 19], [50, 23]], 1.6);
  };

  // 뼈색 주사위 하나, 보이는 면의 눈은 1과 3
  icons.r_bonedice = function (ctx) {
    const pip = (x, y) => oval(ctx, INK, x, y, 2.7, 2.7, false);
    shape(ctx, R.bone, [[32, 6], [55, 19], [32, 32], [9, 19]]);
    shape(ctx, R.boneShade, [[9, 19], [32, 32], [32, 59], [9, 46]]);
    shape(ctx, R.boneDark, [[55, 19], [32, 32], [32, 59], [55, 46]]);
    oval(ctx, INK, 32, 19, 3.6, 2, false);
    pip(15.5, 28.7);
    pip(21, 39);
    pip(26.5, 49.3);
    pip(47.4, 31.4);
    pip(38.6, 46.6);
  };

  // 가는 촛대에 꽂힌 긴 초, 불꽃 둘레에 옅은 빛 고리
  icons.r_guidecandle = function (ctx) {
    ctx.save();
    ctx.globalAlpha *= 0.5;
    ctx.beginPath();
    ctx.arc(32, 15, 12, 0, 2 * Math.PI);
    stroke(ctx, U.flameCore, 1.6);
    ctx.globalAlpha *= 0.5;
    ctx.beginPath();
    ctx.arc(32, 15, 16.5, 0, 2 * Math.PI);
    stroke(ctx, U.flame, 1.4);
    ctx.restore();
    shape(ctx, U.brass, [[18, 58], [46, 58], [43, 52], [21, 52]]);
    shape(ctx, U.brass, [[29, 52], [35, 52], [34, 45], [30, 45]]);
    shape(ctx, U.brass, [[23, 45], [41, 45], [38, 49], [26, 49]]);
    shape(ctx, R.bone, [[28, 45], [28, 24], [36, 24], [36, 45]]);
    shape(ctx, R.boneShade, [[33, 25], [36, 25], [36, 45], [33, 45]], false);
    line(ctx, U.brownDark, [[32, 24], [32, 20]], 1.8);
    flame(ctx, 32, 14, 0.62, true);
  };

  // 깃털 두 장이 감싼 작은 불씨, 가운데가 가장 밝다
  icons.r_emberheart = function (ctx) {
    glow(ctx, U.flame);
    shape(ctx, R.feather, [[32, 58], [8, 50, 4, 26, 16, 10], [28, 24, 36, 42, 32, 58]]);
    shape(ctx, R.feather, [[32, 58], [56, 50, 60, 26, 48, 10], [36, 24, 28, 42, 32, 58]]);
    line(ctx, R.wickShade, [[32, 56], [22, 40], [16, 12]], 1.4);
    line(ctx, R.wickShade, [[32, 56], [42, 40], [48, 12]], 1.4);
    oval(ctx, U.emberDeep, 32, 39, 9, 9, false);
    oval(ctx, U.amber, 32, 39, 6.2, 6.2, false);
    oval(ctx, U.flame, 32, 38, 3.8, 3.8, false);
    oval(ctx, U.flameCore, 32, 37.5, 1.8, 1.8, false);
  };
})();
