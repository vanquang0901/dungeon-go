/**
 * Sprite thú cưng vẽ thủ tục (Group D): 6 loài chibi tròn trịa, mắt to bóng,
 * viền nâu ấm. Mỗi loài có 4 animation (idle / run / win / lose) và dạng tiến
 * hoá lớn hơn ~20% với chi tiết riêng. Gốc toạ độ là điểm chạm đất, thú nhìn
 * sang phải (+x); `flip: -1` để lật.
 */

import { clamp01, TAU } from "../core/math";
import { PET_BY_ID, type PetDef, type PetId } from "../meta/pets";
import { blobPath, type Ctx, darken, ellipsePath, ink, lighten, makeCanvas, mix, OUTLINE, roundRectPath, sparkle, starPath } from "./draw";

export type PetAnim = "idle" | "run" | "win" | "lose";

export interface PetDrawOpts {
  /** scale 1 ≈ cao 46px (dạng thường). */
  scale?: number;
  anim?: PetAnim;
  time: number;
  /** 1 = nhìn sang phải (mặc định), −1 = sang trái. */
  flip?: 1 | -1;
  evolved?: boolean;
  shadow?: boolean;
  flash?: number;
  alpha?: number;
}

type Col = (hex: string) => string;
type EyeMode = "open" | "blink" | "happy" | "sad";
type MouthMode = "smile" | "open" | "frown";

interface Pose {
  t: number;
  ev: boolean;
  /** Độ cao so với mặt đất (đơn vị cục bộ). */
  hop: number;
  sx: number;
  sy: number;
  tilt: number;
  /** Pha chu kỳ chạy / vỗ cánh (rad). */
  ph: number;
  /** 1 khi đang chạy. */
  run: number;
  eye: EyeMode;
  mouth: MouthMode;
  /** 1 khi xịu (lose). */
  droop: number;
  /** 1 khi mừng (win). */
  joy: number;
}

const SEED: Record<PetId, number> = { honey: 0.13, cloud: 0.41, ember: 0.67, moss: 0.29, star: 0.83, drake: 0.55 };
/** Nhịp chạy (chu kỳ / giây) và độ nảy của từng loài. */
const RUN: Record<PetId, { rate: number; hop: number }> = {
  honey: { rate: 2.3, hop: 10 }, cloud: { rate: 2.6, hop: 12 }, ember: { rate: 3.3, hop: 3.5 },
  moss: { rate: 2.4, hop: 1.2 }, star: { rate: 3.2, hop: 9 }, drake: { rate: 3, hop: 3 },
};

function poseFor(id: PetId, anim: PetAnim, t: number, ev: boolean): Pose {
  const seed = SEED[id];
  const p: Pose = { t, ev, hop: 0, sx: 1, sy: 1, tilt: 0, ph: 0, run: 0, eye: "open", mouth: "smile", droop: 0, joy: 0 };
  if (anim === "run") {
    const cfg = RUN[id];
    const u = (((t * cfg.rate + seed) % 1) + 1) % 1;
    p.ph = u * TAU;
    p.run = 1;
    if (id === "honey" || id === "cloud") {
      // nảy: 70% chu kỳ trên không, 30% chạm đất bẹp xuống
      if (u < 0.7) {
        const k = Math.sin((u / 0.7) * Math.PI);
        p.hop = k * cfg.hop;
        p.sy = 1 + k * 0.12;
        p.sx = 1 - k * 0.08;
      } else {
        const k = Math.sin(((u - 0.7) / 0.3) * Math.PI);
        p.sy = 1 - k * 0.16;
        p.sx = 1 + k * 0.13;
      }
      p.tilt = 0.07;
    } else if (id === "star") {
      p.hop = cfg.hop + Math.sin(p.ph) * 3;
      p.tilt = 0.12;
    } else if (id === "moss") {
      p.hop = Math.abs(Math.sin(p.ph)) * cfg.hop;
      p.tilt = Math.sin(p.ph) * 0.045;
    } else {
      p.hop = Math.max(0, Math.sin(p.ph)) * cfg.hop;
      p.tilt = 0.05 + Math.sin(p.ph) * 0.06;
    }
  } else if (anim === "win") {
    const u = (((t * 1.8 + seed) % 1) + 1) % 1;
    if (u < 0.68) {
      const k = Math.sin((u / 0.68) * Math.PI);
      p.hop = k * 15;
      p.sy = 1 + k * 0.1;
      p.sx = 1 - k * 0.06;
    } else {
      const k = Math.sin(((u - 0.68) / 0.32) * Math.PI);
      p.sy = 1 - k * 0.14;
      p.sx = 1 + k * 0.11;
    }
    p.ph = t * 3.2 * TAU;
    p.eye = "happy";
    p.mouth = "open";
    p.joy = 1;
  } else if (anim === "lose") {
    p.sy = 0.94 + Math.sin(t * 2) * 0.012;
    p.sx = 1.04;
    p.tilt = 0.04;
    p.eye = "sad";
    p.mouth = "frown";
    p.droop = 1;
  } else {
    const b = Math.sin(t * 2.6 + seed * 6);
    p.sy = 1 + b * 0.028;
    p.sx = 1 - b * 0.02;
    if ((((t * 0.31 + seed) % 1) + 1) % 1 < 0.04) p.eye = "blink";
  }
  return p;
}

/* ------------------------------ mảnh ghép chung ----------------------------- */

/** Mắt to bóng kiểu chibi. `side` = −1 mắt trái, 1 mắt phải (để lông mày buồn đối xứng). */
function eye(ctx: Ctx, C: Col, x: number, y: number, r: number, mode: EyeMode, side = 1) {
  if (mode === "blink" || mode === "happy") {
    ctx.beginPath();
    if (mode === "happy") ctx.arc(x, y + r * 0.35, r * 0.85, Math.PI * 1.12, Math.PI * 1.88);
    else ctx.arc(x, y - r * 0.3, r * 0.8, Math.PI * 0.12, Math.PI * 0.88);
    ctx.strokeStyle = C(OUTLINE);
    ctx.lineWidth = Math.max(1.4, r * 0.42);
    ctx.lineCap = "round";
    ctx.stroke();
    return;
  }
  const sad = mode === "sad";
  ellipsePath(ctx, x, y + (sad ? r * 0.12 : 0), r * 0.84, r * (sad ? 0.9 : 1));
  ctx.fillStyle = C(OUTLINE);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ellipsePath(ctx, x - r * 0.26, y - r * 0.32, r * (sad ? 0.26 : 0.36), r * (sad ? 0.3 : 0.42));
  ctx.fill();
  ellipsePath(ctx, x + r * 0.3, y + r * 0.42, r * 0.17, r * 0.19);
  ctx.fill();
  if (sad) {
    // lông mày lo lắng: đầu trong nhướng lên
    ctx.beginPath();
    ctx.moveTo(x + side * r * 1.05, y - r * 1.25);
    ctx.lineTo(x - side * r * 0.75, y - r * 1.85);
    ctx.strokeStyle = C(OUTLINE);
    ctx.lineWidth = Math.max(1.3, r * 0.34);
    ctx.lineCap = "round";
    ctx.stroke();
  }
}

function eyes(ctx: Ctx, C: Col, x: number, y: number, gap: number, r: number, mode: EyeMode) {
  eye(ctx, C, x - gap, y, r, mode, -1);
  eye(ctx, C, x + gap, y, r, mode, 1);
}

