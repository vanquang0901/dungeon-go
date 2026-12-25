/** Tiện ích toán học dùng chung. Không phụ thuộc DOM hay canvas. */

export const TAU = Math.PI * 2;

/** Tỉ lệ nén trục dọc của mặt đất khi chiếu Isometric (2:1). */
export const ISO_Y = 0.5;

export const clamp = (v: number, a: number, b: number) =>
  v < a ? a : v > b ? b : v;
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const invLerp = (a: number, b: number, v: number) =>
  clamp01((v - a) / (b - a));
export const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

/** Tiến dần tới target theo hàm mũ, độc lập frame rate. */
export const damp = (v: number, target: number, lambda: number, dt: number) =>
  lerp(v, target, 1 - Math.exp(-lambda * dt));

export const approach = (v: number, target: number, maxDelta: number) =>
  v < target ? Math.min(v + maxDelta, target) : Math.max(v - maxDelta, target);

export const dist = (ax: number, ay: number, bx: number, by: number) =>
  Math.hypot(bx - ax, by - ay);
export const dist2 = (ax: number, ay: number, bx: number, by: number) =>
  (bx - ax) * (bx - ax) + (by - ay) * (by - ay);

/** Hiệu góc b - a, đưa về [-PI, PI]. */
export function angleDiff(a: number, b: number) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

export const angleLerp = (a: number, b: number, t: number) =>
  a + angleDiff(a, b) * t;

export const ease = {
  outQuad: (t: number) => 1 - (1 - t) * (1 - t),
  inQuad: (t: number) => t * t,
  inOutQuad: (t: number) =>
    t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2,
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  inCubic: (t: number) => t * t * t,
  outQuart: (t: number) => 1 - Math.pow(1 - t, 4),
  outBack: (t: number) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  inBack: (t: number) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return c3 * t * t * t - c1 * t * t;
  },
  outElastic: (t: number) => {
    if (t === 0 || t === 1) return t;
    return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (TAU / 3)) + 1;
  },
  /** 0 → 1 → 0, đỉnh ở giữa. */
  arc: (t: number) => Math.sin(clamp01(t) * Math.PI),
};

/**
 * 8 hướng sprite theo GDD 3.2. Góc đo trên mặt đất: 0 = Đông (phải màn hình),
 * PI/2 = Nam (về phía camera).
 */
export const DIR_NAMES = [
  "east",
  "south_east",
  "south",
  "south_west",
  "west",
  "north_west",
  "north",
  "north_east",
] as const;
export type DirName = (typeof DIR_NAMES)[number];

/** Chuyển góc bất kỳ sang chỉ số hướng 0..7 (mỗi cung 45°). */
export function dir8(angle: number) {
  const a = ((angle % TAU) + TAU) % TAU;
  return Math.round(a / (TAU / 8)) % 8;
}

export const dirAngle = (dir: number) => (dir * TAU) / 8;

/** Điểm p có nằm trong hình quạt (ox, oy, hướng dirAngle, nửa góc half, bán kính range)? */
export function inArc(
  ox: number,
  oy: number,
  facing: number,
  half: number,
  range: number,
  px: number,
  py: number,
  pr = 0,
) {
  const dx = px - ox;
  const dy = py - oy;
  const d = Math.hypot(dx, dy);
  if (d > range + pr) return false;
  if (d < pr + 8) return true;
  const a = Math.atan2(dy, dx);
  // Nới góc theo bán kính mục tiêu để mục tiêu to không bị trượt ở rìa cung.
  const slack = Math.asin(Math.min(1, pr / Math.max(d, 1)));
  return Math.abs(angleDiff(facing, a)) <= half + slack;
}

/** Khoảng cách từ điểm tới đoạn thẳng. */
export function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
) {
  const abx = bx - ax;
  const aby = by - ay;
  const l2 = abx * abx + aby * aby;
  const t = l2 === 0 ? 0 : clamp01(((px - ax) * abx + (py - ay) * aby) / l2);
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}

export function formatTime(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

export function formatNumber(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${(n / 1000).toFixed(1)}K`;
  return String(Math.round(n));
}
