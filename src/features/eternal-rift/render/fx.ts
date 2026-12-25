/**
 * Lớp VFX: hạt, vệt chém, vòng lan, số sát thương, tia sét, rung màn hình.
 * Toạ độ là toạ độ mặt đất (x, y) + độ cao z; lúc vẽ mới chiếu ra màn hình.
 * Dùng mảng tái sử dụng (swap-remove) để không cấp phát rác mỗi frame.
 */

import { clamp01, ease, ISO_Y, lerp, TAU } from "../core/math";
import { rnd } from "../core/rng";
import { alpha, type Ctx, drawGlow, inkText, sparkle } from "./draw";
import type { Pose } from "./chibi";

export type ParticleKind =
  | "dot"
  | "spark"
  | "star"
  | "leaf"
  | "smoke"
  | "shard"
  | "petal"
  | "ember"
  | "bubble"
  | "heart"
  | "note";

export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  g: number;
  drag: number;
  life: number;
  max: number;
  size: number;
  color: string;
  kind: ParticleKind;
  rot: number;
  vr: number;
  add: boolean;
  ground: boolean;
  grow: number;
}

export interface Slash {
  x: number;
  y: number;
  z: number;
  angle: number;
  half: number;
  range: number;
  t: number;
  dur: number;
  color: string;
  /** +1: quét theo chiều tăng góc, -1: ngược lại. */
  dir: 1 | -1;
  kind: "arc" | "thrust" | "spin";
  width: number;
}

export interface Ring {
  x: number;
  y: number;
  z: number;
  r0: number;
  r1: number;
  t: number;
  dur: number;
  color: string;
  lw: number;
  fill: boolean;
  add: boolean;
}

export interface FloatText {
  x: number;
  y: number;
  z: number;
  text: string;
  color: string;
  size: number;
  t: number;
  dur: number;
  vx: number;
  big: boolean;
}

export interface Bolt {
  pts: number[];
  t: number;
  dur: number;
  color: string;
  width: number;
}

export interface Ghost {
  x: number;
  y: number;
  angle: number;
  pose: Pose;
  t: number;
  dur: number;
  color: string;
}

export interface Beam {
  x: number;
  y: number;
  angle: number;
  len: number;
  width: number;
  t: number;
  dur: number;
  color: string;
}

export interface BurstOpts {
  kind?: ParticleKind;
  color?: string | string[];
  speed?: [number, number];
  up?: [number, number];
  life?: [number, number];
  size?: [number, number];
  g?: number;
  drag?: number;
  add?: boolean;
  ground?: boolean;
  spread?: number;
  angle?: number;
  arc?: number;
  grow?: number;
}

const MAX_PARTICLES = 900;

export class Fx {
  particles: Particle[] = [];
  slashes: Slash[] = [];
  rings: Ring[] = [];
  texts: FloatText[] = [];
  bolts: Bolt[] = [];
  ghosts: Ghost[] = [];
  beams: Beam[] = [];
  trauma = 0;
  shakeX = 0;
  shakeY = 0;
  flashColor = "#ffffff";
  flashA = 0;
  shakeEnabled = true;
  numbersEnabled = true;
  private time = 0;

  clear() {
    this.particles.length = 0;
    this.slashes.length = 0;
    this.rings.length = 0;
    this.texts.length = 0;
    this.bolts.length = 0;
    this.ghosts.length = 0;
    this.beams.length = 0;
    this.trauma = 0;
    this.flashA = 0;
  }

  /* ------------------------------- spawners ------------------------------ */

  shake(amount: number) {
    this.trauma = Math.min(1, Math.max(this.trauma, amount) + amount * 0.25);
  }

  flash(color: string, a: number) {
    this.flashColor = color;
    this.flashA = Math.max(this.flashA, a);
  }

