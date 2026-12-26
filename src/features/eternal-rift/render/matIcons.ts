/**
 * Icon nguyên liệu, cổ vật và bình thuốc của Rift Haven, vẽ thủ tục bằng canvas
 * rồi cache thành dataURL cho lớp React (cùng cách với render/icons.ts).
 * Mọi hình vẽ trong hệ toạ độ 64×64 quanh tâm (0,0) rồi co giãn theo `size`.
 */

import { RELIC_BY_ID, type RelicDef } from "../meta/collections";
import { POTION_INFO } from "../meta/crafting";
import { MAT_BY_ID, type MatId, type MatShape } from "../meta/materials";
import type { PotionId } from "../meta/progress";
import { blobPath, type Ctx, darken, ellipsePath, ink, lighten, limb, makeCanvas, mix, OUTLINE, polyPath, roundRectPath, starPath } from "./draw";

type Fill = string | CanvasGradient;
/** Hàm vẽ một hình: c = màu chính, a = màu điểm sáng, id để tạo biến thể. */
type Shape = (g: Ctx, c: string, a: string, id: string) => void;

const LW = 3.4;
const GOLD = "#f2c14e";
const DARK = "#3f2a3c";
const PAPER = "#f6e3b4";
const CORK = "#c99a62";
const WHITE = "rgba(255,255,255,0.8)";

/* ------------------------------ nét vẽ cơ bản ----------------------------- */

function ov(g: Ctx, x: number, y: number, rx: number, ry: number, fill: Fill, lw = LW, rot = 0) {
  ellipsePath(g, x, y, rx, ry, rot);
  ink(g, fill, lw);
}

function el(g: Ctx, x: number, y: number, rx: number, ry: number, col: string, rot = 0) {
  ellipsePath(g, x, y, rx, ry, rot);
  g.fillStyle = col;
  g.fill();
}

function pg(g: Ctx, pts: number[], fill: Fill, lw = LW) {
  polyPath(g, pts);
  ink(g, fill, lw);
}

/** Đa giác tô đặc không viền (mặt cắt, mảng bóng). */
function facet(g: Ctx, pts: number[], col: string) {
  polyPath(g, pts);
  g.fillStyle = col;
  g.fill();
}

function ln(g: Ctx, pts: number[], col: string, lw: number) {
  polyPath(g, pts, false);
  ink(g, null, lw, col);
}

function box(g: Ctx, x: number, y: number, w: number, h: number, r: number, fill: Fill, lw = LW) {
  roundRectPath(g, x, y, w, h, r);
  ink(g, fill, lw);
}

function within(g: Ctx, shape: () => void, paint: () => void) {
  g.save();
  shape();
  g.clip();
  paint();
  g.restore();
}

/** Ngôi sao 4 cánh có viền mảnh để vẫn thấy trên nền kem. */
function twinkle(g: Ctx, x: number, y: number, r: number, col = "#ffffff") {
  const k = r * 0.24;
  g.beginPath();
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x + k, y - k, x + r, y);
  g.quadraticCurveTo(x + k, y + k, x, y + r);
  g.quadraticCurveTo(x - k, y + k, x - r, y);
  g.quadraticCurveTo(x - k, y - k, x, y - r);
  g.closePath();
  ink(g, col, 1.6);
}

/** Vòng tròn rỗng có viền (quai bình, khoen treo). */
function ring(g: Ctx, x: number, y: number, rx: number, ry: number, col: string, w: number) {
  ellipsePath(g, x, y, rx, ry);
  ink(g, null, w + LW * 1.5);
  ellipsePath(g, x, y, rx, ry);
  ink(g, null, w, col);
}

function heartPath(g: Ctx, x: number, y: number, s: number) {
  g.beginPath();
  g.moveTo(x, y + s * 0.9);
  g.bezierCurveTo(x - s * 1.4, y + s * 0.05, x - s * 0.9, y - s * 0.95, x, y - s * 0.3);
  g.bezierCurveTo(x + s * 0.9, y - s * 0.95, x + s * 1.4, y + s * 0.05, x, y + s * 0.9);
  g.closePath();
}

/* -------------------------------- nguyên liệu ------------------------------ */

const meat: Shape = (g, c, a) => {
  const top = () => {
    g.moveTo(-23, -6);
    g.bezierCurveTo(-23, -22, -10, -25, 0, -25);
    g.bezierCurveTo(10, -25, 23, -22, 23, -6);
  };
  const body = () => {
    g.beginPath();
    top();
    g.bezierCurveTo(23, 8, 18, 24, 10, 24);
    g.bezierCurveTo(4, 24, 5, 8, 0, 8);
    g.bezierCurveTo(-5, 8, -4, 24, -10, 24);
    g.bezierCurveTo(-18, 24, -23, 8, -23, -6);
    g.closePath();
  };
  body();
  ink(g, c, LW);
  within(g, body, () => {
    // da cá ánh bạc viền trên
    g.beginPath();
    top();
    ink(g, null, 8, "#9fc3d6");
    // vân thịt
    g.beginPath();
    g.arc(0, -4, 14, Math.PI * 1.05, Math.PI * 1.95);
    ink(g, null, 2.6, a);
    ln(g, [-15, -2, -13, 16], a, 2.6);
    ln(g, [15, -2, 13, 16], a, 2.6);
    g.beginPath();
    g.arc(0, -3, 7.5, Math.PI * 1.1, Math.PI * 1.9);
    ink(g, null, 2.2, a);
  });
  body();
  ink(g, null, LW);
  // khúc xương giữa
  ov(g, 0, -5, 4.6, 4.6, "#fff8ec", 2.2);
  el(g, 0, -5, 1.6, 1.6, darken(c, 0.3));
};

const scale: Shape = (g, c, a) => {
  const fan = () => {
    g.beginPath();
    g.moveTo(0, 25);
    g.quadraticCurveTo(-27, 10, -22, -10);
    g.quadraticCurveTo(-16, -25, -7.5, -17);
    g.quadraticCurveTo(0, -31, 7.5, -17);
    g.quadraticCurveTo(16, -25, 22, -10);
    g.quadraticCurveTo(27, 10, 0, 25);
    g.closePath();
  };
  const grad = g.createLinearGradient(-20, -20, 20, 22);
  grad.addColorStop(0, a);
  grad.addColorStop(0.45, c);
  grad.addColorStop(1, mix(c, "#b9a0ff", 0.6));
  fan();
  ink(g, grad, LW);
  within(g, fan, () => {
    const d = darken(c, 0.24);
    for (const [x, y] of [[-14, -13], [0, -20], [14, -13]]) ln(g, [0, 22, x, y], d, 2);
    for (const r of [20, 32]) {
      g.beginPath();
      g.arc(0, 25, r, Math.PI * 1.17, Math.PI * 1.83);
      ink(g, null, 2, d);
    }
    el(g, -11, -6, 3.6, 9, WHITE, 0.5);
  });
  twinkle(g, 16, -19, 6);
};

