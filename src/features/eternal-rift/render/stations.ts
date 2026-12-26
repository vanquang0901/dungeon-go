/**
 * Các trạm của Rift Haven (sảnh chờ mở rộng). Mỗi trạm là một cụm đạo cụ vẽ thủ
 * tục quanh điểm neo mặt đất (0,0), +y hướng xuống. `paintStation` vẽ phần tĩnh
 * để renderer nướng vào canvas đệm; `paintStationFx` vẽ phần động đè mỗi frame.
 * Phong cách: khối bo tròn, viền nâu ấm, tô phẳng + một lớp bóng + một lớp sáng.
 */

import { TAU } from "../core/math";
import { alpha, blobPath, type Ctx, darken, drawGlow, ellipsePath, ink, lighten, limb, OUTLINE, polyPath, roundRectPath, sparkle, starPath } from "./draw";

export type StationKind =
  | "fishing" | "mining" | "dig" | "woodcut" | "slime" | "archery" | "sword" | "dodge"
  | "forge" | "alchemy" | "rune" | "petrace"
  | "board" | "expedition" | "journal" | "runes";

export interface StationArt {
  /** Kích thước khung vẽ (px) và vị trí điểm neo mặt đất trong khung. Hình nằm trọn trong x ∈ [−ax, w−ax], y ∈ [−ay, h−ay]. */
  w: number;
  h: number;
  ax: number;
  ay: number;
  /** Bán kính va chạm trên mặt đất (đơn vị thế giới ≈ px ngang). */
  r: number;
}

export const STATION_ART: Record<StationKind, StationArt> = {
  fishing: { w: 296, h: 202, ax: 200, ay: 158, r: 48 },
  mining: { w: 288, h: 214, ax: 144, ay: 176, r: 96 },
  dig: { w: 280, h: 176, ax: 140, ay: 134, r: 96 },
  woodcut: { w: 298, h: 196, ax: 138, ay: 156, r: 80 },
  slime: { w: 286, h: 196, ax: 142, ay: 150, r: 106 },
  archery: { w: 266, h: 208, ax: 134, ay: 170, r: 84 },
  sword: { w: 260, h: 200, ax: 126, ay: 148, r: 88 },
  dodge: { w: 260, h: 256, ax: 130, ay: 226, r: 84 },
  forge: { w: 298, h: 266, ax: 146, ay: 236, r: 92 },
  alchemy: { w: 294, h: 204, ax: 146, ay: 176, r: 86 },
  rune: { w: 278, h: 186, ax: 140, ay: 158, r: 84 },
  petrace: { w: 296, h: 202, ax: 148, ay: 166, r: 80 },
  board: { w: 260, h: 246, ax: 128, ay: 226, r: 76 },
  expedition: { w: 310, h: 244, ax: 160, ay: 204, r: 104 },
  journal: { w: 238, h: 194, ax: 118, ay: 168, r: 62 },
  runes: { w: 192, h: 266, ax: 96, ay: 234, r: 60 },
};

export const STATION_KINDS = Object.keys(STATION_ART) as StationKind[];

/* -------------------------------- bảng màu -------------------------------- */

const W1 = "#b0703f";
const W2 = "#c98a4a";
const W3 = "#8f5530";
const W4 = "#8a5a3c";
const CUT = "#edc892";
const CUT_D = "#c99a62";
const ST = "#b7b1c6";
const ST_L = "#d8d3e3";
const ST_D = "#938ca8";
const ST_DD = "#7d7694";
const METAL = "#8f95a8";
const METAL_L = "#c3c8d6";
const METAL_D = "#6d7388";
const GOLD = "#f2c14e";
const GOLD_L = "#ffe58a";
const CREAM = "#fbe9c9";
const PAPER = "#fff6e0";
const RED = "#f0655f";
const TEAL = "#5cc4b6";
const GRASS = "#7fbf5c";
const MOSS = "#8fd06c";
const SAND = "#ecd9a6";
const SAND_D = "#c9a96a";
const STRAW = "#e8c877";
const DARK = "#3f2a3c";
const ROPE = "#e8d6a8";
const WHITE = "#fff6e6";

/* ------------------------------ nét vẽ cơ bản ----------------------------- */

function box(g: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string, lw = 3) {
  roundRectPath(g, x, y, w, h, r);
  ink(g, fill, lw);
}

function oval(g: Ctx, x: number, y: number, rx: number, ry: number, fill: string, lw = 3, rot = 0) {
  ellipsePath(g, x, y, rx, ry, rot);
  ink(g, fill, lw);
}

function poly(g: Ctx, pts: number[], fill: string, lw = 3) {
  polyPath(g, pts);
  ink(g, fill, lw);
}

function blob(g: Ctx, pts: number[], fill: string, lw = 3, tension = 0.45) {
  blobPath(g, pts, true, tension);
  ink(g, fill, lw);
}

/** Đường gấp khúc hở, chỉ có nét. */
function seg(g: Ctx, pts: number[], col: string, lw: number) {
  polyPath(g, pts, false);
  ink(g, null, lw, col);
}

function curve(g: Ctx, x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, col: string, lw: number) {
  g.beginPath();
  g.moveTo(x0, y0);
  g.quadraticCurveTo(cx, cy, x1, y1);
  ink(g, null, lw, col);
}

/** Elip tô đặc không viền (mảng bóng, mảng sáng, chấm). */
function fillEl(g: Ctx, x: number, y: number, rx: number, ry: number, col: string, rot = 0) {
  ellipsePath(g, x, y, rx, ry, rot);
  g.fillStyle = col;
  g.fill();
}

/** Vẽ `paint` chỉ bên trong hình `shape` (dùng cho lớp bóng / lớp sáng). */
function within(g: Ctx, shape: () => void, paint: () => void) {
  g.save();
  shape();
  g.clip();
  paint();
  g.restore();
}

/** Dây thừng cong có viền. */
function rope(g: Ctx, x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, col = ROPE, w = 2.2) {
  g.beginPath();
  g.moveTo(x0, y0);
  g.quadraticCurveTo(cx, cy, x1, y1);
  g.lineCap = "round";
  g.strokeStyle = OUTLINE;
  g.lineWidth = w + 2.4;
  g.stroke();
  g.strokeStyle = col;
  g.lineWidth = w;
  g.stroke();
}

function quadAt(x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, u: number): [number, number] {
  const v = 1 - u;
  return [v * v * x0 + 2 * v * u * cx + u * u * x1, v * v * y0 + 2 * v * u * cy + u * u * y1];
}

/* ------------------------------ đạo cụ dùng chung -------------------------- */

/** Cột gỗ đứng, đáy giữa tại (x, y). */
function post(g: Ctx, x: number, y: number, h: number, w = 10, col = W4) {
  box(g, x - w / 2, y - h, w, h, Math.min(4, w / 2), col, 2.8);
  g.fillStyle = darken(col, 0.2);
  g.fillRect(x + w * 0.12, y - h + 2.5, w * 0.38 - 1.4, h - 5);
}

/** Tảng đá nhỏ, đáy giữa tại (x, y). */
function rock(g: Ctx, x: number, y: number, rx: number, ry: number, col = ST) {
  const pts = [x - rx, y - ry * 0.1, x - rx * 0.86, y - ry * 0.7, x - rx * 0.3, y - ry, x + rx * 0.44, y - ry * 0.92, x + rx * 0.96, y - ry * 0.44, x + rx * 0.9, y + ry * 0.06, x, y + ry * 0.2];
  blob(g, pts, col, 2.6, 0.42);
  within(g, () => blobPath(g, pts, true, 0.42), () => {
    fillEl(g, x + rx * 0.5, y + ry * 0.1, rx * 0.7, ry * 0.5, darken(col, 0.18));
    fillEl(g, x - rx * 0.3, y - ry * 0.7, rx * 0.42, ry * 0.2, lighten(col, 0.4), -0.2);
  });
}

/** Thùng gỗ vuông, đáy giữa tại (x, y). */
function crate(g: Ctx, x: number, y: number, w: number, h: number, col = W2) {
  box(g, x - w / 2, y - h, w, h, 3, col, 2.8);
  g.fillStyle = darken(col, 0.16);
  g.fillRect(x - w / 2 + 1.5, y - h * 0.4, w - 3, h * 0.4 - 1.5);
  seg(g, [x - w / 2 + 5, y - h + 6, x + w / 2 - 5, y - 6], darken(col, 0.3), 2.2);
  box(g, x - w / 2, y - h, w, 6, 2, lighten(col, 0.22), 2.4);
  box(g, x - w / 2, y - 6, w, 6, 2, darken(col, 0.08), 2.4);
}

/** Thùng tròn có đai sắt, đáy giữa tại (x, y). */
function barrel(g: Ctx, x: number, y: number, w: number, h: number, col = W1) {
  const shape = () => {
    g.beginPath();
    g.moveTo(x - w * 0.42, y);
    g.quadraticCurveTo(x - w * 0.58, y - h / 2, x - w * 0.42, y - h);
    g.lineTo(x + w * 0.42, y - h);
    g.quadraticCurveTo(x + w * 0.58, y - h / 2, x + w * 0.42, y);
    g.quadraticCurveTo(x, y + w * 0.14, x - w * 0.42, y);
    g.closePath();
  };
  shape();
  ink(g, col, 2.8);
  within(g, shape, () => {
    g.fillStyle = darken(col, 0.2);
    g.fillRect(x + w * 0.16, y - h, w * 0.5, h + 8);
    g.fillStyle = lighten(col, 0.22);
    g.fillRect(x - w * 0.34, y - h, w * 0.1, h + 8);
    g.fillStyle = METAL;
    g.fillRect(x - w, y - h * 0.8, w * 2, 4.4);
    g.fillRect(x - w, y - h * 0.26, w * 2, 4.4);
  });
  shape();
  ink(g, null, 2.8);
  oval(g, x, y - h, w * 0.42, w * 0.13, lighten(col, 0.3), 2.4);
}

/** Bụi cỏ nhỏ che chân đạo cụ cho ăn vào nền. */
function tuft(g: Ctx, x: number, y: number, s = 1) {
  const blades = [-6, 9, -3.5, 0, 14, 0.5, 6, 10, 4];
  for (let i = 0; i < blades.length; i += 3) {
    const bx = x + blades[i] * s;
    const h = blades[i + 1] * s;
    const lean = blades[i + 2] * s;
    g.beginPath();
    g.moveTo(bx - 2.8 * s, y);
    g.quadraticCurveTo(bx + lean * 0.3, y - h * 0.6, bx + lean, y - h);
    g.quadraticCurveTo(bx + lean * 0.5 + 2 * s, y - h * 0.5, bx + 2.8 * s, y);
    g.closePath();
    g.fillStyle = i === 3 ? GRASS : darken(GRASS, 0.14);
    g.fill();
  }
}

function flower(g: Ctx, x: number, y: number, col: string) {
  seg(g, [x, y, x + 1, y - 9], "#5ea04e", 2);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    fillEl(g, x + 1 + Math.cos(a) * 3, y - 10 + Math.sin(a) * 3, 2.6, 2.6, col);
  }
  fillEl(g, x + 1, y - 10, 2, 2, GOLD);
}

/** Đèn lồng treo, móc tại (x, y). Tâm sáng ở (x, y + 19s). */
function lantern(g: Ctx, x: number, y: number, s = 1) {
  seg(g, [x, y, x, y + 6 * s], OUTLINE, 2);
  box(g, x - 8 * s, y + 9 * s, 16 * s, 20 * s, 4 * s, "#ffe9a0", 2.4);
  box(g, x - 10 * s, y + 5 * s, 20 * s, 6 * s, 2.5 * s, W2, 2.2);
  box(g, x - 10 * s, y + 27 * s, 20 * s, 5 * s, 2 * s, W2, 2.2);
  fillEl(g, x, y + 19 * s, 3.4 * s, 6 * s, "#fff9dc");
}

/** Viên ngọc nhỏ nhiều mặt. */
function gem(g: Ctx, x: number, y: number, s: number, col: string) {
  poly(g, [x, y - s, x + s * 0.85, y - s * 0.25, x + s * 0.5, y + s * 0.8, x - s * 0.5, y + s * 0.8, x - s * 0.85, y - s * 0.25], col, 2);
  g.beginPath();
  g.moveTo(x, y - s);
  g.lineTo(x - s * 0.85, y - s * 0.25);
  g.lineTo(x - s * 0.1, y - s * 0.1);
  g.closePath();
  g.fillStyle = lighten(col, 0.6);
  g.fill();
}

/** Dải vạch cảnh báo vàng đen. */
function hazard(g: Ctx, x: number, y: number, w: number, h: number, r = 3) {
  roundRectPath(g, x, y, w, h, r);
  g.fillStyle = GOLD;
  g.fill();
  within(g, () => roundRectPath(g, x, y, w, h, r), () => {
    g.fillStyle = DARK;
    for (let i = -h; i < w; i += 18) {
      g.beginPath();
      g.moveTo(x + i, y + h);
      g.lineTo(x + i + 9, y + h);
      g.lineTo(x + i + 9 + h, y);
      g.lineTo(x + i + h, y);
      g.closePath();
      g.fill();
    }
  });
  roundRectPath(g, x, y, w, h, r);
  ink(g, null, 2.4);
}

/** Bánh xe gỗ nan hoa. */
function wheel(g: Ctx, x: number, y: number, r: number) {
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI + 0.3;
    const dx = Math.cos(a) * r * 0.8;
    const dy = Math.sin(a) * r * 0.8;
    limb(g, x - dx, y - dy, x + dx, y + dy, 2.6, W2, 1.6);
  }
  g.beginPath();
  g.arc(x, y, r * 0.86, 0, TAU);
  g.strokeStyle = OUTLINE;
  g.lineWidth = r * 0.26 + 5;
  g.stroke();
  g.strokeStyle = W3;
  g.lineWidth = r * 0.26;
  g.stroke();
  oval(g, x, y, r * 0.24, r * 0.24, METAL_L, 2.2);
}

/** Bia bắn tròn đỏ trắng trên đệm rơm. */
function target(g: Ctx, x: number, y: number, r: number) {
  oval(g, x, y, r + 5, r + 5, STRAW, 3);
  const rings: [number, string][] = [[1, WHITE], [0.78, RED], [0.56, WHITE], [0.35, RED], [0.15, GOLD]];
  for (const [k, col] of rings) fillEl(g, x, y, r * k, r * k, col);
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  ink(g, null, 2.2);
  within(g, () => ellipsePath(g, x, y, r + 5, r + 5), () => fillEl(g, x + r * 0.6, y + r * 0.66, r, r * 0.9, "rgba(59,31,43,0.14)"));
  g.beginPath();
  g.arc(x, y, r + 1.5, Math.PI * 1.08, Math.PI * 1.42);
  ink(g, null, 2.4, "rgba(255,255,255,0.75)");
}

/** Mũi tên: đầu cắm tại (x0, y0), đuôi lông tại (x1, y1). */
function arrow(g: Ctx, x0: number, y0: number, x1: number, y1: number, col: string) {
  limb(g, x0, y0, x1, y1, 2, CUT, 1.4);
  g.save();
  g.translate(x1, y1);
  g.rotate(Math.atan2(y1 - y0, x1 - x0));
  poly(g, [-9, 0, -5, -4.5, 2, -4.5, 0, 0, 2, 4.5, -5, 4.5], col, 1.6);
  g.restore();
}

/** Lọ thuốc nhỏ, đáy giữa tại (x, y). kind: 0 bình cầu, 1 ống cao, 2 bình tam giác. */
function bottle(g: Ctx, x: number, y: number, kind: number, col: string, s = 1) {
  const shape = () => {
    if (kind === 1) {
      roundRectPath(g, x - 5.5 * s, y - 22 * s, 11 * s, 22 * s, 4 * s);
      return;
    }
    g.beginPath();
    if (kind === 0) {
      g.arc(x, y - 9 * s, 9 * s, -Math.PI / 2 + 0.36, Math.PI * 1.5 - 0.36);
      g.lineTo(x - 3.2 * s, y - 25 * s);
      g.lineTo(x + 3.2 * s, y - 25 * s);
    } else {
      g.moveTo(x - 10 * s, y);
      g.lineTo(x + 10 * s, y);
      g.lineTo(x + 3.2 * s, y - 15 * s);
      g.lineTo(x + 3.2 * s, y - 24 * s);
      g.lineTo(x - 3.2 * s, y - 24 * s);
      g.lineTo(x - 3.2 * s, y - 15 * s);
    }
    g.closePath();
  };
  shape();
  ink(g, lighten(col, 0.62), 2.2);
  within(g, shape, () => {
    g.fillStyle = col;
    g.fillRect(x - 12 * s, y - (kind === 1 ? 15 : 11) * s, 24 * s, 18 * s);
  });
  shape();
  ink(g, null, 2.2);
  const top = kind === 1 ? 22 : kind === 0 ? 25 : 24;
  box(g, x - 4 * s, y - (top + 4) * s, 8 * s, 5.5 * s, 2, CUT_D, 1.8);
  fillEl(g, x - 3.4 * s, y - 7 * s, 1.3 * s, 3.4 * s, "rgba(255,255,255,0.8)", 0.3);
}

