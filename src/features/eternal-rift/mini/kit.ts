/**
 * Bộ đồ nghề vẽ dùng chung cho mọi mini game: hiệu ứng (MiniFx), phông nền
 * storybook nhiều lớp, khung HUD, nhân vật chibi cầm dụng cụ. Mục tiêu là 12 mini
 * game trông như cùng một bàn tay vẽ: viền nâu ấm, khối bo tròn, màu phẳng +
 * một lớp bóng + một lớp sáng.
 *
 * Mọi toạ độ là toạ độ sân khấu 1280×720. Nền phải phủ kín `view` (rộng hơn sân
 * khấu khi cửa sổ không phải 16:9), nên các hàm paint* đều nhận `view`.
 */

import { clamp, clamp01, ease, TAU } from "../core/math";
import { type ChibiOpts, drawChibi, type FaceKind, type Outfit, type WeaponKind } from "../render/chibi";
import { type AnimName, poseFor } from "../render/chibiAnim";
import { alpha, type Ctx, darken, drawGlow, ellipsePath, ink, inkText, lighten, mix, OUTLINE, roundRectPath, sparkle, starPath } from "../render/draw";
import { type MiniEnv, type MiniInput, type MiniView, STAGE_H, STAGE_W } from "./types";

export { STAGE_H, STAGE_W };

/* --------------------------------- bảng màu ------------------------------- */

export const K = {
  ink: OUTLINE,
  cream: "#fff6e0",
  cream2: "#f6e6c6",
  cream3: "#ecd6ae",
  panel: "rgba(64,38,44,0.84)",
  gold: "#f2c14e",
  goldLight: "#ffe58a",
  red: "#ff6b6b",
  green: "#7cc576",
  blue: "#62a8e8",
  violet: "#b07be6",
  perfect: "#ffe58a",
  great: "#9fe8ff",
  good: "#b6f0a0",
  miss: "#ff9a9a",
} as const;

/** Màu của bốn hạng Đồng / Bạc / Vàng / Kim Cương (chỉ số 1..4, 0 = chưa có hạng). */
export const RANK_COLORS = ["#b9b2a6", "#d99a6c", "#cfd8e6", "#f2c14e", "#9fe8ff"];
export const RANK_NAMES = ["Chưa xếp hạng", "Đồng", "Bạc", "Vàng", "Kim Cương"];

let kitFont = "sans-serif";
/** MiniHost gọi một lần để mọi chữ trong mini game dùng đúng font của game. */
export function setKitFont(font: string) {
  kitFont = font;
}
export const getKitFont = () => kitFont;