function blush(ctx: Ctx, x: number, y: number, gap: number, r: number) {
  ctx.fillStyle = "rgba(255,120,140,0.45)";
  ellipsePath(ctx, x - gap, y, r, r * 0.6);
  ctx.fill();
  ellipsePath(ctx, x + gap, y, r, r * 0.6);
  ctx.fill();
}

function mouth(ctx: Ctx, C: Col, x: number, y: number, s: number, mode: MouthMode) {
  ctx.lineCap = "round";
  if (mode === "open") {
    ctx.beginPath();
    ctx.moveTo(x - s * 1.5, y - s * 0.3);
    ctx.quadraticCurveTo(x, y + s * 3.4, x + s * 1.5, y - s * 0.3);
    ctx.closePath();
    ink(ctx, C("#8a3b46"), Math.max(1.2, s * 0.7), C(OUTLINE));
    ctx.fillStyle = C("#ff9db0");
    ellipsePath(ctx, x, y + s * 1.05, s * 0.75, s * 0.5);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  if (mode === "frown") ctx.arc(x, y + s * 1.9, s * 1.35, Math.PI * 1.2, Math.PI * 1.8);
  else ctx.arc(x, y - s * 0.4, s * 1.35, Math.PI * 0.18, Math.PI * 0.82);
  ctx.strokeStyle = C(OUTLINE);
  ctx.lineWidth = Math.max(1.3, s * 0.8);
  ctx.stroke();
}

/** Cụm tròn bông xốp: viền chung bên ngoài rồi tô phủ bên trong. `cs` = [x, y, r, ...]. */
function puffs(ctx: Ctx, C: Col, cs: number[], fill: string, lw = 2.3) {
  ctx.strokeStyle = C(OUTLINE);
  ctx.lineWidth = lw * 2;
  ctx.lineJoin = "round";
  for (let i = 0; i < cs.length; i += 3) {
    ctx.beginPath();
    ctx.arc(cs[i], cs[i + 1], cs[i + 2], 0, TAU);
    ctx.stroke();
  }
  ctx.fillStyle = C(fill);
  for (let i = 0; i < cs.length; i += 3) {
    ctx.beginPath();
    ctx.arc(cs[i], cs[i + 1], cs[i + 2], 0, TAU);
    ctx.fill();
  }
}

function puffClip(ctx: Ctx, cs: number[]) {
  ctx.beginPath();
  for (let i = 0; i < cs.length; i += 3) {
    ctx.moveTo(cs[i] + cs[i + 2], cs[i + 1]);
    ctx.arc(cs[i], cs[i + 1], cs[i + 2], 0, TAU);
  }
  ctx.clip();
}

/** Chân ngắn bo tròn, có "bít tất" đậm màu ở bàn chân. */
function stubLeg(ctx: Ctx, C: Col, x: number, lift: number, w: number, h: number, fill: string, sock?: string) {
  roundRectPath(ctx, x - w / 2, -h - lift, w, h, w * 0.45);
  ink(ctx, C(fill), 2, C(OUTLINE));
  if (sock) {
    ctx.save();
    roundRectPath(ctx, x - w / 2, -h - lift, w, h, w * 0.45);
    ctx.clip();
    ctx.fillStyle = C(sock);
    ctx.fillRect(x - w, -lift - h * 0.42, w * 2, h);
    ctx.restore();
    roundRectPath(ctx, x - w / 2, -h - lift, w, h, w * 0.45);
    ink(ctx, null, 2, C(OUTLINE));
  }
}

/** Ngọn lửa hướng lên (−y), gốc ở (0, 0). */
function flame(ctx: Ctx, C: Col, len: number, w: number, t: number, cols: [string, string, string]) {
  const layers: [number, string, number][] = [[1, cols[0], 2.2], [0.64, cols[1], 0], [0.34, cols[2], 0]];
  for (const [k, col, lw] of layers) {
    const L = len * k;
    const W = w * k;
    const sway = Math.sin(t * 11 + k * 3) * W * 0.3;
    ctx.beginPath();
    ctx.moveTo(0, 1);
    ctx.bezierCurveTo(-W * 1.05, -L * 0.1, -W * 1.2, -L * 0.52, -W * 0.15 + sway, -L);
    ctx.bezierCurveTo(W * 0.1 + sway * 0.4, -L * 0.72, W * 0.5, -L * 0.74, W * 0.62, -L * 0.52);
    ctx.bezierCurveTo(W * 1.25, -L * 0.34, W * 0.85, -L * 0.04, 0, 1);
    ctx.closePath();
    ink(ctx, C(col), lw, C(OUTLINE));
  }
}

/** Hạt lấp lánh quay quanh khi mừng. */
function winSparkles(ctx: Ctx, t: number, cx: number, cy: number, r: number) {
  for (let i = 0; i < 4; i++) {
    const a = t * 1.7 + i * (TAU / 4);
    const tw = 0.5 + 0.5 * Math.sin(t * 7 + i * 2.1);
    sparkle(ctx, cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.72, 2 + tw * 3.4, i % 2 ? "#ffffff" : "#ffe58a", t * 2 + i);
  }
}

/** Giọt mồ hôi trượt xuống khi xịu. */
function sweat(ctx: Ctx, C: Col, t: number, x: number, y: number) {
  for (let i = 0; i < 2; i++) {
    const u = (t * 0.85 + i * 0.5) % 1;
    const dx = x - i * 5.5;
    const dy = y + u * 9 + i * 3;
    ctx.save();
    ctx.globalAlpha *= 1 - u * u;
    ctx.beginPath();
    ctx.moveTo(dx, dy - 3.4);
    ctx.quadraticCurveTo(dx + 3, dy + 1, dx, dy + 2.4);
    ctx.quadraticCurveTo(dx - 3, dy + 1, dx, dy - 3.4);
    ctx.closePath();
    ink(ctx, C("#c9efff"), 1.3, C("#5b9bd0"));
    ctx.restore();
  }
}

/* -------------------------------- Slime Mật -------------------------------- */

function paintHoney(ctx: Ctx, C: Col, d: PetDef, p: Pose) {
  const t = p.t;
  const col = d.color;
  const amber = mix(col, "#f08a1c", 0.62);
  const lean = p.run ? -3.5 : p.droop ? 3 : Math.sin(t * 2.2) * 1.2;
  if (p.ev) {
    // cánh ong chúa
    const fl = Math.sin(t * (p.run || p.joy ? 38 : 8)) * 0.28;
    for (let i = 0; i < 2; i++) {
      ctx.save();
      ctx.translate(-13, -27);
      ctx.rotate(0.35 + i * 0.6 + fl);
      ellipsePath(ctx, -10, 0, 10.5, 4.8);
      ink(ctx, "rgba(236,248,255,0.82)", 1.6, C("#8fb4d0"));
      ctx.restore();
    }
  }
  const pts = [-20, -3, -21.5, -17, -14, -30, -5, -37, 1 + lean, -45.5, 7, -37, 15, -30, 21.5, -17, 20, -3, 0, 1.2];
  blobPath(ctx, pts, true, 0.5);
  ink(ctx, C(col), 2.5, C(OUTLINE));
  ctx.save();
  blobPath(ctx, pts, true, 0.5);
  ctx.clip();
  ctx.fillStyle = C(mix(col, "#ec8a2c", 0.42));
  ellipsePath(ctx, 2, 1.5, 28, 8.5);
  ctx.fill();
  // lớp mật sánh chảy từ đỉnh đầu xuống
  const wob = Math.sin(t * 2.4);
  const drips: [number, number][] = [[-14, -20.5 + wob * 0.9], [-4.5, -27.5], [6, -26 - wob * 0.6], [16.5, -21.5 + wob * 0.6]];
  const glaze = (stroke: boolean) => {
    ellipsePath(ctx, lean * 0.3, -42, 24, 14);
    if (stroke) ctx.stroke();
    else ctx.fill();
    for (const [x, y1] of drips) {
      roundRectPath(ctx, x - 3.3, -42, 6.6, y1 + 42, 3.3);
      if (stroke) ctx.stroke();
      else ctx.fill();
    }
  };
  ctx.strokeStyle = C(mix(amber, OUTLINE, 0.45));
  ctx.lineWidth = 3;
  glaze(true);
  ctx.fillStyle = C(amber);
  glaze(false);
  ctx.fillStyle = C(lighten(amber, 0.5));
  ellipsePath(ctx, 8, -35.5, 5, 1.6, 0.35);
  ctx.fill();
  ctx.restore();
  // bóng sáng
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ellipsePath(ctx, -9, -33, 4.6, 2.2, -0.6);
  ctx.fill();
  ellipsePath(ctx, -14.5, -27.5, 1.5, 1.1, -0.6);
  ctx.fill();
  // giọt mật: nhỏ xuống khi đứng, văng ra sau khi chạy
  if (p.run) {
    for (let i = 0; i < 2; i++) {
      const u = (t * 2.3 + i * 0.5) % 1;
      ctx.save();
      ctx.globalAlpha *= 1 - u;
      ellipsePath(ctx, -22 - u * 12, -14 + i * 7 - u * 3, 2.6 - u, 2 - u * 0.6);
      ink(ctx, C(amber), 1.2, C(OUTLINE));
      ctx.restore();
    }
  } else {
    const u = (t * 0.55) % 1;
    const fy = u < 0.55 ? -18.5 + (u / 0.55) * 2.5 : -16 + ((u - 0.55) / 0.45) ** 2 * 15;
    const fr = u < 0.55 ? 1.2 + (u / 0.55) * 1.4 : 2.6;
    ctx.beginPath();
    ctx.moveTo(-14, fy - fr * 1.5);
    ctx.quadraticCurveTo(-14 + fr * 1.15, fy + fr * 0.4, -14, fy + fr);
    ctx.quadraticCurveTo(-14 - fr * 1.15, fy + fr * 0.4, -14, fy - fr * 1.5);
    ctx.closePath();
    ink(ctx, C(amber), 1.3, C(mix(amber, OUTLINE, 0.6)));
  }
  eyes(ctx, C, 3, -15.5, 8.6, 4.9, p.eye);
  blush(ctx, 3, -9.5, 15, 3.6);
  mouth(ctx, C, 3, -10.2, 2, p.mouth);
  if (p.ev) {
    // râu ong + vương miện
    ctx.strokeStyle = C(OUTLINE);
    ctx.lineWidth = 1.8;
    ctx.lineCap = "round";
    const aw = Math.sin(t * 3) * 1.2;
    for (const s of [-1, 1]) {
      const bx = 1 + lean * 0.5 + s * 6;
      ctx.beginPath();
      ctx.moveTo(bx, -40);
      ctx.quadraticCurveTo(bx + s * 3, -50, bx + s * 9 + aw, -51);
      ctx.stroke();
      ellipsePath(ctx, bx + s * 9 + aw, -51, 2.3, 2.3);
      ink(ctx, C("#ffe58a"), 1.5, C(OUTLINE));
    }
    ctx.save();
    ctx.translate(1 + lean * 0.6, -42.5);
    ctx.rotate(lean * 0.04);
    ctx.beginPath();
    ctx.moveTo(-8, 2.5);
    ctx.lineTo(-9.5, -6.5);
    ctx.lineTo(-4.6, -2.4);
    ctx.lineTo(0, -9.5);
    ctx.lineTo(4.6, -2.4);
    ctx.lineTo(9.5, -6.5);
    ctx.lineTo(8, 2.5);
    ctx.closePath();
    ink(ctx, C("#f7c948"), 2, C(OUTLINE));
    ctx.fillStyle = C("#fff3b0");
    ctx.fillRect(-6.5, -0.4, 13, 1.5);
    ellipsePath(ctx, 0, -2.6, 1.9, 1.9);
    ink(ctx, C("#ff6b7a"), 1.1, C(OUTLINE));
    ctx.restore();
    const tw = 0.5 + 0.5 * Math.sin(t * 5);
    sparkle(ctx, 17, -36, 1.6 + tw * 2.2, "#fff7c9", t);
  }
}

/* --------------------------------- Thỏ Mây --------------------------------- */

function paintCloud(ctx: Ctx, C: Col, d: PetDef, p: Pose) {
  const t = p.t;
  const white = d.color;
  const lilac = d.accent;
  const shade = mix(white, lilac, 0.6);
  const storm = "#8f86b8";
  const sway = Math.sin(t * 2.4) * 0.05;
  let earA = -0.2 + sway;
  let earB = 0.22 + sway;
  if (p.run) {
    const k = Math.sin(p.ph);
    earA = -0.95 - k * 0.22;
    earB = -0.62 - k * 0.22;
  } else if (p.droop) {
    earA = -2.05;
    earB = 1.95;
  } else if (p.joy) {
    earA = -0.3 + Math.sin(t * 14) * 0.12;
    earB = 0.3 - Math.sin(t * 14) * 0.12;
  }
  if (p.ev) {
    // mây giông lơ lửng + tia chớp nhỏ
    const by = Math.sin(t * 2) * 1.4;
    const hot = Math.sin(t * 9) > 0.2 || p.joy > 0;
    ctx.save();
    ctx.globalAlpha *= hot ? 1 : 0.45;
    ctx.beginPath();
    ctx.moveTo(-19, -35 + by);
    ctx.lineTo(-22.5, -28 + by);
    ctx.lineTo(-19.8, -28.6 + by);
    ctx.lineTo(-21.8, -22.5 + by);
    ctx.lineTo(-15.6, -30 + by);
    ctx.lineTo(-18.2, -29.6 + by);
    ctx.lineTo(-16, -35 + by);
    ctx.closePath();
    ink(ctx, C("#ffe066"), 1.3, C(OUTLINE));
    ctx.restore();
    puffs(ctx, C, [-19, -41 + by, 5.6, -13, -42.5 + by, 4.8, -25, -40 + by, 4.4, -18, -37.5 + by, 5], storm, 2);
    ctx.fillStyle = C(lighten(storm, 0.45));
    ellipsePath(ctx, -20, -43.5 + by, 3, 1.5, -0.3);
    ctx.fill();
  }
  // đuôi mây
  puffs(ctx, C, [-17, -10.5, 5.6, -21.5, -8, 4.2, -18.5, -5.5, 4.2], p.ev ? lighten(storm, 0.35) : white, 2.1);
  // tai dài
  const ear = (x: number, y: number, rot: number, back: boolean) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ellipsePath(ctx, 0, -11, 4.7, 12.5);
    ink(ctx, C(back ? shade : white), 2.3, C(OUTLINE));
    ctx.fillStyle = C(mix(lilac, "#ffb0c8", 0.45));
    ellipsePath(ctx, 0, -10.5, 2.3, 8.6);
    ctx.fill();
    if (p.ev) {
      ctx.save();
      ellipsePath(ctx, 0, -11, 4.7, 12.5);
      ctx.clip();
      ctx.fillStyle = C("#8f7be0");
      ctx.fillRect(-6, -25, 12, 7.5);
      ctx.restore();
      ellipsePath(ctx, 0, -11, 4.7, 12.5);
      ink(ctx, null, 2.3, C(OUTLINE));
    }
    ctx.restore();
  };
  ear(-5, -29, earA, true);
  ear(6.5, -30, earB, false);
  // thân bông
  const body = [0, -17, 16, -12, -25, 6.5, -15.5, -15, 6.5, -12, -6.5, 6.5, -2, -3.8, 7, 9, -4.6, 7, 15.5, -13, 6.5, 13, -24, 6.5, 2, -30.5, 7.5, -6, -30, 6.5];
  puffs(ctx, C, body, white);
  ctx.save();
  puffClip(ctx, body);
  ctx.fillStyle = C(shade);
  ctx.globalAlpha *= 0.75;
  ellipsePath(ctx, -3, -1.5, 23, 8);
  ctx.fill();
  ellipsePath(ctx, -17, -12, 6, 12);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ellipsePath(ctx, -7, -28.5, 4.4, 2, -0.5);
  ctx.fill();
  // bàn chân
  const air = p.hop > 2 ? 1 : 0;
  const stride = p.run ? Math.sin(p.ph) * 3 : 0;
  ellipsePath(ctx, -6 - stride - air * 2, -1.6 - air * 1.5, 5.4, 3);
  ink(ctx, C(white), 2, C(OUTLINE));
  ellipsePath(ctx, 8 + stride + air * 3, -1.6 - air * 2.5, 5.6, 3);
  ink(ctx, C(white), 2, C(OUTLINE));
  // mặt
  eyes(ctx, C, 4.2, -19, 7.5, 4.5, p.eye);
  blush(ctx, 4.2, -13.6, 12.6, 3.3);
  ellipsePath(ctx, 4.2, -14.8, 1.6, 1.15);
  ctx.fillStyle = C("#ff8fae");
  ctx.fill();
  if (p.mouth === "smile") {
    ctx.strokeStyle = C(OUTLINE);
    ctx.lineWidth = 1.4;
    ctx.lineCap = "round";
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(4.2 + s * 1.55, -13.2, 1.55, Math.PI * 0.08, Math.PI * 0.92);
      ctx.stroke();
    }
  } else mouth(ctx, C, 4.2, p.mouth === "open" ? -13 : -12.6, 1.5, p.mouth);
  if (p.ev) {
    // dấu sét trên trán
    ctx.beginPath();
    ctx.moveTo(3.4, -31.5);
    ctx.lineTo(1.2, -28.4);
    ctx.lineTo(2.8, -28.6);
    ctx.lineTo(1.7, -26);
    ctx.lineTo(5, -29.6);
    ctx.lineTo(3.4, -29.4);
    ctx.lineTo(4.8, -31.5);
    ctx.closePath();
    ink(ctx, C("#ffe066"), 1.1, C(OUTLINE));
  }
}