/** Tờ giấy ghim trên bảng, ghim tại (x, y). mark: 0 chấm than, 1 slime, 2 sao, 3 dấu sáp. */
function paper(g: Ctx, x: number, y: number, w: number, h: number, rot: number, col: string, pin: string, mark: number) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  box(g, -w / 2, 0, w, h, 2, col, 2.2);
  g.beginPath();
  for (let i = 0; i < 3; i++) {
    const ly = h * 0.46 + i * h * 0.16;
    g.moveTo(-w / 2 + 4, ly);
    g.lineTo(w / 2 - (i === 2 ? w * 0.4 : 4), ly);
  }
  ink(g, null, 1.5, "#b9a58a");
  if (mark === 0) {
    seg(g, [-w / 2 + 7, 8, -w / 2 + 7, h * 0.26], RED, 2.6);
    fillEl(g, -w / 2 + 7, h * 0.36, 1.7, 1.7, RED);
  } else if (mark === 1) {
    g.beginPath();
    g.arc(0, h * 0.34, 6, Math.PI, 0);
    g.closePath();
    ink(g, "#8fe08a", 1.6);
  } else if (mark === 2) {
    starPath(g, w / 2 - 8, h * 0.24, 5.4, 2.4);
    ink(g, GOLD, 1.4);
  } else {
    oval(g, w / 2 - 7, h - 7, 4, 4, RED, 1.4);
  }
  fillEl(g, 0, 3, 3, 3, OUTLINE);
  fillEl(g, 0, 3, 1.8, 1.8, pin);
  g.restore();
}

function heartPath(g: Ctx, x: number, y: number, s: number) {
  g.beginPath();
  g.moveTo(x, y + s * 0.9);
  g.bezierCurveTo(x - s * 1.4, y + s * 0.05, x - s * 0.9, y - s * 0.95, x, y - s * 0.3);
  g.bezierCurveTo(x + s * 0.9, y - s * 0.95, x + s * 1.4, y + s * 0.05, x, y + s * 0.9);
  g.closePath();
}

/** Nét của 6 ký tự cổ ngữ (ᚠ ᚢ ᚱ ᛉ ᚷ ᛟ), tâm (x, y), nửa chiều cao s. */
function glyphPath(g: Ctx, i: number, x: number, y: number, s: number) {
  const L = (pts: number[]) => {
    g.moveTo(x + pts[0] * s, y + pts[1] * s);
    for (let k = 2; k < pts.length; k += 2) g.lineTo(x + pts[k] * s, y + pts[k + 1] * s);
  };
  g.beginPath();
  switch (i % 6) {
    case 0:
      L([-0.35, 1, -0.35, -1]);
      L([-0.35, -0.2, 0.5, -0.8]);
      L([-0.35, 0.35, 0.5, -0.25]);
      break;
    case 1:
      L([-0.45, 1, -0.45, -1, 0.45, -0.3, 0.45, 1]);
      break;
    case 2:
      L([-0.4, 1, -0.4, -1, 0.45, -0.5, -0.4, 0, 0.5, 1]);
      break;
    case 3:
      L([0, 1, 0, -1]);
      L([-0.6, -1, 0, -0.1, 0.6, -1]);
      break;
    case 4:
      L([-0.6, -1, 0.6, 1]);
      L([0.6, -1, -0.6, 1]);
      break;
    default:
      L([-0.55, 1, 0.55, -0.25, 0, -1, -0.55, -0.25, 0.55, 1]);
  }
}

/** Khắc một ký tự nhỏ màu đá tối. */
function glyphStroke(g: Ctx, i: number, x: number, y: number, s: number) {
  glyphPath(g, i, x, y, s);
  ink(g, null, 1.8, ST_DD);
}

/* ------------------------------ hiệu ứng dùng chung ------------------------ */

function glow(g: Ctx, x: number, y: number, r: number, col: string, a: number) {
  g.save();
  g.globalCompositeOperation = "lighter";
  drawGlow(g, x, y, r, col, a);
  g.restore();
}

/** Ngọn lửa nhiều lớp, đáy giữa tại (x, y). */
function flame(g: Ctx, x: number, y: number, w: number, h: number, t: number, ph = 0, layers = 3, outline = true) {
  const cols = ["#ff8a3c", "#ffc24a", "#fff3b0"];
  const ks = [1, 0.66, 0.36];
  const hs = [1, 0.7, 0.42];
  for (let i = 0; i < layers; i++) {
    const ww = w * ks[i];
    const hh = h * hs[i];
    const p = ph + i * 1.3;
    const k = Math.sin(t * 8 + p) * 0.12;
    const k2 = Math.sin(t * 13 + p * 2) * 0.1;
    g.beginPath();
    g.moveTo(x - ww, y);
    g.quadraticCurveTo(x - ww * (1.1 + k2), y - hh * 0.5, x + ww * k * 2, y - hh * (1 + k));
    g.quadraticCurveTo(x + ww * (1.1 - k2), y - hh * 0.5, x + ww, y);
    g.quadraticCurveTo(x, y + ww * 0.4, x - ww, y);
    g.closePath();
    ink(g, cols[i], i === 0 && outline ? 2.2 : 0);
  }
}

/** Cờ bay gắn vào cột tại (x, y). tip: 0 chữ nhật, 1 tam giác, 2 đuôi nheo. dir: 1 bay sang phải, -1 sang trái. */
function flag(g: Ctx, x: number, y: number, len: number, hgt: number, col: string, t: number, tip = 0, dir = 1) {
  const n = 5;
  const wave = (i: number) => Math.sin(t * 5.2 - i * 1.15) * hgt * 0.17 * (i / n);
  const taper = (i: number) => (tip === 1 ? (hgt / 2) * (i / n) : 0);
  g.beginPath();
  g.moveTo(x, y);
  for (let i = 1; i <= n; i++) g.lineTo(x + (dir * len * i) / n, y + wave(i) + taper(i));
  if (tip === 2) g.lineTo(x + dir * len * 0.76, y + hgt / 2 + wave(n - 1));
  for (let i = n; i >= 1; i--) g.lineTo(x + (dir * len * i) / n, y + hgt + wave(i) - taper(i));
  g.lineTo(x, y + hgt);
  g.closePath();
  ink(g, col, 2.4);
}

/* ================================ CÂU CÁ =================================== */
// Cầu gỗ vươn sang TRÁI (ra hồ), cụm trên bờ nằm quanh điểm neo.

function paintFishing(g: Ctx) {
  // lau sậy sau chân cầu
  const reeds: [number, number][] = [[-52, -46], [-44, -58], [-36, -42]];
  for (const [x, top] of reeds) {
    seg(g, [x, -8, x + 1, top + 8], "#5ea04e", 2.4);
    limb(g, x + 1, top + 9, x + 1, top, 4.2, W3, 1.6);
  }
  // cọc sau + chân khuất
  post(g, -150, -10, 22, 8, W3);
  post(g, -96, -10, 18, 8, W3);
  post(g, -58, 32, 22, 8, W3);
  // mặt cầu
  poly(g, [-158, -16, -44, -16, -40, 8, -164, 8], "#e2b47c", 3);
  for (let i = 1; i < 8; i++) seg(g, [-158 + i * 14.25, -14.5, -164 + i * 15.5, 6.5], CUT_D, 2);
  g.fillStyle = "rgba(255,255,255,0.28)";
  g.fillRect(-150, -13, 96, 3);
  poly(g, [-164, 8, -40, 8, -40, 17, -164, 17], W3, 3);
  // cọc trước cắm xuống nước
  post(g, -160, 34, 56, 10, W4);
  post(g, -100, 34, 42, 9, W4);
  box(g, -166.5, -10, 13, 7, 3, ROPE, 2);
  curve(g, -170, 34, -160, 39, -150, 34, "rgba(255,255,255,0.8)", 2);
  curve(g, -109, 34, -100, 38, -91, 34, "rgba(255,255,255,0.8)", 2);
  // cần câu cắm ở đầu cầu
  box(g, -150, -15, 9, 11, 2, W3, 2);
  limb(g, -145, -6, -174, -86, 2.6, W2, 1.8);
  oval(g, -148, -20, 3.8, 3.8, METAL_L, 1.8);

  // cổng treo biển cá
  post(g, -33, 2, 130, 11, W4);
  post(g, 33, 2, 130, 11, W4);
  box(g, -66, -131, 118, 13, 5, W1, 3);
  seg(g, [-56, -124, -30, -124], W3, 2);
  seg(g, [8, -125, 40, -125], W3, 2);
  seg(g, [-17, -118, -17, -101], OUTLINE, 2);
  seg(g, [15, -118, 15, -99], OUTLINE, 2);
  // biển gỗ hình con cá (đầu quay ra hồ)
  poly(g, [20, -86, 38, -101, 33, -86, 38, -71], "#3fa89c", 2.8);
  poly(g, [-12, -99, 2, -109, 9, -97], "#3fa89c", 2.6);
  const fish = () => ellipsePath(g, -3, -86, 27, 15.5);
  fish();
  ink(g, TEAL, 3);
  within(g, fish, () => {
    fillEl(g, -3, -76, 30, 9, "#b8f0e4");
    fillEl(g, -8, -97, 16, 4, "rgba(255,255,255,0.45)");
  });
  g.beginPath();
  g.arc(-12, -86, 9, -0.9, 0.9);
  ink(g, null, 2, "#3fa89c");
  for (const [sx, sy] of [[2, -90], [10, -84], [2, -80]]) {
    g.beginPath();
    g.arc(sx, sy, 4, -1.1, 1.1);
    ink(g, null, 1.6, "#3fa89c");
  }
  oval(g, -19, -90, 4.2, 4.2, WHITE, 1.8);
  fillEl(g, -20, -90, 2, 2, OUTLINE);
  // đèn lồng đầu xà
  lantern(g, -56, -118, 0.95);
  // phao cứu sinh trên cột phải
  g.beginPath();
  g.arc(33, -44, 11, 0, TAU);
  g.strokeStyle = OUTLINE;
  g.lineWidth = 13;
  g.stroke();
  g.strokeStyle = RED;
  g.lineWidth = 8.6;
  g.stroke();
  g.lineCap = "butt";
  g.strokeStyle = WHITE;
  for (let i = 0; i < 4; i++) {
    g.beginPath();
    g.arc(33, -44, 11, i * (TAU / 4) + 0.5, i * (TAU / 4) + 1.05);
    g.stroke();
  }
  g.lineCap = "round";
  // giá cần câu tựa xà
  const rods: [number, number, number, number, string][] = [
    [50, 4, 37, -148, "#e2b47c"],
    [59, 2, 44, -144, W2],
    [69, 0, 57, -138, W3],
  ];
  for (const [x0, y0, x1, y1, col] of rods) {
    limb(g, x0, y0, x1, y1, 2.4, col, 1.6);
    limb(g, x0, y0, x0 + (x1 - x0) * 0.2, y0 + (y1 - y0) * 0.2, 4.6, STRAW, 1.6);
    seg(g, [x1, y1, x1 + 6, y1 + 13], "rgba(255,255,255,0.9)", 1.2);
    oval(g, x1 + 6, y1 + 15, 2.8, 3.2, RED, 1.4);
  }
  // xô cá
  oval(g, -2, -12, 17, 5.5, "#7fd6e2", 2.4);
  poly(g, [-11, -25, -19, -35, -7, -33], "#ff9d6a", 2);
  oval(g, -8, -18, 5, 9, "#ff9d6a", 2.2, -0.3);
  poly(g, [7, -23, 15, -31, 5, -30], "#cfe3ee", 2);
  oval(g, 4, -17, 4.5, 8, "#cfe3ee", 2.2, 0.35);
  const pail = () => {
    g.beginPath();
    g.moveTo(-19, -12);
    g.quadraticCurveTo(-2, -4, 15, -12);
    g.lineTo(11, 12);
    g.quadraticCurveTo(-2, 17, -15, 12);
    g.closePath();
  };
  pail();
  ink(g, "#9fb4c8", 2.8);
  within(g, pail, () => {
    g.fillStyle = "#7f93aa";
    g.fillRect(4, -14, 14, 34);
    g.fillStyle = "rgba(255,255,255,0.45)";
    g.fillRect(-14, -10, 4, 26);
  });
  curve(g, -17, 0, -2, 7, 13, 0, METAL_D, 2.2);
  // hộp mồi + cỏ
  crate(g, 27, 19, 24, 16, "#7cb86a");
  tuft(g, -46, 3, 0.9);
  tuft(g, 46, 7);
  tuft(g, 76, 4, 0.9);
  flower(g, 80, 12, "#ffe08a");
}

function fxFishing(g: Ctx, t: number) {
  const bx = -174;
  const by = 22 + Math.sin(t * 2.3) * 2.4;
  curve(g, -174, -86, -178, -30, bx, by - 6, "rgba(255,255,255,0.8)", 1.2);
  for (let i = 0; i < 2; i++) {
    const k = (t * 0.45 + i * 0.5) % 1;
    g.globalAlpha = (1 - k) * 0.75;
    ellipsePath(g, bx, 25, 5 + k * 15, (5 + k * 15) * 0.36);
    ink(g, null, 1.8, "#ffffff");
  }
  g.globalAlpha = 1;
  oval(g, bx, by, 4.6, 5.4, WHITE, 2);
  g.beginPath();
  g.arc(bx, by, 4.6, Math.PI, 0);
  g.closePath();
  g.fillStyle = "#f0554f";
  g.fill();
  seg(g, [bx, by - 5, bx, by - 10], OUTLINE, 1.6);
  glow(g, -56, -100, 48, "#ffd98a", 0.42 + Math.sin(t * 3) * 0.05);
  const tw = Math.sin(t * 1.9);
  if (tw > 0.1) sparkle(g, -128, 30, 5 * tw, "#ffffff", t);
}

/* =============================== KHAI KHOÁNG =============================== */

const MINE_HILL = [-126, 2, -132, -44, -112, -100, -70, -142, -14, -166, 44, -158, 94, -124, 126, -66, 128, 2, 64, 12, -60, 12];
const MINE_RAIL_A = [-12, 4, -6, 24, 44, 27];
const MINE_RAIL_B = [12, 4, 22, 17, 98, 21];

