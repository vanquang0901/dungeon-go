/**
 * Tranh vẽ các loài cá của Hồ Trăng (và chiếc ủng cũ). Mỗi loài có một dáng
 * riêng theo `FishDef.shape`; màu lấy từ dữ liệu nên thêm loài mới không cần
 * sửa file này nếu dùng lại dáng có sẵn.
 */

import { TAU } from "../core/math";
import { FISH_BY_ID, type FishDef } from "../meta/collections";
import { type Ctx, darken, ellipsePath, ink, lighten, makeCanvas, OUTLINE } from "./draw";

export interface FishDrawOpts {
  time?: number;
  /** 1 = đầu hướng sang phải (mặc định), −1 = sang trái. */
  flip?: 1 | -1;
  /** Góc nghiêng thân (rad). */
  tilt?: number;
  alpha?: number;
  /** Chỉ vẽ bóng (cá bơi dưới nước). */
  shadow?: boolean;
}

function eye(ctx: Ctx, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.lineWidth = Math.max(1, r * 0.35);
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + r * 0.2, y, r * 0.55, 0, TAU);
  ctx.fillStyle = OUTLINE;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + r * 0.4, y - r * 0.25, r * 0.2, 0, TAU);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
}

/** Thân cá hình giọt: mũi ở +L/2, cuống đuôi ở −L/2. */
function bodyPath(ctx: Ctx, L: number, H: number, belly = 1) {
  ctx.beginPath();
  ctx.moveTo(L * 0.5, 0);
  ctx.bezierCurveTo(L * 0.38, -H * 0.62, -L * 0.12, -H * 0.62, -L * 0.42, -H * 0.12);
  ctx.lineTo(-L * 0.42, H * 0.12);
  ctx.bezierCurveTo(-L * 0.12, H * 0.62 * belly, L * 0.38, H * 0.62 * belly, L * 0.5, 0);
  ctx.closePath();
}

function tail(ctx: Ctx, x: number, s: number, wag: number, color: string, lw: number, fork = 0.5) {
  ctx.save();
  ctx.translate(x, 0);
  ctx.rotate(wag);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-s * 0.5, -s * 0.2, -s, -s * 0.72);
  ctx.quadraticCurveTo(-s * (1 - fork), 0, -s, s * 0.72);
  ctx.quadraticCurveTo(-s * 0.5, s * 0.2, 0, 0);
  ctx.closePath();
  ink(ctx, color, lw);
  ctx.restore();
}

function fin(ctx: Ctx, x: number, y: number, w: number, h: number, color: string, lw: number) {
  ctx.beginPath();
  ctx.moveTo(x - w * 0.5, y);
  ctx.quadraticCurveTo(x - w * 0.1, y + h, x + w * 0.5, y + h * 0.15);
  ctx.quadraticCurveTo(x + w * 0.1, y, x - w * 0.5, y);
  ctx.closePath();
  ink(ctx, color, lw);
}

function shine(ctx: Ctx, L: number, H: number) {
  ctx.fillStyle = "rgba(255,255,255,0.38)";
  ellipsePath(ctx, L * 0.08, -H * 0.24, L * 0.22, H * 0.09);
  ctx.fill();
}

function smile(ctx: Ctx, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.lineWidth = Math.max(1.2, r * 0.45);
  ctx.strokeStyle = OUTLINE;
  ctx.lineCap = "round";
  ctx.stroke();
}