const pearl: Shape = (g, c, a) => {
  // vỏ sò đỡ ngọc
  const shell = () => {
    g.beginPath();
    g.moveTo(-25, 2);
    g.quadraticCurveTo(-24, 24, 0, 27);
    g.quadraticCurveTo(24, 24, 25, 2);
    g.quadraticCurveTo(12, 10, 0, 8);
    g.quadraticCurveTo(-12, 10, -25, 2);
    g.closePath();
  };
  shell();
  ink(g, "#f6c3a8", LW);
  within(g, shell, () => {
    for (const x of [-19, -9, 9, 19]) ln(g, [0, 28, x, 4], "#d9957c", 2);
    el(g, 12, 22, 14, 6, "rgba(160,90,70,0.2)");
  });
  const grad = g.createRadialGradient(-5, -12, 2, 0, -6, 17);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(0.55, c);
  grad.addColorStop(1, a);
  ov(g, 0, -6, 16, 16, grad, LW);
  el(g, -6, -12, 4.6, 3, "rgba(255,255,255,0.95)", -0.6);
  el(g, 7, 3, 5, 2, "rgba(255,255,255,0.5)", -0.6);
  twinkle(g, 17, -20, 5.4);
};

const stone: Shape = (g, c, a) => {
  const pts = [-24, 8, -20, -10, -6, -22, 12, -20, 24, -4, 22, 14, 6, 22, -14, 20];
  const rock = () => blobPath(g, pts, true, 0.26);
  rock();
  ink(g, c, LW);
  within(g, rock, () => {
    facet(g, [-22, -10, -6, -24, 14, -22, 4, -6, -10, -2], a);
    facet(g, [14, -22, 26, -4, 24, 16, 6, 24, 4, -6], darken(c, 0.2));
  });
  ln(g, [-10, -2, -6, 10, -12, 18], darken(c, 0.38), 2);
  ln(g, [4, -6, 10, 4], darken(c, 0.38), 2);
  ov(g, -19, 21, 6.4, 4.6, lighten(c, 0.12), 2.6);
};

const coal: Shape = (g, c, a) => {
  const pts = [-21, 6, -15, -13, 1, -24, 19, -16, 26, 2, 15, 20, -6, 22];
  polyPath(g, pts);
  ink(g, c, LW);
  within(g, () => polyPath(g, pts), () => {
    facet(g, [-15, -13, 1, -24, 5, -7, -7, -1], a);
    facet(g, [1, -24, 19, -16, 5, -7], mix(c, a, 0.42));
    facet(g, [5, -7, 26, 2, 15, 20, 3, 9], darken(c, 0.32));
  });
  ln(g, [-7, -1, 3, 9, -6, 22], lighten(c, 0.2), 1.8);
  pg(g, [-27, 17, -21, 8, -11, 11, -9, 22, -20, 26], darken(c, 0.1), 2.8);
  facet(g, [-21, 9.5, -12, 12, -17, 16], a);
  twinkle(g, -4, -13, 5.4);
};

const ORE_VARIANT: Record<string, number> = { copper_ore: 0, iron_ore: 1, silver_ore: 2, gold_ore: 3 };

const ore: Shape = (g, c, a, id) => {
  const rockC = "#85767c";
  const pts = [-24, 10, -20, -10, -4, -22, 14, -20, 25, -2, 20, 16, 2, 23, -16, 20];
  const rock = () => blobPath(g, pts, true, 0.28);
  rock();
  ink(g, rockC, LW);
  within(g, rock, () => {
    facet(g, [-22, -10, -4, -24, 16, -22, 2, -9, -12, -3], lighten(rockC, 0.26));
    facet(g, [16, -22, 27, -2, 22, 18, 2, 25, 6, 2], darken(rockC, 0.22));
  });
  const v = ORE_VARIANT[id] ?? 0;
  if (v === 0) {
    // đồng: cục tròn
    for (const [x, y, rx, ry] of [[-8, 4, 7.4, 6.4], [8, -8, 6.4, 5.4], [10, 11, 5, 4.4]]) {
      ov(g, x, y, rx, ry, c, 2.4);
      el(g, x - rx * 0.3, y - ry * 0.34, rx * 0.36, ry * 0.26, a, -0.4);
    }
  } else if (v === 1) {
    // sắt: khối vuông cạnh
    for (const p of [[-15, -2, -4, -6, -2, 6, -12, 9], [4, -13, 15, -11, 14, 0, 5, -1], [3, 8, 13, 6, 14, 16, 5, 18]]) {
      pg(g, p, c, 2.4);
      ln(g, [p[0] + 1.6, p[1] + 1.4, p[2] - 1, p[3] + 1.6], a, 1.8);
    }
  } else if (v === 2) {
    // bạc: mạch vân chéo lấp lánh
    for (const [x, y, r] of [[-9, 2, 10], [7, -8, 9], [8, 10, 7]]) {
      ov(g, x, y, r, 3.2, c, 2.2, -0.62);
      el(g, x - 1, y - 0.6, r * 0.5, 1, a, -0.62);
    }
    twinkle(g, 17, -16, 5.4);
    twinkle(g, -17, 14, 3.8);
  } else {
    // vàng: cục lớn + hạt rời
    for (const [x, y, rx, ry] of [[-6, 2, 9.4, 8], [9, -9, 6.6, 5.6], [9, 11, 5, 4.2]]) {
      ov(g, x, y, rx, ry, c, 2.4);
      el(g, x - rx * 0.3, y - ry * 0.34, rx * 0.4, ry * 0.28, a, -0.4);
    }
    ov(g, -21, 20, 5, 4, c, 2.4);
    twinkle(g, 17, -18, 6.4);
    twinkle(g, -15, -12, 4.2);
  }
};

const crystal: Shape = (g, c, a) => {
  const prism = (x: number, w: number, h: number, lean: number, base: number) => {
    const pts = [x - w, base, x - w + lean * 0.5, base - h * 0.72, x + lean, base - h, x + w + lean * 0.5, base - h * 0.72, x + w, base];
    pg(g, pts, c, LW * 0.9);
    facet(g, [x, base, x + lean, base - h, x + w + lean * 0.5, base - h * 0.72, x + w, base], darken(c, 0.24));
    ln(g, [x - w * 0.5, base - h * 0.2, x - w * 0.5 + lean * 0.4, base - h * 0.62], a, 2.4);
    polyPath(g, pts);
    ink(g, null, LW * 0.9);
  };
  prism(-13, 7.5, 27, -8, 19);
  prism(14, 7.5, 31, 8, 19);
  prism(0, 10.5, 46, 0, 21);
  ov(g, 0, 21, 22, 5.4, "#8d8696", 2.8);
  twinkle(g, 16, -18, 6);
};

const diamond: Shape = (g, c, a) => {
  const pts = [-13, -20, 13, -20, 25, -6, 0, 25, -25, -6];
  pg(g, pts, c, LW);
  within(g, () => polyPath(g, pts), () => {
    facet(g, [-26, -6, -13, -21, -8, -6], lighten(c, 0.5));
    facet(g, [-13, -21, 13, -21, 8, -6, -8, -6], a);
    facet(g, [13, -21, 26, -6, 8, -6], darken(c, 0.1));
    facet(g, [-26, -6, -8, -6, 0, 26], lighten(c, 0.26));
    facet(g, [8, -6, 26, -6, 0, 26], darken(c, 0.2));
  });
  const d = darken(c, 0.34);
  ln(g, [-25, -6, 25, -6], d, 1.6);
  ln(g, [-13, -20, -8, -6, 0, 25], d, 1.6);
  ln(g, [13, -20, 8, -6, 0, 25], d, 1.6);
  polyPath(g, pts);
  ink(g, null, LW);
  twinkle(g, 19, -22, 6.6);
  twinkle(g, -22, 12, 4);
};