function paintMining(g: Ctx) {
  const hill = () => blobPath(g, MINE_HILL, true, 0.45);
  hill();
  ink(g, ST, 3.4);
  within(g, hill, () => {
    g.fillStyle = ST_D;
    g.beginPath();
    g.moveTo(150, 30);
    g.lineTo(150, -140);
    g.quadraticCurveTo(84, -92, 72, 30);
    g.fill();
    fillEl(g, 0, 16, 150, 16, alpha(ST_DD, 0.4));
    fillEl(g, -56, -128, 46, 15, ST_L, -0.5);
    fillEl(g, -108, -64, 12, 30, ST_L, 0.15);
    // rêu phủ đỉnh
    const moss = [-76, -146, 17, -44, -160, 19, -8, -170, 19, 28, -166, 17, 62, -154, 16, 92, -134, 13];
    for (let i = 0; i < moss.length; i += 3) fillEl(g, moss[i], moss[i + 1], moss[i + 2], moss[i + 2], MOSS);
    for (let i = 0; i < moss.length; i += 6) fillEl(g, moss[i] + 4, moss[i + 1] + 2, 7, 5, lighten(MOSS, 0.3));
  });
  seg(g, [-98, -62, -86, -46, -92, -28], ST_DD, 2.2);
  seg(g, [94, -86, 102, -68, 96, -52], ST_DD, 2.2);
  seg(g, [66, -122, 76, -110], ST_DD, 2.2);
  seg(g, [-70, -112, -62, -98], ST_DD, 2.2);

  // lòng hầm
  const hole = () => {
    g.beginPath();
    g.moveTo(-38, 5);
    g.lineTo(-38, -70);
    g.quadraticCurveTo(-38, -96, 0, -96);
    g.quadraticCurveTo(38, -96, 38, -70);
    g.lineTo(38, 5);
    g.closePath();
  };
  hole();
  ink(g, "#35243a", 3);
  within(g, hole, () => {
    fillEl(g, 0, 8, 30, 40, "#4d3856");
    fillEl(g, 0, -34, 15, 24, "#2a1c30");
    seg(g, [-14, 6, -4, -30], METAL, 2.4);
    seg(g, [14, 6, 4, -30], METAL, 2.4);
    for (const [x, y, c] of [[-24, -52, "#7ee0ff"], [22, -64, "#b48cff"], [-14, -78, GOLD_L], [26, -34, "#7ee0ff"]] as [number, number, string][]) gem(g, x, y, 3.4, c);
  });
  // khung gỗ chống
  post(g, -46, 6, 100, 13, W1);
  post(g, 46, 6, 100, 13, W1);
  limb(g, -38, -72, -22, -92, 6, W3, 2.2);
  limb(g, 38, -72, 22, -92, 6, W3, 2.2);
  box(g, -64, -110, 128, 17, 5, W2, 3);
  seg(g, [-52, -101, -20, -101], W3, 2);
  seg(g, [12, -103, 46, -103], W3, 2);
  for (const x of [-56, 56]) fillEl(g, x, -101, 2.4, 2.4, DARK);
  // đèn bão
  lantern(g, 60, -94, 0.9);

  // đường ray cong ra phía trước
  for (const u of [0.12, 0.38, 0.64, 0.9]) {
    const a = quadAt(MINE_RAIL_A[0], MINE_RAIL_A[1], MINE_RAIL_A[2], MINE_RAIL_A[3], MINE_RAIL_A[4], MINE_RAIL_A[5], u);
    const b = quadAt(MINE_RAIL_B[0], MINE_RAIL_B[1], MINE_RAIL_B[2], MINE_RAIL_B[3], MINE_RAIL_B[4], MINE_RAIL_B[5], u);
    limb(g, a[0] - 3, a[1] + 1, b[0] + 3, b[1] - 1, 4, W3, 1.6);
  }
  for (const r of [MINE_RAIL_A, MINE_RAIL_B]) rope(g, r[0], r[1], r[2], r[3], r[4], r[5], METAL_L, 2.4);
  // xe goòng đầy quặng
  rock(g, 58, -20, 14, 15, "#8f8aa0");
  rock(g, 88, -22, 15, 15, ST_D);
  rock(g, 73, -26, 16, 20, ST);
  gem(g, 62, -36, 6.5, GOLD);
  gem(g, 82, -42, 7, "#7ee0ff");
  gem(g, 94, -32, 5.5, "#b48cff");
  const cart = () => polyPath(g, [42, -20, 106, -22, 99, 11, 49, 13]);
  cart();
  ink(g, W1, 3);
  within(g, cart, () => {
    g.fillStyle = W3;
    g.fillRect(84, -24, 26, 40);
    g.fillStyle = darken(W1, 0.14);
    g.fillRect(40, 2, 70, 12);
  });
  seg(g, [62, -19, 64, 11], W3, 2);
  seg(g, [82, -20, 82, 10], W3, 2);
  box(g, 39, -25, 70, 7, 3, METAL, 2.6);
  for (const [x, y] of [[57, 22], [91, 20]]) {
    oval(g, x, y, 8.5, 8.5, METAL_D, 2.6);
    fillEl(g, x, y, 3, 3, METAL_L);
  }

  // cuốc chim dựng bên trái
  limb(g, -106, 8, -80, -68, 5, W2, 2.4);
  g.beginPath();
  g.moveTo(-104.7, -76.2);
  g.quadraticCurveTo(-75.6, -83.3, -55.3, -59.8);
  g.quadraticCurveTo(-78.7, -71.8, -104.7, -76.2);
  g.closePath();
  ink(g, METAL_L, 2.6);
  oval(g, -80, -68, 4.4, 4.4, METAL_D, 2);
  // đống đá quặng nhỏ
  rock(g, -68, 16, 17, 14, ST_D);
  rock(g, -46, 18, 11, 9, ST);
  gem(g, -70, 4, 4.4, GOLD);
  fillEl(g, -60, 10, 1.8, 1.8, GOLD_L);
  tuft(g, -120, 6);
  tuft(g, 120, 6, 0.9);
  tuft(g, 16, 30, 0.8);
}

function fxMining(g: Ctx, t: number) {
  // đèn bão chập chờn
  const flick = 0.44 + Math.sin(t * 11) * Math.sin(t * 3.7) * 0.12 - (Math.sin(t * 0.9) > 0.94 ? 0.18 : 0);
  glow(g, 60, -77, 56, "#ffd98a", flick);
  fillEl(g, 60, -76, 2.6, 4.6 + Math.sin(t * 9) * 0.8, "#fff9dc");
  glow(g, 0, -40, 44, "#7ee0ff", 0.14 + Math.sin(t * 1.4) * 0.06);
  // quặng loé sáng
  const spots = [62, -40, 82, -46, 94, -35, -70, 1, -22, -54];
  for (let i = 0; i < spots.length; i += 2) {
    const tw = Math.sin(t * 2.4 + i * 1.3);
    if (tw > 0.25) sparkle(g, spots[i], spots[i + 1], 7 * tw, "#ffffff", t * 0.6 + i);
  }
}

/* ================================ ĐÀO KHO BÁU ============================== */

const DIG_SAND = [-124, -4, -102, -34, -30, -44, 52, -42, 112, -30, 126, 0, 96, 24, 20, 32, -72, 28];

function paintDig(g: Ctx) {
  const sand = () => blobPath(g, DIG_SAND, true, 0.45);
  sand();
  ink(g, SAND, 2.6, SAND_D);
  within(g, sand, () => {
    fillEl(g, -60, -22, 40, 10, "#f6e8c0", -0.1);
    fillEl(g, 60, 12, 36, 9, "#f6e8c0", 0.1);
    fillEl(g, 20, 26, 60, 10, "#dcc48e");
    for (const [x, y] of [[-90, 6], [-40, 20], [70, -30], [96, 2], [-6, -34]]) fillEl(g, x, y, 2.4, 1.4, SAND_D);
  });
  // cọc + dây phía sau
  post(g, -106, -28, 28, 7, W4);
  post(g, 110, -26, 28, 7, W4);
  rope(g, -106, -52, 0, -44, 110, -50);
  // cột cờ đánh dấu
  limb(g, -72, -24, -72, -108, 2.6, CUT, 2);
  fillEl(g, -72, -24, 7, 3, SAND_D);
  // hố đào
  oval(g, -16, -4, 56, 21, "#b8975e", 2.4);
  fillEl(g, -16, -1, 46, 15, "#9a7a48");
  // xẻng cắm vào ụ cát
  poly(g, [60, -58, 78, -62, 83, -40, 69, -32, 58, -42], METAL_L, 2.6);
  seg(g, [70, -58, 72, -38], METAL_D, 1.8);
  limb(g, 72, -52, 90, -122, 5, W2, 2.4);
  limb(g, 81, -121, 99, -125, 5, W3, 2.2);
  const heap = [34, -12, 42, -40, 70, -56, 100, -42, 114, -14, 76, -4];
  const heapPath = () => blobPath(g, heap, true, 0.45);
  heapPath();
  ink(g, "#e8cf96", 3);
  within(g, heapPath, () => {
    fillEl(g, 104, -16, 24, 30, "#d4b676");
    fillEl(g, 58, -42, 16, 6, "#f6e8c0", -0.5);
  });
  // rương cổ nửa vùi
  g.save();
  g.translate(-18, -12);
  g.rotate(-0.14);
  box(g, -30, -22, 60, 32, 5, W1, 3);
  g.fillStyle = W3;
  g.fillRect(-28, -6, 56, 14);
  g.beginPath();
  g.moveTo(-32, -22);
  g.quadraticCurveTo(-33, -50, 0, -52);
  g.quadraticCurveTo(33, -50, 32, -22);
  g.closePath();
  ink(g, W2, 3);
  fillEl(g, -10, -42, 14, 4, "rgba(255,255,255,0.3)", -0.2);
  fillEl(g, 0, -22, 27, 3.6, GOLD_L);
  for (const x of [-24, 16]) box(g, x, -50, 8, 58, 2.5, GOLD, 2.2);
  box(g, -7, -27, 14, 14, 3.5, GOLD, 2.4);
  fillEl(g, 0, -20, 2.6, 2.6, OUTLINE);
  g.restore();
  // cát phủ chân rương
  blob(g, [-62, 4, -44, -8, -14, -3, 14, -9, 36, 2, 12, 14, -30, 14], SAND, 2.4, 0.5);
  // bản đồ kho báu trên phiến đá
  oval(g, -86, 14, 27, 9, ST, 2.4);
  poly(g, [-106, -4, -70, -10, -64, 10, -100, 16], "#f6e3b4", 2.4);
  limb(g, -106, -4, -100, 16, 4, "#e8cf96", 1.8);
  for (const [x, y] of [[-96, 6], [-91, 1], [-85, 2], [-80, -2]]) fillEl(g, x, y, 1.4, 1.4, W4);
  seg(g, [-77, -5, -71, 1], RED, 2.4);
  seg(g, [-71, -5, -77, 1], RED, 2.4);
  // bình gốm, bay, hoá thạch
  g.save();
  g.translate(50, 16);
  g.rotate(0.5);
  blob(g, [-10, 8, -12, -4, -5, -12, -4, -18, 4, -18, 5, -12, 12, -4, 10, 8], "#d98a55", 2.4, 0.4);
  seg(g, [-10, -2, -5, 2, 0, -2, 5, 2, 10, -2], W3, 1.8);
  g.restore();
  blob(g, [34, 22, 44, 12, 60, 18, 66, 26, 44, 30], SAND, 2.2, 0.5);
  limb(g, 0, 26, 12, 22, 4, W2, 2);
  poly(g, [12, 22, 28, 14, 31, 20, 17, 26], METAL_L, 2);
  oval(g, 90, 12, 9, 7, "#d8c79c", 2);
  g.beginPath();
  g.arc(90, 12, 5, 0.4, TAU - 0.6);
  g.arc(91, 12, 2.2, TAU - 0.6, 2.4, true);
  ink(g, null, 1.5, "#a8946a");
  // cọc + dây phía trước
  post(g, -118, 16, 28, 7, W4);
  post(g, 120, 14, 28, 7, W4);
  rope(g, -106, -52, -114, -30, -118, -8);
  rope(g, 110, -50, 118, -30, 120, -10);
  rope(g, -118, -8, 0, 18, 120, -10);
  poly(g, [-50, 2, -44, 3, -47, 12], RED, 1.6);
  poly(g, [58, 2, 64, 1, 61, 10], GOLD, 1.6);
  tuft(g, -128, 20, 0.8);
  tuft(g, 128, 18, 0.8);
}

function fxDig(g: Ctx, t: number) {
  flag(g, -72, -106, 30, 18, RED, t, 1);
  // tia sáng thoát ra từ nắp rương
  const pulse = 0.6 + Math.sin(t * 2.6) * 0.4;
  g.save();
  g.globalCompositeOperation = "lighter";
  g.fillStyle = `rgba(255,229,138,${0.16 + pulse * 0.16})`;
  for (const a of [-2.05, -1.62, -1.2]) {
    const len = 44 + pulse * 12;
    g.beginPath();
    g.moveTo(-22, -34);
    g.lineTo(-22 + Math.cos(a - 0.09) * len, -34 + Math.sin(a - 0.09) * len);
    g.lineTo(-22 + Math.cos(a + 0.09) * len, -34 + Math.sin(a + 0.09) * len);
    g.closePath();
    g.fill();
  }
  g.restore();
  glow(g, -22, -36, 46, "#ffe58a", 0.3 + pulse * 0.16);
  for (let i = 0; i < 3; i++) {
    const p = (t * 0.4 + i / 3) % 1;
    sparkle(g, -40 + i * 18 + Math.sin(t + i) * 4, -44 - p * 34, 5 * Math.sin(p * Math.PI), "#fff6c9", t + i);
  }
}

/* ================================= ĐỐN GỖ ================================== */

function paintWoodcut(g: Ctx) {
  // mầm cây non
  fillEl(g, -112, -10, 15, 5, "#b08a5e");
  seg(g, [-104, -10, -104, -38], W4, 2.4);
  curve(g, -112, -12, -114, -30, -110, -44, "#5ea04e", 3);
  oval(g, -120, -40, 8, 4.4, MOSS, 2, -0.6);
  oval(g, -102, -46, 8, 4.4, MOSS, 2, 0.6);
  oval(g, -110, -53, 5, 7, lighten(MOSS, 0.2), 2);
  seg(g, [-108, -30, -104, -28], ROPE, 1.8);

  // gốc cây lớn
  const stump = () => {
    g.beginPath();
    g.moveTo(-96, 2);
    g.quadraticCurveTo(-80, -10, -80, -52);
    g.lineTo(12, -52);
    g.quadraticCurveTo(12, -10, 30, 2);
    g.quadraticCurveTo(10, 11, -4, 3);
    g.quadraticCurveTo(-20, 13, -34, 3);
    g.quadraticCurveTo(-52, 13, -66, 4);
    g.quadraticCurveTo(-82, 11, -96, 2);
    g.closePath();
  };
  stump();
  ink(g, "#9a6a48", 3.2);
  within(g, stump, () => {
    g.fillStyle = "#7c5238";
    g.beginPath();
    g.moveTo(-10, -56);
    g.lineTo(20, -56);
    g.lineTo(40, 14);
    g.lineTo(0, 14);
    g.quadraticCurveTo(-4, -20, -10, -56);
    g.fill();
    fillEl(g, -72, -20, 5, 22, "#b88860", 0.1);
    fillEl(g, -70, -2, 13, 6, MOSS);
    fillEl(g, -73, -4, 6, 2.4, lighten(MOSS, 0.3));
  });
  seg(g, [-52, -36, -50, -14], "#6d463c", 2);
  seg(g, [-28, -30, -30, -6], "#6d463c", 2);
  seg(g, [-8, -34, -6, -16], "#6d463c", 2);
  oval(g, -34, -54, 46, 17, CUT, 3);
  ellipsePath(g, -34, -54, 31, 11);
  ink(g, null, 2, CUT_D);
  ellipsePath(g, -35, -54, 16, 5.6);
  ink(g, null, 2, CUT_D);
  fillEl(g, -35, -54, 3, 1.4, CUT_D);
  seg(g, [-6, -52, 8, -50], CUT_D, 2);
  // nấm con bên rễ
  seg(g, [22, -2, 22, -12], "#f8ead2", 5);
  g.beginPath();
  g.arc(22, -13, 8, Math.PI, 0);
  g.closePath();
  ink(g, "#f27f6c", 2.2);
  fillEl(g, 19, -17, 1.8, 1.8, WHITE);

  // rìu cắm trên mặt gốc
  g.save();
  g.translate(-62, -78);
  g.rotate(-0.7);
  box(g, -6, -3.6, 98, 7.2, 3.6, W2, 2.6);
  box(g, 72, -4.6, 20, 9.2, 4, W3, 2.2);
  g.beginPath();
  g.moveTo(-8, -7);
  g.lineTo(10, -7);
  g.lineTo(12, 6);
  g.quadraticCurveTo(14, 18, 18, 25);
  g.quadraticCurveTo(2, 29, -14, 25);
  g.quadraticCurveTo(-10, 16, -9, 6);
  g.closePath();
  ink(g, METAL_L, 2.8);
  g.beginPath();
  g.moveTo(-12, 20);
  g.quadraticCurveTo(2, 24, 16, 20);
  g.lineTo(18, 25);
  g.quadraticCurveTo(2, 29, -14, 25);
  g.closePath();
  g.fillStyle = "#eef2f8";
  g.fill();
  seg(g, [-8, -1, 10, -1], METAL_D, 2);
  g.restore();
  seg(g, [-56, -58, -32, -57], OUTLINE, 3);

  // đống gỗ xếp
  post(g, 142, 0, 46, 7, W4);
  const logs: [number, number, string][] = [
    [62, -15, CUT], [92, -15, "#f2d6a4"], [122, -15, CUT],
    [77, -41, "#f2d6a4"], [107, -41, CUT],
    [92, -67, "#f2d6a4"],
  ];
  for (const [x, y, face] of logs) {
    oval(g, x + 8, y - 5, 15, 15, "#9a6a48", 2.8);
    oval(g, x, y, 15, 15, face, 2.8);
    ellipsePath(g, x, y, 9.5, 9.5);
    ink(g, null, 1.8, CUT_D);
    ellipsePath(g, x - 0.5, y, 4.4, 4.4);
    ink(g, null, 1.8, CUT_D);
  }
  post(g, 45, 2, 46, 7, W4);

  // khúc gỗ đang cưa dở
  limb(g, -112, 20, -60, 20, 22, "#9a6a48", 2.8);
  seg(g, [-104, 15, -82, 15], "#6d463c", 2);
  oval(g, -60, 20, 8, 11, CUT, 2.6);
  ellipsePath(g, -60, 20, 4, 6);
  ink(g, null, 1.6, CUT_D);
  poly(g, [-103, 10, -95, 14, -70, -30, -82, -34], METAL_L, 2.4);
  seg(g, [-101, 9, -98, 2, -96, 6, -93, -2, -91, 2, -88, -7, -86, -3, -83, -12, -81, -8, -78, -17, -76, -13, -73, -22], METAL_D, 1.5);
  blob(g, [-84, -36, -74, -46, -62, -40, -66, -28, -76, -27], W2, 2.4, 0.5);
  fillEl(g, -72, -37, 3.4, 3, W3);

  // củi chẻ + dăm bào
  poly(g, [8, 22, 34, 16, 38, 24, 12, 30], CUT, 2.4);
  poly(g, [14, 14, 40, 10, 42, 17, 18, 21], "#f2d6a4", 2.4);
  for (const [x, y, r] of [[-20, 24, 0.3], [-36, 30, -0.4], [50, 28, 0.6], [-2, 32, 0], [66, 6, -0.2]]) {
    g.save();
    g.translate(x, y);
    g.rotate(r);
    poly(g, [-4, 0, 3, -2.4, 4, 1.4], CUT, 1.4);
    g.restore();
  }
  // mầm nhỏ thứ hai
  curve(g, 64, 24, 63, 16, 66, 10, "#5ea04e", 2.4);
  oval(g, 70, 10, 5, 3, MOSS, 1.8, -0.4);
  oval(g, 61, 12, 4.4, 2.8, MOSS, 1.8, 0.5);
  tuft(g, 148, 4, 0.8);
  tuft(g, -126, 6, 0.8);
}

