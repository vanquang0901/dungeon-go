/**
 * Icon vẽ bằng code: kỹ năng, Run Upgrade, trang bị, tiền tệ. Dùng chung cho
 * HUD (canvas) và menu (React, qua dataURL có cache). Mọi glyph vẽ trong hệ
 * toạ độ chuẩn hoá -1..1 rồi scale theo kích thước ô.
 */

import { TAU } from "../core/math";
import { type Item, RARITY_INFO } from "../data/equipment";
import { baseOf } from "../game/items";
import { drawArmorIcon, drawBow, drawHat, drawShieldSprite, drawWeaponSprite } from "./chibi";
import { type Ctx, darken, ellipsePath, ink, lighten, makeCanvas, OUTLINE, polyPath, roundRectPath, starPath } from "./draw";

type Glyph = (g: Ctx, c: string) => void;

const W = "#fffaf0";
const lw = 0.13;

const flame: Glyph = (g, c) => {
  g.beginPath();
  g.moveTo(0, 0.82);
  g.bezierCurveTo(-0.78, 0.7, -0.74, -0.06, -0.3, -0.36);
  g.bezierCurveTo(-0.3, -0.08, -0.12, 0, -0.06, -0.12);
  g.bezierCurveTo(-0.16, -0.5, 0.06, -0.78, 0.24, -0.9);
  g.bezierCurveTo(0.14, -0.46, 0.84, -0.14, 0.62, 0.42);
  g.bezierCurveTo(0.54, 0.68, 0.3, 0.82, 0, 0.82);
  g.closePath();
  ink(g, c, lw);
  g.beginPath();
  g.moveTo(0.02, 0.7);
  g.bezierCurveTo(-0.36, 0.62, -0.3, 0.22, -0.02, 0.06);
  g.bezierCurveTo(0.08, 0.28, 0.36, 0.3, 0.3, 0.52);
  g.bezierCurveTo(0.26, 0.64, 0.14, 0.7, 0.02, 0.7);
  g.fillStyle = lighten(c, 0.6);
  g.fill();
};

const swordG = (g: Ctx, c: string, len = 1) => {
  g.save();
  g.rotate(-Math.PI / 4);
  g.beginPath();
  g.moveTo(-0.12, 0.3);
  g.lineTo(-0.12, -0.62 * len);
  g.lineTo(0, -0.9 * len);
  g.lineTo(0.12, -0.62 * len);
  g.lineTo(0.12, 0.3);
  g.closePath();
  ink(g, W, lw);
  g.fillStyle = c;
  g.fillRect(-0.03, -0.6 * len, 0.06, 0.86 * len);
  g.beginPath();
  roundRectPath(g, -0.36, 0.26, 0.72, 0.16, 0.07);
  ink(g, c, lw);
  g.beginPath();
  roundRectPath(g, -0.08, 0.4, 0.16, 0.38, 0.06);
  ink(g, "#a9744c", lw);
  g.restore();
};

const heartG: Glyph = (g, c) => {
  g.beginPath();
  g.moveTo(0, 0.72);
  g.bezierCurveTo(-1.2, -0.06, -0.62, -0.96, 0, -0.34);
  g.bezierCurveTo(0.62, -0.96, 1.2, -0.06, 0, 0.72);
  g.closePath();
  ink(g, c, lw);
  ellipsePath(g, -0.34, -0.3, 0.14, 0.1, -0.6);
  g.fillStyle = "rgba(255,255,255,0.75)";
  g.fill();
};

const boltG: Glyph = (g, c) => {
  polyPath(g, [0.2, -0.9, -0.5, 0.1, -0.06, 0.1, -0.3, 0.9, 0.52, -0.2, 0.06, -0.2, 0.44, -0.9]);
  ink(g, c, lw);
};

const shieldG: Glyph = (g, c) => {
  g.beginPath();
  g.moveTo(0, -0.84);
  g.quadraticCurveTo(0.4, -0.6, 0.74, -0.62);
  g.quadraticCurveTo(0.8, 0.36, 0, 0.88);
  g.quadraticCurveTo(-0.8, 0.36, -0.74, -0.62);
  g.quadraticCurveTo(-0.4, -0.6, 0, -0.84);
  g.closePath();
  ink(g, c, lw);
  g.beginPath();
  g.moveTo(0, -0.56);
  g.quadraticCurveTo(0.3, -0.42, 0.5, -0.42);
  g.quadraticCurveTo(0.52, 0.2, 0, 0.58);
  g.closePath();
  g.fillStyle = lighten(c, 0.45);
  g.fill();
};

const starG: Glyph = (g, c) => {
  starPath(g, 0, 0.04, 0.86, 0.4, 5);
  ink(g, c, lw);
};