const log: Shape = (g, c, a, id) => {
  const ancient = id === "ancient_wood";
  const bark = darken(c, 0.22);
  g.save();
  g.rotate(-0.4);
  box(g, -12, -20, 8.4, 11, 3, bark, 2.6);
  el(g, -7.8, -20, 3.4, 1.8, a);
  const body = () => roundRectPath(g, -25, -12, 46, 24, 11);
  body();
  ink(g, bark, LW);
  within(g, body, () => {
    g.fillStyle = c;
    g.fillRect(-26, -13, 48, 6.5);
    g.fillStyle = darken(bark, 0.2);
    g.fillRect(-26, 5.5, 48, 8);
  });
  ln(g, [-17, -1.5, -7, -1.5], darken(bark, 0.36), 2);
  ln(g, [-11, 4, 3, 4], darken(bark, 0.36), 2);
  if (ancient) ln(g, [-4, -8, 0, -4, -4, 0, 0, 4], a, 1.8);
  body();
  ink(g, null, LW);
  // mặt cắt thấy vòng năm
  ov(g, 20, 0, 8.6, 12, a, LW * 0.9);
  ellipsePath(g, 20, 0, 5.2, 7.6);
  ink(g, null, 2, c);
  ellipsePath(g, 20, 0, 2, 3);
  ink(g, null, 2, c);
  if (!ancient) ov(g, -3, -24, 6, 3.2, "#8fd06c", 2, -0.5);
  g.restore();
  if (ancient) {
    twinkle(g, -6, -22, 5.6, a);
    twinkle(g, 20, 17, 4.2, a);
  }
};

const bark: Shape = (g, c, a) => {
  const slab = () => {
    g.beginPath();
    g.moveTo(-19, -20);
    g.quadraticCurveTo(-4, -27, 10, -23);
    g.quadraticCurveTo(21, -20, 21, -10);
    g.lineTo(17, 18);
    g.quadraticCurveTo(4, 26, -10, 23);
    g.quadraticCurveTo(-22, 20, -22, 10);
    g.closePath();
  };
  slab();
  ink(g, c, LW);
  within(g, slab, () => {
    facet(g, [9, -28, 26, -22, 20, 24, 8, 26, 13, 0], a);
    const d = darken(c, 0.3);
    for (const x of [-14, -6, 2]) {
      g.beginPath();
      g.moveTo(x, -24);
      g.quadraticCurveTo(x + 5, 0, x - 2, 24);
      ink(g, null, 2.4, d);
    }
    el(g, -10, -6, 2.6, 3.6, darken(c, 0.4));
    el(g, -2, 10, 2, 3, darken(c, 0.4));
  });
  ln(g, [13, -14, 16, -6, 12, 2, 15, 10], lighten(c, 0.1), 2);
  twinkle(g, 18, -22, 5.6);
  twinkle(g, -19, 18, 4);
};

const drop: Shape = (g, c, a) => {
  const d = () => {
    g.beginPath();
    g.moveTo(0, -26);
    g.bezierCurveTo(4, -12, 20, -2, 20, 9);
    g.bezierCurveTo(20, 20, 10, 27, 0, 27);
    g.bezierCurveTo(-10, 27, -20, 20, -20, 9);
    g.bezierCurveTo(-20, -2, -4, -12, 0, -26);
    g.closePath();
  };
  d();
  ink(g, c, LW);
  within(g, d, () => {
    el(g, 4, 22, 20, 9, darken(c, 0.16));
    el(g, -4, 6, 11, 13, lighten(c, 0.3));
  });
  // chiếc lá bên trong giọt
  const leaf = mix(c, "#2f8f5a", 0.55);
  ov(g, 2, 11, 8, 4.4, leaf, 1.8, -0.6);
  ln(g, [-4, 15, 8, 7], a, 1.6);
  el(g, -9, 0, 3, 6.4, WHITE, 0.45);
  el(g, -3, -12, 1.6, 2.6, WHITE, 0.3);
  twinkle(g, 18, -16, 5);
};

const leaf: Shape = (g, c, a) => {
  limb(g, 0, 26, 0, 8, 3, darken(c, 0.25), 2);
  const one = (rot: number, len: number, wid: number, col: string) => {
    g.save();
    g.translate(0, 9);
    g.rotate(rot);
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(wid, -len * 0.5, 0, -len);
    g.quadraticCurveTo(-wid, -len * 0.5, 0, 0);
    g.closePath();
    ink(g, col, LW * 0.9);
    ln(g, [0, -3, 0, -len + 5], a, 1.8);
    ln(g, [0, -len * 0.4, wid * 0.36, -len * 0.56], a, 1.4);
    ln(g, [0, -len * 0.4, -wid * 0.36, -len * 0.56], a, 1.4);
    g.restore();
  };
  one(-0.82, 27, 11, c);
  one(0.82, 27, 11, darken(c, 0.1));
  one(0, 34, 12, lighten(c, 0.14));
  box(g, -5.5, 12, 11, 6.4, 2.4, PAPER, 2.2);
};

const tablet: Shape = (g, c, a) => {
  const pts = [-19, -23, 8, -25, 21, -12, 13, -3, 21, 7, 13, 24, -17, 23, -23, 2];
  pg(g, pts, c, LW);
  within(g, () => polyPath(g, pts), () => {
    facet(g, [-20, -24, 9, -26, 5, -19, -14, -17, -17, 0, -24, 2], a);
    facet(g, [14, 25, -18, 24, -14, 17, 9, 18, 15, 7, 22, 7], darken(c, 0.22));
  });
  // ký tự cổ phát sáng
  const rune = [-8, 12, -8, -12, 3, -6, -8, 0, 4, 12];
  ln(g, rune, darken(c, 0.5), 5.4);
  ln(g, rune, "#ffffff", 2.2);
  ln(g, [13, -3, 6, 2], darken(c, 0.42), 1.8);
  polyPath(g, pts);
  ink(g, null, LW);
  twinkle(g, 18, -21, 5);
};

const gem: Shape = (g, c, a) => {
  const pts = [0, -25, 21, -12.5, 21, 12.5, 0, 25, -21, 12.5, -21, -12.5];
  pg(g, pts, c, LW);
  within(g, () => polyPath(g, pts), () => {
    facet(g, [0, -26, -22, -13, -22, 13, 0, 26], lighten(c, 0.3));
    facet(g, [0, -26, 22, -13, 22, 13, 0, 26], darken(c, 0.12));
  });
  const d = darken(c, 0.32);
  const inner = [0, -13, 11, -6.5, 11, 6.5, 0, 13, -11, 6.5, -11, -6.5];
  for (let i = 0; i < 12; i += 2) ln(g, [pts[i], pts[i + 1], inner[i], inner[i + 1]], d, 1.6);
  polyPath(g, inner);
  ink(g, a, 1.8, d);
  // dấu cường hoá
  ln(g, [-5, 1, 0, -4, 5, 1], d, 2.4);
  ln(g, [-5, 7, 0, 2, 5, 7], d, 2.4);
  polyPath(g, pts);
  ink(g, null, LW);
  el(g, -13, -11, 2.4, 5.6, WHITE, 1);
  twinkle(g, 18, -21, 6);
};