function fxWoodcut(g: Ctx, t: number) {
  const cols = [MOSS, "#c9d86a", GOLD, "#8fd06c", "#f0a25a"];
  for (let i = 0; i < 5; i++) {
    const p = (t * 0.17 + i * 0.23) % 1;
    const x = -96 + i * 50 + Math.sin(t * 1.4 + i * 2) * 14;
    const y = -146 + p * 150;
    g.globalAlpha = Math.min(1, (1 - p) * 5, p * 8);
    oval(g, x, y, 5.4, 2.8, cols[i], 1.3, Math.sin(t * 2 + i) * 0.9 + i);
  }
  g.globalAlpha = 1;
  const tw = Math.sin(t * 1.3);
  if (tw > 0.5) sparkle(g, -50, -62, 9 * (tw - 0.5) * 2, "#ffffff", t);
}

/* ================================ ĐẬP SLIME ================================ */

const SLIME_HOLES: [number, number][] = [[-56, -24], [4, -36], [58, -22], [-10, 4]];
const SLIME_COLS = ["#8fe08a", "#7ec8ff", "#ff9ad5"];

function fencePost(g: Ctx, x: number, y: number, h = 30) {
  post(g, x, y, h, 8, W2);
  oval(g, x, y - h, 5.4, 3.4, CUT, 2.2);
}

function paintSlime(g: Ctx) {
  // nền chuồng
  ellipsePath(g, 0, -8, 116, 47);
  ink(g, "#dcc48e", 2.6, SAND_D);
  fillEl(g, -4, -10, 100, 37, "#e8d4a2");
  fillEl(g, 34, 10, 10, 3.6, "rgba(143,224,138,0.75)");
  fillEl(g, -78, -4, 8, 3, "rgba(126,200,255,0.7)");
  fillEl(g, 86, -12, 7, 2.6, "rgba(255,154,213,0.7)");
  // hàng rào phía sau
  for (const dy of [-12, -24]) {
    g.beginPath();
    g.ellipse(0, -8 + dy, 114, 46, 0, Math.PI, TAU);
    g.strokeStyle = OUTLINE;
    g.lineWidth = 7.4;
    g.stroke();
    g.strokeStyle = W1;
    g.lineWidth = 3.6;
    g.stroke();
  }
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI + (i / 8) * Math.PI;
    fencePost(g, Math.cos(a) * 114, -8 + Math.sin(a) * 46);
  }
  // biển gỗ hình slime
  post(g, -30, -50, 52, 8, W4);
  post(g, 30, -50, 52, 8, W4);
  const sign = () => {
    g.beginPath();
    g.moveTo(-41, -92);
    g.bezierCurveTo(-46, -128, -26, -144, 0, -144);
    g.bezierCurveTo(26, -144, 46, -128, 41, -92);
    g.quadraticCurveTo(31, -83, 21, -92);
    g.quadraticCurveTo(10, -83, 0, -92);
    g.quadraticCurveTo(-10, -83, -21, -92);
    g.quadraticCurveTo(-31, -83, -41, -92);
    g.closePath();
  };
  sign();
  ink(g, "#8fe08a", 3.2);
  within(g, sign, () => {
    fillEl(g, 6, -88, 50, 12, "#63c476");
    fillEl(g, -16, -130, 15, 6, "rgba(255,255,255,0.6)", -0.4);
    seg(g, [-40, -104, 40, -104], "rgba(74,43,41,0.12)", 2);
    seg(g, [-36, -120, 36, -120], "rgba(74,43,41,0.12)", 2);
  });
  for (const s of [-1, 1]) {
    fillEl(g, s * 13, -113, 4.6, 6.6, OUTLINE);
    fillEl(g, s * 13 - 1.4, -115.5, 1.6, 2, "#ffffff");
    fillEl(g, s * 24, -104, 4.4, 2.6, "rgba(255,140,170,0.7)");
  }
  curve(g, -5, -103, 0, -98, 5, -103, OUTLINE, 2.2);
  // các hang
  for (const [x, y] of SLIME_HOLES) {
    ellipsePath(g, x, y, 25, 10.5);
    ink(g, "#c9ab72", 2.4, "#9a7c4c");
    fillEl(g, x, y + 1, 19, 7, "#4a3350");
    fillEl(g, x, y + 3.4, 15, 4, "#35243a");
  }
  // hàng rào phía trước, chừa cổng giữa
  for (const dy of [-12, -24]) {
    for (const [a0, a1] of [[0, 0.32 * Math.PI], [0.68 * Math.PI, Math.PI]]) {
      g.beginPath();
      g.ellipse(0, -8 + dy, 114, 46, 0, a0, a1);
      g.strokeStyle = OUTLINE;
      g.lineWidth = 7.4;
      g.stroke();
      g.strokeStyle = W1;
      g.lineWidth = 3.6;
      g.stroke();
    }
  }
  for (const k of [0.15, 0.85]) fencePost(g, Math.cos(k * Math.PI) * 114, -8 + Math.sin(k * Math.PI) * 46);
  for (const k of [0.32, 0.68]) {
    const x = Math.cos(k * Math.PI) * 114;
    const y = -8 + Math.sin(k * Math.PI) * 46;
    post(g, x, y, 38, 10, W1);
    oval(g, x, y - 40, 7, 6, GOLD, 2.4);
  }
  // búa gỗ tựa hàng rào
  limb(g, 96, 32, 114, -14, 5, W2, 2.4);
  g.save();
  g.translate(115, -18);
  g.rotate(0.38);
  box(g, -18, -12, 36, 23, 6, W2, 2.8);
  g.fillStyle = W3;
  g.fillRect(-16, 2, 32, 7.5);
  box(g, -18, -12, 7, 23, 3, CUT, 2.2);
  box(g, 11, -12, 7, 23, 3, CUT, 2.2);
  g.restore();
  tuft(g, -128, 2);
  tuft(g, -92, 34, 0.9);
  tuft(g, 70, 40, 0.9);
  flower(g, -112, 22, "#ff9ab8");
  flower(g, 132, 16, "#ffffff");
}

function fxSlime(g: Ctx, t: number) {
  for (let i = 0; i < 3; i++) {
    const [x, y] = SLIME_HOLES[i];
    const ph = i * 2.1;
    const up = 0.5 + 0.5 * Math.sin(t * 1.5 + ph);
    const sq = Math.sin(t * 5 + ph) * 0.06;
    const h = (13 + up * 17) * (1 + sq);
    const w = 17 * (1 - sq * 0.8);
    g.beginPath();
    g.moveTo(x - w, y);
    g.bezierCurveTo(x - w * 1.12, y - h * 1.25, x + w * 1.12, y - h * 1.25, x + w, y);
    g.quadraticCurveTo(x, y + 8, x - w, y);
    g.closePath();
    ink(g, SLIME_COLS[i], 2.6);
    fillEl(g, x - w * 0.42, y - h * 0.66, 3.4, 2, "rgba(255,255,255,0.85)", -0.5);
    const blink = (t * 0.7 + ph) % 3.2 < 0.14;
    const ey = y - h * 0.42;
    fillEl(g, x - 5.5, ey, 2.3, blink ? 0.7 : 3.1, OUTLINE);
    fillEl(g, x + 5.5, ey, 2.3, blink ? 0.7 : 3.1, OUTLINE);
    curve(g, x - 2.4, ey + 4.6, x, ey + 6.6, x + 2.4, ey + 4.6, OUTLINE, 1.5);
  }
  const tw = Math.sin(t * 2.2);
  if (tw > 0.2) sparkle(g, 26, -134, 6 * tw, "#ffffff", t);
}

/* ================================= BẮN CUNG ================================ */

const BUNT = [-118, -150, 0, -120, 118, -150];

function paintArchery(g: Ctx) {
  // vạch đứng bắn
  poly(g, [-72, 22, 72, 22, 77, 30, -77, 30], "#f2e2bc", 2.2);
  // cột cờ dây
  for (const s of [-1, 1]) {
    post(g, s * 118, 2, 160, 8, W4);
    oval(g, s * 118, -159, 5.6, 5.6, GOLD, 2.2);
  }
  curve(g, BUNT[0], BUNT[1], BUNT[2], BUNT[3], BUNT[4], BUNT[5], OUTLINE, 2);

  // bia trên kiện rơm (xa hơn)
  box(g, 28, -36, 82, 38, 9, STRAW, 3);
  g.fillStyle = "#d4ae5a";
  g.fillRect(30, -12, 78, 12);
  for (const x of [50, 88]) seg(g, [x, -35, x, 1], W4, 2.6);
  for (const [x, y] of [[38, -26], [62, -20], [74, -28], [98, -22], [66, -8]]) seg(g, [x, y, x + 8, y - 1], "#c79a44", 1.6);
  limb(g, 70, -38, 86, -4, 5, W3, 2.4);
  target(g, 68, -74, 30);
  arrow(g, 68, -74, 50, -56, TEAL);

  // bia trên giá ba chân (gần hơn)
  limb(g, -54, -60, -44, -8, 5, W3, 2.4);
  limb(g, -72, -44, -90, 6, 5.5, W2, 2.6);
  limb(g, -38, -44, -22, 6, 5.5, W2, 2.6);
  target(g, -56, -68, 36);
  arrow(g, -64, -76, -40, -60, RED);
  arrow(g, -44, -52, -22, -40, GOLD);

  // thùng đựng tên
  barrel(g, 4, 14, 32, 34, W1);
  arrow(g, -2, -18, -14, -72, RED);
  arrow(g, 3, -18, 2, -78, TEAL);
  arrow(g, 8, -18, 18, -70, GOLD);
  arrow(g, 5, -18, 10, -60, RED);
  rope(g, -9.5, -19, 4, -13.5, 17.5, -19, W1, 3.4);
  // cung tựa thùng
  g.beginPath();
  g.moveTo(24, 12);
  g.quadraticCurveTo(56, -22, 30, -56);
  g.strokeStyle = OUTLINE;
  g.lineWidth = 7.6;
  g.stroke();
  g.strokeStyle = W2;
  g.lineWidth = 4;
  g.stroke();
  seg(g, [24, 12, 30, -56], PAPER, 1.4);
  tuft(g, -100, 8, 0.9);
  tuft(g, 112, 8, 0.8);
  tuft(g, -122, 6, 0.8);
  flower(g, 100, 18, "#ff9ab8");
}

function fxArchery(g: Ctx, t: number) {
  const cols = [RED, GOLD, TEAL, WHITE];
  for (let i = 0; i < 8; i++) {
    const [x, y] = quadAt(BUNT[0], BUNT[1], BUNT[2], BUNT[3], BUNT[4], BUNT[5], 0.09 + i * 0.117);
    g.save();
    g.translate(x, y);
    g.rotate(Math.sin(t * 3 + i * 0.9) * 0.22);
    poly(g, [-7, 0, 7, 0, 0, 18], cols[i % 4], 2);
    g.restore();
  }
  flag(g, -114, -156, 26, 14, RED, t, 2);
  flag(g, 114, -156, 26, 14, TEAL, t + 0.7, 2, -1);
}

/* ================================ LUYỆN KIẾM =============================== */

function paintSword(g: Ctx) {
  // vòng tròn tập trên đất
  ellipsePath(g, 0, 4, 108, 42);
  ink(g, "#e6cf9f", 2.6, SAND_D);
  fillEl(g, -10, 2, 90, 32, "#eedbb0");
  g.save();
  g.setLineDash([11, 8]);
  ellipsePath(g, 0, 4, 93, 35);
  ink(g, null, 3, PAPER);
  g.restore();
  ellipsePath(g, 0, 5, 42, 15);
  ink(g, null, 2.2, "rgba(255,246,224,0.8)");
  for (const [x, y] of [[-46, 14], [38, 22], [60, -6], [-30, -18]]) fillEl(g, x, y, 7, 2.6, "rgba(160,120,70,0.28)", 0.2);

  // giá kiếm
  post(g, 60, -10, 80, 8, W4);
  post(g, 114, -10, 80, 8, W4);
  box(g, 53, -86, 68, 8, 3, W1, 2.6);
  box(g, 53, -40, 68, 8, 3, W1, 2.6);
  const blades: [number, number, string, string][] = [[73, -108, CUT, W3], [88, -118, METAL_L, GOLD], [103, -102, CUT, W3]];
  for (const [x, tip, blade, guard] of blades) {
    poly(g, [x - 4, -36, x - 4, tip + 10, x, tip, x + 4, tip + 10, x + 4, -36], blade, 2.4);
    seg(g, [x - 1, -40, x - 1, tip + 12], lighten(blade, 0.5), 1.6);
    box(g, x - 9, -38, 18, 5.4, 2.4, guard, 2.2);
    box(g, x - 2.6, -33, 5.2, 15, 2.4, W4, 2);
  }

  // khiên gỗ tựa cọc
  post(g, -90, -6, 34, 7, W4);
  const shield = () => ellipsePath(g, -82, -24, 21, 23);
  shield();
  ink(g, RED, 3);
  within(g, shield, () => {
    g.fillStyle = CREAM;
    g.fillRect(-82, -50, 30, 26);
    g.fillRect(-110, -24, 28, 30);
    fillEl(g, -70, -6, 22, 10, "rgba(59,31,43,0.16)");
  });
  ellipsePath(g, -82, -24, 17, 19);
  ink(g, null, 2, "rgba(74,43,41,0.35)");
  oval(g, -82, -24, 5.6, 6, METAL_L, 2.2);

  // cọc hình nhân (thân rơm vẽ ở lớp động)
  limb(g, -20, 8, 20, 8, 7, W3, 2.6);
  limb(g, -10, 13, 12, 2, 7, W3, 2.6);
  post(g, 0, 8, 50, 10, W1);
  for (const [x, y, r] of [[-16, 18, 0.4], [18, 16, -0.3], [28, 4, 0.8], [-30, 2, -0.6]]) {
    g.save();
    g.translate(x, y);
    g.rotate(r);
    seg(g, [-5, 0, 5, 0], STRAW, 2.2);
    g.restore();
  }
  tuft(g, -112, 6, 0.9);
  tuft(g, 120, -6, 0.9);
}