function paint(ctx: Ctx, f: FishDef, L: number, t: number) {
  const lw = Math.max(1.6, L * 0.045);
  const wag = Math.sin(t * 9) * 0.35;
  const c = f.color;
  const a = f.accent;
  switch (f.shape) {
    case "boot": {
      // chiếc ủng cũ: không phải cá
      const s = L / 60;
      ctx.beginPath();
      ctx.moveTo(-14 * s, -30 * s);
      ctx.lineTo(8 * s, -30 * s);
      ctx.lineTo(8 * s, 2 * s);
      ctx.quadraticCurveTo(30 * s, 4 * s, 30 * s, 18 * s);
      ctx.lineTo(30 * s, 24 * s);
      ctx.lineTo(-16 * s, 24 * s);
      ctx.closePath();
      ink(ctx, c, lw);
      ctx.fillStyle = a;
      ctx.fillRect(-16 * s, 20 * s, 46 * s, 5 * s);
      ctx.beginPath();
      ctx.moveTo(-14 * s, -22 * s);
      ctx.lineTo(8 * s, -22 * s);
      ctx.lineWidth = lw;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      ctx.fillStyle = "#8fbf7a";
      ellipsePath(ctx, 18 * s, 6 * s, 7 * s, 3 * s);
      ctx.fill();
      return;
    }
    case "frog": {
      const s = L / 60;
      ellipsePath(ctx, -4 * s, 8 * s, 26 * s, 17 * s);
      ink(ctx, c, lw);
      ellipsePath(ctx, 12 * s, -4 * s, 18 * s, 15 * s);
      ink(ctx, c, lw);
      ctx.fillStyle = a;
      ellipsePath(ctx, 4 * s, 12 * s, 16 * s, 8 * s);
      ctx.fill();
      for (const sx of [4, 22]) {
        ctx.beginPath();
        ctx.arc(sx * s, -17 * s, 7 * s, 0, TAU);
        ink(ctx, c, lw);
        eye(ctx, sx * s, -17 * s, 4.4 * s);
      }
      smile(ctx, 16 * s, -2 * s, 8 * s);
      ellipsePath(ctx, -22 * s, 20 * s, 12 * s, 5 * s);
      ink(ctx, darken(c, 0.12), lw);
      return;
    }
    case "puffer": {
      const r = L * 0.36 * (1 + Math.sin(t * 3) * 0.05);
      tail(ctx, -r * 0.9, L * 0.22, wag, a, lw);
      for (let i = 0; i < 12; i++) {
        const an = (i / 12) * TAU;
        ctx.beginPath();
        ctx.moveTo(Math.cos(an - 0.14) * r, Math.sin(an - 0.14) * r);
        ctx.lineTo(Math.cos(an) * r * 1.26, Math.sin(an) * r * 1.26);
        ctx.lineTo(Math.cos(an + 0.14) * r, Math.sin(an + 0.14) * r);
        ink(ctx, a, lw * 0.8);
      }
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ink(ctx, c, lw);
      ctx.fillStyle = lighten(c, 0.5);
      ellipsePath(ctx, r * 0.1, r * 0.4, r * 0.7, r * 0.42);
      ctx.fill();
      eye(ctx, r * 0.42, -r * 0.22, r * 0.2);
      ctx.beginPath();
      ctx.arc(r * 0.82, r * 0.12, r * 0.12, 0, TAU);
      ink(ctx, "#ff9d8a", lw * 0.7);
      return;
    }
    case "ray": {
      // cá đuối nhìn chếch: thân hình thoi, đuôi dài
      ctx.beginPath();
      ctx.moveTo(-L * 0.2, 0);
      ctx.quadraticCurveTo(-L * 0.5, Math.sin(t * 5) * L * 0.08, -L * 0.72, Math.sin(t * 5 + 1) * L * 0.1);
      ctx.lineWidth = lw * 1.6;
      ctx.strokeStyle = OUTLINE;
      ctx.lineCap = "round";
      ctx.stroke();
      const flap = Math.sin(t * 5) * L * 0.07;
      ctx.beginPath();
      ctx.moveTo(L * 0.42, 0);
      ctx.quadraticCurveTo(L * 0.1, -L * 0.2, -L * 0.1, -L * 0.36 - flap);
      ctx.quadraticCurveTo(-L * 0.16, -L * 0.08, -L * 0.26, 0);
      ctx.quadraticCurveTo(-L * 0.16, L * 0.08, -L * 0.1, L * 0.36 + flap);
      ctx.quadraticCurveTo(L * 0.1, L * 0.2, L * 0.42, 0);
      ctx.closePath();
      ink(ctx, c, lw);
      ctx.fillStyle = a;
      for (const [px, py] of [[0.02, -0.12], [0.02, 0.12], [-0.1, 0], [0.14, 0]]) {
        ctx.beginPath();
        ctx.arc(px * L, py * L, L * 0.028, 0, TAU);
        ctx.fill();
      }
      eye(ctx, L * 0.26, -L * 0.06, L * 0.035);
      eye(ctx, L * 0.26, L * 0.06, L * 0.035);
      return;
    }
    case "eel":
    case "dragon": {
      // thân dài uốn lượn, vẽ bằng chuỗi đốt từ đuôi lên đầu
      const dragon = f.shape === "dragon";
      const n = 9;
      const H = L * (dragon ? 0.15 : 0.1);
      const pts: [number, number][] = [];
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        pts.push([-L * 0.5 + u * L * 0.86, Math.sin(u * 5 - t * 6) * L * 0.07 * (1 - u * 0.6)]);
      }
      tail(ctx, pts[0][0], L * (dragon ? 0.2 : 0.12), wag, a, lw, dragon ? 0.3 : 0.6);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.lineWidth = H * 2 + lw * 2;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      ctx.lineWidth = H * 2;
      ctx.strokeStyle = c;
      ctx.stroke();
      ctx.lineWidth = H * 0.7;
      ctx.strokeStyle = a;
      ctx.setLineDash([H * 0.9, H * 1.6]);
      ctx.stroke();
      ctx.setLineDash([]);
      const [hx, hy] = pts[n];
      ellipsePath(ctx, hx + L * 0.06, hy, L * (dragon ? 0.13 : 0.09), H * (dragon ? 1.5 : 1.3));
      ink(ctx, c, lw);
      eye(ctx, hx + L * 0.09, hy - H * 0.4, H * (dragon ? 0.5 : 0.42));
      if (dragon) {
        // râu và sừng của cá rồng
        ctx.lineWidth = lw;
        ctx.strokeStyle = a;
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(hx + L * 0.16, hy + s * H * 0.5);
          ctx.quadraticCurveTo(hx + L * 0.26, hy + s * H * 1.4, hx + L * 0.2, hy + s * H * 2.2 + Math.sin(t * 4) * 2);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(hx, hy - H * 1.2);
        ctx.lineTo(hx - L * 0.03, hy - H * 2.6);
        ctx.lineTo(hx + L * 0.05, hy - H * 1.3);
        ctx.closePath();
        ink(ctx, a, lw * 0.8);
        for (let i = 2; i < n; i += 2) {
          const [x, y] = pts[i];
          ctx.beginPath();
          ctx.moveTo(x - L * 0.03, y - H);
          ctx.lineTo(x, y - H * 1.9);
          ctx.lineTo(x + L * 0.03, y - H);
          ctx.closePath();
          ink(ctx, a, lw * 0.7);
        }
      }
      return;
    }
    default: {
      // các dáng cá "thật": round, long, flat, koi
      const dims: Record<string, [number, number]> = { round: [0.8, 0.52], long: [0.92, 0.3], flat: [0.7, 0.7], koi: [0.86, 0.4] };
      const [kl, kh] = dims[f.shape] ?? dims.round;
      const BL = L * kl;
      const H = L * kh;
      tail(ctx, -BL * 0.4, L * (f.shape === "koi" ? 0.32 : 0.24), wag, f.shape === "koi" ? a : darken(c, 0.12), lw, f.shape === "koi" ? 0.25 : 0.5);
      fin(ctx, -BL * 0.02, -H * 0.5, BL * 0.34, -H * 0.3, darken(c, 0.1), lw);
      bodyPath(ctx, BL, H);
      ink(ctx, c, lw);
      ctx.save();
      bodyPath(ctx, BL, H);
      ctx.clip();
      ctx.fillStyle = lighten(c, 0.45);
      ellipsePath(ctx, BL * 0.05, H * 0.42, BL * 0.5, H * 0.26);
      ctx.fill();
      ctx.fillStyle = a;
      if (f.shape === "koi") {
        for (const [px, py, r] of [[-0.12, -0.1, 0.16], [0.14, 0.02, 0.12], [-0.3, 0.06, 0.09]] as const) {
          ellipsePath(ctx, px * BL, py * H * 2, r * BL, r * BL * 0.7);
          ctx.fill();
        }
      } else if (f.shape === "flat") {
        for (let i = -1; i <= 1; i++) ctx.fillRect(i * BL * 0.16 - BL * 0.03, -H, BL * 0.06, H * 2);
      } else {
        ctx.globalAlpha = 0.55;
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.arc(-BL * 0.26 + i * BL * 0.13, -H * 0.02, H * 0.2, -0.9, 0.9);
          ctx.lineWidth = lw * 0.6;
          ctx.strokeStyle = a;
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
      ctx.restore();
      shine(ctx, BL, H);
      fin(ctx, BL * 0.04, H * 0.14, BL * 0.2, H * 0.26, darken(c, 0.14), lw * 0.8);
      eye(ctx, BL * 0.3, -H * 0.1, Math.max(2.2, H * 0.15));
      smile(ctx, BL * 0.43, H * 0.03, H * 0.07);
      if (f.id === "catfish") {
        ctx.lineWidth = lw * 0.8;
        ctx.strokeStyle = OUTLINE;
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(BL * 0.46, s * H * 0.06);
          ctx.quadraticCurveTo(BL * 0.62, s * H * 0.3, BL * 0.56, s * H * 0.6);
          ctx.stroke();
        }
      }
      if (f.id === "lantern") {
        ctx.lineWidth = lw * 0.8;
        ctx.strokeStyle = OUTLINE;
        ctx.beginPath();
        ctx.moveTo(BL * 0.3, -H * 0.4);
        ctx.quadraticCurveTo(BL * 0.5, -H * 0.9, BL * 0.62, -H * 0.5);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(BL * 0.62, -H * 0.44, H * 0.13 * (1 + Math.sin(t * 5) * 0.15), 0, TAU);
        ink(ctx, a, lw * 0.7);
      }
    }
  }
}