const snow: Glyph = (g, c) => {
  g.lineCap = "round";
  for (const pass of [0, 1]) {
    g.strokeStyle = pass ? c : OUTLINE;
    g.lineWidth = pass ? 0.13 : 0.34;
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      const x = Math.cos(a);
      const y = Math.sin(a);
      g.moveTo(0, 0);
      g.lineTo(x * 0.84, y * 0.84);
      const bx = x * 0.52;
      const by = y * 0.52;
      g.moveTo(bx, by);
      g.lineTo(bx + Math.cos(a + 0.9) * 0.24, by + Math.sin(a + 0.9) * 0.24);
      g.moveTo(bx, by);
      g.lineTo(bx + Math.cos(a - 0.9) * 0.24, by + Math.sin(a - 0.9) * 0.24);
    }
    g.stroke();
  }
};

const drop: Glyph = (g, c) => {
  g.beginPath();
  g.moveTo(0, -0.86);
  g.bezierCurveTo(0.5, -0.2, 0.66, 0.1, 0.62, 0.34);
  g.bezierCurveTo(0.56, 0.72, 0.28, 0.86, 0, 0.86);
  g.bezierCurveTo(-0.28, 0.86, -0.56, 0.72, -0.62, 0.34);
  g.bezierCurveTo(-0.66, 0.1, -0.5, -0.2, 0, -0.86);
  g.closePath();
  ink(g, c, lw);
  ellipsePath(g, -0.24, 0.3, 0.12, 0.2, 0.4);
  g.fillStyle = "rgba(255,255,255,0.7)";
  g.fill();
};

const arrowG = (g: Ctx, c: string, big = false) => {
  g.save();
  g.rotate(-Math.PI / 4);
  g.beginPath();
  roundRectPath(g, -0.07, -0.5, 0.14, 1.2, 0.05);
  ink(g, "#c98a4a", lw);
  polyPath(g, [0, -0.96, big ? 0.36 : 0.26, -0.44, big ? -0.36 : -0.26, -0.44]);
  ink(g, c, lw);
  polyPath(g, [-0.07, 0.42, -0.3, 0.62, -0.3, 0.9, -0.07, 0.72]);
  ink(g, W, lw * 0.8);
  polyPath(g, [0.07, 0.42, 0.3, 0.62, 0.3, 0.9, 0.07, 0.72]);
  ink(g, W, lw * 0.8);
  g.restore();
};