const jelly: Shape = (g, c, a) => {
  const dome = () => {
    g.beginPath();
    g.moveTo(-24, 14);
    g.bezierCurveTo(-26, -10, -14, -24, 0, -24);
    g.bezierCurveTo(14, -24, 26, -10, 24, 14);
    g.quadraticCurveTo(18, 25, 12, 16);
    g.quadraticCurveTo(6, 27, 0, 17);
    g.quadraticCurveTo(-6, 27, -12, 16);
    g.quadraticCurveTo(-18, 25, -24, 14);
    g.closePath();
  };
  dome();
  ink(g, c, LW);
  within(g, dome, () => {
    el(g, 4, 22, 30, 10, darken(c, 0.16));
    el(g, 0, -2, 13, 12, lighten(c, 0.25));
    el(g, -7, 5, 3.6, 3.6, a);
    el(g, 8, -3, 2.6, 2.6, a);
    el(g, 3, 10, 1.8, 1.8, a);
  });
  el(g, -11, -13, 6, 3.2, "rgba(255,255,255,0.9)", -0.6);
  el(g, -18, -3, 2, 2.4, WHITE);
};

const dust: Shape = (g, c, a) => {
  const heap = () => {
    g.beginPath();
    g.moveTo(-26, 20);
    g.quadraticCurveTo(-18, 3, -4, -1);
    g.quadraticCurveTo(2, -7, 8, 0);
    g.quadraticCurveTo(21, 5, 26, 20);
    g.quadraticCurveTo(0, 28, -26, 20);
    g.closePath();
  };
  heap();
  ink(g, c, LW);
  within(g, heap, () => {
    el(g, 16, 19, 15, 10, darken(c, 0.16));
    el(g, -6, 6, 9, 4, a, -0.3);
    for (const [x, y] of [[-14, 15], [-2, 17], [8, 11], [16, 17], [2, 8]]) el(g, x, y, 1.4, 1.2, darken(c, 0.34));
    for (const [x, y] of [[-8, 12], [10, 16], [-18, 19]]) el(g, x, y, 1.2, 1.2, "#ffffff");
  });
  twinkle(g, -11, -15, 7.4);
  twinkle(g, 10, -20, 5);
  twinkle(g, 19, -6, 4);
  for (const [x, y] of [[-21, -3], [2, -12], [-1, -24]]) ov(g, x, y, 1.9, 1.9, c, 1.4);
};

const token: Shape = (g, c, a) => {
  const rib = darken(c, 0.24);
  pg(g, [-13, 6, -17, 28, -9.5, 22.5, -3, 27, -2, 8], rib, 2.8);
  pg(g, [13, 6, 17, 28, 9.5, 22.5, 3, 27, 2, 8], rib, 2.8);
  ov(g, 0, -5, 21, 21, c, LW);
  el(g, 0, -5, 15, 15, a);
  ellipsePath(g, 0, -5, 15, 15);
  ink(g, null, 2, darken(c, 0.3));
  // hai thanh kiếm bắt chéo
  const d = darken(c, 0.55);
  for (const s of [-1, 1]) {
    ln(g, [s * -9, 4, s * 9, -14], d, 3.2);
    ln(g, [s * -7.4, -3.4, s * -1.6, 2.4], d, 2.6);
  }
  g.beginPath();
  g.arc(0, -5, 18.4, Math.PI * 1.08, Math.PI * 1.42);
  ink(g, null, 2.4, WHITE);
};

const shield: Shape = (g, c, a) => {
  const sh = () => {
    g.beginPath();
    g.moveTo(0, -25);
    g.quadraticCurveTo(12, -18, 22, -19);
    g.lineTo(22, 0);
    g.quadraticCurveTo(20, 18, 0, 27);
    g.quadraticCurveTo(-20, 18, -22, 0);
    g.lineTo(-22, -19);
    g.quadraticCurveTo(-12, -18, 0, -25);
    g.closePath();
  };
  sh();
  ink(g, c, LW);
  within(g, sh, () => {
    g.fillStyle = lighten(c, 0.3);
    g.fillRect(-24, -28, 24, 58);
    facet(g, [0, -26, 11, -8, 0, 3, -11, -8], a);
    facet(g, [0, 3, 11, -8, 24, 0, 0, 28], darken(c, 0.18));
  });
  const d = darken(c, 0.34);
  ln(g, [0, 3, 0, 26], d, 1.6);
  ln(g, [-21, -17, -11, -8, 0, 3, 11, -8, 21, -17], d, 1.6);
  ln(g, [-11, -8, 0, -24, 11, -8], d, 1.6);
  sh();
  ink(g, null, LW);
  el(g, -14, -4, 2.2, 6, WHITE, 0.2);
  twinkle(g, 18, -22, 5.6);
};

const boot: Shape = (g, c, a) => {
  // đôi cánh nhỏ sau gót
  for (let i = 2; i >= 0; i--) {
    g.beginPath();
    g.moveTo(-6, -8 + i * 5);
    g.quadraticCurveTo(-20, -20 + i * 6.5, -28, -13 + i * 7.5);
    g.quadraticCurveTo(-18, -6 + i * 6, -6, -1 + i * 5);
    g.closePath();
    ink(g, i === 0 ? "#ffffff" : a, 2.4);
  }
  const b = () => {
    g.beginPath();
    g.moveTo(-7, -24);
    g.lineTo(9, -24);
    g.lineTo(9, -2);
    g.quadraticCurveTo(24, 0, 25, 12);
    g.lineTo(25, 20);
    g.lineTo(-11, 20);
    g.lineTo(-11, 4);
    g.quadraticCurveTo(-7, -6, -7, -24);
    g.closePath();
  };
  b();
  ink(g, c, LW);
  within(g, b, () => {
    g.fillStyle = darken(c, 0.32);
    g.fillRect(-13, 14, 40, 8);
    g.fillStyle = a;
    g.fillRect(-9, -25, 20, 8);
    el(g, 18, 7, 8, 7, darken(c, 0.12));
    el(g, -3, -6, 2.4, 9, WHITE, 0.1);
  });
  ln(g, [-7, -17, 9, -17], darken(c, 0.34), 2);
  b();
  ink(g, null, LW);
  ln(g, [-27, 15, -17, 15], darken(c, 0.4), 2.4);
  ln(g, [-24, 22, -17, 22], darken(c, 0.4), 2.4);
};

const core: Shape = (g, c, a) => {
  const steel = "#5d5a70";
  const pts: number[] = [];
  for (let i = 0; i < 8; i++) {
    const ang = Math.PI / 8 + (i * Math.PI) / 4;
    pts.push(Math.cos(ang) * 24, Math.sin(ang) * 24);
  }
  pg(g, pts, steel, LW);
  within(g, () => polyPath(g, pts), () => {
    g.fillStyle = lighten(steel, 0.22);
    g.fillRect(-26, -26, 52, 12);
    g.fillStyle = darken(steel, 0.22);
    g.fillRect(-26, 13, 52, 14);
  });
  for (let i = 0; i < 4; i++) {
    g.save();
    g.rotate((i * Math.PI) / 2);
    box(g, -4, -28, 8, 9, 2, "#8f95a8", 2.4);
    g.restore();
  }
  const grad = g.createRadialGradient(-3, -4, 1, 0, 0, 15);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(0.3, a);
  grad.addColorStop(0.72, c);
  grad.addColorStop(1, darken(c, 0.3));
  ov(g, 0, 0, 14.5, 14.5, grad, 2.8);
  g.beginPath();
  g.arc(0, 0, 9.4, Math.PI * 1.1, Math.PI * 1.6);
  ink(g, null, 2.2, "rgba(255,255,255,0.75)");
  for (const [x, y] of [[-16, -16], [16, -16], [-16, 16], [16, 16]]) el(g, x, y, 1.8, 1.8, "#c3c8d6");
  twinkle(g, 5, 4, 4.4, a);
};