function fxSword(g: Ctx, t: number) {
  g.save();
  g.translate(0, -38);
  g.rotate(Math.sin(t * 1.7) * 0.04 + Math.sin(t * 4.3) * 0.012);
  // tay ngang + nùi rơm
  limb(g, -44, -44, 44, -44, 6, W2, 2.6);
  for (const s of [-1, 1]) poly(g, [s * 42, -50, s * 57, -55, s * 54, -47, s * 60, -43, s * 54, -40, s * 57, -33, s * 42, -38], STRAW, 2.2);
  // tua rơm dưới thân
  poly(g, [-20, -10, -17, 5, -11, -4, -5, 7, 1, -4, 7, 6, 13, -4, 18, 4, 20, -10], STRAW, 2.2);
  // thân bao rơm
  box(g, -22, -68, 44, 62, 14, STRAW, 3);
  g.fillStyle = "rgba(160,110,40,0.22)";
  g.fillRect(8, -62, 11, 50);
  seg(g, [-21, -54, 21, -54], "#a8794f", 2.4);
  seg(g, [-21, -16, 21, -16], "#a8794f", 2.4);
  // bia ngực
  oval(g, 0, -36, 11, 11, WHITE, 2.2);
  fillEl(g, 0, -36, 6.6, 6.6, RED);
  fillEl(g, 0, -36, 2.4, 2.4, WHITE);
  // đầu + băng đô
  poly(g, [15, -95, 30, -100 + Math.sin(t * 6) * 2, 27, -92, 31, -86 + Math.sin(t * 6 + 1) * 2], RED, 2);
  oval(g, 0, -86, 18, 17, "#f0d890", 2.8);
  seg(g, [-16, -93, 16, -93], RED, 6);
  g.beginPath();
  for (const s of [-1, 1]) {
    g.moveTo(s * 7 - 2.6, -86);
    g.lineTo(s * 7 + 2.6, -80.6);
    g.moveTo(s * 7 + 2.6, -86);
    g.lineTo(s * 7 - 2.6, -80.6);
  }
  ink(g, null, 2, OUTLINE);
  seg(g, [-6, -75, -3, -73, 0, -75, 3, -73, 6, -75], OUTLINE, 1.6);
  g.restore();
  const tw = Math.sin(t * 1.6 + 1);
  if (tw > 0.5) sparkle(g, 88, -112, 8 * (tw - 0.5) * 2, "#ffffff", t);
}

/* ============================ ĐẤU TRƯỜNG NÉ TRÁNH ========================== */

function paintDodge(g: Ctx) {
  // bậc thềm vạch cảnh báo
  const step = [-70, 4, 70, 4, 84, 22, -84, 22];
  poly(g, step, GOLD, 0);
  within(g, () => polyPath(g, step), () => {
    g.fillStyle = DARK;
    for (let i = -100; i < 100; i += 22) {
      g.beginPath();
      g.moveTo(i, 22);
      g.lineTo(i + 11, 22);
      g.lineTo(i + 25, 4);
      g.lineTo(i + 14, 4);
      g.closePath();
      g.fill();
    }
  });
  polyPath(g, step);
  ink(g, null, 2.8);
  // hai trụ đá
  for (const s of [-1, 1]) {
    const x = s * 76;
    const body = () => roundRectPath(g, x - 24, -152, 48, 156, 6);
    body();
    ink(g, ST, 3.2);
    within(g, body, () => {
      g.fillStyle = ST_D;
      g.fillRect(x + 8, -152, 18, 160);
      g.fillStyle = ST_L;
      g.fillRect(x - 24, -152, 7, 160);
      g.strokeStyle = ST_DD;
      g.lineWidth = 2;
      for (const y of [-116, -88, -22]) {
        g.beginPath();
        g.moveTo(x - 24, y);
        g.lineTo(x + 24, y);
        g.stroke();
      }
      for (const [bx, by] of [[x - 6, -116], [x + 8, -88], [x - 2, -22]]) {
        g.beginPath();
        g.moveTo(bx, by);
        g.lineTo(bx, by + 28);
        g.stroke();
      }
    });
    hazard(g, x - 24, -60, 48, 16, 2);
    box(g, x - 30, -12, 60, 18, 5, ST_D, 3);
    fillEl(g, x - 14, -8, 12, 2.4, ST_L);
    limb(g, x - 18, -131, x + 18, -131, 4, W3, 2);
    fillEl(g, x - 22, 4, 12, 6, MOSS);
  }
  // xà ngang
  const lintel = () => roundRectPath(g, -110, -182, 220, 34, 8);
  lintel();
  ink(g, ST, 3.4);
  within(g, lintel, () => {
    g.fillStyle = ST_L;
    g.fillRect(-110, -182, 220, 6);
    g.fillStyle = ST_D;
    g.fillRect(-110, -154, 220, 8);
  });
  hazard(g, -100, -173, 200, 15, 3);
  oval(g, 0, -165.5, 14, 14, RED, 2.8);
  poly(g, [-3, -171, -10, -165.5, -3, -160], WHITE, 0);
  poly(g, [3, -171, 10, -165.5, 3, -160], WHITE, 0);
  // gai trên nóc + cột cờ
  for (const x of [-60, -30, 0, 30, 60]) poly(g, [x - 8, -181, x, -199, x + 8, -181], METAL_L, 2.6);
  for (const s of [-1, 1]) {
    limb(g, s * 94, -182, s * 94, -216, 3, W4, 2);
    oval(g, s * 94, -217, 3.6, 3.6, GOLD, 1.8);
  }
  // móc xích
  oval(g, 0, -146, 5.4, 4.4, METAL, 2.4);
  // biển cảnh báo + cầu gai dự phòng
  poly(g, [-112, 16, -96, -14, -80, 16], GOLD, 2.8);
  seg(g, [-96, -4, -96, 5], DARK, 3);
  fillEl(g, -96, 10.5, 1.9, 1.9, DARK);
  starPath(g, 100, 6, 13, 7.5, 8);
  ink(g, METAL_L, 2.2);
  oval(g, 100, 6, 8, 8, "#5d5a70", 2.4);
  fillEl(g, 97, 3, 2.4, 1.6, "rgba(255,255,255,0.6)");
  tuft(g, -118, 20, 0.7);
  tuft(g, 116, 20, 0.8);
}

function fxDodge(g: Ctx, t: number) {
  // băng rôn treo trên hai trụ
  for (const s of [-1, 1]) {
    const x = s * 76;
    const k = Math.sin(t * 2.4 + s) * 3;
    g.beginPath();
    g.moveTo(x - 14, -130);
    g.lineTo(x + 14, -130);
    g.lineTo(x + 14 + k, -76);
    g.lineTo(x + k * 0.8, -86);
    g.lineTo(x - 14 + k, -76);
    g.closePath();
    ink(g, RED, 2.4);
    poly(g, [x + k * 0.3, -118, x + 7 + k * 0.4, -108, x + k * 0.5, -98, x - 7 + k * 0.4, -108], GOLD, 0);
  }
  flag(g, -92, -214, 24, 14, GOLD, t, 2);
  flag(g, 92, -214, 24, 14, GOLD, t + 0.8, 2, -1);
  // cầu gai lắc trên xích
  g.save();
  g.translate(0, -144);
  g.rotate(Math.sin(t * 1.9) * 0.5);
  seg(g, [0, 2, 0, 48], OUTLINE, 5.4);
  g.setLineDash([5, 4]);
  seg(g, [0, 2, 0, 48], METAL_L, 2.6);
  g.setLineDash([]);
  starPath(g, 0, 64, 27, 15, 8, t * 0.4);
  ink(g, METAL_L, 2.4);
  oval(g, 0, 64, 16.5, 16.5, "#5d5a70", 2.8);
  fillEl(g, -6, 58, 5, 3, "rgba(255,255,255,0.55)", -0.5);
  g.restore();
}

/* ================================= LÒ RÈN ================================== */

function forgeMouth(g: Ctx) {
  g.beginPath();
  g.moveTo(-46, -2);
  g.lineTo(-46, -40);
  g.quadraticCurveTo(-46, -66, -18, -66);
  g.quadraticCurveTo(10, -66, 10, -40);
  g.lineTo(10, -2);
  g.closePath();
}

function paintForge(g: Ctx) {
  // ống khói
  const chim = () => polyPath(g, [-47, -104, -42, -184, 0, -184, 5, -104]);
  chim();
  ink(g, ST, 3.2);
  within(g, chim, () => {
    g.fillStyle = ST_D;
    g.fillRect(-10, -190, 20, 90);
    g.strokeStyle = ST_DD;
    g.lineWidth = 2;
    for (const y of [-162, -140, -118]) {
      g.beginPath();
      g.moveTo(-50, y);
      g.lineTo(8, y);
      g.stroke();
    }
    for (const [x, y] of [[-28, -184], [-14, -162], [-30, -140], [-12, -118]]) {
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x, y + 22);
      g.stroke();
    }
  });
  box(g, -51, -195, 60, 13, 4, ST_D, 3);
  fillEl(g, -21, -193, 22, 3, DARK);
  // thùng nước (phía sau đe)
  barrel(g, 118, -12, 40, 46, W1);
  oval(g, 118, -58, 13, 3.6, "#7fd6e2", 1.8);
  limb(g, 126, -60, 136, -86, 3, METAL_D, 1.8);
  // thân lò
  const body = () => roundRectPath(g, -74, -112, 116, 116, 30);
  body();
  ink(g, ST, 3.4);
  within(g, body, () => {
    g.fillStyle = ST_D;
    g.fillRect(16, -116, 30, 124);
    fillEl(g, -44, -102, 28, 7, ST_L, -0.15);
    g.fillStyle = alpha(ST_DD, 0.4);
    g.fillRect(-80, -10, 130, 16);
    g.strokeStyle = ST_DD;
    g.lineWidth = 2;
    for (const [x0, x1, y] of [[-74, -52, -84], [-30, 42, -84], [-74, -56, -44], [18, 42, -52], [-74, -52, -18], [18, 42, -22]]) {
      g.beginPath();
      g.moveTo(x0, y);
      g.lineTo(x1, y);
      g.stroke();
    }
    for (const [x, y, h] of [[-58, -84, 40], [-6, -112, 28], [28, -84, 32], [-62, -44, 26], [30, -52, 30]]) {
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x, y + h);
      g.stroke();
    }
  });
  // miệng lò có vòm đá sáng
  forgeMouth(g);
  g.lineJoin = "round";
  g.strokeStyle = OUTLINE;
  g.lineWidth = 15;
  g.stroke();
  g.strokeStyle = ST_L;
  g.lineWidth = 9.4;
  g.stroke();
  forgeMouth(g);
  ink(g, "#3a2030", 2.6);
  within(g, () => forgeMouth(g), () => {
    const grad = g.createLinearGradient(0, -62, 0, 0);
    grad.addColorStop(0, "#3a2030");
    grad.addColorStop(0.55, "#a8402a");
    grad.addColorStop(1, "#ff8a3c");
    g.fillStyle = grad;
    g.fillRect(-50, -70, 64, 72);
    for (const [x, y, r] of [[-36, -4, 9], [-18, -2, 11], [0, -5, 8]]) fillEl(g, x, y, r, r * 0.7, "#2e2030");
    for (const [x, y] of [[-38, -9], [-16, -9], [1, -10]]) fillEl(g, x, y, 4.4, 1.8, "#ffb347");
  });
  for (const [x, y, dx, dy] of [[-50, -34, -8, 0], [-42, -60, -6, -6], [-18, -70, 0, -8], [6, -60, 6, -6], [14, -34, 8, 0]]) seg(g, [x, y, x + dx * 0.5, y + dy * 0.5], ST_DD, 2);
  // móng ngựa treo
  g.beginPath();
  g.arc(27, -78, 7.5, Math.PI * 0.85, Math.PI * 2.15);
  g.strokeStyle = OUTLINE;
  g.lineWidth = 6.6;
  g.stroke();
  g.strokeStyle = METAL_L;
  g.lineWidth = 3.4;
  g.stroke();

  // bễ thổi lửa
  limb(g, -112, -10, -116, 4, 5, W3, 2.2);
  limb(g, -92, -12, -88, 4, 5, W3, 2.2);
  const bellows = [-126, -34, -119, -51, -98, -50, -82, -37, -71, -29, -82, -22, -98, -12, -119, -10, -126, -24];
  blob(g, bellows, "#a85f3f", 3, 0.4);
  within(g, () => blobPath(g, bellows, true, 0.4), () => {
    fillEl(g, -100, -12, 30, 8, "#8a4a32");
    g.strokeStyle = "#7a3f2c";
    g.lineWidth = 2;
    for (const x of [-112, -102, -92]) {
      g.beginPath();
      g.moveTo(x, -52);
      g.quadraticCurveTo(x + 5, -30, x, -8);
      g.stroke();
    }
  });
  poly(g, [-123, -49, -97, -55, -79, -39, -83, -34, -99, -47, -121, -43], W2, 2.6);
  limb(g, -119, -50, -134, -64, 5, W2, 2.4);
  box(g, -76, -33, 9, 8, 2, METAL, 2.2);

  // đống than
  rock(g, -66, 18, 13, 10, "#4b4654");
  rock(g, -46, 20, 12, 9, "#3f3a48");
  rock(g, -57, 11, 11, 9, "#56505f");
  fillEl(g, -60, 6, 3, 1.6, "#ff9a4a");
  fillEl(g, -44, 14, 2.6, 1.4, "#ffb347");
  // thỏi kim loại
  box(g, 18, 14, 24, 9, 2.5, GOLD, 2.4);
  box(g, 26, 6, 22, 9, 2.5, METAL_L, 2.4);
  fillEl(g, 32, 9, 6, 1.2, "#ffffff");

  // đe trên gốc cây
  oval(g, 90, 6, 28, 10, "#9a6a48", 2.8);
  box(g, 64, -18, 52, 24, 6, "#9a6a48", 2.8);
  g.fillStyle = "#7c5238";
  g.fillRect(96, -14, 18, 18);
  oval(g, 90, -18, 26, 8.5, CUT, 2.6);
  g.beginPath();
  g.moveTo(124, -46);
  g.lineTo(64, -46);
  g.quadraticCurveTo(46, -44, 40, -36);
  g.lineTo(72, -36);
  g.lineTo(78, -24);
  g.lineTo(72, -18);
  g.lineTo(108, -18);
  g.lineTo(102, -24);
  g.lineTo(108, -36);
  g.lineTo(124, -36);
  g.closePath();
  ink(g, METAL, 3);
  g.fillStyle = METAL_L;
  g.fillRect(64, -45, 56, 4);
  // phôi kiếm nung đỏ + búa
  limb(g, 58, -49, 70, -49, 3, METAL_D, 2);
  limb(g, 70, -49, 100, -50, 4.4, "#ffb347", 2.2);
  limb(g, 110, -54, 128, -88, 5, W2, 2.4);
  g.save();
  g.translate(109, -53);
  g.rotate(-1.08);
  box(g, -8, -13, 16, 26, 4, METAL_L, 2.6);
  g.fillStyle = METAL_D;
  g.fillRect(-6, 4, 12, 7);
  g.restore();
  tuft(g, -132, 6, 0.8);
  tuft(g, 140, 4, 0.8);
  tuft(g, 54, 12, 0.7);
}

function fxForge(g: Ctx, t: number) {
  const breath = Math.sin(t * 2.2);
  glow(g, -18, -30, 78, "#ff9a4a", 0.5 + breath * 0.12);
  g.save();
  forgeMouth(g);
  g.clip();
  flame(g, -18, -4, 17, 44 + breath * 8, t, 0, 3, false);
  flame(g, -36, -4, 8, 22 + breath * 4, t, 2, 2, false);
  flame(g, 0, -4, 8, 20 + breath * 4, t, 4, 2, false);
  g.restore();
  // khói
  for (let i = 0; i < 3; i++) {
    const p = (t * 0.26 + i / 3) % 1;
    fillEl(g, -21 + Math.sin(t * 0.9 + i * 2) * 5 + p * 8, -196 - p * 22, 6 + p * 6, 6 + p * 6, `rgba(216,211,227,${(1 - p) * 0.55})`);
  }
  // tia lửa từ phôi nung
  glow(g, 86, -50, 28, "#ffb347", 0.4 + Math.sin(t * 5) * 0.12);
  for (let i = 0; i < 4; i++) {
    const p = (t * 0.9 + i * 0.27) % 1;
    fillEl(g, 86 + (i - 1.5) * 14 * p, -52 - p * 34 + p * p * 22, 2.2 * (1 - p) + 0.4, 2.2 * (1 - p) + 0.4, i % 2 ? GOLD_L : "#ffb347");
  }
}