/* --------------------------------- Cáo Lửa --------------------------------- */

function paintEmber(ctx: Ctx, C: Col, d: PetDef, p: Pose) {
  const t = p.t;
  const col = d.color;
  const cream = "#fff3dc";
  const dark = "#7a3b2e";
  const fire: [string, string, string] = ["#ff6a3d", d.accent, "#fffbe0"];
  // đuôi lửa (dạng tiến hoá: xoè nhiều đuôi)
  let tailRot = -0.85 + Math.sin(t * 3) * 0.1;
  let tailLen = 25;
  if (p.run) {
    tailRot = -1.42 + Math.sin(p.ph) * 0.12;
    tailLen = 30;
  } else if (p.droop) {
    tailRot = -1.95;
    tailLen = 16;
  } else if (p.joy) {
    tailRot = -0.6 + Math.sin(t * 12) * 0.3;
    tailLen = 28;
  }
  const tails = p.ev ? [-0.9, 0.8, -0.45, 0.4, 0] : [0];
  for (const off of tails) {
    ctx.save();
    ctx.translate(-15.5, -15.5);
    ctx.rotate(tailRot + off * (p.run ? 0.5 : 1));
    flame(ctx, C, tailLen * (off === 0 ? 1 : 0.82), 8.5 * (off === 0 ? 1 : 0.85), t + off * 3, fire);
    ctx.restore();
  }
  // chân
  const legs: [number, number][] = [[-12.5, Math.PI], [-7, Math.PI + 0.7], [3.5, 0], [9, 0.7]];
  legs.forEach(([x, ph], i) => {
    const sw = p.run ? Math.sin(p.ph + ph) * 4.5 : 0;
    const lift = p.run ? Math.max(0, Math.cos(p.ph + ph)) * 3.2 : 0;
    if (i % 2 === 0) stubLeg(ctx, C, x + sw, lift, 5.6, 10.5, darken(col, 0.16), dark);
  });
  // thân
  ellipsePath(ctx, -3, -15, 15.5, 10.5);
  ink(ctx, C(col), 2.5, C(OUTLINE));
  ctx.save();
  ellipsePath(ctx, -3, -15, 15.5, 10.5);
  ctx.clip();
  ctx.fillStyle = C(cream);
  ellipsePath(ctx, 1, -6.5, 14, 5);
  ctx.fill();
  ellipsePath(ctx, 9, -13, 6.5, 8);
  ctx.fill();
  ctx.restore();
  legs.forEach(([x, ph], i) => {
    const sw = p.run ? Math.sin(p.ph + ph) * 4.5 : 0;
    const lift = p.run ? Math.max(0, Math.cos(p.ph + ph)) * 3.2 : 0;
    if (i % 2 === 1) stubLeg(ctx, C, x + sw, lift, 5.6, 10.5, col, dark);
  });
  // đầu
  ctx.save();
  ctx.translate(11, -26 + (p.droop ? 2.5 : 0));
  ctx.rotate(p.droop ? 0.16 : p.run ? 0.04 : Math.sin(t * 2.2) * 0.03);
  const earDroop = p.droop ? 0.55 : 0;
  const ear = (bx: number, tipX: number, s: number) => {
    ctx.save();
    ctx.translate(bx, -8.5);
    ctx.rotate(s * (earDroop + (p.joy ? Math.sin(t * 15) * 0.08 : 0)));
    ctx.beginPath();
    ctx.moveTo(-5, 2);
    ctx.quadraticCurveTo(tipX - 1.5, -8, tipX, -13);
    ctx.quadraticCurveTo(tipX + 4.5, -6, 5.5, 2);
    ctx.closePath();
    ink(ctx, C(col), 2.3, C(OUTLINE));
    ctx.beginPath();
    ctx.moveTo(-2.2, 1);
    ctx.quadraticCurveTo(tipX - 0.5, -5.5, tipX + 0.4, -9.4);
    ctx.quadraticCurveTo(tipX + 2.6, -4.5, 3, 1);
    ctx.closePath();
    ctx.fillStyle = C(dark);
    ctx.fill();
    ctx.restore();
  };
  ear(-6.5, -2.5, -1);
  ear(6, 2, 1);
  const head = [-12, -1, -10, -8.5, -2.5, -12, 5.5, -11, 11.5, -5.5, 15, 2, 9.5, 7.5, 0.5, 9.8, -8, 8.4, -14.5, 5];
  blobPath(ctx, head, true, 0.5);
  ink(ctx, C(col), 2.5, C(OUTLINE));
  ctx.save();
  blobPath(ctx, head, true, 0.5);
  ctx.clip();
  ctx.fillStyle = C(cream);
  ellipsePath(ctx, 6.5, 8, 11.5, 6.6);
  ctx.fill();
  ellipsePath(ctx, -12, 7.5, 6, 4.5);
  ctx.fill();
  ctx.restore();
  eyes(ctx, C, 3, -1.2, 5.7, 4, p.eye);
  blush(ctx, 2.6, 3.8, 9.6, 2.8);
  ellipsePath(ctx, 13.6, 1.6, 1.8, 1.4);
  ctx.fillStyle = C(OUTLINE);
  ctx.fill();
  mouth(ctx, C, 10.2, p.mouth === "smile" ? 4.6 : 4.2, 1.35, p.mouth);
  if (p.ev) {
    // chỏm lửa giữa trán
    ctx.save();
    ctx.translate(-0.5, -10.5);
    flame(ctx, C, 9.5, 3.4, t + 1, fire);
    ctx.restore();
  }
  ctx.restore();
}