/** Số giả ngẫu nhiên ổn định theo chỉ số, dùng cho phông nền (không phụ thuộc Rng của phiên chơi). */
export function hash(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export const pulse = (time: number, speed = 4, lo = 0, hi = 1) => lo + (hi - lo) * (0.5 + 0.5 * Math.sin(time * speed));

/* ----------------------------------- chữ ---------------------------------- */

export interface LabelOpts {
  size?: number;
  color?: string;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  weight?: number;
  /** Độ dày viền. 0 = không viền. */
  lw?: number;
  stroke?: string;
}

/** Chữ viền dày kiểu storybook. Mặc định: 20px, trắng kem, căn giữa. */
export function label(ctx: Ctx, text: string, x: number, y: number, o: LabelOpts = {}) {
  const size = o.size ?? 20;
  ctx.font = `${o.weight ?? 800} ${size}px ${kitFont}`;
  ctx.textAlign = o.align ?? "center";
  ctx.textBaseline = o.baseline ?? "middle";
  inkText(ctx, text, x, y, o.color ?? K.cream, o.lw ?? Math.max(3, size * 0.2), o.stroke ?? OUTLINE);
}

export function measure(ctx: Ctx, text: string, size = 20, weight = 800) {
  ctx.font = `${weight} ${size}px ${kitFont}`;
  return ctx.measureText(text).width;
}

/* --------------------------------- hiệu ứng -------------------------------- */

export type PartKind = "dot" | "spark" | "star" | "leaf" | "drop" | "smoke" | "chip" | "bubble";

interface Part {
  kind: PartKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  g: number;
  drag: number;
  life: number;
  max: number;
  r: number;
  color: string;
  rot: number;
  vr: number;
}

interface Ring {
  x: number;
  y: number;
  r0: number;
  r1: number;
  t: number;
  dur: number;
  color: string;
  lw: number;
}

interface FloatText {
  x: number;
  y: number;
  vy: number;
  t: number;
  dur: number;
  str: string;
  color: string;
  size: number;
}

export interface BurstOpts {
  n?: number;
  color?: string | string[];
  kind?: PartKind;
  /** Tốc độ ban đầu (px/s), ngẫu nhiên trong [speed*0.4, speed]. */
  speed?: number;
  /** Hướng chính (rad) và độ xoè. Mặc định toả tròn. */
  angle?: number;
  spread?: number;
  gravity?: number;
  life?: number;
  r?: number;
  drag?: number;
}

/**
 * Hạt, vòng lan, chữ nổi, rung và chớp màn hình cho một mini game.
 * Dùng Math.random vì chỉ là trang trí, không ảnh hưởng logic hay điểm.
 */
export class MiniFx {
  private parts: Part[] = [];
  private rings: Ring[] = [];
  private texts: FloatText[] = [];
  private shakeT = 0;
  private shakeDur = 0.001;
  private shakeAmp = 0;
  flashA = 0;
  flashColor = "#ffffff";
  /** Độ lệch rung hiện tại; cộng vào ctx.translate trước khi vẽ cảnh. */
  ox = 0;
  oy = 0;

  burst(x: number, y: number, o: BurstOpts = {}) {
    const n = o.n ?? 10;
    const cols = Array.isArray(o.color) ? o.color : [o.color ?? "#ffffff"];
    const speed = o.speed ?? 220;
    const spread = o.spread ?? TAU;
    const base = o.angle ?? 0;
    for (let i = 0; i < n; i++) {
      if (this.parts.length > 520) this.parts.shift();
      const a = base + (Math.random() - 0.5) * spread;
      const v = speed * (0.4 + Math.random() * 0.6);
      const life = (o.life ?? 0.6) * (0.7 + Math.random() * 0.6);
      this.parts.push({
        kind: o.kind ?? "dot", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        g: o.gravity ?? 520, drag: o.drag ?? 1.4, life, max: life,
        r: (o.r ?? 5) * (0.7 + Math.random() * 0.6), color: cols[i % cols.length],
        rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 10,
      });
    }
  }

  ring(x: number, y: number, color = "#ffffff", r0 = 10, r1 = 80, dur = 0.4, lw = 6) {
    this.rings.push({ x, y, r0, r1, t: 0, dur, color, lw });
  }

  /** Chữ nổi bay lên rồi tan: điểm số, "HOÀN HẢO!", "+3 Gỗ"... */
  text(x: number, y: number, str: string, color: string = K.cream, size = 26, dur = 0.9) {
    if (this.texts.length > 40) this.texts.shift();
    this.texts.push({ x, y, vy: -70, t: 0, dur, str, color, size });
  }

  shake(amp = 8, dur = 0.25) {
    if (amp >= this.shakeAmp || this.shakeT <= 0) {
      this.shakeAmp = amp;
      this.shakeT = dur;
      this.shakeDur = dur;
    }
  }

  flash(color = "#ffffff", a = 0.35) {
    this.flashColor = color;
    this.flashA = Math.max(this.flashA, a);
  }

  clear() {
    this.parts.length = 0;
    this.rings.length = 0;
    this.texts.length = 0;
    this.shakeT = 0;
    this.flashA = 0;
  }

  update(dt: number) {
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.parts.splice(i, 1);
        continue;
      }
      const k = Math.exp(-p.drag * dt);
      p.vx *= k;
      p.vy = p.vy * k + p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].t += dt;
      if (this.rings[i].t >= this.rings[i].dur) this.rings.splice(i, 1);
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.t += dt;
      t.y += t.vy * dt;
      t.vy *= Math.exp(-2.2 * dt);
      if (t.t >= t.dur) this.texts.splice(i, 1);
    }
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const k = Math.max(0, this.shakeT / this.shakeDur);
      this.ox = (Math.random() * 2 - 1) * this.shakeAmp * k;
      this.oy = (Math.random() * 2 - 1) * this.shakeAmp * k;
    } else {
      this.ox = 0;
      this.oy = 0;
      this.shakeAmp = 0;
    }
    this.flashA = Math.max(0, this.flashA - dt * 1.8);
  }

  /** Vẽ hạt + vòng + chữ nổi (gọi sau khi vẽ cảnh, trước HUD). */
  draw(ctx: Ctx) {
    for (const r of this.rings) {
      const u = r.t / r.dur;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r0 + (r.r1 - r.r0) * ease.outCubic(u), 0, TAU);
      ctx.strokeStyle = alpha(r.color, 1 - u);
      ctx.lineWidth = r.lw * (1 - u * 0.7);
      ctx.stroke();
    }
    for (const p of this.parts) {
      const u = p.life / p.max;
      ctx.globalAlpha = Math.min(1, u * 2.2);
      switch (p.kind) {
        case "spark":
          sparkle(ctx, p.x, p.y, p.r * (0.5 + u), p.color, p.rot);
          break;
        case "star":
          starPath(ctx, p.x, p.y, p.r, p.r * 0.45, 5, p.rot);
          ink(ctx, p.color, 1.6);
          break;
        case "leaf":
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.beginPath();
          ctx.ellipse(0, 0, p.r, p.r * 0.45, 0, 0, TAU);
          ink(ctx, p.color, 1.4);
          ctx.restore();
          break;
        case "chip":
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.beginPath();
          ctx.moveTo(-p.r, -p.r * 0.5);
          ctx.lineTo(p.r * 0.8, -p.r * 0.7);
          ctx.lineTo(p.r, p.r * 0.5);
          ctx.lineTo(-p.r * 0.6, p.r * 0.7);
          ctx.closePath();
          ink(ctx, p.color, 1.6);
          ctx.restore();
          break;
        case "drop":
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, p.r * 0.55, p.r, Math.atan2(p.vy, p.vx) - Math.PI / 2, 0, TAU);
          ctx.fillStyle = p.color;
          ctx.fill();
          break;
        case "smoke":
          ctx.globalAlpha = u * 0.5;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * (1.6 - u * 0.6), 0, TAU);
          ctx.fillStyle = p.color;
          ctx.fill();
          break;
        case "bubble":
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, TAU);
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 2;
          ctx.stroke();
          break;
        default:
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * (0.4 + u * 0.6), 0, TAU);
          ctx.fillStyle = p.color;
          ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    for (const t of this.texts) {
      const u = t.t / t.dur;
      const pop = u < 0.18 ? ease.outBack(u / 0.18) : 1;
      ctx.globalAlpha = u > 0.7 ? 1 - (u - 0.7) / 0.3 : 1;
      label(ctx, t.str, t.x, t.y, { size: t.size * (0.6 + 0.4 * pop), color: t.color });
    }
    ctx.globalAlpha = 1;
  }

  /** Chớp toàn màn hình (gọi cuối cùng, sau HUD). */
  drawFlash(ctx: Ctx, view: MiniView) {
    if (this.flashA <= 0.01) return;
    ctx.fillStyle = alpha(this.flashColor, Math.min(0.8, this.flashA));
    ctx.fillRect(view.left, view.top, view.right - view.left, view.bottom - view.top);
  }
}

/* --------------------------------- phông nền ------------------------------- */

/** Bầu trời gradient dọc phủ kín view. `stops`: [vị trí 0..1, màu]. */
export function paintSky(ctx: Ctx, view: MiniView, stops: [number, string][], y0 = view.top, y1 = STAGE_H) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  for (const [p, c] of stops) g.addColorStop(p, c);
  ctx.fillStyle = g;
  ctx.fillRect(view.left, view.top, view.right - view.left, view.bottom - view.top);
}

export function paintSun(ctx: Ctx, x: number, y: number, r: number, color = "#fff3b0", glow = "#ffd98a") {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  drawGlow(ctx, x, y, r * 4.2, glow, 0.55);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = color;
  ctx.fill();
}

export function paintMoon(ctx: Ctx, x: number, y: number, r: number) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  drawGlow(ctx, x, y, r * 4.5, "#bcd4ff", 0.5);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = "#f6f1ff";
  ctx.fill();
  ctx.fillStyle = "rgba(170,170,220,0.35)";
  for (const [dx, dy, rr] of [[-0.3, -0.2, 0.22], [0.25, 0.3, 0.16], [0.1, -0.4, 0.1]] as const) {
    ctx.beginPath();
    ctx.arc(x + dx * r, y + dy * r, rr * r, 0, TAU);
    ctx.fill();
  }
}

export function paintStars(ctx: Ctx, view: MiniView, time: number, n = 60, seed = 1, yMax = 320) {
  const w = view.right - view.left;
  for (let i = 0; i < n; i++) {
    const x = view.left + hash(seed + i * 3.1) * w;
    const y = view.top + hash(seed + i * 7.7) * (yMax - view.top);
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * (0.6 + hash(i) * 1.6) + i));
    ctx.globalAlpha = tw;
    sparkle(ctx, x, y, 2 + hash(i + 9) * 3.5, "#ffffff", 0);
  }
  ctx.globalAlpha = 1;
}