/** Vẽ cá `f` dài `len` px, tâm thân ở (x, y). */
export function drawFish(ctx: Ctx, f: FishDef, x: number, y: number, len: number, o: FishDrawOpts = {}) {
  ctx.save();
  ctx.translate(x, y);
  if (o.tilt) ctx.rotate(o.tilt);
  if (o.flip === -1) ctx.scale(-1, 1);
  if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha;
  ctx.lineJoin = "round";
  if (o.shadow) {
    // bóng cá dưới nước: một khối tối mềm cùng tỉ lệ
    const wag = Math.sin((o.time ?? 0) * 6) * 0.3;
    ctx.fillStyle = "rgba(14,30,62,0.5)";
    ellipsePath(ctx, 0, 0, len * 0.42, len * (f.shape === "eel" || f.shape === "dragon" || f.shape === "long" ? 0.09 : 0.17));
    ctx.fill();
    ctx.save();
    ctx.translate(-len * 0.38, 0);
    ctx.rotate(wag);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-len * 0.2, -len * 0.13);
    ctx.lineTo(-len * 0.2, len * 0.13);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  } else paint(ctx, f, len, o.time ?? 0);
  ctx.restore();
}

const cache = new Map<string, string>();

/** Ảnh chân dung cá cho Sổ Tay (dataURL, có cache). `silhouette` = loài chưa bắt được. */
export function fishIconUrl(id: string, silhouette = false, size = 96): string {
  const key = `${id}:${silhouette}:${size}`;
  let u = cache.get(key);
  if (!u) {
    const f = FISH_BY_ID[id];
    const [c, g] = makeCanvas(size * 2, size * 2);
    if (f) {
      drawFish(g, f, size, size, size * 1.5, { time: 0.2 });
      if (silhouette) {
        g.globalCompositeOperation = "source-in";
        g.fillStyle = "#6d5a52";
        g.fillRect(0, 0, size * 2, size * 2);
      }
    }
    u = c.toDataURL();
    cache.set(key, u);
  }
  return u;
}
