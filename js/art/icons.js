// 64x64 투명 아이콘, DESIGN-ART-CHARS.md A.4
(function () {
  'use strict';

  const icons = LW.ART.icons;
  const P = LW.ART.PAL;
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
    if (outline) stroke(ctx, P.ink, 3);
  }

  function shape(ctx, color, points, outline = true) {
    path(ctx, points);
    ctx.closePath();
    paint(ctx, color, outline);
  }

  function line(ctx, color, points, width = 2) {
    path(ctx, points);
    stroke(ctx, color, width);
  }

  function oval(ctx, color, x, y, rx, ry, outline = true, angle = 0) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, angle, 0, 2 * Math.PI);
    paint(ctx, color, outline);
  }

  function arc(ctx, color, x, y, rx, ry, tilt, start, end, width) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, tilt, start, end);
    stroke(ctx, P.ink, width + 6);
    stroke(ctx, color, width);
  }

  function glow(ctx, color, x, y, radius, opacity = 0.48) {
    const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
    light.addColorStop(0, color);
    light.addColorStop(1, 'transparent');
    ctx.save();
    ctx.globalAlpha = opacity;
    oval(ctx, light, x, y, radius, radius, false);
    ctx.restore();
  }

  function diamond(ctx, color, x, y, rx, ry) {
    shape(ctx, color, [[x, y - ry], [x + rx, y], [x, y + ry], [x - rx, y]]);
  }

  function flame(ctx, x, y, scale, gold = false) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    shape(ctx, gold ? P.flame : P.amber,
      [[-13, 10], [-22, -2, -6, -12], [-4, -5], [3, -13, 13, -17],
        [7, -7, 15, -1], [19, 13, 3, 16], [-9, 17, -13, 10]]);
    shape(ctx, gold ? P.amber : P.emberDeep,
      [[-12, 9], [-3, 12, 12, 4], [11, 15, 1, 15], [-8, 15, -12, 9]], false);
    shape(ctx, P.flameCore, [[-6, 8], [0, 1, 6, -2], [10, 8, 3, 12], [-3, 13, -6, 8]], false);
    ctx.restore();
  }

  function lantern(ctx, x, y, scale, gold = false) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    oval(ctx, P.iron, 0, -15, 6, 5);
    shape(ctx, gold ? P.brass : P.iron,
      [[-12, -8], [-7, -14], [7, -14], [12, -8], [10, 9], [13, 14], [-13, 14], [-10, 9]]);
    shape(ctx, P.flame, [[-8, -6], [8, -6], [6, 8], [-6, 8]], false);
    shape(ctx, P.amber, [[4, -6], [8, -6], [6, 8], [-6, 8]], false);
    shape(ctx, P.flameCore, [[-5, -4], [0, -4], [-1, 5], [-5, 5]], false);
    line(ctx, gold ? P.flame : P.ironLight, [[-9, -9], [-6, -12], [5, -12]]);
    ctx.restore();
  }

  function arrow(ctx, gold) {
    shape(ctx, gold ? P.brass : P.brown,
      [[9, 49], [14, 38], [23, 36], [39, 20], [47, 27], [31, 43], [29, 51], [17, 55], [20, 48]]);
    shape(ctx, gold ? P.flame : P.cream, [[13, 45], [16, 40], [24, 39], [40, 23], [42, 25], [25, 42]], false);
    line(ctx, gold ? P.amber : P.brownDark, [[27, 48], [28, 42], [41, 30]]);
    flame(ctx, 41, 25, 1, gold);
  }

  icons.ember = function (ctx) {
    glow(ctx, P.amber, 32, 32, 28, 0.8);
    shape(ctx, P.emberDeep, [[6, 37], [16, 25], [27, 24], [22, 36], [13, 41]]);
    arrow(ctx, false);
  };

  icons.orbit = function (ctx) {
    glow(ctx, P.flame, 32, 32, 27);
    arc(ctx, P.amber, 32, 33, 23, 15, -0.55, 3.05, 6.35, 7);
    lantern(ctx, 34, 29, 1.08);
    arc(ctx, P.flame, 32, 33, 23, 15, -0.55, 0.18, 2.72, 7);
  };

  icons.halo = function (ctx) {
    glow(ctx, P.emberDeep, 32, 32, 26);
    arc(ctx, ash, 32, 32, 20, 19, -0.55, 0.03, 1.85, 10);
    arc(ctx, ash, 32, 32, 20, 19, -0.55, 2.15, 3.62, 10);
    arc(ctx, ash, 32, 32, 20, 19, -0.55, 3.91, 5.96, 10);
    line(ctx, P.ash, [[14, 41], [21, 53, 38, 49]], 4);
    line(ctx, P.cream, [[12, 26], [16, 17, 27, 14]]);
    diamond(ctx, P.ash, 19, 18, 4, 4);
    flame(ctx, 32, 33, 0.53);
  };

  function scythe(ctx, closed) {
    shape(ctx, P.iron, [[9, 52], [30, 18], [39, 19], [18, 55]], true);
    line(ctx, P.ironLight, [[12, 50], [32, 20]]);
    shape(ctx, P.frost, closed
      ? [[19, 23], [33, 5, 45, 11], [58, 13, 57, 30], [54, 48, 35, 47], [43, 41, 42, 30], [29, 33], [31, 26]]
      : [[15, 22], [29, 7, 42, 10], [56, 11, 56, 29], [55, 39, 48, 45], [49, 35, 44, 30],
        [39, 39], [38, 25], [32, 31], [31, 22], [22, 19, 15, 22]]);
    shape(ctx, P.night2, [[32, 19], [48, 16, 54, 27], [54, 37, 49, 41],
      [49, 29, 42, 24], [39, 32], [39, 23]], false);
    shape(ctx, P.frostLight, [[21, 18], [33, 7, 46, 13], [51, 15, 53, 20], [39, 13, 21, 18]], false);
  }

  icons.scythe = function (ctx) {
    glow(ctx, P.frost, 34, 31, 27, 0.88);
    scythe(ctx, false);
  };

  function bell(ctx, x, y, tilt) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    oval(ctx, P.brass, 0, -17, 5, 5);
    oval(ctx, P.amber, 0, 12, 6, 6);
    shape(ctx, P.brass, [[-20, 8], [-15, 3, -14, -7], [-12, -18, 0, -18],
      [12, -18, 14, -7], [15, 3, 20, 8], [17, 13], [-17, 13]]);
    shape(ctx, P.brown, [[4, -16], [13, -14, 13, -4], [15, 4, 17, 7], [8, 7], [8, -10, 4, -16]], false);
    shape(ctx, P.flameCore, [[-12, 3], [-10, -13, -2, -14], [-5, -9, -6, 3]], false);
    line(ctx, P.brown, [[-16, 8], [16, 8]]);
    ctx.restore();
  }

  function bolt(ctx, points) {
    shape(ctx, P.bolt, points);
  }

  icons.bell = function (ctx) {
    glow(ctx, P.bolt, 32, 32, 27, 0.7);
    bell(ctx, 35, 28, -0.28);
    bolt(ctx, [[24, 34], [36, 35], [28, 44], [35, 44], [16, 57], [21, 47], [14, 47]]);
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
    shape(ctx, P.thorn, points);
  }

  icons.disc = function (ctx) {
    glow(ctx, P.thorn, 32, 32, 27, 0.56);
    ctx.save();
    ctx.translate(32, 32);
    ctx.rotate(-0.35);
    ctx.scale(1.06, 0.9);
    rotor(ctx, 0, 0, 24, 8, 0, false);
    oval(ctx, P.leafDark, 0, 0, 15, 15);
    oval(ctx, P.leaf, -2, -2, 9, 9, false);
    line(ctx, P.thorn, [[-12, -3], [-9, -11, -2, -12]], 3);
    ctx.restore();
  };

  function bottle(ctx, liquid, shadow, broken = false) {
    shape(ctx, P.frost,
      [[-9, -14], broken ? [-3, -10] : [9, -14], [9, -6], [21, 1, 21, 14],
        [21, 24, 0, 25], [-21, 24, -21, 14], [-21, 2, -9, -6]]);
    shape(ctx, liquid,
      [[-17, 7], [-8, 2, 0, 7], [7, 12, 17, 7], [23, 24, 0, 22], [-21, 24, -17, 7]], false);
    shape(ctx, shadow, [[14, 11], [17, 17, 11, 20], [1, 24, -12, 18], [4, 19, 14, 11]], false);
    line(ctx, P.frostLight, [[-15, 11], [-14, 3, -8, 0]], 3);
    if (!broken) {
      shape(ctx, P.brown, [[-11, -21], [11, -21], [8, -12], [-8, -12]]);
      line(ctx, P.cream, [[-7, -19], [5, -19]]);
    }
  }

  icons.flask = function (ctx) {
    shape(ctx, P.mire, [[30, 21], [25, 10, 36, 8], [43, 5, 42, 12],
      [56, 7, 57, 17], [56, 26, 42, 22], [40, 29, 30, 21]]);
    shape(ctx, P.mireDark, [[33, 20], [43, 23, 53, 16], [54, 21, 46, 21], [38, 25, 33, 20]], false);
    line(ctx, P.frostLight, [[32, 14], [35, 10, 39, 11]]);
    ctx.save();
    ctx.translate(32, 31);
    ctx.rotate(0.54);
    bottle(ctx, P.mire, P.mireDark);
    ctx.restore();
  };

  function seed(ctx, gold) {
    shape(ctx, P.leaf, [[11, 46], [8, 28, 27, 19], [36, 14, 54, 10],
      [57, 27, 47, 42], [34, 59, 19, 53], [13, 52, 11, 46]]);
    shape(ctx, P.leafDark, [[16, 48], [44, 45, 53, 17], [56, 32, 43, 45], [27, 58, 16, 48]], false);
    shape(ctx, P.thorn, [[15, 37], [15, 23, 44, 16], [26, 25, 15, 37]], false);
    shape(ctx, gold ? P.flame : P.amber, [[41, 17], [37, 29], [44, 32], [27, 49], [33, 35], [25, 32]], false);
    line(ctx, P.flameCore, [[38, 22], [33, 31], [39, 33], [32, 41]]);
  }

  icons.seed = function (ctx) {
    glow(ctx, P.amber, 32, 32, 27);
    seed(ctx, false);
  };

  icons.P1 = function (ctx) {
    shape(ctx, P.iron, [[7, 24], [7, 17, 32, 16], [57, 17, 57, 24],
      [56, 43], [53, 53, 32, 54], [11, 53, 8, 43]]);
    shape(ctx, '#d9694a', [[8, 29], [32, 43, 56, 29], [55, 43], [50, 51, 32, 51], [14, 51, 9, 43]], false);
    oval(ctx, P.ironLight, 32, 23, 24, 12);
    oval(ctx, P.night0, 32, 24, 16, 5);
    line(ctx, P.cream, [[11, 22], [17, 15, 33, 15]]);
    for (const x of [17, 32, 47]) diamond(ctx, P.cream, x, x === 32 ? 44 : 41, 4, 4);
  };

  icons.P2 = function (ctx) {
    const points = [];
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      for (const [offset, r] of [[-0.24, 20], [-0.15, 25], [0.15, 25], [0.24, 20]]) {
        points.push([32 + Math.cos(a + offset) * r, 32 + Math.sin(a + offset) * r]);
      }
    }
    shape(ctx, '#e8c24a', points);
    oval(ctx, P.brown, 32, 32, 16, 16);
    line(ctx, P.flameCore, [[12, 28], [16, 16, 28, 13]], 3);
    shape(ctx, '#e8c24a', [[28, 41], [28, 29], [20, 29], [20, 22], [44, 22],
      [44, 29], [36, 29], [36, 41], [41, 46], [23, 46]]);
    line(ctx, P.flameCore, [[23, 24], [37, 24]]);
  };

  icons.P3 = function (ctx) {
    shape(ctx, P.iron, [[25, 39], [39, 39], [39, 54], [36, 58], [28, 58], [25, 54]]);
    line(ctx, P.ironLight, [[29, 43], [29, 54]], 3);
    oval(ctx, P.ironLight, 32, 27, 23, 20);
    oval(ctx, '#5ab8e8', 32, 27, 18, 15);
    shape(ctx, P.night2, [[48, 24], [49, 39, 32, 41], [23, 40, 20, 36], [38, 38, 48, 24]], false);
    shape(ctx, P.frostLight, [[16, 29], [20, 17, 31, 14], [37, 15], [20, 32]], false);
  };

  icons.P4 = function (ctx) {
    shape(ctx, P.cream, [[10, 11], [54, 11], [51, 24, 39, 32], [51, 40, 54, 53],
      [10, 53], [13, 40, 25, 32], [13, 24, 10, 11]]);
    shape(ctx, P.brown, [[19, 23], [45, 23], [39, 30, 34, 33], [34, 39], [46, 48], [18, 48],
      [30, 39], [30, 33], [23, 28, 19, 23]], false);
    shape(ctx, '#d8c08a', [[8, 8], [56, 8], [56, 16], [46, 16], [45, 26, 40, 24], [37, 22, 37, 16],
      [26, 16], [24, 23, 21, 21], [18, 20, 18, 16], [8, 16]]);
    shape(ctx, '#d8c08a', [[8, 50], [56, 50], [56, 57], [8, 57]]);
    line(ctx, P.flameCore, [[12, 10], [44, 10]]);
  };

  function feather(ctx, color, shade, shine) {
    shape(ctx, color, [[26, 47], [11, 37, 16, 23], [20, 11, 33, 7],
      [49, 11, 51, 24], [52, 34, 42, 43], [36, 43], [43, 36],
      [35, 40], [32, 54], [25, 57]]);
    shape(ctx, shade, [[26, 44], [35, 30, 33, 11], [46, 14, 47, 24],
      [47, 33, 36, 40], [30, 51]], false);
    shape(ctx, shine, [[19, 32], [18, 20, 29, 14], [25, 21, 24, 32]], false);
    line(ctx, P.ink, [[28, 51], [33, 29, 33, 15]]);
  }

  icons.P5 = function (ctx) {
    arc(ctx, '#9ad8c8', 32, 33, 22, 19, 0, 1.78, 3.65, 5);
    arc(ctx, P.frostLight, 33, 33, 21, 22, 0, 0.01, 1.33, 5);
    feather(ctx, '#9ad8c8', P.night2, P.frostLight);
  };

  icons.P6 = function (ctx) {
    shape(ctx, '#a0846a', [[24, 13], [50, 13], [47, 38], [52, 43], [52, 53],
      [13, 55], [7, 50], [8, 43], [17, 38], [24, 36]]);
    shape(ctx, P.brownDark, [[44, 17], [47, 17], [45, 39], [50, 45], [50, 51], [13, 53],
      [10, 49], [39, 46]], false);
    line(ctx, P.cream, [[26, 18], [43, 18]], 3);
    line(ctx, P.cream, [[29, 26], [36, 26]]);
    line(ctx, P.cream, [[27, 32], [34, 32]]);
    shape(ctx, P.cream, [[43, 28], [44, 15, 54, 8], [59, 19, 43, 28]]);
    line(ctx, P.brown, [[45, 24], [53, 15]]);
  };

  icons.P7 = function (ctx) {
    shape(ctx, '#ff6a8a', [[32, 17], [16, 4, 8, 19], [0, 34, 32, 56],
      [63, 35, 56, 20], [50, 4, 32, 17]]);
    shape(ctx, '#ad3556', [[51, 18], [62, 28, 49, 41], [41, 48, 32, 54],
      [25, 48], [49, 31, 51, 18]], false);
    shape(ctx, '#ffc0c6', [[11, 25], [10, 13, 23, 15], [17, 18, 15, 27]], false);
    flame(ctx, 32, 34, 0.62, true);
  };

  icons.P8 = function (ctx) {
    shape(ctx, '#8a8ae8', [[8, 36], [8, 15, 21, 11], [32, 6, 43, 11], [56, 15, 56, 36],
      [56, 47], [42, 47], [42, 29], [42, 20, 32, 20], [22, 20, 22, 29], [22, 47], [8, 47]]);
    shape(ctx, P.shade2, [[40, 15], [54, 19, 54, 34], [54, 45], [47, 45], [47, 28, 40, 15]], false);
    line(ctx, P.frostLight, [[12, 34], [11, 16, 28, 13]], 3);
    shape(ctx, P.frost, [[9, 39], [21, 39], [21, 46], [9, 46]], false);
    shape(ctx, P.frost, [[43, 39], [55, 39], [55, 46], [43, 46]], false);
    diamond(ctx, P.flame, 32, 44, 8, 11);
    line(ctx, P.flameCore, [[28, 44], [32, 38]]);
  };

  icons.P9 = function (ctx) {
    shape(ctx, '#7a8a96', [[32, 7], [54, 14], [55, 36, 48, 45], [40, 54, 32, 57],
      [17, 49, 12, 41], [8, 32, 10, 14]]);
    shape(ctx, P.iron, [[50, 16], [53, 35, 46, 43], [40, 52, 32, 55],
      [24, 49], [42, 43, 50, 16]], false);
    shape(ctx, P.ironLight, [[14, 17], [31, 10], [30, 15], [15, 22]], false);
    line(ctx, P.frost, [[14, 17], [31, 11]]);
    line(ctx, P.ink, [[32, 13], [32, 52]]);
    line(ctx, P.ink, [[12, 24], [32, 32], [52, 24]]);
    line(ctx, P.ink, [[16, 39], [32, 44], [48, 39]]);
  };

  function mirror(ctx, x, y, back) {
    shape(ctx, back ? P.mireDark : '#d8a0e8',
      [[x - 4, y + 10], [x + 4, y + 10], [x + 5, y + 29], [x, y + 32], [x - 5, y + 29]]);
    oval(ctx, back ? P.mireDark : '#d8a0e8', x, y, 15, 18);
    oval(ctx, back ? P.ironLight : P.frost, x, y, 11, 14, false);
    shape(ctx, P.frostLight, [[x - 9, y], [x - 7, y - 11, x + 3, y - 11], [x - 7, y + 5]], false);
  }

  icons.P10 = function (ctx) {
    mirror(ctx, 22, 24, true);
    mirror(ctx, 41, 26, false);
  };

  icons.sunlance = function (ctx) {
    glow(ctx, P.flame, 32, 32, 28, 0.8);
    shape(ctx, P.flame, [[11, 22], [30, 22], [18, 9], [36, 17], [38, 7],
      [48, 21], [54, 39], [57, 49], [42, 42], [44, 56], [30, 46], [18, 52], [22, 35], [7, 34]]);
    shape(ctx, P.amber, [[13, 33], [31, 27], [43, 20], [49, 36], [41, 44],
      [32, 39], [25, 45], [28, 35]], false);
    arrow(ctx, true);
  };

  icons.lanternring = function (ctx) {
    glow(ctx, P.flame, 32, 32, 28, 0.65);
    arc(ctx, P.flame, 32, 33, 21, 16, -0.54, 0, 2 * Math.PI, 7);
    for (const [x, y] of [[45, 19], [17, 37]]) {
      shape(ctx, P.brass, [[x - 6, y - 5], [x - 3, y - 9], [x + 3, y - 9],
        [x + 6, y - 5], [x + 6, y + 7], [x - 6, y + 7]]);
      oval(ctx, P.flameCore, x, y, 3, 4, false);
    }
    lantern(ctx, 35, 38, 0.93, true);
  };

  icons.sanctuary = function (ctx) {
    glow(ctx, P.flame, 32, 32, 28, 0.76);
    arc(ctx, P.flame, 32, 32, 20, 20, 0, 0, 2 * Math.PI, 10);
    line(ctx, P.flameCore, [[12, 26], [17, 13, 33, 12]], 3);
    shape(ctx, P.flameCore, [[28, 10], [36, 10], [41, 46], [32, 51], [23, 46]]);
    shape(ctx, P.amber, [[34, 16], [38, 45], [32, 48], [31, 40]], false);
  };

  icons.halfmoon = function (ctx) {
    glow(ctx, P.frost, 33, 32, 27, 0.8);
    arc(ctx, P.flame, 33, 32, 21, 22, 0, 1.03, 3.67, 4);
    scythe(ctx, true);
    diamond(ctx, P.frostLight, 12, 19, 4, 6);
    diamond(ctx, P.frostLight, 49, 49, 5, 7);
  };

  icons.stormtower = function (ctx) {
    shape(ctx, P.iron, [[10, 48], [15, 16], [32, 7], [49, 16], [54, 48], [46, 48],
      [42, 21], [32, 16], [22, 21], [18, 48]]);
    line(ctx, P.ironLight, [[16, 38], [19, 18], [32, 10], [45, 17]], 3);
    line(ctx, P.flame, [[23, 17], [32, 12], [42, 17]], 4);
    ctx.save();
    ctx.translate(32, 7);
    ctx.scale(0.76, 0.76);
    bell(ctx, 0, 29, 0);
    ctx.restore();
    bolt(ctx, [[23, 34], [31, 36], [23, 43], [26, 45], [9, 55], [15, 43]]);
    bolt(ctx, [[31, 37], [39, 36], [34, 45], [39, 45], [27, 57], [28, 47]]);
    bolt(ctx, [[42, 33], [49, 36], [48, 42], [54, 42], [54, 55], [42, 44]]);
  };

  icons.bladestorm = function (ctx) {
    arc(ctx, P.flame, 32, 32, 22, 20, -0.35, 0.21, 5.8, 5);
    rotor(ctx, 40, 23, 16, 6, -1, true);
    rotor(ctx, 23, 31, 16, 6, -0.5, true);
    oval(ctx, P.leafDark, 39, 21, 6, 6, false);
    rotor(ctx, 35, 40, 17, 8, 0.2, true);
    oval(ctx, P.leafDark, 35, 40, 9, 9);
    oval(ctx, P.leaf, 33, 38, 5, 5, false);
  };

  icons.gluttonswamp = function (ctx) {
    shape(ctx, P.mireDark, [[7, 42], [9, 32, 24, 35], [42, 27, 55, 36], [62, 46, 48, 52],
      [36, 60, 22, 54], [7, 55, 7, 42]]);
    line(ctx, P.flame, [[10, 43], [9, 50, 23, 51], [40, 58, 52, 47]], 4);
    line(ctx, P.mire, [[52, 39], [39, 32, 25, 40], [17, 47, 36, 48], [47, 44, 35, 42], [29, 42]], 4);
    ctx.save();
    ctx.translate(26, 24);
    ctx.rotate(0.56);
    ctx.scale(0.75, 0.75);
    bottle(ctx, P.mire, P.mireDark, true);
    line(ctx, P.mireDark, [[3, -12], [0, -5], [7, -1], [2, 6]]);
    ctx.restore();
  };

  icons.burstgarden = function (ctx) {
    glow(ctx, P.flame, 32, 32, 28, 0.62);
    seed(ctx, true);
    for (const [x, y] of [[16, 20], [44, 14], [49, 47]]) {
      shape(ctx, P.flame, [[x - 7, y + 2], [x - 7, y - 4, x - 2, y - 4], [x + 2, y - 8],
        [x + 2, y - 4, x + 6, y - 2], [x + 10, y + 6, x, y + 7], [x - 6, y + 7, x - 7, y + 2]]);
      oval(ctx, P.flameCore, x, y + 2, 2, 3, false);
    }
  };

  icons.oil = function (ctx) {
    ctx.save();
    ctx.translate(32, 30);
    ctx.scale(1.15, 1.08);
    bottle(ctx, P.flame, P.amber);
    ctx.restore();
  };

  icons.lock = function (ctx) {
    path(ctx, [[18, 29], [18, 20], [18, 11, 32, 11], [46, 11, 46, 20], [46, 29]]);
    stroke(ctx, P.ink, 13);
    stroke(ctx, P.iron, 7);
    line(ctx, P.ironLight, [[19, 21], [19, 13, 32, 12]]);
    shape(ctx, P.brass, [[9, 27], [55, 27], [55, 48], [55, 56, 47, 56], [17, 56], [9, 56, 9, 48]]);
    shape(ctx, P.brown, [[50, 30], [53, 30], [53, 48, 48, 54], [17, 54], [47, 47, 50, 30]], false);
    line(ctx, P.flameCore, [[13, 34], [13, 30], [39, 30]]);
    shape(ctx, P.ink, [[29, 42], [23, 37, 32, 34], [41, 37, 35, 42], [37, 49], [27, 49]], false);
  };

  icons.skill_oren = function (ctx) {
    glow(ctx, P.flame, 32, 32, 28, 0.64);
    arc(ctx, P.amber, 32, 32, 22, 22, 0, 0, 2 * Math.PI, 5);
    arc(ctx, P.flameCore, 32, 32, 15, 15, 0, 0, 2 * Math.PI, 4);
    lantern(ctx, 32, 32, 1.02);
  };

  icons.skill_hanui = function (ctx) {
    glow(ctx, P.frost, 32, 32, 28, 0.67);
    shape(ctx, P.frostLight, [[31, 35], [26, 17, 6, 12], [7, 30, 17, 38],
      [11, 34], [14, 45, 25, 48], [32, 53], [48, 49, 53, 37], [46, 40],
      [57, 28, 58, 12], [39, 16, 31, 35]]);
    shape(ctx, P.frost, [[10, 19], [22, 29, 32, 43], [42, 30, 54, 19],
      [51, 39, 32, 49], [16, 42, 10, 19]], false);
    line(ctx, P.ironLight, [[16, 23], [23, 28, 28, 38]]);
    line(ctx, P.ironLight, [[49, 23], [42, 28, 36, 38]]);
    shape(ctx, P.frostLight, [[30, 7], [34, 7], [34, 13], [40, 10], [42, 14],
      [36, 17], [42, 20], [40, 24], [34, 21], [34, 27], [30, 27], [30, 21],
      [24, 24], [22, 20], [28, 17], [22, 14], [24, 10], [30, 13]]);
  };

  icons.skill_sol = function (ctx) {
    glow(ctx, P.amber, 32, 32, 28, 0.65);
    shape(ctx, P.amber, [[7, 26], [29, 17], [24, 25], [12, 30]]);
    shape(ctx, P.emberDeep, [[7, 39], [29, 29], [27, 38], [10, 44]]);
    shape(ctx, P.flame, [[12, 54], [37, 39], [36, 47], [21, 55]]);
    ctx.save();
    ctx.translate(36, 30);
    ctx.rotate(0.63);
    ctx.scale(0.87, 0.87);
    ctx.translate(-32, -32);
    feather(ctx, P.cream, P.brown, P.flameCore);
    ctx.restore();
  };

  icons.skill_miru = function (ctx) {
    glow(ctx, P.flame, 32, 32, 27, 0.6);
    oval(ctx, P.amber, 32, 46, 25, 11);
    oval(ctx, P.flame, 32, 45, 19, 7, false);
    oval(ctx, P.flameCore, 32, 44, 11, 4, false);
    shape(ctx, P.iron, [[28, 26], [36, 26], [35, 46], [31, 51]]);
    line(ctx, P.ironLight, [[31, 38], [32, 46]]);
    lantern(ctx, 32, 24, 0.93);
  };
})();