const flask: Shape = (g, c, a) => {
  const fl = () => {
    g.beginPath();
    g.moveTo(-5.5, -22);
    g.lineTo(5.5, -22);
    g.lineTo(5.5, -8);
    g.lineTo(21, 16);
    g.quadraticCurveTo(25, 26, 15, 26);
    g.lineTo(-15, 26);
    g.quadraticCurveTo(-25, 26, -21, 16);
    g.lineTo(-5.5, -8);
    g.closePath();
  };
  fl();
  ink(g, lighten(c, 0.68), LW);
  within(g, fl, () => {
    g.fillStyle = c;
    g.fillRect(-28, 5, 56, 24);
    g.fillStyle = darken(c, 0.14);
    g.fillRect(-28, 19, 56, 10);
    el(g, 0, 5, 13, 3, lighten(c, 0.4));
    el(g, -8, 14, 3.6, 3.6, "#ff9a7a");
    el(g, 2, 18, 3, 3, "#9fe3a8");
    el(g, 11, 14, 2.6, 2.6, "#ffe58a");
    el(g, -1, -2, 1.8, 1.8, a);
    el(g, 2, -10, 1.4, 1.4, a);
  });
  fl();
  ink(g, null, LW);
  box(g, -8, -25, 16, 5, 2, lighten(c, 0.5), 2.4);
  box(g, -5, -30.4, 10, 6.4, 2.4, CORK, 2.4);
  el(g, -10, 9, 2, 7, WHITE, 0.55);
};

const biscuit: Shape = (g, c, a) => {
  g.save();
  g.rotate(-0.6);
  const parts = (paint: () => void) => {
    for (const [x, y] of [[-17, -6.5], [-17, 6.5], [17, -6.5], [17, 6.5]]) {
      g.beginPath();
      g.arc(x, y, 7.5, 0, Math.PI * 2);
      paint();
    }
    g.beginPath();
    g.rect(-17, -6.5, 34, 13);
    paint();
  };
  g.lineJoin = "round";
  g.strokeStyle = OUTLINE;
  g.lineWidth = LW * 2;
  parts(() => g.stroke());
  g.fillStyle = c;
  parts(() => g.fill());
  ln(g, [-13, 3.4, 13, 3.4], darken(c, 0.14), 3.4);
  ln(g, [-12, -3, 10, -3], a, 2.4);
  for (const x of [-6, 0, 6]) el(g, x, 0.2, 1.5, 1.5, darken(c, 0.36));
  el(g, -19, -8.4, 2.6, 1.8, a);
  g.restore();
  ov(g, 21, 15, 2.6, 2.2, c, 1.6);
  ov(g, 15, 23, 2, 1.8, c, 1.6);
};

const ticket: Shape = (g, c, a) => {
  g.save();
  g.rotate(-0.28);
  const tk = () => {
    g.beginPath();
    g.moveTo(-24, -13);
    g.lineTo(24, -13);
    for (let i = 0; i < 4; i++) {
      g.lineTo(20.6, -13 + i * 6.5 + 3.25);
      g.lineTo(24, -13 + (i + 1) * 6.5);
    }
    g.lineTo(-24, 13);
    for (let i = 0; i < 4; i++) {
      g.lineTo(-20.6, 13 - i * 6.5 - 3.25);
      g.lineTo(-24, 13 - (i + 1) * 6.5);
    }
    g.closePath();
  };
  tk();
  ink(g, c, LW);
  within(g, tk, () => {
    g.fillStyle = lighten(c, 0.28);
    g.fillRect(-25, -14, 50, 5);
    g.fillStyle = darken(c, 0.12);
    g.fillRect(9, -14, 17, 28);
  });
  const d = darken(c, 0.45);
  for (const y of [-9, -4.5, 0, 4.5, 9]) el(g, 9, y, 1.2, 1.2, d);
  // ô ca-rô đua
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 2; j++) {
      g.fillStyle = (i + j) % 2 ? "#ffffff" : OUTLINE;
      g.fillRect(-16 + i * 5.4, -5.4 + j * 5.4, 5.4, 5.4);
    }
  }
  roundRectPath(g, -16, -5.4, 10.8, 10.8, 1);
  ink(g, null, 1.6);
  ln(g, [-1.5, -3, 5, -3], d, 2);
  ln(g, [-1.5, 3, 3, 3], d, 2);
  starPath(g, 16, 0, 4.8, 2.1);
  ink(g, a, 1.4);
  tk();
  ink(g, null, LW);
  g.restore();
};

const MAT_SHAPES: Record<MatShape, Shape> = {
  meat, scale, pearl, stone, coal, ore, crystal, diamond, log, bark, drop, leaf, tablet, gem, jelly, dust, token, shield, boot, core, flask, biscuit, ticket,
};

/* ---------------------------------- cổ vật --------------------------------- */

const coin: Shape = (g, c) => {
  const d = darken(c, 0.4);
  ov(g, 2.4, 2.4, 22, 22, darken(c, 0.3), LW);
  ov(g, 0, 0, 22, 22, c, LW);
  ellipsePath(g, 0, 0, 17, 17);
  ink(g, null, 2, darken(c, 0.3));
  // mặt trời khắc nổi
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4;
    ln(g, [Math.cos(ang) * 9, Math.sin(ang) * 9, Math.cos(ang) * 13.4, Math.sin(ang) * 13.4], d, 2.4);
  }
  ov(g, 0, 0, 6, 6, lighten(c, 0.4), 2);
  ln(g, [14, -16, 9, -10, 12, -6], d, 1.8);
  el(g, -12, 11, 2.4, 1.6, "rgba(143,191,122,0.8)");
  g.beginPath();
  g.arc(0, 0, 19.4, Math.PI * 1.08, Math.PI * 1.44);
  ink(g, null, 2.6, WHITE);
};