/* --------------------------------- Rùa Rêu --------------------------------- */

function flower(ctx: Ctx, C: Col, x: number, y: number, r: number, petal: string, t: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.sin(t * 2 + x) * 0.12);
  ctx.fillStyle = C(petal);
  ctx.strokeStyle = C(OUTLINE);
  ctx.lineWidth = 1;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU - Math.PI / 2;
    ellipsePath(ctx, Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62, r * 0.48, r * 0.48);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = C(petal);
  ellipsePath(ctx, 0, 0, r * 0.62, r * 0.62);
  ctx.fill();
  ellipsePath(ctx, 0, 0, r * 0.36, r * 0.36);
  ctx.fillStyle = C("#ffd75e");
  ctx.fill();
  ctx.restore();
}

function paintMoss(ctx: Ctx, C: Col, d: PetDef, p: Pose) {
  const t = p.t;
  const skin = lighten(d.color, 0.22);
  const shell = mix(d.color, "#3f7f4a", 0.55);
  const rim = d.accent;
  const hide = p.droop ? 5.5 : 0;
  const stretch = p.joy ? 2.5 : p.run ? 1.5 + Math.sin(p.ph * 2) * 1.2 : 0;
  // đuôi
  ctx.beginPath();
  ctx.moveTo(-19, -10);
  ctx.quadraticCurveTo(-26, -9 + Math.sin(t * 4) * 1.5, -24.5, -5.5);
  ctx.quadraticCurveTo(-21, -5.5, -18, -6);
  ctx.closePath();
  ink(ctx, C(skin), 2, C(OUTLINE));
  // chân
  const legs: [number, number][] = [[-13.5, 0], [-6.5, Math.PI], [5, Math.PI], [12, 0]];
  const leg = ([x, ph]: [number, number], near: boolean) => {
    const sw = p.run ? Math.sin(p.ph + ph) * 3 : 0;
    const lift = p.run ? Math.max(0, Math.cos(p.ph + ph)) * 2.4 : 0;
    stubLeg(ctx, C, x + sw, lift, 7, 9, near ? skin : darken(skin, 0.14));
  };
  leg(legs[1], false);
  leg(legs[2], false);
  // cổ + đầu
  const hx = 20.5 - hide + stretch;
  const hy = -19 + (p.droop ? 3 : 0) - (p.joy ? 2 : 0);
  ctx.beginPath();
  ctx.moveTo(8, -18);
  ctx.quadraticCurveTo(hx - 6, hy - 4, hx - 2, hy - 2);
  ctx.lineTo(hx - 1, hy + 7);
  ctx.quadraticCurveTo(12, -5, 8, -7);
  ctx.closePath();
  ink(ctx, C(skin), 2.2, C(OUTLINE));
  ellipsePath(ctx, hx, hy, 10.8, 10);
  ink(ctx, C(skin), 2.4, C(OUTLINE));
  ctx.fillStyle = C(lighten(skin, 0.4));
  ellipsePath(ctx, hx - 3.5, hy - 6, 3.2, 1.6, -0.5);
  ctx.fill();
  eyes(ctx, C, hx + 1.2, hy - 1, 4.3, 3.4, p.eye);
  blush(ctx, hx + 1.2, hy + 3.6, 7, 2.2);
  mouth(ctx, C, hx + 1.6, hy + 4.2, 1.25, p.mouth);
  // mai: vòm + viền
  ctx.beginPath();
  ctx.moveTo(-21, -11);
  ctx.bezierCurveTo(-23, -30, -9, -36, -2, -36);
  ctx.bezierCurveTo(7, -36, 17.5, -28, 15.5, -11);
  ctx.closePath();
  ink(ctx, C(shell), 2.6, C(OUTLINE));
  ctx.save();
  ctx.clip();
  ctx.fillStyle = C(lighten(shell, 0.2));
  for (const [x, y, r] of [[-10, -22, 5.6], [1, -27, 5.2], [8, -18, 5], [-2, -16, 4.6], [-16, -14, 4]] as const) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      if (i === 0) ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.86);
      else ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.86);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = C(darken(shell, 0.22));
  ctx.globalAlpha *= 0.5;
  ellipsePath(ctx, -4, -10, 22, 4.5);
  ctx.fill();
  ctx.restore();
  roundRectPath(ctx, -23, -13.5, 41, 6.4, 3.2);
  ink(ctx, C(rim), 2.2, C(OUTLINE));
  leg(legs[0], true);
  leg(legs[3], true);
  // thảm rêu + cỏ trên đỉnh mai
  const moss = [-11, -33, 4.2, -4.5, -36, 4.8, 3, -35.2, 4.4, 9, -31.5, 3.6, -15.5, -29, 3.2];
  puffs(ctx, C, moss, d.color, 1.8);
  ctx.fillStyle = C(lighten(d.color, 0.35));
  ellipsePath(ctx, -5.5, -38, 3, 1.3, -0.2);
  ctx.fill();
  ctx.strokeStyle = C(OUTLINE);
  ctx.lineCap = "round";
  const sw = Math.sin(t * 2.6) * 1.2 + (p.run ? -2 : 0);
  for (const [x, h] of [[-13, 6], [2, 5.5], [7.5, 5]] as const) {
    for (const k of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x + k, -35);
      ctx.quadraticCurveTo(x + k * 1.6, -35 - h * 0.6, x + k * 2.6 + sw, -35 - h);
      ctx.lineWidth = 3;
      ctx.strokeStyle = C(OUTLINE);
      ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = C("#9be06c");
      ctx.stroke();
    }
  }
  flower(ctx, C, -7.5, -39.5, 3, "#ffb3d1", t);
  flower(ctx, C, 5, -37.5, 2.5, "#fffdf2", t + 1);
  if (p.ev) {
    // khu vườn trên mai: cây con, nấm, thêm hoa
    const lean = sw * 0.35;
    ctx.beginPath();
    ctx.moveTo(-2.2, -37);
    ctx.quadraticCurveTo(-1.6, -44, -1.2 + lean, -49);
    ctx.lineTo(1.4 + lean, -49);
    ctx.quadraticCurveTo(1.2, -44, 1.8, -37);
    ctx.closePath();
    ink(ctx, C("#a8703f"), 1.8, C(OUTLINE));
    puffs(ctx, C, [lean, -53, 6, -5 + lean, -50, 4.4, 5 + lean, -50.5, 4.6, lean + 0.5, -57, 4], "#6fc46a", 2);
    ctx.fillStyle = C("#a5e88a");
    ellipsePath(ctx, -2 + lean, -56, 2.6, 1.3, -0.4);
    ctx.fill();
    ellipsePath(ctx, 3.6 + lean, -52, 1.3, 1.3);
    ink(ctx, C("#ff6b7a"), 1, C(OUTLINE));
    // nấm đỏ
    roundRectPath(ctx, 10.6, -34.5, 2.6, 4.5, 1.2);
    ink(ctx, C("#fff3dc"), 1.4, C(OUTLINE));
    ctx.beginPath();
    ctx.moveTo(7.6, -34);
    ctx.quadraticCurveTo(12, -41.5, 16.2, -34);
    ctx.closePath();
    ink(ctx, C("#ff6b6b"), 1.5, C(OUTLINE));
    ctx.fillStyle = "#ffffff";
    ellipsePath(ctx, 11, -36.4, 1, 0.8);
    ctx.fill();
    ellipsePath(ctx, 13.6, -35.4, 0.7, 0.6);
    ctx.fill();
    flower(ctx, C, -16.5, -31.5, 2.6, "#ffe58a", t + 2);
    // dây leo rủ xuống mai
    ctx.beginPath();
    ctx.moveTo(-18, -27);
    ctx.quadraticCurveTo(-15, -22, -18, -17);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = C("#4f9a4a");
    ctx.stroke();
    for (const y of [-24, -19.5]) {
      ellipsePath(ctx, -16, y, 2, 1.2, 0.6);
      ctx.fillStyle = C("#9be06c");
      ctx.fill();
    }
  }
}