const ringSwirl = (g: Ctx, c: string, n = 3) => {
  g.lineCap = "round";
  for (const pass of [0, 1]) {
    g.strokeStyle = pass ? c : OUTLINE;
    g.lineWidth = pass ? 0.17 : 0.4;
    for (let i = 0; i < n; i++) {
      g.beginPath();
      const a0 = (i / n) * TAU;
      for (let t = 0; t <= 1.001; t += 0.1) {
        const a = a0 + t * 2.6;
        const r = 0.14 + t * 0.7;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        if (t === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
  }
};

const circle = (g: Ctx, x: number, y: number, r: number, c: string, w = lw) => {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  ink(g, c, w);
};

const GLYPHS: Record<string, Glyph> = {
  /* ------------------------------ kỹ năng ------------------------------ */
  shield: shieldG,
  aegis: (g, c) => {
    circle(g, 0, 0, 0.84, lighten(c, 0.3));
    g.save();
    g.scale(0.66, 0.66);
    shieldG(g, "#f2c14e");
    g.restore();
  },
  wave: (g, c) => {
    g.beginPath();
    g.arc(-0.5, 0, 1.0, -1.05, 1.05);
    g.arc(-0.94, 0, 1.12, 0.8, -0.8, true);
    g.closePath();
    ink(g, c, lw);
    g.beginPath();
    g.arc(-0.5, 0, 0.9, -0.7, 0.7);
    g.strokeStyle = W;
    g.lineWidth = 0.1;
    g.stroke();
  },
  judgement: (g, c) => {
    g.save();
    g.rotate(Math.PI * 1.25);
    g.translate(0.0, 0.05);
    swordG(g, "#f2c14e", 1.05);
    g.restore();
    for (const [x, y, r] of [[-0.6, -0.5, 0.2], [0.62, -0.3, 0.16], [0.5, 0.6, 0.13]]) {
      starPath(g, x, y, r, r * 0.35, 4);
      g.fillStyle = c;
      g.fill();
    }
  },
  cleave: (g, c) => {
    g.beginPath();
    g.arc(0.1, 0.2, 0.9, Math.PI * 0.95, Math.PI * 1.9);
    g.arc(0.24, 0.42, 0.78, Math.PI * 1.8, Math.PI * 1.02, true);
    g.closePath();
    ink(g, c, lw);
    g.save();
    g.translate(-0.1, 0.24);
    g.scale(0.7, 0.7);
    swordG(g, "#e0606e", 1);
    g.restore();
  },
  smash: (g, c) => {
    polyPath(g, [-0.86, 0.8, -0.46, 0.3, -0.56, -0.06, -0.2, 0.2, 0, -0.3, 0.2, 0.2, 0.56, -0.06, 0.46, 0.3, 0.86, 0.8]);
    ink(g, c, lw);
    g.save();
    g.translate(0, -0.4);
    g.rotate(Math.PI * 1.25);
    g.scale(0.62, 0.62);
    swordG(g, "#e0606e", 1);
    g.restore();
  },
  whirl: (g, c) => ringSwirl(g, c, 3),
  inferno: (g, c) => {
    flame(g, c);
    starPath(g, 0.02, 0.36, 0.2, 0.08, 4);
    g.fillStyle = W;
    g.fill();
  },
  arrow: (g, c) => arrowG(g, c, true),
  rain: (g, c) => {
    for (const [x, y] of [[-0.5, -0.2], [0, 0.1], [0.5, -0.3]]) {
      g.save();
      g.translate(x, y);
      g.rotate(Math.PI * 0.82);
      g.scale(0.6, 0.6);
      arrowG(g, c);
      g.restore();
    }
  },
  flip: (g, c) => {
    g.lineCap = "round";
    for (const pass of [0, 1]) {
      g.strokeStyle = pass ? c : OUTLINE;
      g.lineWidth = pass ? 0.2 : 0.44;
      g.beginPath();
      g.arc(0, 0.05, 0.58, Math.PI * 0.25, Math.PI * 1.6);
      g.stroke();
    }
    polyPath(g, [0.14, -0.86, 0.62, -0.5, 0.06, -0.26]);
    ink(g, c, lw);
  },
  stars: (g, c) => {
    starPath(g, -0.3, 0.2, 0.56, 0.25, 5);
    ink(g, c, lw);
    starPath(g, 0.46, -0.4, 0.38, 0.17, 5, 0.4);
    ink(g, lighten(c, 0.4), lw * 0.9);
    starPath(g, 0.5, 0.56, 0.22, 0.1, 5);
    ink(g, W, lw * 0.8);
  },
  nova: snow,
  meteor: (g, c) => {
    polyPath(g, [-0.9, -0.86, 0.3, -0.16, -0.16, 0.3]);
    g.fillStyle = "rgba(255,200,110,0.85)";
    g.fill();
    circle(g, 0.24, 0.26, 0.5, c);
    circle(g, 0.12, 0.14, 0.18, lighten(c, 0.55), 0.01);
  },
  blink: (g, c) => {
    starPath(g, 0.2, -0.1, 0.72, 0.2, 4);
    ink(g, c, lw);
    for (const [x, y] of [[-0.66, 0.5], [-0.4, 0.74], [-0.78, 0.16]]) {
      g.beginPath();
      g.arc(x, y, 0.09, 0, TAU);
      g.fillStyle = c;
      g.fill();
    }
  },
  rift: (g, c) => {
    circle(g, 0, 0, 0.8, "#3b2a6e");
    ringSwirl(g, c, 3);
    circle(g, 0, 0, 0.14, W, 0.01);
  },
  /* ------------------------------ nâng cấp ----------------------------- */
  sword: (g, c) => swordG(g, c),
  axe: (g, c) => {
    g.save();
    g.rotate(-Math.PI / 4);
    g.beginPath();
    roundRectPath(g, -0.08, -0.7, 0.16, 1.5, 0.06);
    ink(g, "#a9744c", lw);
    g.beginPath();
    g.moveTo(0.06, -0.72);
    g.quadraticCurveTo(0.6, -0.86, 0.78, -0.28);
    g.quadraticCurveTo(0.5, -0.06, 0.06, -0.14);
    g.closePath();
    ink(g, c, lw);
    g.beginPath();
    g.moveTo(-0.06, -0.72);
    g.quadraticCurveTo(-0.6, -0.86, -0.78, -0.28);
    g.quadraticCurveTo(-0.5, -0.06, -0.06, -0.14);
    g.closePath();
    ink(g, c, lw);
    g.restore();
  },
  speed: (g, c) => {
    polyPath(g, [-0.2, -0.7, 0.5, 0, -0.2, 0.7, -0.2, 0.3, -0.84, 0.3, -0.84, -0.3, -0.2, -0.3]);
    ink(g, c, lw);
    g.fillStyle = OUTLINE;
    g.fillRect(0.5, -0.56, 0.3, 0.12);
    g.fillRect(0.62, 0.44, 0.24, 0.12);
  },
  eye: (g, c) => {
    g.beginPath();
    g.moveTo(-0.9, 0);
    g.quadraticCurveTo(0, -0.9, 0.9, 0);
    g.quadraticCurveTo(0, 0.9, -0.9, 0);
    g.closePath();
    ink(g, W, lw);
    circle(g, 0, 0, 0.36, c);
    circle(g, 0, 0, 0.15, OUTLINE, 0.01);
    circle(g, 0.1, -0.12, 0.08, W, 0.01);
  },
  crit: (g, c) => {
    starPath(g, 0, 0, 0.9, 0.36, 8);
    ink(g, c, lw);
    g.fillStyle = OUTLINE;
    g.beginPath();
    roundRectPath(g, -0.08, -0.42, 0.16, 0.5, 0.06);
    g.fill();
    g.beginPath();
    g.arc(0, 0.3, 0.1, 0, TAU);
    g.fill();
  },
  heart: heartG,
  boot: (g, c) => {
    g.beginPath();
    g.moveTo(-0.5, -0.8);
    g.lineTo(0.06, -0.8);
    g.lineTo(0.08, 0.06);
    g.quadraticCurveTo(0.8, 0.14, 0.82, 0.62);
    g.lineTo(-0.56, 0.62);
    g.closePath();
    ink(g, c, lw);
    g.fillStyle = darken(c, 0.3);
    g.fillRect(-0.56, 0.46, 1.38, 0.16);
    g.fillStyle = W;
    g.fillRect(-0.5, -0.8, 0.56, 0.2);
  },
  armor: (g, c) => {
    g.beginPath();
    g.moveTo(-0.36, -0.8);
    g.quadraticCurveTo(0, -0.56, 0.36, -0.8);
    g.lineTo(0.86, -0.46);
    g.lineTo(0.66, -0.04);
    g.lineTo(0.5, -0.14);
    g.lineTo(0.5, 0.82);
    g.lineTo(-0.5, 0.82);
    g.lineTo(-0.5, -0.14);
    g.lineTo(-0.66, -0.04);
    g.lineTo(-0.86, -0.46);
    g.closePath();
    ink(g, c, lw);
    g.fillStyle = lighten(c, 0.5);
    g.fillRect(-0.06, -0.5, 0.12, 1.2);
  },
  magnet: (g, c) => {
    g.beginPath();
    g.arc(0, 0.1, 0.72, 0, Math.PI);
    g.lineTo(-0.72, -0.76);
    g.lineTo(-0.3, -0.76);
    g.lineTo(-0.3, 0.1);
    g.arc(0, 0.1, 0.3, Math.PI, 0, true);
    g.lineTo(0.3, -0.76);
    g.lineTo(0.72, -0.76);
    g.closePath();
    ink(g, "#e0606e", lw);
    g.fillStyle = W;
    g.fillRect(-0.72, -0.76, 0.42, 0.26);
    g.fillRect(0.3, -0.76, 0.42, 0.26);
    g.strokeStyle = OUTLINE;
    g.lineWidth = lw * 0.7;
    g.strokeRect(-0.72, -0.76, 0.42, 0.26);
    g.strokeRect(0.3, -0.76, 0.42, 0.26);
    void c;
  },
  dash: (g, c) => {
    polyPath(g, [0, -0.66, 0.84, 0, 0, 0.66, 0.2, 0.2, -0.3, 0.2, -0.3, -0.2, 0.2, -0.2]);
    ink(g, c, lw);
    g.fillStyle = c;
    g.strokeStyle = OUTLINE;
    g.lineWidth = lw * 0.7;
    for (const [x, w] of [[-0.6, 0.18], [-0.86, 0.12]]) {
      g.beginPath();
      roundRectPath(g, x, -0.2, w, 0.4, 0.05);
      g.fill();
      g.stroke();
    }
  },
  dash2: (g, c) => {
    for (const x of [-0.42, 0.26]) {
      polyPath(g, [x - 0.3, -0.62, x + 0.4, 0, x - 0.3, 0.62, x - 0.06, 0]);
      ink(g, c, lw);
    }
  },
  dashshield: (g, c) => {
    g.save();
    g.translate(0.16, 0);
    g.scale(0.8, 0.8);
    shieldG(g, c);
    g.restore();
    g.fillStyle = OUTLINE;
    for (const [y, w] of [[-0.4, 0.4], [0, 0.5], [0.4, 0.36]]) g.fillRect(-0.94, y - 0.06, w, 0.12);
  },
  fire: flame,
  wildfire: (g, c) => {
    g.save();
    g.translate(-0.3, 0.12);
    g.scale(0.72, 0.72);
    flame(g, c);
    g.restore();
    g.save();
    g.translate(0.46, 0.26);
    g.scale(0.5, 0.5);
    flame(g, lighten(c, 0.3));
    g.restore();
    g.save();
    g.translate(0.36, -0.5);
    g.scale(0.34, 0.34);
    flame(g, "#ffd75e");
    g.restore();
  },
  ice: snow,
  shatter: (g, c) => {
    polyPath(g, [0, -0.9, 0.44, -0.2, 0.2, 0.86, -0.3, 0.86, -0.5, -0.1]);
    ink(g, c, lw);
    g.strokeStyle = OUTLINE;
    g.lineWidth = lw * 0.7;
    g.beginPath();
    g.moveTo(0, -0.9);
    g.lineTo(-0.06, -0.1);
    g.lineTo(0.2, 0.2);
    g.lineTo(-0.1, 0.86);
    g.stroke();
    polyPath(g, [0.6, -0.7, 0.9, -0.5, 0.66, -0.3]);
    ink(g, lighten(c, 0.4), lw * 0.7);
  },
  poison: (g, c) => {
    drop(g, c);
    g.fillStyle = OUTLINE;
    g.beginPath();
    g.arc(-0.02, 0.36, 0.1, 0, TAU);
    g.arc(0.26, 0.18, 0.07, 0, TAU);
    g.fill();
  },
  plague: (g, c) => {
    circle(g, 0, 0.1, 0.62, c);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.3;
      circle(g, Math.cos(a) * 0.78, 0.1 + Math.sin(a) * 0.78, 0.15, lighten(c, 0.3), lw * 0.8);
    }
    g.fillStyle = OUTLINE;
    g.beginPath();
    g.arc(-0.22, 0, 0.1, 0, TAU);
    g.arc(0.22, 0, 0.1, 0, TAU);
    g.fill();
  },
  bolt: boltG,
  overcharge: (g, c) => {
    circle(g, 0, 0, 0.84, lighten(c, 0.35));
    g.save();
    g.scale(0.74, 0.74);
    boltG(g, c);
    g.restore();
  },
  storm: (g, c) => {
    g.beginPath();
    g.arc(-0.4, -0.2, 0.34, 0, TAU);
    g.arc(0.06, -0.4, 0.42, 0, TAU);
    g.arc(0.5, -0.16, 0.32, 0, TAU);
    g.rect(-0.5, -0.24, 1.06, 0.4);
    g.strokeStyle = OUTLINE;
    g.lineWidth = lw * 2;
    g.stroke();
    g.fillStyle = "#dfe6f2";
    g.fill();
    g.save();
    g.translate(0, 0.46);
    g.scale(0.5, 0.5);
    boltG(g, c);
    g.restore();
  },
  pierce: (g, c) => {
    g.strokeStyle = OUTLINE;
    g.lineWidth = lw * 1.2;
    g.beginPath();
    g.arc(-0.2, 0.2, 0.44, 0, TAU);
    g.stroke();
    g.beginPath();
    g.arc(-0.2, 0.2, 0.2, 0, TAU);
    g.stroke();
    arrowG(g, c, true);
  },
  multishot: (g, c) => {
    // ba mũi tên xoè ra từ một gốc
    for (const a of [-1.22, -0.785, -0.35]) {
      g.save();
      g.translate(-0.62, 0.62);
      g.rotate(a);
      g.beginPath();
      g.moveTo(0.1, 0);
      g.lineTo(1.2, 0);
      g.strokeStyle = OUTLINE;
      g.lineWidth = 0.3;
      g.stroke();
      g.strokeStyle = W;
      g.lineWidth = 0.12;
      g.stroke();
      polyPath(g, [1.52, 0, 1.08, -0.24, 1.08, 0.24]);
      ink(g, c, lw);
      g.restore();
    }
  },
  skull: (g, c) => {
    g.beginPath();
    g.arc(0, -0.14, 0.7, Math.PI * 0.86, Math.PI * 0.14);
    g.lineTo(0.42, 0.74);
    g.lineTo(-0.42, 0.74);
    g.closePath();
    ink(g, c, lw);
    g.fillStyle = OUTLINE;
    g.beginPath();
    g.ellipse(-0.28, -0.1, 0.19, 0.22, 0, 0, TAU);
    g.ellipse(0.28, -0.1, 0.19, 0.22, 0, 0, TAU);
    g.fill();
    g.fillRect(-0.04, 0.4, 0.08, 0.34);
    g.fillRect(-0.24, 0.44, 0.07, 0.3);
    g.fillRect(0.17, 0.44, 0.07, 0.3);
  },
  rage: (g, c) => {
    flame(g, c);
    g.strokeStyle = OUTLINE;
    g.lineWidth = lw;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(-0.34, 0.24);
    g.lineTo(-0.1, 0.36);
    g.moveTo(0.38, 0.24);
    g.lineTo(0.14, 0.36);
    g.stroke();
  },
  thorn: (g, c) => {
    circle(g, 0, 0, 0.44, c);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      g.save();
      g.rotate(a);
      polyPath(g, [0.4, -0.14, 0.92, 0, 0.4, 0.14]);
      ink(g, lighten(c, 0.25), lw * 0.8);
      g.restore();
    }
    circle(g, 0, 0, 0.4, c, 0.01);
  },
  blades: (g, c) => {
    for (let i = 0; i < 3; i++) {
      g.save();
      g.rotate((i / 3) * TAU);
      g.translate(0, -0.5);
      polyPath(g, [0, -0.44, 0.17, 0, 0, 0.36, -0.17, 0]);
      ink(g, c, lw * 0.9);
      g.restore();
    }
    circle(g, 0, 0, 0.13, W, lw * 0.8);
  },
  surge: (g, c) => {
    for (const y of [0.42, -0.02, -0.46]) {
      polyPath(g, [-0.6, y + 0.3, 0, y - 0.24, 0.6, y + 0.3, 0.6, y + 0.52, 0, y, -0.6, y + 0.52]);
      ink(g, c, lw * 0.9);
    }
  },
  ult: starG,
  twin: (g, c) => {
    circle(g, -0.3, 0, 0.5, c);
    circle(g, 0.34, 0, 0.5, lighten(c, 0.4));
    g.fillStyle = OUTLINE;
    for (const x of [-0.44, -0.2, 0.2, 0.44]) {
      g.beginPath();
      g.arc(x, -0.02, 0.06, 0, TAU);
      g.fill();
    }
  },
  soul: (g, c) => {
    g.beginPath();
    g.moveTo(0, -0.86);
    g.bezierCurveTo(0.76, -0.4, 0.74, 0.5, 0.1, 0.62);
    g.bezierCurveTo(0.2, 0.74, 0.44, 0.74, 0.56, 0.64);
    g.bezierCurveTo(0.3, 1.0, -0.8, 0.92, -0.62, 0.08);
    g.bezierCurveTo(-0.56, -0.3, -0.3, -0.5, 0, -0.86);
    g.closePath();
    ink(g, c, lw);
    g.fillStyle = OUTLINE;
    g.beginPath();
    g.arc(-0.2, 0.06, 0.09, 0, TAU);
    g.arc(0.16, 0.06, 0.09, 0, TAU);
    g.fill();
  },
  prism: (g, c) => {
    polyPath(g, [0, -0.84, 0.8, 0.62, -0.8, 0.62]);
    ink(g, lighten(c, 0.5), lw);
    for (const [col, y] of [["#ff7f8f", 0.02], ["#ffd75e", 0.2], ["#7ee0ff", 0.38]] as const) {
      g.fillStyle = col;
      g.fillRect(-0.3, y, 0.6, 0.13);
    }
  },
  glass: (g, c) => {
    polyPath(g, [0, -0.9, 0.56, -0.3, 0, 0.9, -0.56, -0.3]);
    ink(g, c, lw);
    g.strokeStyle = OUTLINE;
    g.lineWidth = lw * 0.6;
    g.beginPath();
    g.moveTo(-0.56, -0.3);
    g.lineTo(0.56, -0.3);
    g.moveTo(0, -0.9);
    g.lineTo(-0.16, -0.3);
    g.lineTo(0, 0.9);
    g.stroke();
  },
  phoenix: (g, c) => {
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(0, 0.1);
      g.bezierCurveTo(s * 0.3, -0.7, s * 0.8, -0.8, s * 0.94, -0.56);
      g.bezierCurveTo(s * 0.7, -0.5, s * 0.84, -0.2, s * 0.66, -0.1);
      g.bezierCurveTo(s * 0.6, 0.1, s * 0.3, 0.36, 0, 0.3);
      g.closePath();
      ink(g, c, lw);
    }
    g.beginPath();
    g.ellipse(0, 0.14, 0.2, 0.42, 0, 0, TAU);
    ink(g, "#ffd75e", lw);
    polyPath(g, [-0.14, 0.5, 0, 0.94, 0.14, 0.5]);
    ink(g, c, lw * 0.8);
  },
  hourglass: (g, c) => {
    polyPath(g, [-0.5, -0.74, 0.5, -0.74, 0.08, 0, 0.5, 0.74, -0.5, 0.74, -0.08, 0]);
    ink(g, lighten(c, 0.55), lw);
    polyPath(g, [-0.3, 0.66, 0.3, 0.66, 0, 0.26]);
    g.fillStyle = c;
    g.fill();
    g.fillStyle = "#a9744c";
    g.strokeStyle = OUTLINE;
    g.lineWidth = lw * 0.8;
    for (const y of [-0.9, 0.74]) {
      g.beginPath();
      roundRectPath(g, -0.62, y, 1.24, 0.16, 0.06);
      g.fill();
      g.stroke();
    }
  },
  clock: (g, c) => {
    circle(g, 0, 0, 0.82, W);
    g.strokeStyle = c;
    g.lineWidth = 0.1;
    g.beginPath();
    g.arc(0, 0, 0.66, 0, TAU);
    g.stroke();
    g.strokeStyle = OUTLINE;
    g.lineWidth = 0.13;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -0.46);
    g.moveTo(0, 0);
    g.lineTo(0.32, 0.14);
    g.stroke();
  },
  fairy: (g, c) => {
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(s * 0.46, -0.3, 0.42, 0.3, s * 0.5, 0, TAU);
      ink(g, W, lw * 0.9);
      g.beginPath();
      g.ellipse(s * 0.36, 0.26, 0.26, 0.2, -s * 0.5, 0, TAU);
      ink(g, W, lw * 0.9);
    }
    circle(g, 0, 0, 0.26, c);
  },
  fang: (g, c) => {
    polyPath(g, [-0.6, -0.7, -0.1, -0.7, -0.26, 0.5]);
    ink(g, W, lw);
    polyPath(g, [0.1, -0.7, 0.6, -0.7, 0.26, 0.5]);
    ink(g, W, lw);
    g.save();
    g.translate(0, 0.6);
    g.scale(0.3, 0.3);
    drop(g, c);
    g.restore();
  },
  coin: (g, c) => {
    circle(g, 0, 0, 0.8, c);
    g.strokeStyle = darken(c, 0.3);
    g.lineWidth = 0.1;
    g.beginPath();
    g.arc(0, 0, 0.56, 0, TAU);
    g.stroke();
    starPath(g, 0, 0, 0.3, 0.13, 5);
    g.fillStyle = lighten(c, 0.6);
    g.fill();
  },
  potion: (g, c) => {
    g.beginPath();
    g.moveTo(-0.18, -0.6);
    g.lineTo(-0.18, -0.2);
    g.bezierCurveTo(-0.8, 0.06, -0.7, 0.86, 0, 0.86);
    g.bezierCurveTo(0.7, 0.86, 0.8, 0.06, 0.18, -0.2);
    g.lineTo(0.18, -0.6);
    g.closePath();
    ink(g, "#eaf6ff", lw);
    g.save();
    g.clip();
    g.fillStyle = c;
    g.fillRect(-1, 0.16, 2, 1);
    g.restore();
    g.beginPath();
    roundRectPath(g, -0.26, -0.84, 0.52, 0.26, 0.08);
    ink(g, "#a9744c", lw);
    ellipsePath(g, -0.26, 0.36, 0.08, 0.16, 0.3);
    g.fillStyle = "rgba(255,255,255,0.7)";
    g.fill();
  },
  area: (g, c) => {
    g.strokeStyle = OUTLINE;
    g.lineWidth = 0.3;
    g.beginPath();
    g.arc(0, 0, 0.74, 0, TAU);
    g.stroke();
    g.strokeStyle = c;
    g.lineWidth = 0.14;
    g.setLineDash([0.3, 0.2]);
    g.stroke();
    g.setLineDash([]);
    circle(g, 0, 0, 0.3, c);
  },
  shard: (g, c) => {
    polyPath(g, [0, -0.9, 0.5, -0.1, 0, 0.9, -0.5, -0.1]);
    ink(g, c, lw);
    polyPath(g, [0, -0.9, -0.5, -0.1, 0, -0.1]);
    g.fillStyle = lighten(c, 0.5);
    g.fill();
  },
  star: starG,
  sound: (g, c) => {
    polyPath(g, [-0.78, -0.26, -0.42, -0.26, 0.04, -0.66, 0.04, 0.66, -0.42, 0.26, -0.78, 0.26]);
    ink(g, c, lw);
    g.strokeStyle = OUTLINE;
    g.lineWidth = 0.15;
    for (const r of [0.34, 0.66]) {
      g.beginPath();
      g.arc(0.14, 0, r, -0.85, 0.85);
      g.stroke();
    }
  },
  mute: (g, c) => {
    polyPath(g, [-0.78, -0.26, -0.42, -0.26, 0.04, -0.66, 0.04, 0.66, -0.42, 0.26, -0.78, 0.26]);
    ink(g, c, lw);
    g.strokeStyle = "#e0606e";
    g.lineWidth = 0.17;
    g.beginPath();
    g.moveTo(0.34, -0.3);
    g.lineTo(0.86, 0.3);
    g.moveTo(0.86, -0.3);
    g.lineTo(0.34, 0.3);
    g.stroke();
  },
  lock: (g, c) => {
    g.beginPath();
    g.arc(0, -0.2, 0.36, Math.PI, 0);
    g.strokeStyle = OUTLINE;
    g.lineWidth = 0.34;
    g.stroke();
    g.strokeStyle = lighten(c, 0.45);
    g.lineWidth = 0.14;
    g.stroke();
    roundRectPath(g, -0.58, -0.2, 1.16, 0.96, 0.2);
    ink(g, c, lw);
    circle(g, 0, 0.2, 0.13, OUTLINE);
    g.fillStyle = OUTLINE;
    g.fillRect(-0.05, 0.2, 0.1, 0.3);
  },
  menu: (g, c) => {
    for (const y of [-0.5, 0, 0.5]) {
      roundRectPath(g, -0.7, y - 0.13, 1.4, 0.26, 0.13);
      ink(g, c, lw * 0.9);
    }
  },
  help: (g, c) => {
    g.font = "800 1.7px sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineWidth = 0.3;
    g.strokeStyle = OUTLINE;
    g.strokeText("?", 0, 0.08);
    g.fillStyle = c;
    g.fillText("?", 0, 0.08);
  },
};