const mask: Shape = (g, c) => {
  ov(g, -9, -21, 4, 7.6, lighten(c, 0.22), 2.4, -0.5);
  ov(g, 9, -21, 4, 7.6, lighten(c, 0.22), 2.4, 0.5);
  ov(g, 0, -23, 3.6, 6.4, lighten(c, 0.36), 2.4);
  const face = () => {
    g.beginPath();
    g.moveTo(-20, -14);
    g.quadraticCurveTo(0, -24, 20, -14);
    g.quadraticCurveTo(24, 6, 10, 20);
    g.quadraticCurveTo(0, 29, -10, 20);
    g.quadraticCurveTo(-24, 6, -20, -14);
    g.closePath();
  };
  face();
  ink(g, c, LW);
  within(g, face, () => {
    g.fillStyle = darken(c, 0.15);
    g.fillRect(3, -30, 24, 62);
    el(g, -13, -14, 5, 3, lighten(c, 0.34), -0.3);
  });
  const d = darken(c, 0.45);
  ln(g, [-18, -8, 18, -8], d, 2);
  ov(g, -9, -1, 6, 3.4, DARK, 2, 0.25);
  ov(g, 9, -1, 6, 3.4, DARK, 2, -0.25);
  ln(g, [0, -5, 0, 8], d, 2.4);
  box(g, -6, 13, 12, 4.6, 2, DARK, 1.8);
  for (const s of [-1, 1]) {
    ln(g, [s * 16, 6, s * 11, 8], PAPER, 2);
    ln(g, [s * 15, 11, s * 10, 13], PAPER, 2);
  }
  el(g, 0, -14, 2.6, 2.6, GOLD);
  face();
  ink(g, null, LW);
};

const vase: Shape = (g, c) => {
  const d = darken(c, 0.34);
  for (const s of [-1, 1]) ring(g, s * 12, -12, 6.4, 8, d, 2.6);
  const body = () => {
    g.beginPath();
    g.moveTo(-6, -24);
    g.lineTo(6, -24);
    g.lineTo(5, -15);
    g.bezierCurveTo(22, -8, 22, 14, 7, 22);
    g.lineTo(9, 27);
    g.lineTo(-9, 27);
    g.lineTo(-7, 22);
    g.bezierCurveTo(-22, 14, -22, -8, -5, -15);
    g.closePath();
  };
  body();
  ink(g, c, LW);
  within(g, body, () => {
    el(g, 16, 4, 9, 24, darken(c, 0.18));
    g.fillStyle = d;
    g.fillRect(-24, -7, 48, 9);
    ln(g, [-20, -1, -15, -5, -10, -1, -5, -5, 0, -1, 5, -5, 10, -1, 15, -5, 20, -1], lighten(c, 0.5), 1.8);
    el(g, -10, -11, 2.2, 3.4, WHITE, 0.2);
  });
  // giọt nước mắt khắc trên thân
  g.beginPath();
  g.moveTo(0, 5);
  g.quadraticCurveTo(5.4, 12, 0, 17);
  g.quadraticCurveTo(-5.4, 12, 0, 5);
  g.closePath();
  ink(g, "#ffffff", 1.8, d);
  ln(g, [-13, 10, -9, 15, -12, 19], d, 1.6);
  body();
  ink(g, null, LW);
  box(g, -9, -28.4, 18, 6, 2.6, lighten(c, 0.24), 2.6);
};

const compass: Shape = (g, c) => {
  const brass = "#d9a441";
  ring(g, 0, -24, 3.6, 3.6, brass, 2.4);
  ov(g, 0, 3, 22, 22, brass, LW);
  el(g, 6, 9, 20, 18, "rgba(120,70,20,0.2)");
  ov(g, 0, 3, 16.6, 16.6, lighten(c, 0.6), 2.4);
  const d = darken(c, 0.4);
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4;
    const r0 = i % 2 ? 13.4 : 11.6;
    ln(g, [Math.cos(ang) * r0, 3 + Math.sin(ang) * r0, Math.cos(ang) * 15, 3 + Math.sin(ang) * 15], d, 1.6);
  }
  starPath(g, 8.4, -5.6, 5, 1.9, 4);
  ink(g, c, 1.4);
  // kim chỉ về vết nứt
  g.save();
  g.translate(0, 3);
  g.rotate(0.98);
  pg(g, [0, -12.4, 3.8, 0, -3.8, 0], "#f0655f", 1.8);
  pg(g, [0, 12.4, 3.8, 0, -3.8, 0], "#fffaf0", 1.8);
  g.restore();
  el(g, 0, 3, 2.2, 2.2, OUTLINE);
  g.beginPath();
  g.arc(0, 3, 19.4, Math.PI * 1.08, Math.PI * 1.44);
  ink(g, null, 2.4, WHITE);
};

const idol: Shape = (g, c) => {
  const d = darken(c, 0.4);
  box(g, -16, 18, 32, 9.4, 3, darken(c, 0.26), LW);
  box(g, -13, -2, 26, 22, 8, c, LW);
  g.beginPath();
  g.arc(0, 9, 4.4, 0.4, Math.PI * 1.7);
  ink(g, null, 2, d);
  ln(g, [-13, 6, -6, 11], d, 2.4);
  ln(g, [13, 6, 6, 11], d, 2.4);
  for (const x of [-8, 0, 8]) pg(g, [x - 3.4, -23, x, -29.4, x + 3.4, -23], lighten(c, 0.3), 2.2);
  const head = () => ellipsePath(g, 0, -12, 17, 13.6);
  head();
  ink(g, c, LW);
  within(g, head, () => {
    g.fillStyle = darken(c, 0.22);
    g.fillRect(-18, -27, 36, 8.6);
    el(g, 12, -8, 8, 12, darken(c, 0.14));
    el(g, -9, -15, 4, 2.2, lighten(c, 0.4), -0.3);
  });
  for (const s of [-1, 1]) {
    g.beginPath();
    g.arc(s * 7, -10, 3.8, 0.15, Math.PI - 0.15);
    ink(g, null, 2.2);
    el(g, s * 11.4, -5, 2.4, 1.6, "rgba(240,120,90,0.6)");
  }
  ln(g, [-2.6, -3, 2.6, -3], OUTLINE, 2);
  el(g, 0, -21.4, 2.6, 2.4, "#7ee0ff");
  head();
  ink(g, null, LW);
};

const key: Shape = (g, c) => {
  const d = darken(c, 0.34);
  g.save();
  g.rotate(0.72);
  g.scale(0.94, 0.94);
  ov(g, -26, -4.6, 4, 4, c, 2.6);
  ov(g, -26, 4.6, 4, 4, c, 2.6);
  box(g, 12, 0, 5.4, 10.4, 1.6, c, 2.6);
  box(g, 19.4, 0, 5.4, 8, 1.6, c, 2.6);
  limb(g, -8, 0, 24, 0, 5, c, LW * 0.8);
  ring(g, -16, 0, 7.6, 7.6, c, 5.6);
  box(g, -7.4, -4.6, 4.4, 9.2, 1.6, darken(c, 0.2), 2.4);
  ln(g, [0, -1.6, 0, 1.6], d, 1.6);
  ln(g, [5, -1.6, 5, 1.6], d, 1.6);
  ln(g, [-2, -1, 10, -1], "rgba(255,255,255,0.7)", 1.4);
  g.beginPath();
  g.arc(-16, 0, 7.6, Math.PI * 1.1, Math.PI * 1.6);
  ink(g, null, 1.6, "rgba(255,255,255,0.8)");
  g.restore();
};