/* ---------------------------------- Cú Sao --------------------------------- */

function paintStar(ctx: Ctx, C: Col, d: PetDef, p: Pose) {
  const t = p.t;
  const col = d.color;
  const gold = d.accent;
  const pale = lighten(col, 0.6);
  const dark = darken(col, 0.28);
  const flying = p.run > 0;
  const flap = flying || p.joy ? Math.sin(p.ph) : 0;
  // góc cánh: 0 = xuôi theo thân, âm = giang lên
  let wing = 0.12 + Math.sin(t * 2.6) * 0.04;
  if (flying) wing = -1.05 + flap * 0.85;
  else if (p.joy) wing = -0.9 + flap * 0.7;
  else if (p.droop) wing = 0.34;
  const wk = p.ev ? 1.42 : 1;
  const drawWing = (s: number) => {
    ctx.save();
    ctx.translate(s * 13.5, -25);
    ctx.scale(s, 1);
    ctx.rotate(wing);
    ctx.scale(wk, wk);
    ctx.beginPath();
    ctx.moveTo(-2, -3);
    ctx.bezierCurveTo(7, -5, 11.5, 4, 9.5, 12);
    ctx.quadraticCurveTo(8.2, 15.5, 6.2, 13.4);
    ctx.quadraticCurveTo(5.4, 17.8, 3, 15.2);
    ctx.quadraticCurveTo(1.6, 18.6, -0.6, 15.4);
    ctx.bezierCurveTo(-3.4, 10, -4, 3, -2, -3);
    ctx.closePath();
    if (p.ev) {
      // cánh dải ngân hà
      const g = ctx.createLinearGradient(0, -4, 6, 17);
      g.addColorStop(0, C("#2f2c78"));
      g.addColorStop(0.55, C("#8a5be0"));
      g.addColorStop(1, C("#7ee0ff"));
      ink(ctx, g, 2.2 / wk, C(OUTLINE));
      for (let i = 0; i < 5; i++) {
        const tw = 0.4 + 0.6 * Math.abs(Math.sin(t * 3.2 + i * 1.7 + s));
        sparkle(ctx, 1.5 + ((i * 37) % 7), 1 + i * 2.7, (0.9 + (i % 2) * 0.6) * tw, i % 2 ? "#ffffff" : "#ffe58a", i);
      }
    } else {
      ink(ctx, C(dark), 2.2, C(OUTLINE));
      ctx.strokeStyle = C(lighten(dark, 0.3));
      ctx.lineWidth = 1.2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(2, 2);
      ctx.quadraticCurveTo(5.6, 6, 5.6, 10.5);
      ctx.moveTo(0.4, 5);
      ctx.quadraticCurveTo(2.8, 8.4, 2.6, 12);
      ctx.stroke();
    }
    ctx.restore();
  };
  // đuôi lông
  ctx.beginPath();
  ctx.moveTo(-9, -5);
  ctx.quadraticCurveTo(-17, -2, -15, 3.5);
  ctx.quadraticCurveTo(-10, 2, -5, -2);
  ctx.closePath();
  ink(ctx, C(dark), 2, C(OUTLINE));
  if (flying || p.joy) {
    drawWing(-1);
    drawWing(1);
  }
  // chân
  const tuck = flying ? 2.6 : 0;
  for (const x of [-5.5, 6]) {
    ctx.beginPath();
    ctx.moveTo(x - 3.4, 0.4 - tuck);
    ctx.quadraticCurveTo(x - 3, -3.6 - tuck, x, -3.6 - tuck);
    ctx.quadraticCurveTo(x + 3.2, -3.6 - tuck, x + 3.6, 0.4 - tuck);
    ctx.closePath();
    ink(ctx, C("#ffc24d"), 1.8, C(OUTLINE));
  }
  // thân
  const body = [-16.5, -14, -17, -27, -10, -39, 0, -41.5, 10, -39, 17, -27, 16.5, -14, 9, -3.2, 0, -1.6, -9, -3.2];
  // chỏm tai
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 5, -39.5);
    ctx.quadraticCurveTo(s * 11, -41 - (p.droop ? 0 : 3), s * (14.5 + (p.droop ? 2.5 : 0)), -46 + (p.droop ? 6 : 0));
    ctx.quadraticCurveTo(s * 15, -38, s * 13.5, -33);
    ctx.closePath();
    ink(ctx, C(col), 2.2, C(OUTLINE));
    if (p.ev) {
      ellipsePath(ctx, s * 13.7, -43.4 + (p.droop ? 5.4 : 0), 1.7, 1.7);
      ctx.fillStyle = C(gold);
      ctx.fill();
    }
  }
  blobPath(ctx, body, true, 0.5);
  ink(ctx, C(col), 2.5, C(OUTLINE));
  ctx.save();
  blobPath(ctx, body, true, 0.5);
  ctx.clip();
  ctx.fillStyle = C(pale);
  ellipsePath(ctx, 1, -10.5, 11.5, 11.5);
  ctx.fill();
  ctx.fillStyle = C(darken(col, 0.18));
  ctx.globalAlpha *= 0.55;
  ellipsePath(ctx, 0, -1, 20, 5);
  ctx.fill();
  ctx.restore();
  // lông điểm sao trên ngực
  const stars: [number, number, number][] = [[-4, -11, 2.2], [5, -8.2, 1.9], [1.2, -15.2, 1.6], [-1, -5.6, 1.4]];
  stars.forEach(([x, y, r], i) => {
    const tw = 0.7 + 0.3 * Math.sin(t * 3 + i * 1.9);
    starPath(ctx, x, y, r * tw, r * tw * 0.45, 4, t * 0.4 + i);
    ctx.fillStyle = C(gold);
    ctx.fill();
  });
  // đĩa mặt + mắt to
  const ex = 1;
  const ey = -27;
  ctx.fillStyle = C(pale);
  for (const s of [-1, 1]) {
    ellipsePath(ctx, ex + s * 7.2, ey, 8, 8.2);
    ctx.fill();
  }
  eyes(ctx, C, ex, ey, 7.2, 5.6, p.eye);
  // mỏ
  ctx.beginPath();
  ctx.moveTo(ex - 2.3, ey + 3.4);
  ctx.quadraticCurveTo(ex, ey + 2.4, ex + 2.3, ey + 3.4);
  ctx.quadraticCurveTo(ex + 0.6, ey + 8, ex, ey + 8.2);
  ctx.quadraticCurveTo(ex - 0.6, ey + 8, ex - 2.3, ey + 3.4);
  ctx.closePath();
  ink(ctx, C("#ffb23d"), 1.6, C(OUTLINE));
  blush(ctx, ex, ey + 6.4, 12.6, 2.6);
  if (p.joy) {
    ctx.fillStyle = C("#8a3b46");
    ellipsePath(ctx, ex, ey + 9.4, 1.6, 1.1);
    ctx.fill();
  }
  if (!flying && !p.joy) {
    drawWing(-1);
    drawWing(1);
  }
  if (p.ev) {
    // sao trán + dải sao rơi phía sau
    starPath(ctx, ex, -39, 4.4, 1.9, 5, -Math.PI / 2 + Math.sin(t * 2) * 0.15);
    ink(ctx, C(gold), 1.4, C(OUTLINE));
    for (let i = 0; i < 3; i++) {
      const u = (t * 0.8 + i / 3) % 1;
      ctx.save();
      ctx.globalAlpha *= 1 - u;
      sparkle(ctx, -18 - u * 14, -30 + i * 9 + u * 4, 2.6 * (1 - u * 0.5), i % 2 ? "#7ee0ff" : "#ffffff", t + i);
      ctx.restore();
    }
  }
}