/* ================================ VẠC GIẢ KIM ============================== */

function paintAlchemy(g: Ctx) {
  // kệ lọ thuốc
  post(g, 52, -4, 134, 8, W4);
  post(g, 126, -4, 134, 8, W4);
  g.fillStyle = "rgba(90,58,74,0.3)";
  g.fillRect(56, -132, 66, 126);
  crate(g, 89, -6, 54, 28, W1);
  for (const [x, c] of [[76, "#f27f6c"], [90, "#f8ead2"], [102, "#a98ae8"]] as [number, string][]) {
    seg(g, [x, -34, x, -40], "#f8ead2", 4);
    g.beginPath();
    g.arc(x, -41, 6, Math.PI, 0);
    g.closePath();
    ink(g, c, 1.8);
  }
  for (const y of [-52, -94, -136]) box(g, 46, y, 86, 8, 3, W1, 2.6);
  bottle(g, 66, -52, 0, "#ff6b7a");
  bottle(g, 89, -52, 1, "#7ec8ff");
  bottle(g, 112, -52, 2, GOLD);
  bottle(g, 65, -94, 2, "#b48cff");
  bottle(g, 88, -94, 0, "#8fe08a");
  bottle(g, 111, -94, 1, "#ff9a4a");
  bottle(g, 72, -136, 0, "#ff9ad5", 1.15);
  // chậu thảo dược trên nóc kệ
  for (const [dx, r] of [[-8, -0.6], [0, 0], [8, 0.6]]) oval(g, 106 + dx, -156, 4.4, 8, MOSS, 1.8, r);
  poly(g, [96, -150, 116, -150, 113, -136, 99, -136], "#d98a55", 2.2);
  // bó thảo dược treo cạnh kệ
  seg(g, [46, -130, 40, -118], OUTLINE, 1.8);
  for (const [dx, r] of [[-5, 0.5], [0, 0.1], [5, -0.4]]) oval(g, 39 + dx, -108, 3.6, 9, "#6fc46a", 1.6, r);

  // bếp củi
  limb(g, -52, 8, 10, 3, 9, "#9a6a48", 2.4);
  limb(g, -48, 2, 14, 9, 9, W4, 2.4);
  rock(g, -66, 12, 10, 8, ST_D);
  rock(g, 28, 12, 10, 8, ST);
  // vạc
  limb(g, -52, -12, -58, 4, 6, "#3f3a48", 2.4);
  limb(g, 12, -12, 18, 4, 6, "#3f3a48", 2.4);
  const pot = () => {
    g.beginPath();
    g.moveTo(-70, -72);
    g.bezierCurveTo(-90, -30, -62, -2, -20, -2);
    g.bezierCurveTo(22, -2, 50, -30, 30, -72);
    g.closePath();
  };
  pot();
  ink(g, "#4b4654", 3.4);
  within(g, pot, () => {
    fillEl(g, 10, -14, 44, 22, "#3a3544");
    fillEl(g, -60, -40, 6, 20, "#77718a", 0.25);
    for (let i = 0; i < 6; i++) fillEl(g, -62 + i * 17, -58 + Math.abs(i - 2.5) * 1.2, 2, 2, "#8f8aa0");
  });
  for (const s of [-1, 1]) {
    ellipsePath(g, -20 + s * 57, -58, 6, 8);
    ink(g, null, 5.4);
    ellipsePath(g, -20 + s * 57, -58, 6, 8);
    ink(g, null, 2.4, METAL_L);
  }
  oval(g, -20, -72, 54, 14, "#5d586a", 3.2);
  oval(g, -20, -72, 45, 10, "#8fe08a", 2.4);
  curve(g, -46, -72, -24, -66, -2, -74, "#d6ffd0", 2.4);
  fillEl(g, -34, -75, 9, 2.4, "#c4f7c0");
  // muôi
  limb(g, 6, -76, 30, -122, 4, W2, 2.2);
  oval(g, 31, -124, 4.4, 4.4, W3, 2);

  // sách phép trên thùng
  crate(g, -108, 6, 40, 30, W2);
  poly(g, [-131, -30, -108, -25, -85, -30, -88, -49, -108, -44, -128, -49], "#8a5fc0", 2.6);
  poly(g, [-128, -33, -108, -28, -108, -45, -126, -50], PAPER, 2);
  poly(g, [-108, -28, -88, -33, -90, -50, -108, -45], "#f6e6c6", 2);
  for (const y of [-34, -39]) {
    seg(g, [-124, y - 3, -112, y], "#b9a58a", 1.4);
    seg(g, [-104, y, -93, y - 3], "#b9a58a", 1.4);
  }
  starPath(g, -98, -43, 3.6, 1.6);
  g.fillStyle = "#b48cff";
  g.fill();
  bottle(g, -82, 20, 0, "#7ee0ff", 0.9);
  tuft(g, -132, 10, 0.8);
  tuft(g, 136, 0, 0.8);
  tuft(g, 44, 6, 0.7);
}

function fxAlchemy(g: Ctx, t: number) {
  flame(g, -46, 4, 7, 19, t, 0, 2);
  flame(g, 6, 5, 7, 17, t, 2, 2);
  glow(g, -20, 0, 50, "#ffb060", 0.3 + Math.sin(t * 9) * 0.05);
  glow(g, -20, -80, 74, "#8fe08a", 0.36 + Math.sin(t * 2) * 0.08);
  // hơi nước xanh
  for (let i = 0; i < 3; i++) {
    const p = (t * 0.22 + i / 3) % 1;
    fillEl(g, -34 + i * 14 + Math.sin(t * 1.3 + i * 2.1) * 8, -84 - p * 56, 7 + p * 9, 7 + p * 9, `rgba(184,240,192,${(1 - p) * 0.42})`);
  }
  // bong bóng
  for (let i = 0; i < 5; i++) {
    const p = (t * 0.5 + i * 0.21) % 1;
    const r = 2.4 + (i % 3) + p * 2.4;
    g.globalAlpha = 1 - p * p;
    ellipsePath(g, -20 + ((i * 37) % 62) - 31, -74 - p * 30, r, r);
    ink(g, "rgba(234,255,240,0.5)", 1.4, "#ffffff");
  }
  g.globalAlpha = 1;
  const k = Math.floor(t * 0.7) % 6;
  const tw = Math.sin((t * 0.7 - Math.floor(t * 0.7)) * Math.PI);
  sparkle(g, 62 + (k % 3) * 23, -66 - (k > 2 ? 42 : 0), 6 * tw, "#ffffff", t);
}

/* ================================ GIẢI CỔ NGỮ ============================== */

/** Điểm trên mặt bàn đá theo toạ độ (u, v) ∈ [0,1]². */
function runeTop(u: number, v: number): [number, number] {
  const ax = -90 + 140 * u;
  const bx = -104 + 168 * u;
  return [ax + (bx - ax) * v, -96 + 50 * v];
}

const RUNE_NODES: [number, number][] = [[0, 0], [1, 0], [1, 1], [2, 1], [2, 0], [3, 0], [3, 1]].map(([i, j]) => runeTop(0.17 + i * 0.22, 0.27 + j * 0.46));

function paintRune(g: Ctx) {
  // chân bàn đá
  for (const x of [-84, 20]) {
    box(g, x, -34, 32, 37, 5, ST_D, 3);
    g.fillStyle = ST_DD;
    g.fillRect(x + 20, -32, 10, 33);
    fillEl(g, x + 10, 2, 14, 5, MOSS);
  }
  seg(g, [-76, -22, -70, -12, -74, -4], ST_DD, 2);
  // mặt bên + mặt bàn
  poly(g, [-104, -46, 64, -46, 60, -29, -100, -29], ST_D, 3);
  for (let i = 0; i < 7; i++) glyphStroke(g, i, -84 + i * 23, -37.5, 4.2);
  const top = () => polyPath(g, [-90, -96, 50, -96, 64, -46, -104, -46]);
  top();
  ink(g, ST_L, 3.2);
  within(g, top, () => {
    g.fillStyle = "rgba(255,255,255,0.35)";
    g.fillRect(-100, -96, 170, 5);
  });
  // các phiến khắc
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 2; j++) {
      const u0 = 0.07 + i * 0.22;
      const v0 = 0.07 + j * 0.46;
      const a = runeTop(u0, v0);
      const b = runeTop(u0 + 0.2, v0);
      const c = runeTop(u0 + 0.2, v0 + 0.4);
      const d = runeTop(u0, v0 + 0.4);
      poly(g, [a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1]], (i + j) % 2 ? "#c4bed2" : ST, 2);
    }
  }
  // đường dẫn khắc chìm
  const pts: number[] = [];
  for (const [x, y] of RUNE_NODES) pts.push(x, y);
  seg(g, pts, ST_DD, 6.4);
  seg(g, pts, "#6fc3d8", 2.6);
  oval(g, RUNE_NODES[0][0], RUNE_NODES[0][1], 5.4, 4.4, "#9fe3a8", 2);
  oval(g, RUNE_NODES[6][0], RUNE_NODES[6][1], 5.4, 4.4, "#b48cff", 2);
  // nến trên góc bàn
  box(g, 36, -113, 8, 20, 2.5, "#fff3d6", 2.2);
  box(g, 25, -105, 7, 12, 2.5, "#fff3d6", 2.2);
  seg(g, [40, -113, 40, -116], OUTLINE, 1.6);
  seg(g, [28.5, -105, 28.5, -108], OUTLINE, 1.6);

  // bục đọc sách của học giả
  oval(g, 98, 3, 20, 7, W3, 2.6);
  post(g, 98, 2, 62, 9, W1);
  poly(g, [76, -94, 120, -94, 126, -58, 70, -58], W2, 3);
  box(g, 67, -61, 62, 7, 2.5, W3, 2.6);
  poly(g, [77, -90, 97, -87, 97, -64, 73, -63], PAPER, 2);
  poly(g, [99, -87, 119, -90, 123, -63, 99, -64], "#f6e6c6", 2);
  for (const y of [-82, -76, -70]) {
    seg(g, [80, y, 93, y + 1.4], "#b9a58a", 1.4);
    seg(g, [103, y + 1.4, 116, y], "#b9a58a", 1.4);
  }
  g.beginPath();
  g.moveTo(112, -66);
  g.quadraticCurveTo(134, -86, 130, -112);
  g.quadraticCurveTo(118, -94, 112, -66);
  g.closePath();
  ink(g, WHITE, 2);
  seg(g, [113, -68, 128, -106], "#b9a58a", 1.4);

  // nến trên đá, cuộn giấy, đá khắc chữ
  rock(g, -112, 8, 15, 9, ST);
  box(g, -116, -18, 8, 19, 2.5, "#fff3d6", 2.2);
  seg(g, [-112, -18, -112, -21], OUTLINE, 1.6);
  limb(g, 32, 12, 54, 4, 8, "#f6e3b4", 2.2);
  limb(g, 40, 9, 44, 7.5, 9, RED, 0);
  oval(g, 55, 4, 3.4, 4.4, "#e8cf96", 1.8);
  rock(g, -34, 14, 11, 9, ST);
  rock(g, -12, 18, 8, 6, ST_L);
  glyphStroke(g, 3, -34, 8, 4);
  tuft(g, -128, 12, 0.7);
  tuft(g, 124, 8, 0.8);
  tuft(g, 8, 8, 0.7);
}

function fxRune(g: Ctx, t: number) {
  // ánh sáng chạy dọc đường dẫn
  const cyc = (t * 0.42) % 1.5;
  const s = Math.min(1, cyc) * (RUNE_NODES.length - 1);
  const f = Math.min(RUNE_NODES.length - 2, Math.floor(s));
  const fr = s - f;
  const hx = RUNE_NODES[f][0] + (RUNE_NODES[f + 1][0] - RUNE_NODES[f][0]) * fr;
  const hy = RUNE_NODES[f][1] + (RUNE_NODES[f + 1][1] - RUNE_NODES[f][1]) * fr;
  const fade = cyc > 1 ? 1 - (cyc - 1) / 0.5 : 1;
  g.globalAlpha = fade;
  g.beginPath();
  g.moveTo(RUNE_NODES[0][0], RUNE_NODES[0][1]);
  for (let i = 1; i <= f; i++) g.lineTo(RUNE_NODES[i][0], RUNE_NODES[i][1]);
  g.lineTo(hx, hy);
  ink(g, null, 3, "#e6fbff");
  g.globalAlpha = 1;
  glow(g, hx, hy, 20, "#7ee0ff", 0.85 * fade);
  if (cyc > 1) glow(g, RUNE_NODES[6][0], RUNE_NODES[6][1], 34, "#b48cff", 0.8 * fade);
  // tinh thể lơ lửng trên bàn
  const cy = -132 + Math.sin(t * 1.6) * 4;
  glow(g, -20, cy, 40, "#7ee0ff", 0.4 + Math.sin(t * 2.4) * 0.1);
  poly(g, [-20, cy - 15, -11, cy - 3, -20, cy + 13, -29, cy - 3], "#7ee0ff", 2.4);
  poly(g, [-20, cy - 15, -11, cy - 3, -20, cy - 1], "#d6f8ff", 0);
  // lửa nến
  for (const [x, y, ph] of [[40, -116, 0], [28.5, -108, 2], [-112, -21, 4]]) flame(g, x, y, 3.4, 9, t, ph, 2, false);
  glow(g, 36, -112, 30, "#ffd98a", 0.34 + Math.sin(t * 7) * 0.05);
  glow(g, -112, -24, 26, "#ffd98a", 0.32 + Math.sin(t * 8 + 1) * 0.05);
}

/* ================================= ĐUA THÚ ================================= */