const crown: Shape = (g, c) => {
  const gold = "#d9a441";
  const d = darken(gold, 0.42);
  const pts = [-20, 21, -25, -7, -12, 5, 0, -18, 12, 5, 25, -7, 20, 21];
  g.save();
  g.translate(0, 1.4);
  polyPath(g, pts);
  ink(g, gold, LW);
  within(g, () => polyPath(g, pts), () => {
    facet(g, [0, -19, 12, 5, 26, -8, 21, 22, 0, 22], darken(gold, 0.14));
    g.fillStyle = darken(gold, 0.28);
    g.fillRect(-26, 13.4, 52, 9);
    el(g, -16, 3, 1.8, 5, "rgba(255,255,255,0.6)", 0.3);
  });
  ln(g, [-21, 13.4, 21, 13.4], d, 1.8);
  ln(g, [14, -1, 11, 4, 14, 8], d, 1.6);
  polyPath(g, pts);
  ink(g, null, LW);
  for (const [x, y, r] of [[-25, -8, 3.4], [0, -19, 4.2], [25, -8, 3.4]]) ov(g, x, y, r, r, lighten(gold, 0.35), 2.4);
  // dây gai xanh quấn quanh vương miện
  const vine = [-25, 8, -15, 3, -6, 9, 3, 3, 12, 9, 25, 4];
  for (const [x, y, dir] of [[-19, 5, -1], [-10, 7, 1], [-1, 5, -1], [8, 7, 1], [18, 6, -1]]) {
    pg(g, [x - 2.8, y, x + 0.8, y + dir * 6.6, x + 2.8, y], darken(c, 0.16), 1.8);
  }
  blobPath(g, vine, false, 0.5);
  ink(g, null, 6.4);
  blobPath(g, vine, false, 0.5);
  ink(g, null, 3.2, c);
  ov(g, -21.5, 12, 4.8, 2.6, lighten(c, 0.2), 1.8, -0.5);
  ov(g, 0, 17.4, 3, 3, "#f0655f", 1.8);
  el(g, -0.9, 16.5, 1, 0.9, WHITE);
  g.restore();
};

const horn: Shape = (g, c) => {
  const d = darken(c, 0.38);
  g.save();
  g.translate(-2, 2);
  g.scale(0.94, 0.94);
  const body = () => {
    g.beginPath();
    g.moveTo(-24, 14);
    g.quadraticCurveTo(6, 28, 24, 0);
    g.lineTo(12, -22);
    g.quadraticCurveTo(2, 6, -24, 10);
    g.closePath();
  };
  body();
  ink(g, c, LW);
  within(g, body, () => {
    el(g, 4, 22, 26, 8, darken(c, 0.18), -0.5);
    el(g, 2, 2, 12, 3, lighten(c, 0.4), -0.9);
  });
  limb(g, -9, 9, -6, 20, 3.4, GOLD, 2);
  limb(g, 3, 2.4, 10, 15.4, 3.4, GOLD, 2);
  ln(g, [-3, 12, 0, 9, 2, 13], d, 1.6);
  body();
  ink(g, null, LW);
  ov(g, 18, -11, 13, 5.4, DARK, 2.8, 1.07);
  ellipsePath(g, 18, -11, 13, 5.4, 1.07);
  ink(g, null, 1.4, lighten(c, 0.3));
  ov(g, -25, 12, 3, 4.2, GOLD, 2.4);
  // sóng âm vọng ra
  for (const r of [7, 12]) {
    g.beginPath();
    g.arc(21, -15, r, -1.35, -0.3);
    ink(g, null, 2.2, d);
  }
  g.restore();
};

const scroll: Shape = (g, c) => {
  const paper = () => roundRectPath(g, -17, -19, 34, 38, 2);
  paper();
  ink(g, PAPER, LW);
  within(g, paper, () => {
    g.fillStyle = "rgba(160,120,70,0.16)";
    g.fillRect(-18, -19, 36, 6);
    g.fillRect(8, -19, 10, 40);
  });
  // chòm sao
  const stars = [-9, -7, -2, -1, 5, -8, 10, 3, 1, 9, -8, 7];
  ln(g, stars, c, 1.6);
  for (let i = 0; i < stars.length; i += 2) el(g, stars[i], stars[i + 1], 2, 2, darken(c, 0.2));
  starPath(g, 5, -8, 4.6, 2);
  ink(g, c, 1.2);
  for (const y of [-25, 16]) {
    box(g, -22, y, 44, 9, 4.5, "#fff0cf", LW);
    g.fillStyle = "rgba(160,120,70,0.2)";
    g.fillRect(-18, y + 5, 36, 2.4);
    ov(g, -22, y + 4.5, 3, 4.6, c, 2.4);
    ov(g, 22, y + 4.5, 3, 4.6, c, 2.4);
  }
};

const lamp: Shape = (g, c) => {
  const bronze = "#b9803f";
  g.save();
  g.translate(-1.5, 3.6);
  g.scale(0.94, 0.94);
  ring(g, -19, -1, 6, 8, bronze, 2.8);
  pg(g, [-10, 13, 6, 13, 10, 21, -14, 21], darken(bronze, 0.16), 2.8);
  const body = () => {
    g.beginPath();
    g.moveTo(-16, -4);
    g.quadraticCurveTo(0, -12, 12, -4);
    g.quadraticCurveTo(20, -2, 26, -10);
    g.lineTo(29, -6);
    g.quadraticCurveTo(22, 8, 8, 12);
    g.quadraticCurveTo(-4, 16, -14, 10);
    g.quadraticCurveTo(-20, 4, -16, -4);
    g.closePath();
  };
  body();
  ink(g, bronze, LW);
  within(g, body, () => {
    el(g, 0, 14, 22, 6, darken(bronze, 0.22));
    el(g, -6, -5, 9, 2.4, lighten(bronze, 0.4), -0.1);
    ln(g, [-13, 3, -8, 7, -3, 3, 2, 7, 7, 3], darken(bronze, 0.4), 1.6);
  });
  body();
  ink(g, null, LW);
  ov(g, -2, -9, 9, 3.8, lighten(bronze, 0.22), 2.6);
  ov(g, -2, -14, 2.8, 2.8, GOLD, 2);
  // tàn lửa ở vòi đèn
  g.beginPath();
  g.moveTo(27.5, -8);
  g.quadraticCurveTo(20, -17, 27, -28);
  g.quadraticCurveTo(35, -17, 27.5, -8);
  g.closePath();
  ink(g, c, 2.4);
  g.beginPath();
  g.moveTo(27.5, -10);
  g.quadraticCurveTo(24, -15, 27.2, -20);
  g.quadraticCurveTo(31, -15, 27.5, -10);
  g.closePath();
  g.fillStyle = lighten(c, 0.6);
  g.fill();
  ov(g, 17, -22, 1.8, 1.8, c, 1.2);
  ov(g, 12, -28, 1.4, 1.4, c, 1.2);
  g.restore();
};

const gear: Shape = (g, c) => {
  const d = darken(c, 0.36);
  for (let i = 0; i < 8; i++) {
    g.save();
    g.rotate((i * Math.PI) / 4);
    box(g, -4.6, -26.4, 9.2, 10, 2, c, LW * 0.85);
    g.restore();
  }
  const disc = () => ellipsePath(g, 0, 0, 19, 19);
  disc();
  ink(g, c, LW);
  within(g, disc, () => el(g, 8, 10, 15, 13, darken(c, 0.14)));
  ellipsePath(g, 0, 0, 14.4, 14.4);
  ink(g, null, 2, d);
  ov(g, 0, 0, 10.4, 10.4, lighten(c, 0.5), 2.2);
  for (let i = 0; i < 4; i++) el(g, Math.cos((i * Math.PI) / 2) * 7.6, Math.sin((i * Math.PI) / 2) * 7.6, 1.1, 1.1, d);
  ln(g, [0, 0, 0, -6.4], OUTLINE, 2.2);
  ln(g, [0, 0, 4.6, 2.8], OUTLINE, 2.2);
  el(g, 0, 0, 1.8, 1.8, OUTLINE);
  g.beginPath();
  g.arc(0, 0, 16.6, Math.PI * 1.08, Math.PI * 1.42);
  ink(g, null, 2.2, WHITE);
};