/* --------------------------------- Rồng Con -------------------------------- */

function paintDrake(ctx: Ctx, C: Col, d: PetDef, p: Pose) {
  const t = p.t;
  const col = d.color;
  const belly = d.accent;
  const dark = darken(col, 0.26);
  const horn = p.ev ? "#ffe9a8" : "#fff3dc";
  const flapOn = p.run > 0 || p.joy > 0;
  const flap = flapOn ? Math.sin(p.ph) : Math.sin(t * 2.4) * 0.12;
  // đuôi có chóp mũi mác
  const tw = p.droop ? 5 : Math.sin(t * 3.2 + (p.run ? p.ph : 0)) * 2;
  ctx.beginPath();
  ctx.moveTo(-11, -19);
  ctx.bezierCurveTo(-20, -18, -27, -14 + tw, -29, -22 + tw);
  ctx.lineTo(-25.4, -22.6 + tw);
  ctx.bezierCurveTo(-24, -15 + tw, -17, -10, -9, -8);
  ctx.closePath();
  ink(ctx, C(col), 2.3, C(OUTLINE));
  ctx.beginPath();
  ctx.moveTo(-27.4, -21 + tw);
  ctx.lineTo(-33.5, -24 + tw);
  ctx.lineTo(-27.6, -31 + tw);
  ctx.lineTo(-23.6, -24.4 + tw);
  ctx.closePath();
  ink(ctx, C(belly), 2, C(OUTLINE));
  // cánh
  const wk = p.ev ? 1.5 : 1;
  const drawWing = (back: boolean) => {
    ctx.save();
    ctx.translate(back ? -3 : -6.5, -25);
    ctx.rotate((p.droop ? -0.95 : -0.2) + flap * (flapOn ? 0.7 : 1) + (back ? -0.28 : 0));
    ctx.scale(wk, wk);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-5, -13, -15.5, -15);
    ctx.quadraticCurveTo(-13.6, -10.6, -15.6, -7.4);
    ctx.quadraticCurveTo(-11, -8.2, -10.4, -3.6);
    ctx.quadraticCurveTo(-6.4, -5.4, -4.6, -0.6);
    ctx.closePath();
    ink(ctx, C(back ? dark : lighten(col, 0.38)), 2.1 / wk, C(OUTLINE));
    ctx.strokeStyle = C(OUTLINE);
    ctx.lineWidth = 1.3 / wk;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-5, -12, -15, -14.6);
    if (p.ev) {
      ctx.moveTo(-1.6, -3.4);
      ctx.lineTo(-13.4, -7.8);
      ctx.moveTo(-1, -1.6);
      ctx.lineTo(-9.6, -4.2);
    }
    ctx.stroke();
    ctx.restore();
  };
  drawWing(true);
  // chân
  const legs: [number, number][] = [[-11.5, Math.PI], [-6, Math.PI + 0.7], [3, 0], [8.5, 0.7]];
  const leg = (i: number) => {
    const [x, ph] = legs[i];
    const sw = p.run ? Math.sin(p.ph + ph) * 4 : 0;
    const lift = p.run ? Math.max(0, Math.cos(p.ph + ph)) * 3 : 0;
    stubLeg(ctx, C, x + sw, lift, 6.6, 10, i % 2 ? col : dark);
  };
  leg(0);
  leg(2);
  // gai lưng
  const spikes = p.ev ? [[-13, -23, 4.4], [-8, -27, 5], [-2.5, -28.5, 4.6]] : [[-11, -24.5, 3.2], [-5, -27, 3.4]];
  for (const [x, y, h] of spikes) {
    ctx.beginPath();
    ctx.moveTo(x - 2.6, y + 2.6);
    ctx.lineTo(x - 1.4, y - h);
    ctx.lineTo(x + 2.8, y + 1.6);
    ctx.closePath();
    ink(ctx, C(belly), 1.7, C(OUTLINE));
  }
  // thân mũm mĩm + bụng vàng
  ellipsePath(ctx, -3, -15, 14.5, 12);
  ink(ctx, C(col), 2.5, C(OUTLINE));
  ctx.save();
  ellipsePath(ctx, -3, -15, 14.5, 12);
  ctx.clip();
  ctx.fillStyle = C(belly);
  ellipsePath(ctx, 4, -9, 10.5, 9.5);
  ctx.fill();
  ctx.strokeStyle = C(mix(belly, "#d98a2a", 0.6));
  ctx.lineWidth = 1.2;
  for (const y of [-12.5, -8.5, -4.5]) {
    ctx.beginPath();
    ctx.moveTo(-4, y);
    ctx.quadraticCurveTo(4, y + 2, 12, y);
    ctx.stroke();
  }
  ctx.restore();
  leg(1);
  leg(3);
  drawWing(false);
  if (p.ev) {
    // ngọc Rift trên ngực
    ctx.beginPath();
    ctx.moveTo(7.5, -17.5);
    ctx.lineTo(10.6, -14);
    ctx.lineTo(7.5, -10.5);
    ctx.lineTo(4.4, -14);
    ctx.closePath();
    ink(ctx, C("#7ee0ff"), 1.4, C(OUTLINE));
    sparkle(ctx, 6.6, -15, 1.4 + Math.sin(t * 5) * 0.5, "#ffffff", t);
  }
  // đầu
  ctx.save();
  ctx.translate(10, -27.5 + (p.droop ? 3 : 0));
  ctx.rotate(p.droop ? 0.2 : p.run ? 0.05 : Math.sin(t * 2.2) * 0.03);
  // sừng
  for (const [bx, s] of [[-7, -1], [2.5, 1]] as const) {
    ctx.beginPath();
    if (p.ev) {
      ctx.moveTo(bx - 2.6, -8);
      ctx.quadraticCurveTo(bx - 5 + s, -17, bx - 8.5 + s * 2, -21);
      ctx.quadraticCurveTo(bx - 1 + s, -17, bx + 2.6, -9.5);
    } else {
      ctx.moveTo(bx - 2.2, -8.5);
      ctx.quadraticCurveTo(bx - 2 + s, -13.5, bx - 3 + s, -15.5);
      ctx.quadraticCurveTo(bx + 1.5, -13.5, bx + 2.4, -9.5);
    }
    ctx.closePath();
    ink(ctx, C(horn), 1.9, C(OUTLINE));
  }
  const head = [-12, -1, -10.5, -8, -3, -11.8, 5, -10.4, 10, -6, 17, -2.5, 18.5, 3.4, 13, 7.6, 3, 9.6, -6.5, 8.6, -12.5, 4.6];
  blobPath(ctx, head, true, 0.5);
  ink(ctx, C(col), 2.5, C(OUTLINE));
  ctx.save();
  blobPath(ctx, head, true, 0.5);
  ctx.clip();
  ctx.fillStyle = C(lighten(col, 0.3));
  ellipsePath(ctx, 13.5, 4.6, 8, 6);
  ctx.fill();
  ctx.fillStyle = C(belly);
  ellipsePath(ctx, 4, 11.5, 11, 4);
  ctx.fill();
  ctx.restore();
  eyes(ctx, C, 2.2, -1.6, 5.4, 4.1, p.eye);
  blush(ctx, 1.6, 3.6, 9.4, 2.7);
  // lỗ mũi
  ctx.fillStyle = C(OUTLINE);
  ellipsePath(ctx, 15.8, 0.4, 0.9, 1.3, 0.3);
  ctx.fill();
  ellipsePath(ctx, 12.8, -0.4, 0.9, 1.3, 0.3);
  ctx.fill();
  mouth(ctx, C, 11.5, p.mouth === "smile" ? 5 : 4.6, 1.4, p.mouth);
  if (p.mouth === "smile") {
    // răng nanh nhỏ
    ctx.beginPath();
    ctx.moveTo(13.2, 5.9);
    ctx.lineTo(14.2, 8.2);
    ctx.lineTo(15, 5.5);
    ctx.closePath();
    ink(ctx, "#ffffff", 0.9, C(OUTLINE));
  }
  // phì khói
  const puffRate = p.run ? 1.6 : p.droop ? 0.45 : 0.75;
  for (let i = 0; i < 3; i++) {
    const u = (t * puffRate + i / 3) % 1;
    ctx.save();
    ctx.globalAlpha *= (1 - u) * 0.7;
    ellipsePath(ctx, 18.5 + (p.run ? -u * 16 : u * 5), -1 - u * 13, 1.8 + u * 3.4, 1.6 + u * 3);
    ctx.fillStyle = p.ev ? "#d9c8ff" : "#e9e4ee";
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

/* ---------------------------------- API ----------------------------------- */

const PAINT: Record<PetId, (ctx: Ctx, C: Col, d: PetDef, p: Pose) => void> = {
  honey: paintHoney, cloud: paintCloud, ember: paintEmber, moss: paintMoss, star: paintStar, drake: paintDrake,
};

/** Tâm đầu (để đặt lấp lánh / mồ hôi) và bán kính bóng đổ của từng loài. */
const ANCHOR: Record<PetId, { hx: number; hy: number; shadow: number }> = {
  honey: { hx: 2, hy: -24, shadow: 20 }, cloud: { hx: 2, hy: -24, shadow: 18 }, ember: { hx: 6, hy: -26, shadow: 20 },
  moss: { hx: 4, hy: -24, shadow: 23 }, star: { hx: 0, hy: -24, shadow: 16 }, drake: { hx: 4, hy: -26, shadow: 20 },
};

/** (x, y) là điểm chạm đất. */
export function drawPet(ctx: Ctx, id: PetId, x: number, y: number, o: PetDrawOpts): void {
  const def = PET_BY_ID[id] ?? PET_BY_ID.honey;
  const ev = !!o.evolved;
  const s = (o.scale ?? 1) * (ev ? 1.2 : 1);
  const p = poseFor(def.id, o.anim ?? "idle", o.time, ev);
  const fl = clamp01(o.flash ?? 0);
  const C: Col = fl > 0 ? (hex) => mix(hex, "#ffffff", fl * (hex === OUTLINE ? 0.35 : 0.8)) : (hex) => hex;
  const an = ANCHOR[def.id];
  ctx.save();
  ctx.translate(x, y);
  const a = o.alpha ?? 1;
  if (a < 1) ctx.globalAlpha *= clamp01(a);
  ctx.scale(s * (o.flip ?? 1), s);
  ctx.lineJoin = "round";
  if (o.shadow !== false) {
    const k = 1 - Math.min(0.45, p.hop / 40);
    ctx.fillStyle = "rgba(40,24,46,0.24)";
    ellipsePath(ctx, 0, 0.5, an.shadow * k * p.sx, an.shadow * 0.26 * k);
    ctx.fill();
  }
  ctx.translate(0, -p.hop);
  ctx.rotate(p.tilt);
  ctx.scale(p.sx, p.sy);
  PAINT[def.id](ctx, C, def, p);
  if (p.joy) winSparkles(ctx, p.t, an.hx, an.hy, 27);
  if (p.droop) sweat(ctx, C, p.t, an.hx - 13, an.hy - 12);
  ctx.restore();
}

const iconCache = new Map<string, string>();

/** Ảnh chân dung dataURL có cache (dùng makeCanvas của render/draw.ts; chỉ gọi ở trình duyệt). */
export function petIconUrl(id: PetId, evolved = false, size = 96): string {
  const key = `${id}|${evolved ? 1 : 0}|${size}`;
  const hit = iconCache.get(key);
  if (hit) return hit;
  const [c, g] = makeCanvas(size, size);
  const def = PET_BY_ID[id] ?? PET_BY_ID.honey;
  // nền tròn nhạt theo màu loài để chân dung nổi trên mọi bảng
  g.beginPath();
  g.arc(size / 2, size / 2, size * 0.47, 0, TAU);
  g.fillStyle = mix(def.color, "#fff8ec", 0.72);
  g.fill();
  g.beginPath();
  g.arc(size / 2, size * 0.36, size * 0.3, 0, TAU);
  g.fillStyle = "rgba(255,255,255,0.35)";
  g.fill();
  const tall = evolved ? (id === "moss" ? 74 : 66) : id === "cloud" ? 58 : 52;
  drawPet(g, id, size * (id === "honey" || id === "star" || id === "cloud" ? 0.5 : 0.47), size * 0.9, {
    scale: (size * 0.84) / tall / (evolved ? 1.2 : 1), anim: "idle", time: 0.5, evolved, shadow: true,
  });
  const url = c.toDataURL("image/png");
  iconCache.set(key, url);
  return url;
}