/** Mây bông trôi ngang. */
export function paintClouds(
  ctx: Ctx, view: MiniView, time: number,
  o: { y?: number; n?: number; speed?: number; alpha?: number; color?: string; seed?: number; scale?: number; band?: number } = {},
) {
  const n = o.n ?? 5;
  const w = view.right - view.left + 400;
  ctx.fillStyle = o.color ?? "#ffffff";
  ctx.globalAlpha = o.alpha ?? 0.85;
  for (let i = 0; i < n; i++) {
    const s = (o.scale ?? 1) * (0.7 + hash((o.seed ?? 0) + i * 5.3) * 0.8);
    const x = view.left - 200 + ((hash((o.seed ?? 0) + i) * w + time * (o.speed ?? 8) * (0.6 + hash(i + 2) * 0.8)) % w);
    const y = (o.y ?? 110) + (hash((o.seed ?? 0) + i * 2.9) - 0.5) * (o.band ?? 90);
    ctx.beginPath();
    ctx.arc(x, y, 30 * s, 0, TAU);
    ctx.arc(x + 34 * s, y - 14 * s, 38 * s, 0, TAU);
    ctx.arc(x + 76 * s, y - 2 * s, 30 * s, 0, TAU);
    ctx.arc(x + 40 * s, y + 10 * s, 34 * s, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Dải đồi lượn sóng tô kín xuống đáy view. `shift` để làm parallax. */
export function paintHills(
  ctx: Ctx, view: MiniView,
  o: { baseY: number; amp?: number; color: string; seed?: number; wave?: number; shift?: number; outline?: boolean; top?: string },
) {
  const amp = o.amp ?? 40;
  const wave = o.wave ?? 260;
  const seed = o.seed ?? 0;
  const yAt = (x: number) => {
    const t = (x + (o.shift ?? 0)) / wave;
    return o.baseY - (Math.sin(t + seed) * 0.6 + Math.sin(t * 2.3 + seed * 1.7) * 0.28 + Math.sin(t * 0.47 + seed * 0.3) * 0.5) * amp;
  };
  ctx.beginPath();
  ctx.moveTo(view.left - 10, view.bottom + 10);
  for (let x = view.left - 10; x <= view.right + 20; x += 20) ctx.lineTo(x, yAt(x));
  ctx.lineTo(view.right + 20, view.bottom + 10);
  ctx.closePath();
  if (o.top) {
    const g = ctx.createLinearGradient(0, o.baseY - amp, 0, o.baseY + amp * 3);
    g.addColorStop(0, o.top);
    g.addColorStop(1, o.color);
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = o.color;
  }
  ctx.fill();
  if (o.outline) {
    ctx.beginPath();
    for (let x = view.left - 10; x <= view.right + 20; x += 20) {
      if (x === view.left - 10) ctx.moveTo(x, yAt(x));
      else ctx.lineTo(x, yAt(x));
    }
    ctx.strokeStyle = alpha(OUTLINE, 0.55);
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  return yAt;
}

/** Hàng cây bóng tròn + thông nhọn làm hậu cảnh. */
export function paintTreeline(
  ctx: Ctx, view: MiniView,
  o: { baseY: number; color: string; seed?: number; size?: number; gap?: number; shift?: number; pines?: number; light?: string },
) {
  const size = o.size ?? 70;
  const gap = o.gap ?? size * 0.9;
  const seed = o.seed ?? 0;
  const start = Math.floor((view.left + (o.shift ?? 0)) / gap) - 1;
  const end = Math.ceil((view.right + (o.shift ?? 0)) / gap) + 1;
  for (let i = start; i <= end; i++) {
    const x = i * gap - (o.shift ?? 0) + (hash(seed + i * 1.3) - 0.5) * gap * 0.5;
    const s = size * (0.75 + hash(seed + i * 2.1) * 0.6);
    const y = o.baseY + (hash(seed + i * 4.4) - 0.5) * 14;
    ctx.fillStyle = o.color;
    if (hash(seed + i * 9.9) < (o.pines ?? 0.35)) {
      ctx.beginPath();
      ctx.moveTo(x, y - s * 1.9);
      ctx.lineTo(x + s * 0.55, y - s * 0.9);
      ctx.lineTo(x + s * 0.32, y - s * 0.9);
      ctx.lineTo(x + s * 0.7, y);
      ctx.lineTo(x - s * 0.7, y);
      ctx.lineTo(x - s * 0.32, y - s * 0.9);
      ctx.lineTo(x - s * 0.55, y - s * 0.9);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(x, y - s * 0.9, s * 0.62, 0, TAU);
      ctx.arc(x - s * 0.42, y - s * 0.55, s * 0.46, 0, TAU);
      ctx.arc(x + s * 0.44, y - s * 0.6, s * 0.5, 0, TAU);
      ctx.rect(x - s * 0.1, y - s * 0.5, s * 0.2, s * 0.5);
      ctx.fill();
      if (o.light) {
        ctx.fillStyle = o.light;
        ctx.beginPath();
        ctx.arc(x - s * 0.18, y - s * 1.1, s * 0.3, 0, TAU);
        ctx.fill();
      }
    }
  }
}

/** Dải đất / cỏ phẳng từ y0 xuống đáy view. */
export function paintGround(ctx: Ctx, view: MiniView, y0: number, top: string, bottom: string, edge?: string) {
  const g = ctx.createLinearGradient(0, y0, 0, Math.max(view.bottom, STAGE_H));
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(view.left, y0, view.right - view.left, view.bottom - y0 + 2);
  if (edge) {
    ctx.fillStyle = edge;
    ctx.fillRect(view.left, y0, view.right - view.left, 6);
  }
}

/** Bụi cỏ nhỏ rải trong một dải. */
export function paintTufts(ctx: Ctx, view: MiniView, o: { y0: number; y1: number; n?: number; seed?: number; color?: string; light?: string }) {
  const n = o.n ?? 40;
  const w = view.right - view.left;
  ctx.lineWidth = 2.4;
  ctx.lineCap = "round";
  for (let i = 0; i < n; i++) {
    const x = view.left + hash((o.seed ?? 0) + i * 1.7) * w;
    const y = o.y0 + hash((o.seed ?? 0) + i * 3.3) * (o.y1 - o.y0);
    const s = 0.7 + (y - o.y0) / Math.max(1, o.y1 - o.y0) * 0.8;
    ctx.strokeStyle = i % 2 ? (o.color ?? "rgba(84,150,84,0.8)") : (o.light ?? "rgba(214,240,170,0.8)");
    ctx.beginPath();
    ctx.moveTo(x - 5 * s, y);
    ctx.lineTo(x - 3 * s, y - 8 * s);
    ctx.moveTo(x, y);
    ctx.lineTo(x + 1 * s, y - 11 * s);
    ctx.moveTo(x + 5 * s, y);
    ctx.lineTo(x + 6 * s, y - 7 * s);
    ctx.stroke();
  }
}

/** Mặt nước có gợn sóng và lấp lánh. */
export function paintWater(
  ctx: Ctx, view: MiniView, time: number,
  o: { y0: number; y1?: number; top: string; bottom: string; ripples?: number; sparkles?: number; seed?: number },
) {
  const y1 = o.y1 ?? Math.max(view.bottom, STAGE_H);
  const g = ctx.createLinearGradient(0, o.y0, 0, y1);
  g.addColorStop(0, o.top);
  g.addColorStop(1, o.bottom);
  ctx.fillStyle = g;
  ctx.fillRect(view.left, o.y0, view.right - view.left, y1 - o.y0 + 2);
  const w = view.right - view.left;
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  for (let i = 0; i < (o.ripples ?? 16); i++) {
    const t = (time * 0.18 + hash((o.seed ?? 0) + i) ) % 1;
    const d = hash((o.seed ?? 0) + i * 5.1);
    const y = o.y0 + 8 + d * (y1 - o.y0 - 16);
    const x = view.left + ((hash((o.seed ?? 0) + i * 2.7) * w + time * 14 * (0.4 + d)) % w);
    const len = (10 + t * 30) * (0.5 + d);
    ctx.globalAlpha = Math.sin(t * Math.PI) * 0.7;
    ctx.lineWidth = 1.6 + d * 2;
    ctx.beginPath();
    ctx.moveTo(x - len, y);
    ctx.quadraticCurveTo(x, y - 3 - d * 3, x + len, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < (o.sparkles ?? 8); i++) {
    const tw = Math.sin(time * 2.2 + i * 1.9);
    if (tw < 0.25) continue;
    const d = hash((o.seed ?? 0) + i * 8.3);
    sparkle(ctx, view.left + hash((o.seed ?? 0) + i * 4.9) * w, o.y0 + 10 + d * (y1 - o.y0 - 20), (3 + d * 5) * tw, "#ffffff", time);
  }
}

/** Tia nắng xiên mờ. */
export function paintRays(ctx: Ctx, view: MiniView, time: number, color = "rgba(255,240,190,0.06)", n = 4) {
  const w = view.right - view.left;
  const h = view.bottom - view.top;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const x = view.left + (((i * 0.29 + time * 0.008) % 1.25) - 0.1) * w;
    const ww = w * (0.06 + (i % 2) * 0.05);
    ctx.beginPath();
    ctx.moveTo(x, view.top);
    ctx.lineTo(x + ww, view.top);
    ctx.lineTo(x + ww - h * 0.4, view.bottom);
    ctx.lineTo(x - h * 0.4, view.bottom);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Đom đóm / bụi sáng trôi lơ lửng. */
export function paintMotes(ctx: Ctx, view: MiniView, time: number, n = 18, color = "#fff6b8", seed = 0) {
  const w = view.right - view.left;
  const h = view.bottom - view.top;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < n; i++) {
    const x = view.left + ((hash(seed + i) * w + Math.sin(time * 0.4 + i) * 40 + w) % w);
    const y = view.top + ((hash(seed + i + 50) * h - time * (5 + hash(i + 9) * 10) + h * 1000) % h);
    const tw = 0.3 + Math.sin(time * (1.4 + hash(i + 3) * 2) + i) * 0.28;
    drawGlow(ctx, x, y, 7 + hash(i + 20) * 9, color, tw);
  }
  ctx.restore();
}

/** Viền tối bốn góc, kéo mắt vào giữa. */
export function paintVignette(ctx: Ctx, view: MiniView, a = 0.4) {
  const cx = (view.left + view.right) / 2;
  const cy = (view.top + view.bottom) / 2;
  const r = Math.hypot(view.right - view.left, view.bottom - view.top) / 2;
  const g = ctx.createRadialGradient(cx, cy, r * 0.55, cx, cy, r);
  g.addColorStop(0, "rgba(30,16,44,0)");
  g.addColorStop(1, `rgba(30,16,44,${a})`);
  ctx.fillStyle = g;
  ctx.fillRect(view.left, view.top, view.right - view.left, view.bottom - view.top);
}

/* ------------------------------------ UI ----------------------------------- */

/** Bảng storybook: nền kem, viền nâu, bóng đổ cứng phía dưới. */
export function panel(
  ctx: Ctx, x: number, y: number, w: number, h: number,
  o: { r?: number; fill?: string; lw?: number; shadow?: number; stroke?: string } = {},
) {
  const r = o.r ?? 18;
  const sh = o.shadow ?? 6;
  if (sh > 0) {
    roundRectPath(ctx, x, y + sh, w, h, r);
    ctx.fillStyle = o.stroke ?? OUTLINE;
    ctx.fill();
  }
  roundRectPath(ctx, x, y, w, h, r);
  ink(ctx, o.fill ?? K.cream, o.lw ?? 4, o.stroke ?? OUTLINE);
}

/** Bảng tối trong suốt cho HUD. */
export function darkPanel(ctx: Ctx, x: number, y: number, w: number, h: number, r = 16) {
  roundRectPath(ctx, x, y, w, h, r);
  ink(ctx, K.panel, 3, OUTLINE);
}

/** Thanh tiến độ bo tròn. `k` trong 0..1. */
export function meter(
  ctx: Ctx, x: number, y: number, w: number, h: number, k: number,
  o: { color?: string; back?: string; vertical?: boolean } = {},
) {
  roundRectPath(ctx, x - 3, y - 3, w + 6, h + 6, Math.min(w, h) / 2 + 3);
  ctx.fillStyle = OUTLINE;
  ctx.fill();
  roundRectPath(ctx, x, y, w, h, Math.min(w, h) / 2);
  ctx.fillStyle = o.back ?? "#5a3a40";
  ctx.fill();
  const v = clamp01(k);
  if (v > 0.001) {
    ctx.save();
    roundRectPath(ctx, x, y, w, h, Math.min(w, h) / 2);
    ctx.clip();
    const col = o.color ?? K.green;
    ctx.fillStyle = col;
    if (o.vertical) ctx.fillRect(x, y + h * (1 - v), w, h * v);
    else ctx.fillRect(x, y, w * v, h);
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    if (o.vertical) ctx.fillRect(x + w * 0.16, y + h * (1 - v), w * 0.22, h * v);
    else ctx.fillRect(x, y + h * 0.14, w * v, h * 0.26);
    ctx.restore();
  }
}

/** Phím bấm vẽ trên canvas. Trả về bề ngang đã vẽ. */
export function keycap(ctx: Ctx, x: number, y: number, key: string, size = 26) {
  const w = Math.max(size, measure(ctx, key, size * 0.56) + size * 0.6);
  roundRectPath(ctx, x, y - size / 2 + 3, w, size, 7);
  ctx.fillStyle = OUTLINE;
  ctx.fill();
  roundRectPath(ctx, x, y - size / 2, w, size, 7);
  ink(ctx, K.cream, 2.4);
  label(ctx, key, x + w / 2, y + 1, { size: size * 0.56, color: OUTLINE, lw: 0 });
  return w;
}

/** Dòng gợi ý điều khiển căn giữa: [["Space", "Quăng cần"], ["A/D", "Kéo"]]. */
export function hints(ctx: Ctx, cx: number, y: number, items: [string, string][], size = 24) {
  const gap = 22;
  const fs = size * 0.62;
  let total = -gap;
  const widths = items.map(([k, t]) => {
    const kw = Math.max(size, measure(ctx, k, size * 0.56) + size * 0.6);
    const tw = measure(ctx, t, fs, 700);
    total += kw + 8 + tw + gap;
    return [kw, tw];
  });
  let x = cx - total / 2;
  items.forEach(([k, t], i) => {
    keycap(ctx, x, y, k, size);
    x += widths[i][0] + 8;
    label(ctx, t, x, y + 1, { size: fs, align: "left", weight: 700, lw: 3.4 });
    x += widths[i][1] + gap;
  });
}

export function heart(ctx: Ctx, x: number, y: number, s: number, fill: string) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.85);
  ctx.bezierCurveTo(x - s * 1.25, y + s * 0.1, x - s * 0.95, y - s * 0.95, x, y - s * 0.3);
  ctx.bezierCurveTo(x + s * 0.95, y - s * 0.95, x + s * 1.25, y + s * 0.1, x, y + s * 0.85);
  ctx.closePath();
  ink(ctx, fill, 2.6);
}

/** Hàng tim mạng sống. */
export function hearts(ctx: Ctx, x: number, y: number, n: number, max: number, s = 13) {
  for (let i = 0; i < max; i++) heart(ctx, x + i * s * 2.5, y, s, i < n ? "#ff6b7a" : "#5a3a40");
}

export interface HudOpts {
  /** Chữ nhỏ phía trên điểm, ví dụ "ĐIỂM". */
  scoreLabel?: string;
  score: number;
  /** Thời gian còn lại (giây). Bỏ trống nếu mini game không tính giờ. */
  timeLeft?: number;
  timeTotal?: number;
  combo?: number;
  /** Hệ số nhân điểm hiện tại, ví dụ 2 → "x2". */
  mult?: number;
  hearts?: number;
  heartsMax?: number;
  /** Dòng phụ bên phải: "Mồi 3/5", "Lượt đào 7"... */
  right?: string;
  rightSub?: string;
}

/**
 * HUD chuẩn ở mép trên: điểm (trái), đồng hồ (giữa), combo / thông tin phụ (phải).
 * Bám theo mép view để không bị che khi cửa sổ hẹp.
 */
export function hudTop(ctx: Ctx, view: MiniView, time: number, o: HudOpts) {
  const L = Math.max(view.left, 0) + 18;
  const R = Math.min(view.right, STAGE_W) - 18;
  const T = Math.max(view.top, 0) + 14;
  // điểm
  darkPanel(ctx, L, T, 190, 62, 18);
  label(ctx, o.scoreLabel ?? "ĐIỂM", L + 18, T + 17, { size: 13, align: "left", color: "#f3dcc0", lw: 0, weight: 700 });
  label(ctx, String(Math.round(o.score)), L + 18, T + 41, { size: 28, align: "left", color: K.goldLight });
  if (o.hearts !== undefined) hearts(ctx, L + 222, T + 30, o.hearts, o.heartsMax ?? 3);
  // đồng hồ
  if (o.timeLeft !== undefined) {
    const cx = STAGE_W / 2;
    const low = o.timeLeft <= 10;
    darkPanel(ctx, cx - 110, T, 220, 62, 18);
    const tl = Math.max(0, o.timeLeft);
    const txt = tl < 10 ? tl.toFixed(1) : `${Math.floor(tl / 60)}:${String(Math.floor(tl % 60)).padStart(2, "0")}`;
    const bump = low ? 1 + 0.08 * Math.abs(Math.sin(time * 6)) : 1;
    label(ctx, txt, cx, T + 24, { size: 26 * bump, color: low ? K.red : K.cream });
    if (o.timeTotal) meter(ctx, cx - 92, T + 44, 184, 8, o.timeLeft / o.timeTotal, { color: low ? K.red : K.gold });
  }
  // combo / phụ
  if (o.combo !== undefined || o.right) {
    darkPanel(ctx, R - 190, T, 190, 62, 18);
    if (o.combo !== undefined) {
      const hot = o.combo >= 5;
      label(ctx, "COMBO", R - 172, T + 17, { size: 13, align: "left", color: "#f3dcc0", lw: 0, weight: 700 });
      label(ctx, String(o.combo), R - 172, T + 41, { size: 28, align: "left", color: hot ? "#ff9a4a" : K.cream });
      if (o.mult && o.mult > 1) label(ctx, `x${o.mult}`, R - 20, T + 34, { size: 30, align: "right", color: K.goldLight });
      else if (o.right) label(ctx, o.right, R - 18, T + 34, { size: 16, align: "right", weight: 700, lw: 3.4 });
    } else {
      label(ctx, o.right ?? "", R - 95, T + (o.rightSub ? 23 : 31), { size: 19 });
      if (o.rightSub) label(ctx, o.rightSub, R - 95, T + 45, { size: 13, color: "#f3dcc0", lw: 0, weight: 700 });
    }
  }
}

/** Chữ lớn bật ra giữa màn hình ("BẮT ĐẦU!", "HẾT GIỜ!"). `u` = tiến độ 0..1. */
export function banner(ctx: Ctx, text: string, u: number, o: { y?: number; color?: string; size?: number; sub?: string } = {}) {
  if (u <= 0 || u >= 1) return;
  const pop = u < 0.25 ? ease.outBack(u / 0.25) : 1;
  const fade = u > 0.75 ? 1 - (u - 0.75) / 0.25 : 1;
  ctx.globalAlpha = fade;
  const y = o.y ?? STAGE_H * 0.42;
  label(ctx, text, STAGE_W / 2, y, { size: (o.size ?? 76) * (0.5 + 0.5 * pop), color: o.color ?? K.goldLight, lw: 12 });
  if (o.sub) label(ctx, o.sub, STAGE_W / 2, y + 62, { size: 24, lw: 5 });
  ctx.globalAlpha = 1;
}

export type Judge = "perfect" | "great" | "good" | "miss";
export const JUDGE_TEXT: Record<Judge, string> = { perfect: "HOÀN HẢO!", great: "TUYỆT!", good: "TỐT", miss: "TRƯỢT" };
export const JUDGE_COLOR: Record<Judge, string> = { perfect: K.perfect, great: K.great, good: K.good, miss: K.miss };

/** Bật chữ đánh giá + hạt lấp lánh tương ứng. */
export function judgePop(fx: MiniFx, x: number, y: number, j: Judge) {
  fx.text(x, y, JUDGE_TEXT[j], JUDGE_COLOR[j], j === "perfect" ? 34 : j === "miss" ? 22 : 26);
  if (j === "perfect") fx.burst(x, y + 20, { n: 14, kind: "spark", color: [K.perfect, "#ffffff"], speed: 300, gravity: 200, r: 9 });
  else if (j === "great") fx.burst(x, y + 20, { n: 9, kind: "spark", color: [K.great, "#ffffff"], speed: 240, gravity: 200, r: 7 });
  else if (j === "good") fx.burst(x, y + 20, { n: 5, color: K.good, speed: 180, r: 4 });
}

export const inRect = (px: number, py: number, x: number, y: number, w: number, h: number) =>
  px >= x && px <= x + w && py >= y && py <= y + h;

/** Thẻ bấm được vẽ trên canvas (chọn mạch quặng, chọn làn...). Trả true nếu vừa bấm. */
export function cardButton(
  ctx: Ctx, inp: MiniInput | null, x: number, y: number, w: number, h: number,
  o: { title: string; lines?: string[]; color?: string; disabled?: boolean; hotkey?: string },
) {
  const hover = !!inp && !o.disabled && inRect(inp.mx, inp.my, x, y, w, h);
  const lift = hover ? -4 : 0;
  panel(ctx, x, y + lift, w, h, { fill: o.disabled ? "#d9cdb8" : hover ? "#fffdf2" : K.cream, shadow: hover ? 10 : 6 });
  if (o.color) {
    roundRectPath(ctx, x + 10, y + lift + 10, w - 20, 8, 4);
    ctx.fillStyle = o.color;
    ctx.fill();
  }
  label(ctx, o.title, x + w / 2, y + lift + 40, { size: 22, color: OUTLINE, lw: 0 });
  (o.lines ?? []).forEach((ln, i) => label(ctx, ln, x + w / 2, y + lift + 68 + i * 22, { size: 15, color: "#7a5a54", lw: 0, weight: 700 }));
  if (o.hotkey) keycap(ctx, x + w - 38, y + lift + h - 24, o.hotkey, 24);
  return hover && !!inp && inp.downP;
}

/* -------------------------------- nhân vật -------------------------------- */

export type ToolKind = "rod" | "pickaxe" | "axe" | "hammer" | "shovel" | "ladle" | "net";

/** Vẽ dụng cụ dọc trục +x, gốc là điểm nắm (dùng cho ChibiOpts.held). */
export function drawTool(ctx: Ctx, kind: ToolKind, C: (hex: string) => string = (h) => h) {
  const OL = C(OUTLINE);
  const wood = C("#a8703f");
  const steel = C("#b8c2d2");
  const pole = (len: number, w = 3.4, col = wood) => {
    roundRectPath(ctx, -7, -w / 2, len + 7, w, w / 2);
    ink(ctx, col, 1.6, OL);
  };
  switch (kind) {
    case "rod": {
      // cần câu: thân thuôn dài, có ống quấn dây
      ctx.beginPath();
      ctx.moveTo(-8, -2);
      ctx.lineTo(74, -0.7);
      ctx.lineTo(74, 0.7);
      ctx.lineTo(-8, 2);
      ctx.closePath();
      ink(ctx, C("#c98a4a"), 1.5, OL);
      ellipsePath(ctx, 7, 4.2, 4, 4);
      ink(ctx, C("#e8e2d8"), 1.5, OL);
      roundRectPath(ctx, -8, -2.6, 9, 5.2, 2);
      ink(ctx, C("#7a4a34"), 1.4, OL);
      break;
    }
    case "pickaxe": {
      pole(34, 3.6);
      ctx.beginPath();
      ctx.moveTo(30, -16);
      ctx.quadraticCurveTo(42, -8, 40, 0);
      ctx.quadraticCurveTo(42, 8, 30, 16);
      ctx.quadraticCurveTo(35, 6, 34, 0);
      ctx.quadraticCurveTo(35, -6, 30, -16);
      ctx.closePath();
      ink(ctx, steel, 1.8, OL);
      break;
    }
    case "axe": {
      pole(34, 3.6);
      ctx.beginPath();
      ctx.moveTo(24, -2);
      ctx.quadraticCurveTo(30, -16, 42, -15);
      ctx.quadraticCurveTo(46, -6, 41, 3);
      ctx.quadraticCurveTo(32, 2, 24, 2);
      ctx.closePath();
      ink(ctx, steel, 1.8, OL);
      ctx.fillStyle = C("#eef2f8");
      ctx.beginPath();
      ctx.moveTo(40, -13);
      ctx.quadraticCurveTo(44, -6, 40, 1);
      ctx.quadraticCurveTo(42, -6, 40, -13);
      ctx.fill();
      break;
    }
    case "hammer": {
      pole(26, 3.8);
      roundRectPath(ctx, 20, -11, 15, 22, 3.5);
      ink(ctx, steel, 1.9, OL);
      ctx.fillStyle = C("#eef2f8");
      ctx.fillRect(22, -9, 3, 18);
      break;
    }
    case "shovel": {
      pole(36, 3.4);
      ctx.beginPath();
      ctx.moveTo(34, -7);
      ctx.lineTo(46, -6);
      ctx.quadraticCurveTo(54, 0, 46, 6);
      ctx.lineTo(34, 7);
      ctx.closePath();
      ink(ctx, steel, 1.8, OL);
      break;
    }
    case "ladle": {
      pole(34, 2.8, C("#c9a06a"));
      ellipsePath(ctx, 38, 0, 6.5, 5);
      ink(ctx, C("#d9b88a"), 1.7, OL);
      break;
    }
    default: {
      // vợt
      pole(28, 2.8);
      ellipsePath(ctx, 38, 0, 11, 9);
      ctx.strokeStyle = OL;
      ctx.lineWidth = 3.6;
      ctx.stroke();
      ctx.strokeStyle = C("#e8e2d8");
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }
}

const TOOL_HOLD: Record<ToolKind, WeaponKind> = {
  rod: "staff", pickaxe: "greatsword", axe: "greatsword", hammer: "sword", shovel: "greatsword", ladle: "staff", net: "staff",
};

export interface HeroOpts {
  scale?: number;
  /** Hướng nhìn trên mặt đất: 0 = phải, PI/2 = về camera, PI = trái, −PI/2 = quay lưng. */
  angle?: number;
  anim?: AnimName;
  /** Tiến độ 0..1 của animation một lần (slash, chop, shoot...). Với idle/run thì bỏ qua. */
  u?: number;
  time: number;
  /** Dụng cụ cầm tay thay cho vũ khí. */
  tool?: ToolKind | null;
  /** true = cầm vũ khí đang trang bị; false/bỏ trống = tay không (trừ khi có tool). */
  weapon?: boolean;
  face?: FaceKind;
  flash?: number;
  alpha?: number;
  shadow?: boolean;
  probe?: ChibiOpts["probe"];
}

/**
 * Vẽ nhân vật của người chơi (đúng ngoại hình + trang phục đang mặc) trong cảnh mini game.
 * Điểm (x, y) là chân nhân vật. scale 1 ≈ cao 78px; cảnh mini game thường dùng 1.6–2.4.
 */
export function drawHero(ctx: Ctx, env: Pick<MiniEnv, "look" | "outfit">, x: number, y: number, o: HeroOpts) {
  const tool = o.tool ?? null;
  const own = o.weapon ? env.outfit.weapon ?? null : null;
  const kind: WeaponKind | null = tool ? TOOL_HOLD[tool] : own ? own.kind : null;
  const outfit: Outfit = { ...env.outfit, weapon: own, offhand: o.weapon && !tool ? env.outfit.offhand : null };
  const pose = poseFor(o.anim ?? "idle", o.u ?? 0, o.time, kind, !!outfit.offhand);
  if (o.face) pose.face = o.face;
  drawChibi(ctx, {
    x, y, scale: o.scale ?? 2, angle: o.angle ?? Math.PI / 2, pose, look: env.look, outfit, time: o.time,
    flash: o.flash, alpha: o.alpha, shadow: o.shadow, probe: o.probe,
    held: tool ? (c, C) => drawTool(c, tool, C) : undefined,
  });
}

/** Trạng thái tối thiểu của một cú vung dụng cụ: gọi `swing()` khi bấm, đọc `u` khi vẽ. */
export class Swing {
  t = 1;
  constructor(public dur = 0.32) {}
  start() {
    this.t = 0;
  }
  update(dt: number) {
    if (this.t < 1) this.t = Math.min(1, this.t + dt / this.dur);
  }
  get active() {
    return this.t < 1;
  }
  get u() {
    return this.t;
  }
}

export interface BlobOpts {
  r: number;
  color: string;
  /** Nén dọc: <1 bẹp, >1 dài. */
  squash?: number;
  face?: "happy" | "normal" | "angry" | "dizzy" | "scared" | "sleep";
  time?: number;
  /** Phụ kiện đặc trưng. */
  deco?: "none" | "crown" | "helmet" | "spikes" | "leaf" | "halo";
  flash?: number;
  outline?: string;
}

/** Sinh vật giọt nước tròn dễ thương (slime, linh thú nhỏ). (x, y) là điểm chạm đất. */
export function drawBlob(ctx: Ctx, x: number, y: number, o: BlobOpts) {
  const sq = o.squash ?? 1;
  const r = o.r;
  const w = r * (1 + (1 - sq) * 0.55);
  const h = r * 1.5 * sq;
  const t = o.time ?? 0;
  const wob = Math.sin(t * 5) * r * 0.03;
  const fl = o.flash ?? 0;
  const body = fl > 0 ? mix(o.color, "#ffffff", fl) : o.color;
  ctx.fillStyle = "rgba(40,24,46,0.22)";
  ellipsePath(ctx, x, y, w * 0.95, r * 0.26);
  ctx.fill();
  if (o.deco === "spikes") {
    ctx.fillStyle = darken(o.color, 0.35);
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI + (i / 6) * Math.PI;
      const bx = x + Math.cos(a) * w * 0.86;
      const by = y - h * 0.55 + Math.sin(a) * h * 0.52;
      ctx.beginPath();
      ctx.moveTo(bx + Math.cos(a) * r * 0.42, by + Math.sin(a) * r * 0.42);
      ctx.lineTo(bx + Math.cos(a + 1.4) * r * 0.17, by + Math.sin(a + 1.4) * r * 0.17);
      ctx.lineTo(bx + Math.cos(a - 1.4) * r * 0.17, by + Math.sin(a - 1.4) * r * 0.17);
      ctx.closePath();
      ink(ctx, darken(o.color, 0.35), 2.2, o.outline ?? OUTLINE);
    }
  }
  ctx.beginPath();
  ctx.moveTo(x - w, y - h * 0.22);
  ctx.bezierCurveTo(x - w * 1.02, y - h * 0.86 + wob, x - w * 0.5, y - h, x, y - h);
  ctx.bezierCurveTo(x + w * 0.5, y - h, x + w * 1.02, y - h * 0.86 - wob, x + w, y - h * 0.22);
  ctx.bezierCurveTo(x + w * 1.02, y + h * 0.06, x + w * 0.5, y + h * 0.02, x, y + h * 0.02);
  ctx.bezierCurveTo(x - w * 0.5, y + h * 0.02, x - w * 1.02, y + h * 0.06, x - w, y - h * 0.22);
  ctx.closePath();
  ink(ctx, body, Math.max(2.4, r * 0.09), o.outline ?? OUTLINE);
  // bóng dưới + highlight
  ctx.save();
  ctx.clip();
  ctx.fillStyle = alpha(darken(o.color, 0.3), 0.5);
  ellipsePath(ctx, x, y + h * 0.1, w * 1.1, h * 0.34);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = alpha(lighten(o.color, 0.7), 0.85);
  ellipsePath(ctx, x - w * 0.4, y - h * 0.72, w * 0.22, h * 0.1, -0.5);
  ctx.fill();
  // mặt
  const ey = y - h * 0.48;
  const ex = w * 0.34;
  const er = r * 0.11;
  ctx.fillStyle = OUTLINE;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = Math.max(2, r * 0.07);
  ctx.lineCap = "round";
  const face = o.face ?? "normal";
  if (face === "happy" || face === "sleep") {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(x + s * ex, ey + er * 0.4, er * 1.2, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }
  } else if (face === "dizzy") {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x + s * ex - er, ey - er);
      ctx.lineTo(x + s * ex + er, ey + er);
      ctx.moveTo(x + s * ex + er, ey - er);
      ctx.lineTo(x + s * ex - er, ey + er);
      ctx.stroke();
    }
  } else {
    for (const s of [-1, 1]) {
      ellipsePath(ctx, x + s * ex, ey, er, er * (face === "scared" ? 1.5 : 1.25));
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ellipsePath(ctx, x + s * ex - er * 0.3, ey - er * 0.45, er * 0.36, er * 0.36);
      ctx.fill();
      ctx.fillStyle = OUTLINE;
    }
    if (face === "angry") {
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(x + s * (ex + er * 1.5), ey - er * 2.4);
        ctx.lineTo(x + s * (ex - er * 1.2), ey - er * 1.3);
        ctx.stroke();
      }
    }
  }
  // miệng + má hồng
  ctx.beginPath();
  if (face === "angry") ctx.arc(x, ey + er * 3.4, er * 1.3, Math.PI * 1.15, Math.PI * 1.85);
  else if (face === "scared" || face === "dizzy") ctx.ellipse(x, ey + er * 2.4, er * 0.8, er * 1.1, 0, 0, TAU);
  else ctx.arc(x, ey + er * 1.2, er * 1.4, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();
  ctx.fillStyle = "rgba(255,120,140,0.42)";
  for (const s of [-1, 1]) {
    ellipsePath(ctx, x + s * ex * 1.55, ey + er * 1.7, er * 1.3, er * 0.75);
    ctx.fill();
  }
  // phụ kiện
  if (o.deco === "crown") {
    const cy = y - h - r * 0.05;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.42, cy + r * 0.12);
    ctx.lineTo(x - r * 0.5, cy - r * 0.34);
    ctx.lineTo(x - r * 0.2, cy - r * 0.1);
    ctx.lineTo(x, cy - r * 0.46);
    ctx.lineTo(x + r * 0.2, cy - r * 0.1);
    ctx.lineTo(x + r * 0.5, cy - r * 0.34);
    ctx.lineTo(x + r * 0.42, cy + r * 0.12);
    ctx.closePath();
    ink(ctx, K.gold, 2.4);
    ctx.fillStyle = "#ff6b7a";
    ellipsePath(ctx, x, cy - r * 0.06, r * 0.07, r * 0.07);
    ctx.fill();
  } else if (o.deco === "helmet") {
    ctx.beginPath();
    ctx.moveTo(x - w * 0.86, y - h * 0.66);
    ctx.bezierCurveTo(x - w * 0.8, y - h * 1.12, x + w * 0.8, y - h * 1.12, x + w * 0.86, y - h * 0.66);
    ctx.quadraticCurveTo(x, y - h * 0.8, x - w * 0.86, y - h * 0.66);
    ctx.closePath();
    ink(ctx, "#aebccb", 2.6);
    ctx.fillStyle = "#e8eef6";
    ellipsePath(ctx, x - w * 0.3, y - h * 0.94, w * 0.2, h * 0.06, -0.3);
    ctx.fill();
  } else if (o.deco === "leaf") {
    ctx.save();
    ctx.translate(x, y - h);
    ctx.rotate(-0.5 + Math.sin(t * 3) * 0.12);
    ctx.beginPath();
    ctx.ellipse(r * 0.18, -r * 0.16, r * 0.26, r * 0.12, -0.6, 0, TAU);
    ink(ctx, "#8fd06c", 2.2);
    ctx.restore();
  } else if (o.deco === "halo") {
    ctx.beginPath();
    ctx.ellipse(x, y - h - r * 0.28, r * 0.42, r * 0.12, 0, 0, TAU);
    ctx.strokeStyle = K.goldLight;
    ctx.lineWidth = r * 0.09;
    ctx.stroke();
  }
}

