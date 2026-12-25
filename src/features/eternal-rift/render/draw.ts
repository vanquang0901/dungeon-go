/**
 * Bộ công cụ vẽ nền tảng cho phong cách Cute Chibi Fantasy – Storybook RPG:
 * viền nâu ấm, bo tròn, tô phẳng + một lớp bóng + một lớp highlight.
 * Mọi sprite trong game (nhân vật, quái, vũ khí, cây cối, icon) đều dựng từ đây.
 */

import { TAU } from "../core/math";

export type Ctx = CanvasRenderingContext2D;

/** Màu viền chuẩn của toàn bộ game (nâu ấm, không dùng đen thuần). */
export const OUTLINE = "#4a2b29";
export const OUTLINE_SOFT = "#6d463c";

/* ---------------------------------- màu ---------------------------------- */

const rgbCache = new Map<string, [number, number, number]>();

export function toRgb(hex: string): [number, number, number] {
  let v = rgbCache.get(hex);
  if (v) return v;
  let h = hex.replace("#", "");
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h.slice(0, 6), 16);
  v = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  rgbCache.set(hex, v);
  return v;
}

const hx = (n: number) =>
  Math.round(Math.max(0, Math.min(255, n)))
    .toString(16)
    .padStart(2, "0");

const mixCache = new Map<string, string>();

/** Trộn hai màu hex, t = 0 → a, t = 1 → b. Có cache vì gọi mỗi frame. */
export function mix(a: string, b: string, t: number): string {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const q = Math.round(t * 24);
  const key = `${a}|${b}|${q}`;
  let v = mixCache.get(key);
  if (v) return v;
  const k = q / 24;
  const A = toRgb(a);
  const B = toRgb(b);
  v = `#${hx(A[0] + (B[0] - A[0]) * k)}${hx(A[1] + (B[1] - A[1]) * k)}${hx(A[2] + (B[2] - A[2]) * k)}`;
  mixCache.set(key, v);
  return v;
}

export const darken = (c: string, t = 0.2) => mix(c, "#3b1f2b", t);
export const lighten = (c: string, t = 0.25) => mix(c, "#fff8ec", t);

export function alpha(hex: string, a: number) {
  const [r, g, b] = toRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

/* --------------------------------- shape --------------------------------- */

export function ellipsePath(
  ctx: Ctx,
  x: number,
  y: number,
  rx: number,
  ry: number,
  rot = 0,
) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, TAU);
}

export function roundRectPath(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/**
 * Đường cong mềm đi qua các điểm (Catmull-Rom → Bézier). Dùng cho mọi khối
 * hữu cơ: tóc, áo choàng, slime, tán cây...
 */
export function blobPath(ctx: Ctx, pts: number[], closed = true, tension = 0.5) {
  const n = pts.length / 2;
  if (n < 2) return;
  ctx.beginPath();
  const P = (i: number): [number, number] => {
    const k = closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i));
    return [pts[k * 2], pts[k * 2 + 1]];
  };
  const [sx, sy] = P(0);
  ctx.moveTo(sx, sy);
  const count = closed ? n : n - 1;
  for (let i = 0; i < count; i++) {
    const p0 = P(i - 1);
    const p1 = P(i);
    const p2 = P(i + 1);
    const p3 = P(i + 2);
    const t = tension / 3;
    ctx.bezierCurveTo(
      p1[0] + (p2[0] - p0[0]) * t * 2,
      p1[1] + (p2[1] - p0[1]) * t * 2,
      p2[0] - (p3[0] - p1[0]) * t * 2,
      p2[1] - (p3[1] - p1[1]) * t * 2,
      p2[0],
      p2[1],
    );
  }
  if (closed) ctx.closePath();
}

export function polyPath(ctx: Ctx, pts: number[], closed = true) {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  if (closed) ctx.closePath();
}

export function starPath(
  ctx: Ctx,
  x: number,
  y: number,
  rOuter: number,
  rInner: number,
  points = 5,
  rot = -Math.PI / 2,
) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? rOuter : rInner;
    const a = rot + (i * Math.PI) / points;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/** Tô + viền path hiện tại theo style chuẩn. */
export function ink(
  ctx: Ctx,
  fill: string | CanvasGradient | CanvasPattern | null,
  lw = 2.4,
  stroke: string | null = OUTLINE,
) {
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke && lw > 0) {
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.lineWidth = lw;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

/** Chi (tay, chân): viên nang có viền, vẽ bằng 2 nét chồng nhau. */
export function limb(
  ctx: Ctx,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  w: number,
  fill: string,
  lw = 2.4,
  stroke = OUTLINE,
) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = w + lw * 2;
  ctx.stroke();
  ctx.strokeStyle = fill;
  ctx.lineWidth = w;
  ctx.stroke();
}

/** Ngôi sao 4 cánh lấp lánh (sparkle). */
export function sparkle(
  ctx: Ctx,
  x: number,
  y: number,
  r: number,
  color = "#fff",
  rot = 0,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  const k = r * 0.22;
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(k, -k, r, 0);
  ctx.quadraticCurveTo(k, k, 0, r);
  ctx.quadraticCurveTo(-k, k, -r, 0);
  ctx.quadraticCurveTo(-k, -k, 0, -r);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

/** Bóng đổ elip trên mặt đất. */
export function groundShadow(
  ctx: Ctx,
  x: number,
  y: number,
  rx: number,
  ry = rx * 0.42,
  a = 0.26,
) {
  ctx.fillStyle = `rgba(40,24,46,${a})`;
  ellipsePath(ctx, x, y, rx, ry);
  ctx.fill();
}

const glowCache = new Map<string, HTMLCanvasElement>();

/**
 * Quầng sáng mềm dựng sẵn (radial gradient bake ra canvas) để vẽ nhanh bằng
 * drawImage thay vì shadowBlur.
 */
export function glowSprite(color: string, size = 128): HTMLCanvasElement {
  const key = `${color}|${size}`;
  let c = glowCache.get(key);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const [r, gg, b] = toRgb(color);
  const grad = g.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2,
  );
  grad.addColorStop(0, `rgba(${r},${gg},${b},0.9)`);
  grad.addColorStop(0.25, `rgba(${r},${gg},${b},0.45)`);
  grad.addColorStop(0.6, `rgba(${r},${gg},${b},0.12)`);
  grad.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  glowCache.set(key, c);
  return c;
}

export function drawGlow(
  ctx: Ctx,
  x: number,
  y: number,
  r: number,
  color: string,
  a = 1,
  squash = 1,
) {
  if (a <= 0 || r <= 0) return;
  const s = glowSprite(color);
  const prev = ctx.globalAlpha;
  ctx.globalAlpha = prev * Math.min(1, a);
  ctx.drawImage(s, x - r, y - r * squash, r * 2, r * 2 * squash);
  ctx.globalAlpha = prev;
}

/** Tạo canvas phụ (sprite bake sẵn). */
export function makeCanvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return [c, c.getContext("2d")!];
}

/** Chữ có viền dày kiểu storybook. */
export function inkText(
  ctx: Ctx,
  text: string,
  x: number,
  y: number,
  fill: string,
  lw = 4,
  stroke = OUTLINE,
) {
  ctx.lineJoin = "round";
  ctx.miterLimit = 2;
  if (lw > 0) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}