  burst(x: number, y: number, z: number, n: number, o: BurstOpts = {}) {
    const sp = o.speed ?? [60, 220];
    const up = o.up ?? [40, 200];
    const life = o.life ?? [0.3, 0.7];
    const size = o.size ?? [2.5, 5.5];
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= MAX_PARTICLES) return;
      const a = o.angle !== undefined ? o.angle + rnd(-1, 1) * (o.arc ?? 0.6) : rnd(0, TAU);
      const s = rnd(sp[0], sp[1]);
      const color = Array.isArray(o.color) ? o.color[Math.floor(Math.random() * o.color.length)] : (o.color ?? "#ffffff");
      const max = rnd(life[0], life[1]);
      const spread = o.spread ?? 0;
      this.particles.push({
        x: x + rnd(-spread, spread),
        y: y + rnd(-spread, spread),
        z,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        vz: rnd(up[0], up[1]),
        g: o.g ?? 520,
        drag: o.drag ?? 2.2,
        life: max,
        max,
        size: rnd(size[0], size[1]),
        color,
        kind: o.kind ?? "dot",
        rot: rnd(0, TAU),
        vr: rnd(-7, 7),
        add: o.add ?? false,
        ground: o.ground ?? false,
        grow: o.grow ?? 0,
      });
    }
  }

  /** Tia lửa khi trúng đòn. */
  hitSpark(x: number, y: number, z: number, color: string, big = false) {
    this.burst(x, y, z, big ? 12 : 6, {
      kind: "spark",
      color: [color, "#ffffff"],
      speed: big ? [200, 520] : [140, 360],
      up: [20, 220],
      life: [0.14, 0.34],
      size: big ? [3, 6] : [2, 4.5],
      g: 300,
      drag: 4,
      add: true,
    });
    this.burst(x, y, z, big ? 3 : 1, { kind: "star", color: "#ffffff", speed: [10, 60], up: [0, 30], life: [0.16, 0.28], size: big ? [9, 15] : [6, 10], g: 0, add: true });
  }

  dust(x: number, y: number, n = 4, color = "#e9dcc0") {
    this.burst(x, y, 2, n, { kind: "smoke", color, speed: [20, 90], up: [10, 50], life: [0.3, 0.6], size: [5, 10], g: -20, drag: 3, ground: true, grow: 12 });
  }

  slash(s: Omit<Slash, "t">) {
    this.slashes.push({ ...s, t: 0 });
  }

  ring(x: number, y: number, r0: number, r1: number, dur: number, color: string, lw = 5, fill = false, add = true, z = 0) {
    this.rings.push({ x, y, z, r0, r1, t: 0, dur, color, lw, fill, add });
  }

  text(x: number, y: number, z: number, text: string, color: string, size = 18, big = false) {
    if (!this.numbersEnabled && /^[-+0-9!]/.test(text)) return;
    if (this.texts.length > 70) this.texts.shift();
    this.texts.push({ x: x + rnd(-10, 10), y, z: z + rnd(0, 8), text, color, size, t: 0, dur: big ? 1 : 0.75, vx: rnd(-22, 22), big });
  }

  bolt(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, color: string, width = 3) {
    const pts: number[] = [];
    const sx1 = x1;
    const sy1 = y1 * ISO_Y - z1;
    const sx2 = x2;
    const sy2 = y2 * ISO_Y - z2;
    const len = Math.hypot(sx2 - sx1, sy2 - sy1);
    const n = Math.max(3, Math.round(len / 34));
    const nx = -(sy2 - sy1) / (len || 1);
    const ny = (sx2 - sx1) / (len || 1);
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      const j = i === 0 || i === n ? 0 : rnd(-1, 1) * Math.min(26, len * 0.14);
      pts.push(lerp(sx1, sx2, k) + nx * j, lerp(sy1, sy2, k) + ny * j);
    }
    this.bolts.push({ pts, t: 0, dur: 0.2, color, width });
  }

  beam(x: number, y: number, angle: number, len: number, width: number, dur: number, color: string) {
    this.beams.push({ x, y, angle, len, width, t: 0, dur, color });
  }

  ghost(x: number, y: number, angle: number, pose: Pose, color: string, dur = 0.28) {
    this.ghosts.push({ x, y, angle, pose, t: 0, dur, color });
  }

  /* -------------------------------- update ------------------------------- */

  update(dt: number, realDt: number) {
    this.time += realDt;
    const ps = this.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) {
        ps[i] = ps[ps.length - 1];
        ps.pop();
        continue;
      }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vy *= d;
      p.vz -= p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.z < 0) {
        p.z = 0;
        p.vz *= -0.35;
        p.vx *= 0.6;
        p.vy *= 0.6;
      }
      p.rot += p.vr * dt;
      p.size += p.grow * dt;
    }
    const step = <T extends { t: number; dur: number }>(arr: T[]) => {
      for (let i = arr.length - 1; i >= 0; i--) {
        arr[i].t += dt;
        if (arr[i].t >= arr[i].dur) arr.splice(i, 1);
      }
    };
    step(this.slashes);
    step(this.rings);
    step(this.bolts);
    step(this.ghosts);
    step(this.beams);
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.t += realDt;
      t.x += t.vx * realDt;
      if (t.t >= t.dur) this.texts.splice(i, 1);
    }
    // rung màn hình dùng thời gian thật để hit-stop vẫn rung
    this.trauma = Math.max(0, this.trauma - realDt * 1.9);
    const tr = this.shakeEnabled ? this.trauma * this.trauma : 0;
    const tt = this.time * 47;
    this.shakeX = tr * 15 * (Math.sin(tt * 1.3) + Math.sin(tt * 2.9 + 1.2) * 0.5);
    this.shakeY = tr * 11 * (Math.cos(tt * 1.7 + 0.5) + Math.sin(tt * 3.3) * 0.5);
    this.flashA = Math.max(0, this.flashA - realDt * 2.6);
  }

  /* --------------------------------- draw -------------------------------- */

  drawParticles(ctx: Ctx, ground: boolean) {
    const ps = this.particles;
    for (let pass = 0; pass < 2; pass++) {
      const additive = pass === 1;
      ctx.globalCompositeOperation = additive ? "lighter" : "source-over";
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i];
        if (p.ground !== ground || p.add !== additive) continue;
        const k = p.life / p.max;
        const sx = p.x;
        const sy = p.y * ISO_Y - p.z;
        ctx.globalAlpha = Math.min(1, k * 1.6);
        ctx.fillStyle = p.color;
        switch (p.kind) {
          case "dot":
          case "ember": {
            const s = p.size * (p.kind === "ember" ? k : 0.5 + k * 0.5);
            ctx.beginPath();
            ctx.arc(sx, sy, Math.max(0.3, s), 0, TAU);
            ctx.fill();
            break;
          }
          case "spark": {
            const vx = p.vx;
            const vy = p.vy * ISO_Y - p.vz;
            const l = Math.hypot(vx, vy) || 1;
            const len = Math.min(26, l * 0.045) + p.size;
            ctx.strokeStyle = p.color;
            ctx.lineWidth = p.size * (0.4 + k * 0.6);
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx - (vx / l) * len, sy - (vy / l) * len);
            ctx.stroke();
            break;
          }
          case "star":
            sparkle(ctx, sx, sy, p.size * (0.4 + ease.arc(1 - k) * 0.9), p.color, p.rot);
            break;
          case "smoke": {
            ctx.globalAlpha = k * 0.55;
            ctx.beginPath();
            ctx.arc(sx, sy, p.size, 0, TAU);
            ctx.fill();
            break;
          }
          case "leaf":
          case "petal": {
            ctx.save();
            ctx.translate(sx, sy);
            ctx.rotate(p.rot);
            ctx.scale(1, 0.45 + Math.abs(Math.sin(p.rot * 1.7)) * 0.55);
            ctx.beginPath();
            if (p.kind === "leaf") {
              ctx.moveTo(-p.size, 0);
              ctx.quadraticCurveTo(0, -p.size * 0.8, p.size, 0);
              ctx.quadraticCurveTo(0, p.size * 0.8, -p.size, 0);
            } else {
              ctx.ellipse(0, 0, p.size, p.size * 0.6, 0, 0, TAU);
            }
            ctx.fill();
            ctx.restore();
            break;
          }
          case "shard": {
            ctx.save();
            ctx.translate(sx, sy);
            ctx.rotate(p.rot);
            ctx.beginPath();
            ctx.moveTo(0, -p.size);
            ctx.lineTo(p.size * 0.6, p.size * 0.7);
            ctx.lineTo(-p.size * 0.6, p.size * 0.5);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
            break;
          }
          case "bubble": {
            ctx.strokeStyle = p.color;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(sx, sy, p.size, 0, TAU);
            ctx.stroke();
            break;
          }
          case "heart": {
            const s = p.size * (0.6 + k * 0.4);
            ctx.beginPath();
            ctx.moveTo(sx, sy + s * 0.7);
            ctx.bezierCurveTo(sx - s * 1.5, sy - s * 0.4, sx - s * 0.5, sy - s * 1.3, sx, sy - s * 0.4);
            ctx.bezierCurveTo(sx + s * 0.5, sy - s * 1.3, sx + s * 1.5, sy - s * 0.4, sx, sy + s * 0.7);
            ctx.fill();
            break;
          }
          case "note": {
            ctx.beginPath();
            ctx.ellipse(sx, sy, p.size * 0.7, p.size * 0.5, -0.4, 0, TAU);
            ctx.fill();
            ctx.fillRect(sx + p.size * 0.5, sy - p.size * 1.8, 1.6, p.size * 1.8);
            break;
          }
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  drawRings(ctx: Ctx) {
    for (const r of this.rings) {
      const u = r.t / r.dur;
      const rad = lerp(r.r0, r.r1, ease.outCubic(u));
      ctx.save();
      ctx.translate(r.x, r.y * ISO_Y - r.z);
      ctx.scale(1, ISO_Y);
      ctx.globalCompositeOperation = r.add ? "lighter" : "source-over";
      ctx.globalAlpha = (1 - u) * (1 - u) * 0.9;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(1, rad), 0, TAU);
      if (r.fill) {
        ctx.fillStyle = r.color;
        ctx.globalAlpha *= 0.35;
        ctx.fill();
        ctx.globalAlpha = (1 - u) * 0.9;
      }
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.lw * (1 - u * 0.7) * 2;
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  drawSlashes(ctx: Ctx) {
    for (const s of this.slashes) {
      const u = s.t / s.dur;
      ctx.save();
      ctx.translate(s.x, s.y * ISO_Y - s.z);
      ctx.scale(1, ISO_Y);
      ctx.globalCompositeOperation = "lighter";
      const fade = 1 - clamp01((u - 0.3) / 0.7);
      if (s.kind === "thrust") {
        const grow = ease.outCubic(clamp01(u / 0.3));
        const len = s.range * grow;
        const tail = s.range * clamp01((u - 0.25) / 0.75) * 0.8;
        const ca = Math.cos(s.angle);
        const sa = Math.sin(s.angle);
        const w = s.width * (0.55 + fade * 0.45);
        const x0 = ca * tail;
        const y0 = sa * tail;
        const x1 = ca * len;
        const y1 = sa * len;
        if (len - tail > 2) {
          // vệt sao chổi: đuôi trong suốt, thân mang màu vũ khí, mũi sáng trắng
          for (let layer = 0; layer < 2; layer++) {
            const ww = layer === 0 ? w : w * 0.32;
            const grad = ctx.createLinearGradient(x0, y0, x1, y1);
            grad.addColorStop(0, alpha(s.color, 0));
            grad.addColorStop(0.5, alpha(layer === 0 ? s.color : "#ffffff", layer === 0 ? 0.42 : 0.5));
            grad.addColorStop(1, alpha("#ffffff", layer === 0 ? 0.75 : 1));
            ctx.globalAlpha = fade;
            ctx.fillStyle = grad;
            const mx = lerp(x0, x1, 0.78);
            const my = lerp(y0, y1, 0.78);
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.quadraticCurveTo(lerp(x0, x1, 0.4) - sa * ww * 0.9, lerp(y0, y1, 0.4) + ca * ww * 0.9, mx - sa * ww, my + ca * ww);
            ctx.lineTo(x1, y1);
            ctx.lineTo(mx + sa * ww, my - ca * ww);
            ctx.quadraticCurveTo(lerp(x0, x1, 0.4) + sa * ww * 0.9, lerp(y0, y1, 0.4) - ca * ww * 0.9, x0, y0);
            ctx.closePath();
            ctx.fill();
          }
        }
      } else {
        const full = s.kind === "spin" ? Math.PI : s.half;
        const grow = ease.outCubic(clamp01(u / 0.38));
        const a0 = s.angle - full * s.dir;
        const head = a0 + 2 * full * s.dir * grow;
        const tailA = lerp(a0, head, clamp01((u - 0.2) / 0.8) * 0.85);
        const N = 18;
        for (let layer = 0; layer < 2; layer++) {
          const thick = s.width * (layer === 0 ? 1 : 0.42);
          const R = s.range * (layer === 0 ? 1 : 0.985);
          ctx.globalAlpha = fade * (layer === 0 ? 0.72 : 0.95);
          ctx.fillStyle = layer === 0 ? s.color : "#ffffff";
          ctx.beginPath();
          for (let i = 0; i <= N; i++) {
            const k = i / N;
            const a = lerp(tailA, head, k);
            const x = Math.cos(a) * R;
            const y = Math.sin(a) * R;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          for (let i = N; i >= 0; i--) {
            const k = i / N;
            const a = lerp(tailA, head, k);
            const rr = R - thick * Math.pow(k, 0.65) * (k > 0.93 ? (1 - k) / 0.07 : 1);
            ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
          }
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  drawBolts(ctx: Ctx) {
    ctx.globalCompositeOperation = "lighter";
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    for (const b of this.bolts) {
      const u = b.t / b.dur;
      const a = (1 - u) * (Math.sin(b.t * 90) > -0.3 ? 1 : 0.4);
      for (let layer = 0; layer < 2; layer++) {
        ctx.globalAlpha = a * (layer === 0 ? 0.6 : 1);
        ctx.strokeStyle = layer === 0 ? b.color : "#ffffff";
        ctx.lineWidth = layer === 0 ? b.width * 3 : b.width;
        ctx.beginPath();
        ctx.moveTo(b.pts[0], b.pts[1]);
        for (let i = 2; i < b.pts.length; i += 2) ctx.lineTo(b.pts[i], b.pts[i + 1]);
        ctx.stroke();
      }
    }
    for (const b of this.beams) {
      const u = b.t / b.dur;
      const w = b.width * ease.arc(u);
      ctx.save();
      ctx.translate(b.x, b.y * ISO_Y);
      ctx.scale(1, ISO_Y);
      ctx.rotate(b.angle);
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = b.color;
      ctx.fillRect(0, -w, b.len, w * 2);
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, -w * 0.4, b.len, w * 0.8);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  drawTexts(ctx: Ctx, font: string) {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const t of this.texts) {
      const u = t.t / t.dur;
      const pop = u < 0.18 ? ease.outBack(u / 0.18) : 1;
      const rise = ease.outCubic(u) * (t.big ? 46 : 34);
      const a = 1 - clamp01((u - 0.65) / 0.35);
      const size = t.size * (0.6 + pop * 0.4) * (t.big ? 1 + (1 - clamp01(u / 0.3)) * 0.35 : 1);
      ctx.globalAlpha = a;
      ctx.font = `800 ${size}px ${font}`;
      inkText(ctx, t.text, t.x, t.y * ISO_Y - t.z - rise, t.color, Math.max(3, size * 0.24));
    }
    ctx.globalAlpha = 1;
  }

  drawGlowAt(ctx: Ctx, x: number, y: number, z: number, r: number, color: string, a: number) {
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, x, y * ISO_Y - z, r, color, a);
    ctx.globalCompositeOperation = "source-over";
  }
}