function paintPetrace(g: Ctx) {
  // hàng rào trắng
  for (const [x0, w] of [[32, 104], [-136, 44]]) {
    box(g, x0, -32, w, 5, 2, "#f6e6c6", 2.2);
    box(g, x0, -18, w, 5, 2, "#f6e6c6", 2.2);
  }
  for (const x of [42, 63, 84, 105, 126, -128, -108]) {
    poly(g, [x - 5, -6, x - 5, -35, x, -42, x + 5, -35, x + 5, -6], "#fff3df", 2.4);
    g.fillStyle = "rgba(160,120,70,0.2)";
    g.fillRect(x + 1, -34, 3, 27);
  }
  // cột cờ đua
  post(g, 120, -2, 152, 6, CUT);
  oval(g, 120, -155, 4.6, 4.6, GOLD, 2);

  // nhà thú cưng
  const wall = () => roundRectPath(g, -80, -72, 104, 76, 6);
  wall();
  ink(g, CREAM, 3.2);
  within(g, wall, () => {
    g.strokeStyle = "#e3cda2";
    g.lineWidth = 2;
    for (const x of [-62, -44, 6]) {
      g.beginPath();
      g.moveTo(x, -72);
      g.lineTo(x, 6);
      g.stroke();
    }
    g.fillStyle = "rgba(160,120,70,0.2)";
    g.fillRect(8, -74, 20, 80);
    g.fillRect(-82, -6, 110, 12);
  });
  poly(g, [-28, -128, -88, -64, 32, -64], CREAM, 3);
  // cửa vòm
  const door = () => {
    g.beginPath();
    g.moveTo(-50, 4);
    g.lineTo(-50, -30);
    g.quadraticCurveTo(-50, -54, -28, -54);
    g.quadraticCurveTo(-6, -54, -6, -30);
    g.lineTo(-6, 4);
    g.closePath();
  };
  door();
  g.strokeStyle = OUTLINE;
  g.lineWidth = 10;
  g.stroke();
  g.strokeStyle = W2;
  g.lineWidth = 5;
  g.stroke();
  door();
  ink(g, "#5a3a4a", 2.4);
  within(g, door, () => fillEl(g, -28, 6, 20, 26, "#3f2a3c"));
  // mái đỏ
  for (const s of [-1, 1]) {
    const roof = [-28, -148, -28 + s * 78, -66, -28 + s * 66, -55, -28, -125];
    poly(g, roof, "#e8655a", 3.2);
    within(g, () => polyPath(g, roof), () => {
      g.strokeStyle = "#c94f4a";
      g.lineWidth = 2;
      for (let k = 1; k < 5; k++) {
        const x = -28 + s * k * 15;
        const y = -140 + k * 16;
        g.beginPath();
        g.arc(x, y, 7, 0.2, Math.PI - 0.2);
        g.stroke();
      }
      if (s > 0) {
        g.fillStyle = "rgba(59,31,43,0.14)";
        g.fillRect(-28, -150, 90, 100);
      }
    });
  }
  curve(g, -34, -140, -66, -106, -96, -72, "rgba(255,255,255,0.5)", 3);
  oval(g, -28, -146, 6, 6, GOLD, 2.4);
  // biển trái tim
  oval(g, -28, -93, 16, 16, CUT, 2.8);
  heartPath(g, -28, -93, 8.6);
  ink(g, "#ff7f9f", 2);
  fillEl(g, -32, -96, 2.2, 1.6, "rgba(255,255,255,0.8)", -0.5);
  // dấu chân trên tường
  fillEl(g, 8, -40, 4, 3.4, "#e3b98a");
  for (const [dx, dy] of [[-5, -5], [0, -7.5], [5, -5]]) fillEl(g, 8 + dx, -40 + dy, 1.8, 2, "#e3b98a");

  // bát ăn + bát nước
  oval(g, 22, 9, 16, 4.6, "#c98a4a", 2.2);
  for (const [x, y] of [[14, 7], [22, 5.5], [30, 7]]) fillEl(g, x, y, 3.4, 2.4, "#a8703a");
  poly(g, [6, 9, 38, 9, 33, 23, 11, 23], RED, 2.6);
  limb(g, 17, 16, 27, 16, 2.4, WHITE, 0);
  for (const x of [16, 28]) {
    fillEl(g, x, 14.4, 2, 2, WHITE);
    fillEl(g, x, 17.6, 2, 2, WHITE);
  }
  oval(g, -98, 13, 14, 4, "#bfeaf4", 2.2);
  poly(g, [-112, 13, -84, 13, -88, 25, -108, 25], "#7ec8ff", 2.6);
  // bóng đồ chơi
  oval(g, 62, 2, 9, 9, "#ffb347", 2.4);
  curve(g, 54, 0, 62, 5, 70, 0, WHITE, 2);
  fillEl(g, 59, -3, 2.4, 1.6, "rgba(255,255,255,0.8)");
  // vạch xuất phát ca-rô
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 2; j++) {
      const x = 56 + i * 10 + j * 3;
      const y = 14 + j * 7;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 10, y);
      g.lineTo(x + 13, y + 7);
      g.lineTo(x + 3, y + 7);
      g.closePath();
      g.fillStyle = (i + j) % 2 ? DARK : WHITE;
      g.fill();
    }
  }
  polyPath(g, [56, 14, 136, 14, 142, 28, 62, 28]);
  ink(g, null, 2.4);
  for (const [x, y] of [[-66, 18], [-56, 26], [-44, 18]]) fillEl(g, x, y, 3.4, 2, "rgba(120,80,50,0.35)");
  tuft(g, -136, 4, 0.8);
  tuft(g, -72, 8, 0.8);
  flower(g, 46, 6, "#ff9ab8");
}

/** Đường bao lá cờ ca-rô đang bay (dùng lại cho nền trắng và nét viền). */
function checkerOutline(g: Ctx, P: (u: number, v: number) => [number, number], cols: number) {
  g.beginPath();
  for (let i = 0; i <= cols; i++) {
    const p = P(i / cols, 0);
    if (i === 0) g.moveTo(p[0], p[1]);
    else g.lineTo(p[0], p[1]);
  }
  for (let i = cols; i >= 0; i--) {
    const p = P(i / cols, 1);
    g.lineTo(p[0], p[1]);
  }
  g.closePath();
}

function fxPetrace(g: Ctx, t: number) {
  // cờ ca-rô bay sang trái
  const len = 46;
  const hgt = 30;
  const P = (u: number, v: number): [number, number] => [120 - len * u, -150 + hgt * v + Math.sin(t * 5 - u * 5.2) * hgt * 0.15 * u];
  const cols = 4;
  const rows = 3;
  checkerOutline(g, P, cols);
  ink(g, WHITE, 0);
  g.fillStyle = DARK;
  g.beginPath();
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      if ((i + j) % 2) continue;
      const a = P(i / cols, j / rows);
      const b = P((i + 1) / cols, j / rows);
      const c = P((i + 1) / cols, (j + 1) / rows);
      const d = P(i / cols, (j + 1) / rows);
      g.moveTo(a[0], a[1]);
      g.lineTo(b[0], b[1]);
      g.lineTo(c[0], c[1]);
      g.lineTo(d[0], d[1]);
      g.closePath();
    }
  }
  g.fill();
  checkerOutline(g, P, cols);
  ink(g, null, 2.4);
  // tim nổi lên từ mái nhà
  for (let i = 0; i < 3; i++) {
    const p = (t * 0.3 + i / 3) % 1;
    g.globalAlpha = Math.sin(p * Math.PI);
    heartPath(g, -28 + (i - 1) * 16 + Math.sin(t * 1.5 + i * 2) * 8, -104 - p * 44, 5 + p * 2);
    ink(g, "#ff7f9f", 1.6);
  }
  g.globalAlpha = 1;
  // đôi mắt chớp trong cửa
  const blink = t % 3.6 < 0.16;
  for (const x of [-36, -20]) {
    fillEl(g, x, -22, 3.6, blink ? 0.8 : 4.4, "#ffffff");
    if (!blink) fillEl(g, x + 0.8, -21.4, 1.8, 2.4, OUTLINE);
  }
}

/* ============================== BẢNG PHIÊU LƯU ============================= */

function paintBoard(g: Ctx) {
  // chậu hoa + thùng cuộn giấy
  box(g, -122, -8, 32, 14, 3, W1, 2.6);
  for (const [x, c] of [[-114, "#ff9ab8"], [-106, "#ffe08a"], [-98, "#ffffff"]] as [number, string][]) flower(g, x, -7, c);
  for (const [x0, x1, y1] of [[102, 96, -40], [108, 110, -46], [114, 122, -38]]) {
    limb(g, x0, -18, x1, y1, 6, "#f6e3b4", 2);
    fillEl(g, x1, y1, 2.2, 2.2, "#c9a96a");
  }
  barrel(g, 108, 8, 30, 30, W1);
  // cột + thanh chống
  for (const s of [-1, 1]) {
    limb(g, s * 84, -18, s * 100, 5, 6, W3, 2.4);
    post(g, s * 84, 5, 152, 12, W4);
  }
  // mặt bảng
  const face = () => roundRectPath(g, -78, -140, 156, 100, 6);
  face();
  ink(g, "#e2b47c", 3.2);
  within(g, face, () => {
    g.fillStyle = "rgba(143,85,48,0.16)";
    g.fillRect(-80, -52, 160, 14);
    g.strokeStyle = CUT_D;
    g.lineWidth = 2;
    for (const y of [-108, -76]) {
      g.beginPath();
      g.moveTo(-78, y);
      g.lineTo(78, y);
      g.stroke();
    }
    g.fillStyle = "rgba(255,255,255,0.3)";
    g.fillRect(-74, -136, 148, 4);
  });
  for (const [x, y] of [[-72, -134], [72, -134], [-72, -46], [72, -46]]) fillEl(g, x, y, 2.4, 2.4, W3);
  // giấy nhiệm vụ
  paper(g, -54, -124, 30, 36, -0.06, PAPER, RED, 0);
  paper(g, -17, -122, 34, 28, 0.05, "#ffe9a8", TEAL, 2);
  paper(g, 54, -120, 28, 34, -0.05, PAPER, GOLD, 3);
  paper(g, -48, -82, 28, 30, 0.09, "#ffe0ea", TEAL, 3);
  paper(g, 20, -124, 28, 38, 0.07, "#dff0ff", RED, 1);
  // dải ruy băng tiêu đề
  poly(g, [-40, -150, 40, -150, 46, -141, 40, -132, -40, -132, -46, -141], RED, 2.8);
  starPath(g, 0, -141, 6.4, 2.8);
  g.fillStyle = GOLD_L;
  g.fill();
  for (const x of [-22, 22]) fillEl(g, x, -141, 2, 2, GOLD_L);
  // mái che
  const roof = () => polyPath(g, [-116, -152, 116, -152, 98, -182, -98, -182]);
  roof();
  ink(g, "#4fa9a0", 3.2);
  within(g, roof, () => {
    g.fillStyle = "#3f8f88";
    g.fillRect(-120, -160, 240, 10);
    g.fillStyle = "#7fd0c6";
    g.fillRect(-120, -183, 240, 6);
    g.strokeStyle = "#3f8f88";
    g.lineWidth = 2;
    for (let i = -5; i <= 5; i++) {
      g.beginPath();
      g.arc(i * 20, -172, 9, 0.25, Math.PI - 0.25);
      g.stroke();
      g.beginPath();
      g.arc(i * 20 + 10, -161, 9, 0.25, Math.PI - 0.25);
      g.stroke();
    }
  });
  box(g, -102, -188, 204, 9, 4, W1, 2.8);
  box(g, -118, -155, 236, 8, 3, W2, 2.8);
  // sao vàng trên nóc
  box(g, -3, -192, 6, 8, 2, W3, 2);
  starPath(g, 0, -203, 17, 8);
  ink(g, GOLD, 2.8);
  starPath(g, -1.5, -204.5, 8, 3.8);
  g.fillStyle = GOLD_L;
  g.fill();
  // đèn lồng hai bên
  lantern(g, -106, -147, 0.9);
  lantern(g, 106, -147, 0.9);
  tuft(g, -70, 8, 0.9);
  tuft(g, 66, 9, 0.8);
  tuft(g, 0, 6, 0.7);
}

/** Tờ giấy phất phơ quanh ghim (x, y). */
function flutterPaper(g: Ctx, x: number, y: number, w: number, h: number, col: string, pin: string, t: number, ph: number) {
  const k = Math.sin(t * 2.6 + ph);
  const dx = k * 3.4 + Math.sin(t * 4.1 + ph * 1.7) * 1.2;
  const lift = (k * 0.5 + 0.5) * 5;
  g.beginPath();
  g.moveTo(x - w / 2, y);
  g.lineTo(x + w / 2, y);
  g.quadraticCurveTo(x + w / 2 + dx * 0.3, y + h * 0.5, x + w / 2 + dx, y + h - lift);
  g.lineTo(x - w / 2 + dx, y + h - lift * 0.4);
  g.quadraticCurveTo(x - w / 2 + dx * 0.3, y + h * 0.5, x - w / 2, y);
  g.closePath();
  ink(g, col, 2.2);
  g.beginPath();
  for (let i = 0; i < 3; i++) {
    const ly = y + h * (0.34 + i * 0.17);
    const sx = dx * (0.34 + i * 0.17);
    g.moveTo(x - w / 2 + 4 + sx, ly);
    g.lineTo(x + w / 2 - (i === 2 ? w * 0.4 : 4) + sx, ly);
  }
  ink(g, null, 1.5, "#b9a58a");
  fillEl(g, x, y + 3, 3, 3, OUTLINE);
  fillEl(g, x, y + 3, 1.8, 1.8, pin);
}

function fxBoard(g: Ctx, t: number) {
  flutterPaper(g, -8, -88, 30, 36, PAPER, GOLD, t, 0);
  flutterPaper(g, 46, -80, 28, 30, "#e6ffe0", RED, t, 2.2);
  glow(g, -106, -130, 44, "#ffd98a", 0.4 + Math.sin(t * 3) * 0.05);
  glow(g, 106, -130, 44, "#ffd98a", 0.4 + Math.sin(t * 3 + 2) * 0.05);
  glow(g, 0, -203, 40, "#ffe58a", 0.42 + Math.sin(t * 2.4) * 0.16);
  for (let i = 0; i < 3; i++) {
    const a = t * 1.1 + i * (TAU / 3);
    const tw = 0.5 + 0.5 * Math.sin(t * 3 + i * 2);
    sparkle(g, Math.cos(a) * 24, -203 + Math.sin(a) * 10, 3 + tw * 5, "#fff9dc", t + i);
  }
}

/* ================================ THÁM HIỂM ================================ */

function paintExpedition(g: Ctx) {
  // thùng hàng + bao tải phía sau bàn
  crate(g, 123, -30, 40, 38, W2);
  crate(g, 127, -68, 26, 24, W1);
  blob(g, [70, -34, 70, -58, 84, -68, 98, -58, 100, -34], "#d9c08a", 2.8, 0.4);
  seg(g, [78, -62, 92, -62], W4, 2.4);
  fillEl(g, 92, -44, 6, 10, "rgba(120,90,40,0.2)");
  // cột cờ sau xe
  limb(g, -4, -60, -4, -192, 3.4, W4, 2);
  oval(g, -4, -194, 4, 4, GOLD, 2);

  // mui vải
  const cover = () => {
    g.beginPath();
    g.moveTo(-148, -60);
    g.bezierCurveTo(-150, -130, -124, -158, -76, -158);
    g.bezierCurveTo(-28, -158, -2, -130, -2, -60);
    g.closePath();
  };
  cover();
  ink(g, CREAM, 3.4);
  within(g, cover, () => {
    fillEl(g, -10, -90, 26, 80, "rgba(120,80,60,0.18)");
    fillEl(g, -100, -142, 34, 9, "rgba(255,255,255,0.6)", -0.3);
    g.strokeStyle = "#e0c9a0";
    g.lineWidth = 2.4;
    for (const x of [-112, -76, -40]) {
      g.beginPath();
      g.moveTo(x - 4, -60);
      g.quadraticCurveTo(x - 2, -130, x + 4, -160);
      g.stroke();
    }
  });
  box(g, -110, -116, 16, 14, 2.5, "#f08a6a", 2);
  seg(g, [-107, -109, -97, -109], "rgba(74,43,41,0.4)", 1.4);
  // cửa sau mui
  const rear = () => {
    g.beginPath();
    g.moveTo(-5, -60);
    g.bezierCurveTo(-5, -112, -14, -140, -32, -151);
    g.bezierCurveTo(-36, -122, -32, -86, -30, -60);
    g.closePath();
  };
  rear();
  ink(g, "#5a3a4a", 2.8);
  within(g, rear, () => {
    g.fillStyle = W2;
    g.fillRect(-30, -84, 20, 26);
    g.fillStyle = TEAL;
    g.fillRect(-26, -96, 18, 12);
  });
  // thùng xe + bánh xe
  box(g, -150, -66, 150, 38, 5, W1, 3.2);
  g.fillStyle = W3;
  g.fillRect(-148, -40, 146, 10);
  for (const x of [-112, -76, -40]) seg(g, [x, -64, x, -30], W3, 2);
  box(g, -154, -70, 158, 8, 3, W2, 2.8);
  wheel(g, -118, -24, 25);
  wheel(g, -36, -24, 25);
  // đèn treo sau xe
  limb(g, -4, -128, 12, -128, 3, W3, 1.8);
  lantern(g, 11, -128, 0.8);
  // ba lô tựa bánh xe
  blob(g, [-88, 6, -92, -20, -78, -32, -62, -22, -60, 6], "#6fb565", 2.8, 0.45);
  box(g, -84, -12, 18, 12, 3, "#57a04c", 2);
  limb(g, -86, -30, -66, -28, 6, "#e8655a", 2);

  // kính viễn vọng
  limb(g, 34, -40, 20, 8, 3.4, W3, 2);
  limb(g, 34, -40, 48, 8, 3.4, W3, 2);
  limb(g, 34, -40, 35, 2, 3.4, W4, 2);
  limb(g, 16, -34, 50, -58, 8, "#d9a441", 2.4);
  limb(g, 46, -55, 58, -63.5, 11, GOLD, 2.4);
  limb(g, 12, -31, 17, -34.5, 5, DARK, 1.8);
  oval(g, 34, -42, 4, 4, METAL_L, 2);

  // bàn bản đồ
  post(g, 62, 10, 30, 6, W4);
  post(g, 126, 10, 30, 6, W4);
  poly(g, [58, -42, 124, -42, 134, -24, 52, -24], W2, 3);
  poly(g, [52, -24, 134, -24, 134, -17, 52, -17], W3, 2.8);
  poly(g, [66, -40, 110, -40, 117, -27, 62, -27], "#f6e3b4", 2.2);
  for (const [x, y] of [[72, -31], [78, -34], [85, -33], [92, -36], [99, -34]]) fillEl(g, x, y, 1.3, 1, W4);
  seg(g, [103, -36, 108, -32], RED, 2.2);
  seg(g, [108, -36, 103, -32], RED, 2.2);
  oval(g, 122, -33, 6, 4.4, GOLD, 2);
  seg(g, [120, -34.5, 124, -31.5], RED, 1.6);
  // lửa trại nhỏ
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 0.3;
    oval(g, 2 + Math.cos(a) * 19, 24 + Math.sin(a) * 8, 6, 4.4, i % 2 ? ST : ST_L, 2);
  }
  limb(g, -10, 26, 14, 20, 6, "#9a6a48", 2.2);
  limb(g, -8, 20, 14, 27, 6, W4, 2.2);
  tuft(g, -142, 6, 0.8);
  tuft(g, 140, 12, 0.8);
  tuft(g, 84, 14, 0.7);
}