export function drawIcon(ctx: Ctx, name: string, x: number, y: number, size: number, color: string) {
  const glyph = GLYPHS[name] ?? starG;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 2, size / 2);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  glyph(ctx, color);
  ctx.restore();
}

/* ------------------------------ trang bị ------------------------------- */

const ident = (h: string) => h;

/** Vẽ hình trang bị vào giữa (0,0), vừa trong ô cạnh `size`. */
export function drawItemArt(ctx: Ctx, item: Item, size: number) {
  const base = baseOf(item);
  const v = base.visual;
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const k = size / 64;
  ctx.scale(k, k);
  switch (v.slot) {
    case "mainHand": {
      const w = v.look;
      if (w.kind === "bow") {
        ctx.rotate(-0.5);
        ctx.scale(1.35, 1.35);
        drawBow(ctx, w, ident, 0.25, 0);
      } else {
        const L = w.kind === "greatsword" ? 46 : w.kind === "staff" ? 44 : 30;
        const off = w.kind === "greatsword" ? 22 : w.kind === "staff" ? 4 : 14;
        ctx.rotate(-Math.PI / 4);
        ctx.scale(26 / L * 1.5, 26 / L * 1.5);
        ctx.translate(-off, 0);
        drawWeaponSprite(ctx, w, ident, 0);
      }
      break;
    }
    case "offHand":
      ctx.scale(1.55, 1.55);
      drawShieldSprite(ctx, v.look, ident, true, 1);
      break;
    case "armor":
      ctx.translate(0, -1);
      ctx.scale(1.12, 1.12);
      drawArmorIcon(ctx, v.look, 1);
      break;
    case "head": {
      // đầu ma-nơ-canh mờ để mũ có chỗ tựa
      ctx.translate(0, 12);
      ctx.scale(0.92, 0.92);
      ellipsePath(ctx, 0, 0, 20.5, 18.5);
      ctx.fillStyle = "rgba(120,90,80,0.2)";
      ctx.fill();
      drawHat(ctx, 0, 0, Math.PI / 2, v.look, ident, OUTLINE, 0);
      break;
    }
    case "pants": {
      const p = v.look;
      const len = p.kind === "shorts" ? 6 : 17;
      ctx.beginPath();
      ctx.moveTo(-17, -16);
      ctx.lineTo(17, -16);
      ctx.lineTo(19, len);
      ctx.lineTo(4, len);
      ctx.lineTo(0, -4);
      ctx.lineTo(-4, len);
      ctx.lineTo(-19, len);
      ctx.closePath();
      ink(ctx, p.main, 2.4);
      ctx.fillStyle = p.trim;
      ctx.fillRect(-17, -16, 34, 5);
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.strokeRect(-17, -16, 34, 5);
      if (p.kind === "greaves") {
        for (const s of [-1, 1]) {
          ctx.beginPath();
          roundRectPath(ctx, s * 11.5 - 6.5, 4, 13, 12, 3);
          ink(ctx, p.trim, 2);
        }
      } else {
        ctx.fillStyle = darken(p.main, 0.18);
        ctx.fillRect(-18, len - 4, 14, 3);
        ctx.fillRect(4, len - 4, 14, 3);
      }
      break;
    }
    case "gloves": {
      const gl = v.look;
      for (const s of [-1, 1]) {
        ctx.save();
        ctx.translate(s * 12, 0);
        ctx.rotate(s * 0.22);
        ctx.beginPath();
        roundRectPath(ctx, -8, -14, 16, 20, 7);
        ink(ctx, gl.main, 2.4);
        ellipsePath(ctx, -s * 8.5, -3, 4.2, 6, s * 0.5);
        ink(ctx, gl.main, 2.2);
        ctx.beginPath();
        roundRectPath(ctx, -9, 5, 18, 9, 3);
        ink(ctx, gl.trim, 2.4);
        ctx.restore();
      }
      break;
    }
    default: {
      const b = v.look;
      for (const s of [-1, 1]) {
        ctx.save();
        ctx.translate(s * 11 - 2, 0);
        ctx.beginPath();
        ctx.moveTo(-7, -16);
        ctx.lineTo(5, -16);
        ctx.lineTo(5, 0);
        ctx.quadraticCurveTo(15, 2, 15, 12);
        ctx.lineTo(-7, 12);
        ctx.closePath();
        ink(ctx, b.main, 2.4);
        ctx.fillStyle = b.trim;
        ctx.fillRect(-7, -16, 12, 5);
        ctx.fillStyle = darken(b.main, 0.3);
        ctx.fillRect(-7, 9, 22, 3);
        if (b.wings) {
          ctx.beginPath();
          ctx.moveTo(-6, -6);
          ctx.quadraticCurveTo(-20, -16, -17, -2);
          ctx.quadraticCurveTo(-13, -1, -6, 1);
          ctx.closePath();
          ink(ctx, "#ffffff", 1.8);
        }
        ctx.restore();
      }
    }
  }
  ctx.restore();
}