/** Viên đá / tảng đá bo tròn có highlight, dùng làm đạo cụ. */
export function drawRockShape(ctx: Ctx, x: number, y: number, w: number, h: number, color: string, seed = 0) {
  const pts: number[] = [];
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const k = 0.84 + hash(seed + i * 3.3) * 0.26;
    pts.push(x + Math.cos(a) * w * k, y - h * 0.5 + Math.sin(a) * h * 0.5 * k);
  }
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 1; i <= n; i++) {
    const j = i % n;
    const pj = (i - 1) % n;
    const mx = (pts[pj * 2] + pts[j * 2]) / 2;
    const my = (pts[pj * 2 + 1] + pts[j * 2 + 1]) / 2;
    ctx.quadraticCurveTo(pts[pj * 2], pts[pj * 2 + 1], mx, my);
  }
  ctx.closePath();
  ink(ctx, color, 3);
  ctx.save();
  ctx.clip();
  ctx.fillStyle = alpha(darken(color, 0.4), 0.45);
  ellipsePath(ctx, x + w * 0.1, y, w * 1.1, h * 0.36);
  ctx.fill();
  ctx.fillStyle = alpha(lighten(color, 0.6), 0.7);
  ellipsePath(ctx, x - w * 0.35, y - h * 0.78, w * 0.34, h * 0.13, -0.4);
  ctx.fill();
  ctx.restore();
}