function fxExpedition(g: Ctx, t: number) {
  flag(g, -2, -190, 36, 20, TEAL, t, 2);
  flame(g, 2, 22, 9, 26, t);
  glow(g, 2, 10, 62, "#ffb060", 0.4 + Math.sin(t * 9) * 0.05);
  glow(g, 11, -113, 38, "#ffd98a", 0.4 + Math.sin(t * 3) * 0.05);
  const tw = Math.sin(t * 1.5);
  if (tw > 0.4) sparkle(g, 59, -66, 8 * (tw - 0.4), "#ffffff", t);
  for (let i = 0; i < 3; i++) {
    const p = (t * 0.5 + i / 3) % 1;
    fillEl(g, 2 + Math.sin(t * 2 + i * 2.2) * 8, 2 - p * 36, 1.8 * (1 - p) + 0.3, 1.8 * (1 - p) + 0.3, GOLD_L);
  }
}

/* =============================== SỔ PHIÊU LƯU ============================== */

function paintJournal(g: Ctx) {
  // chồng sách + nến
  box(g, -98, -8, 36, 10, 2.5, TEAL, 2.4);
  box(g, -96, -18, 32, 10, 2.5, GOLD, 2.4);
  box(g, -94, -27, 29, 9, 2.5, "#b48cff", 2.4);
  for (const [x, y, h] of [[-66, -6, 6], [-68, -16, 6], [-69, -25, 5]]) {
    g.fillStyle = PAPER;
    g.fillRect(x, y, 3, h);
  }
  box(g, -84, -44, 8, 17, 2.5, "#fff3d6", 2.2);
  seg(g, [-80, -44, -80, -47], OUTLINE, 1.6);
  // ghế đẩu + lọ mực + bút lông
  limb(g, 76, -30, 72, 4, 4, W3, 2.2);
  limb(g, 96, -30, 100, 4, 4, W3, 2.2);
  oval(g, 86, -32, 17, 6.4, W2, 2.6);
  g.beginPath();
  g.moveTo(88, -56);
  g.quadraticCurveTo(116, -80, 112, -120);
  g.quadraticCurveTo(94, -98, 88, -56);
  g.closePath();
  ink(g, WHITE, 2.2);
  g.beginPath();
  g.moveTo(104, -98);
  g.quadraticCurveTo(113, -108, 112, -120);
  g.quadraticCurveTo(105, -112, 104, -98);
  g.closePath();
  g.fillStyle = TEAL;
  g.fill();
  seg(g, [88, -56, 110, -114], "#b9a58a", 1.5);
  oval(g, 86, -44, 10.5, 9.5, "#3f4a7a", 2.6);
  box(g, 81.5, -58, 9, 8, 2, "#3f4a7a", 2.4);
  box(g, 79.5, -60, 13, 4.4, 2, "#5d6aa0", 2.2);
  fillEl(g, 81, -47, 2, 4, "rgba(255,255,255,0.6)", 0.3);

  // bục gỗ
  oval(g, 0, 2, 64, 17, W3, 3);
  oval(g, 0, -5, 58, 15, W1, 3);
  fillEl(g, -10, -7, 40, 8, lighten(W1, 0.18));
  const col = () => polyPath(g, [-21, -8, -15, -76, 15, -76, 21, -8]);
  col();
  ink(g, W2, 3);
  within(g, col, () => {
    g.fillStyle = W3;
    g.fillRect(6, -80, 20, 76);
    g.fillStyle = "rgba(255,255,255,0.22)";
    g.fillRect(-15, -80, 5, 76);
  });
  box(g, -19, -52, 38, 8, 3, W1, 2.6);
  starPath(g, 0, -30, 6, 2.6, 4);
  g.fillStyle = GOLD;
  g.fill();
  poly(g, [-62, -70, 62, -70, 54, -108, -54, -108], W1, 3.2);
  box(g, -72, -74, 144, 10, 4, W3, 3);

  // cuốn sổ khổng lồ đang mở
  poly(g, [-86, -80, 86, -80, 77, -150, -77, -150], "#a8475a", 3.4);
  for (const s of [-1, 1]) {
    poly(g, [s * 86, -80, s * 74, -80, s * 85, -90], GOLD, 2);
    poly(g, [s * 77, -150, s * 66, -150, s * 78.4, -140], GOLD, 2);
  }
  for (const s of [-1, 1]) {
    const page = () => {
      g.beginPath();
      g.moveTo(s * 1, -84);
      g.lineTo(s * 79, -85);
      g.lineTo(s * 72, -144);
      g.quadraticCurveTo(s * 36, -154, s * 1, -141);
      g.closePath();
    };
    page();
    ink(g, s < 0 ? PAPER : "#f8ecd2", 2.6);
    within(g, page, () => {
      fillEl(g, s * 2, -112, 9, 40, "rgba(160,120,70,0.22)");
      g.strokeStyle = "#d9c7a4";
      g.lineWidth = 1.6;
      for (const k of [3, 6]) {
        g.beginPath();
        g.moveTo(s * (79 - k), -85);
        g.lineTo(s * (72 - k), -144);
        g.stroke();
      }
    });
  }
  // chữ + hình minh hoạ
  for (let i = 0; i < 6; i++) {
    const y = -134 + i * 8.4;
    seg(g, [-64 + i * 0.7, y, -64 + i * 0.7 + (i % 3 === 2 ? 30 : 46), y + 1.2], "#c2ad8a", 2);
  }
  starPath(g, 44, -124, 9, 4);
  ink(g, GOLD, 1.8);
  poly(g, [22, -96, 60, -98, 58, -108, 40, -116, 24, -106], "#bfe6c8", 1.8);
  seg(g, [28, -100, 36, -106, 44, -102, 52, -104], RED, 1.8);
  seg(g, [14, -134, 30, -133], "#c2ad8a", 2);
  seg(g, [14, -126, 26, -125], "#c2ad8a", 2);
  // dải đánh dấu trang
  poly(g, [-5, -84, 5, -84, 5, -56, 0, -62, -5, -56], RED, 2.2);
  tuft(g, -104, 4, 0.8);
  tuft(g, 108, 6, 0.8);
  flower(g, 60, 12, "#ffe08a");
}

function fxJournal(g: Ctx, t: number) {
  glow(g, 0, -116, 84, "#fff3c9", 0.2 + Math.sin(t * 1.6) * 0.06);
  const spots = [-48, -118, 30, -128, -20, -100, 56, -104, -62, -138];
  for (let i = 0; i < spots.length; i += 2) {
    const ph = t * 1.3 + i * 1.9;
    const k = Math.sin(ph);
    if (k > 0) sparkle(g, spots[i], spots[i + 1] - ((ph % TAU) / TAU) * 14, 7 * k, i % 4 ? "#fff9dc" : GOLD_L, t * 0.7 + i);
  }
  for (let i = 0; i < 3; i++) {
    const p = (t * 0.28 + i / 3) % 1;
    fillEl(g, -30 + i * 30 + Math.sin(t * 1.2 + i * 2) * 6, -140 - p * 22, 2 * (1 - p) + 0.4, 2 * (1 - p) + 0.4, `rgba(255,243,201,${1 - p})`);
  }
  flame(g, -80, -47, 3.4, 9, t, 1, 2, false);
  glow(g, -80, -50, 26, "#ffd98a", 0.32 + Math.sin(t * 8) * 0.05);
}

/* ================================ BIA CỔ NGỮ =============================== */

const RUNE_COLS = ["#ff8a7a", "#7ec8ff", "#9fe3a8", "#7fe0a0", "#f2c14e", "#b48cff"];
const STELE_GLYPHS: [number, number][] = [[-17, -152], [17, -152], [-17, -114], [17, -114], [-17, -76], [17, -76]];

function paintRunes(g: Ctx) {
  // bệ đá hai bậc
  oval(g, 0, 3, 78, 21, ST_D, 3);
  oval(g, 0, -5, 66, 17, ST, 3);
  fillEl(g, -14, -8, 40, 7, ST_L);
  // hai tảng đá nhỏ hai bên
  const left = [-80, 2, -82, -28, -70, -46, -58, -30, -56, 2];
  blob(g, left, ST, 2.8, 0.4);
  within(g, () => blobPath(g, left, true, 0.4), () => fillEl(g, -60, -14, 8, 24, ST_D));
  glyphPath(g, 4, -70, -22, 6);
  ink(g, null, 2.2, ST_DD);
  blob(g, [56, 4, 58, -20, 70, -30, 82, -16, 82, 4], ST_D, 2.8, 0.4);
  fillEl(g, 66, -22, 6, 3, ST_L, -0.4);
  // thân bia
  const stele = () => {
    g.beginPath();
    g.moveTo(-48, -8);
    g.lineTo(-42, -178);
    g.quadraticCurveTo(-42, -224, 0, -226);
    g.quadraticCurveTo(42, -224, 42, -178);
    g.lineTo(48, -8);
    g.closePath();
  };
  stele();
  ink(g, ST, 3.6);
  within(g, stele, () => {
    g.fillStyle = ST_D;
    g.fillRect(24, -230, 30, 226);
    g.fillStyle = ST_L;
    g.fillRect(-50, -230, 11, 226);
    fillEl(g, -14, -216, 22, 7, ST_L, -0.2);
    fillEl(g, 0, -10, 60, 16, alpha(ST_DD, 0.45));
    // rêu phủ chân và vai bia
    for (const [x, y, r] of [[-44, -14, 15], [-22, -6, 13], [4, -4, 12], [30, -8, 15], [48, -18, 12], [-42, -196, 12], [-32, -212, 9]]) fillEl(g, x, y, r, r * 0.8, MOSS);
    for (const [x, y] of [[-44, -18], [30, -12], [-40, -200]]) fillEl(g, x, y, 6, 3, lighten(MOSS, 0.3));
  });
  // viền khắc + vết nứt
  g.beginPath();
  g.moveTo(-34, -34);
  g.lineTo(-30, -176);
  g.quadraticCurveTo(-30, -211, 0, -213);
  g.quadraticCurveTo(30, -211, 30, -176);
  g.lineTo(34, -34);
  ink(g, null, 2.2, ST_DD);
  seg(g, [36, -130, 28, -118, 34, -104], ST_DD, 2);
  seg(g, [-40, -60, -32, -52], ST_DD, 2);
  poly(g, [40, -196, 46, -186, 38, -184], ST_D, 2);
  // ấn tròn trên đỉnh
  ellipsePath(g, 0, -190, 13, 13);
  ink(g, "#c4bed2", 2.6, ST_DD);
  starPath(g, 0, -190, 9, 3.4, 4);
  g.fillStyle = ST_DD;
  g.fill();
  // 6 ký tự khắc chìm
  for (let i = 0; i < 6; i++) {
    const [x, y] = STELE_GLYPHS[i];
    glyphPath(g, i, x + 1, y + 1.2, 12);
    ink(g, null, 4.6, ST_L);
    glyphPath(g, i, x, y, 12);
    ink(g, null, 4.2, ST_DD);
  }
  // dây leo + đá cuội + hoa
  curve(g, -47, -20, -52, -70, -43, -120, "#5ea04e", 2.6);
  for (const [x, y, r] of [[-51, -44, -0.6], [-50, -76, -0.9], [-46, -104, -0.5]]) oval(g, x, y, 5.4, 3, MOSS, 1.6, r);
  rock(g, -32, 18, 9, 7, ST);
  rock(g, 38, 20, 10, 7, ST_L);
  seg(g, [-6, 16, -6, 8], "#f8ead2", 4);
  g.beginPath();
  g.arc(-6, 7, 6.4, Math.PI, 0);
  g.closePath();
  ink(g, "#a98ae8", 2);
  tuft(g, -84, 6, 0.8);
  tuft(g, 84, 8, 0.8);
  flower(g, 20, 22, "#c9a0ff");
  flower(g, -56, 16, "#ffffff");
}

function fxRunes(g: Ctx, t: number) {
  // các ký tự lần lượt sáng, rồi cùng bừng lên
  const cyc = (t * 0.8) % 8.5;
  const idx = Math.floor(cyc);
  const fr = cyc - idx;
  const all = cyc >= 6 ? Math.sin(((cyc - 6) / 2.5) * Math.PI) : 0;
  for (let i = 0; i < 6; i++) {
    const [x, y] = STELE_GLYPHS[i];
    let lv = 0;
    if (cyc >= 6) lv = 0.55 + 0.45 * all;
    else if (i < idx) lv = 0.55;
    else if (i === idx) lv = Math.min(1, fr * 2.5) * (0.55 + 0.45 * Math.sin(fr * Math.PI));
    if (lv <= 0.02) continue;
    if (i === idx || cyc >= 6) glow(g, x, y, 24, RUNE_COLS[i], lv * 0.7);
    g.globalAlpha = lv;
    glyphPath(g, i, x, y, 12);
    ink(g, null, 3.2, RUNE_COLS[i]);
  }
  g.globalAlpha = 1;
  if (cyc >= 6) {
    glow(g, 0, -190, 40, "#fff3c9", all * 0.8);
    starPath(g, 0, -190, 9, 3.4, 4);
    g.fillStyle = `rgba(255,246,201,${all})`;
    g.fill();
    sparkle(g, 0, -190, 16 * all, "#ffffff", t);
  }
  for (let i = 0; i < 3; i++) {
    const p = (t * 0.22 + i / 3) % 1;
    sparkle(g, (i - 1) * 54 + Math.sin(t + i * 2) * 6, -30 - p * 170, 5 * Math.sin(p * Math.PI), RUNE_COLS[(i * 2 + idx) % 6], t + i);
  }
}

/* --------------------------------- bảng gọi -------------------------------- */

const PAINT: Record<StationKind, (g: Ctx) => void> = {
  fishing: paintFishing,
  mining: paintMining,
  dig: paintDig,
  woodcut: paintWoodcut,
  slime: paintSlime,
  archery: paintArchery,
  sword: paintSword,
  dodge: paintDodge,
  forge: paintForge,
  alchemy: paintAlchemy,
  rune: paintRune,
  petrace: paintPetrace,
  board: paintBoard,
  expedition: paintExpedition,
  journal: paintJournal,
  runes: paintRunes,
};

const FX: Record<StationKind, (g: Ctx, t: number) => void> = {
  fishing: fxFishing,
  mining: fxMining,
  dig: fxDig,
  woodcut: fxWoodcut,
  slime: fxSlime,
  archery: fxArchery,
  sword: fxSword,
  dodge: fxDodge,
  forge: fxForge,
  alchemy: fxAlchemy,
  rune: fxRune,
  petrace: fxPetrace,
  board: fxBoard,
  expedition: fxExpedition,
  journal: fxJournal,
  runes: fxRunes,
};

/** Phần tĩnh, vẽ quanh gốc (0,0) = điểm neo mặt đất, +y hướng xuống. Sẽ được nướng vào canvas đệm một lần. */
export function paintStation(ctx: Ctx, kind: StationKind): void {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  PAINT[kind](ctx);
  ctx.restore();
}

/** Phần động vẽ đè mỗi frame, cùng hệ toạ độ với `paintStation`. */
export function paintStationFx(ctx: Ctx, kind: StationKind, time: number): void {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  FX[kind](ctx, time);
  ctx.restore();
}