/** Ô trang bị đầy đủ: nền theo rarity, hình món đồ, sao, cấp cường hoá. */
export function drawItemTile(ctx: Ctx, item: Item, x: number, y: number, size: number) {
  const info = RARITY_INFO[item.rarity];
  ctx.save();
  ctx.translate(x, y);
  const r = size * 0.2;
  ctx.beginPath();
  roundRectPath(ctx, 0, 0, size, size, r);
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, info.light);
  grad.addColorStop(1, lighten(info.color, 0.25));
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = info.dark;
  ctx.lineWidth = Math.max(2, size * 0.05);
  ctx.stroke();
  ctx.save();
  ctx.translate(size / 2, size / 2);
  drawItemArt(ctx, item, size * 0.82);
  ctx.restore();
  ctx.restore();
}

/* ------------------------------ dataURL -------------------------------- */

const urlCache = new Map<string, string>();

export function iconUrl(name: string, color: string, size = 72): string {
  const key = `i:${name}:${color}:${size}`;
  let u = urlCache.get(key);
  if (!u) {
    const [c, g] = makeCanvas(size * 2, size * 2);
    drawIcon(g, name, size, size, size * 1.56, color);
    u = c.toDataURL();
    urlCache.set(key, u);
  }
  return u;
}

export function itemArtUrl(item: Item, size = 64): string {
  const key = `a:${item.baseId}:${size}`;
  let u = urlCache.get(key);
  if (!u) {
    const [c, g] = makeCanvas(size * 2, size * 2);
    g.translate(size, size);
    drawItemArt(g, item, size * 1.7);
    u = c.toDataURL();
    urlCache.set(key, u);
  }
  return u;
}