const egg: Shape = (g, c) => {
  const e = () => {
    g.beginPath();
    g.moveTo(0, -27);
    g.bezierCurveTo(13, -27, 19, -6, 19, 4);
    g.bezierCurveTo(19, 16, 10, 22, 0, 22);
    g.bezierCurveTo(-10, 22, -19, 16, -19, 4);
    g.bezierCurveTo(-19, -6, -13, -27, 0, -27);
    g.closePath();
  };
  e();
  ink(g, c, LW);
  within(g, e, () => {
    el(g, 6, 19, 22, 10, darken(c, 0.16));
    ln(g, [-20, 5, -14, 0, -8, 5, -2, 0, 4, 5, 10, 0, 16, 5, 22, 0], lighten(c, 0.55), 3);
    for (const x of [-12, -4, 4, 12]) el(g, x, -6, 1.8, 1.8, "rgba(255,255,255,0.85)");
    el(g, 0, -16, 5, 5, "#fff3c9");
    el(g, 2.4, -17, 4.2, 4.2, c);
    for (const x of [-9, 0, 9]) el(g, x, 12, 1.6, 1.6, darken(c, 0.3));
  });
  e();
  ink(g, null, LW);
  el(g, -10, -13, 2.6, 6, WHITE, 0.4);
  // tổ rơm
  g.beginPath();
  g.moveTo(-21, 17);
  g.quadraticCurveTo(0, 25, 21, 17);
  g.quadraticCurveTo(18, 29.4, 0, 29.4);
  g.quadraticCurveTo(-18, 29.4, -21, 17);
  g.closePath();
  ink(g, CORK, 2.6);
  ln(g, [-12, 23, -4, 25.4], darken(CORK, 0.3), 1.6);
  ln(g, [4, 26, 13, 23], darken(CORK, 0.3), 1.6);
  twinkle(g, 19, -19, 5.4);
  twinkle(g, -21, -6, 3.8);
};

const RELIC_SHAPES: Record<RelicDef["shape"], Shape> = { coin, mask, vase, compass, idol, key, crown, horn, scroll, lamp, gear, egg };

/* --------------------------------- API vẽ ---------------------------------- */

function frame(ctx: Ctx, cx: number, cy: number, size: number, paint: (g: Ctx) => void) {
  const s = size / 64;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  paint(ctx);
  ctx.restore();
}

/** Vẽ icon nguyên liệu `id` tâm (cx, cy), nằm gọn trong ô vuông cạnh `size`. */
export function drawMatIcon(ctx: Ctx, id: MatId, cx: number, cy: number, size: number) {
  const def = MAT_BY_ID[id];
  if (!def) return;
  frame(ctx, cx, cy, size, (g) => (MAT_SHAPES[def.shape] ?? stone)(g, def.color, def.accent, id));
}

/** Vẽ icon cổ vật. */
export function drawRelicIcon(ctx: Ctx, id: string, cx: number, cy: number, size: number) {
  const def = RELIC_BY_ID[id];
  const c = def?.color ?? "#cfd8e6";
  frame(ctx, cx, cy, size, (g) => ((def && RELIC_SHAPES[def.shape]) ?? coin)(g, c, lighten(c, 0.5), id));
}

/** Vẽ bình thuốc. */
export function drawPotionIcon(ctx: Ctx, id: PotionId, cx: number, cy: number, size: number) {
  const c = POTION_INFO[id]?.color ?? "#ff6b7a";
  frame(ctx, cx, cy, size, (g) => {
    box(g, -5, -29.4, 10, 8.4, 2.6, CORK, 2.6);
    const body = () => {
      g.beginPath();
      g.moveTo(-5.5, -19);
      g.lineTo(-5.5, -11);
      g.quadraticCurveTo(-23, -4, -21, 10);
      g.quadraticCurveTo(-19, 26.4, 0, 26.4);
      g.quadraticCurveTo(19, 26.4, 21, 10);
      g.quadraticCurveTo(23, -4, 5.5, -11);
      g.lineTo(5.5, -19);
      g.closePath();
    };
    body();
    ink(g, lighten(c, 0.66), LW);
    within(g, body, () => {
      g.fillStyle = c;
      g.fillRect(-24, -3, 48, 31);
      el(g, 0, 27, 22, 9, darken(c, 0.18));
      el(g, 0, -3, 16.4, 3.2, lighten(c, 0.4));
      el(g, 12, 6, 2.4, 2.4, lighten(c, 0.6));
      el(g, 15, 13, 1.6, 1.6, lighten(c, 0.6));
      el(g, 3, -9, 1.6, 1.6, lighten(c, 0.3));
    });
    body();
    ink(g, null, LW);
    box(g, -8, -23, 16, 5.4, 2.2, lighten(c, 0.5), 2.4);
    // nhãn có biểu tượng riêng từng loại
    box(g, -10, 3, 20, 16, 3, "#fff6e0", 2);
    const d = darken(c, 0.2);
    if (id === "hp") {
      heartPath(g, 0, 11, 5.4);
    } else if (id === "atk") {
      g.beginPath();
      g.moveTo(0, 4.6);
      g.quadraticCurveTo(7, 10, 4, 15);
      g.quadraticCurveTo(0, 18.4, -4, 15);
      g.quadraticCurveTo(-7, 10, 0, 4.6);
      g.closePath();
    } else if (id === "def") {
      g.beginPath();
      g.moveTo(-5, 5.6);
      g.lineTo(5, 5.6);
      g.lineTo(5, 11);
      g.quadraticCurveTo(4.4, 15, 0, 17.4);
      g.quadraticCurveTo(-4.4, 15, -5, 11);
      g.closePath();
    } else {
      starPath(g, 0, 11.4, 6, 2.7);
    }
    g.fillStyle = d;
    g.fill();
    el(g, -14, 1, 2.2, 7, WHITE, 0.35);
    twinkle(g, 17, -16, 5);
  });
}

/* --------------------------------- dataURL --------------------------------- */

const cache = new Map<string, string>();

function bake(key: string, size: number, paint: (g: Ctx, s: number) => void) {
  let u = cache.get(key);
  if (!u) {
    const [c, g] = makeCanvas(size * 2, size * 2);
    paint(g, size * 2);
    u = c.toDataURL();
    cache.set(key, u);
  }
  return u;
}

export const matIconUrl = (id: MatId, size = 56) => bake(`m:${id}:${size}`, size, (g, s) => drawMatIcon(g, id, s / 2, s / 2, s));
export const relicIconUrl = (id: string, size = 72) => bake(`r:${id}:${size}`, size, (g, s) => drawRelicIcon(g, id, s / 2, s / 2, s));
export const potionIconUrl = (id: PotionId, size = 56) => bake(`p:${id}:${size}`, size, (g, s) => drawPotionIcon(g, id, s / 2, s / 2, s));