/** Cây gỗ đơn giản cho tiền cảnh mini game: thân + tán nhiều cụm. */
export function drawTreeShape(ctx: Ctx, x: number, y: number, s: number, leaf = "#7fc65c", trunk = "#9a6a48", sway = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(-s * 0.16, 0);
  ctx.quadraticCurveTo(-s * 0.1, -s * 0.5, -s * 0.12, -s * 0.95);
  ctx.lineTo(s * 0.12, -s * 0.95);
  ctx.quadraticCurveTo(s * 0.1, -s * 0.5, s * 0.18, 0);
  ctx.closePath();
  ink(ctx, trunk, 3);
  ctx.transform(1, 0, sway, 1, 0, 0);
  const cs: [number, number, number][] = [[0, -1.35, 0.55], [-0.45, -1.1, 0.42], [0.46, -1.12, 0.44], [-0.2, -1.62, 0.36], [0.24, -1.6, 0.38]];
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 6;
  for (const [cx, cy, r] of cs) {
    ctx.beginPath();
    ctx.arc(cx * s, cy * s, r * s, 0, TAU);
    ctx.stroke();
  }
  ctx.fillStyle = leaf;
  for (const [cx, cy, r] of cs) {
    ctx.beginPath();
    ctx.arc(cx * s, cy * s, r * s, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = alpha(lighten(leaf, 0.5), 0.8);
  ctx.beginPath();
  ctx.arc(-0.2 * s, -1.55 * s, 0.2 * s, 0, TAU);
  ctx.arc(0.3 * s, -1.3 * s, 0.14 * s, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Tính điểm cộng kèm hệ số combo theo bậc 5: 0–4 → x1, 5–9 → x2 ... tối đa `cap`. */
export const comboMult = (combo: number, cap = 5) => clamp(1 + Math.floor(combo / 5), 1, cap);
