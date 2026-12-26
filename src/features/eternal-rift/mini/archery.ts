/**
 * Trường Bắn Cung (Group B): ngắm bằng chuột, giữ để kéo dây, thả để bắn.
 *
 * Sân có ba hàng chiều sâu. Mũi tên bay "vào trong màn hình": nó đi qua lần lượt
 * mặt phẳng hàng gần → giữa → xa, tới hàng nào thì xét trúng bia hàng đó, nên bia
 * càng xa càng phải ngắm đón đầu. Kéo non thì tên rơi thấp và bay chậm; giữ quá
 * lâu thì tay run. Độ khó Khó có gió thổi lệch đường bay.
 *
 * Điểm: hồng tâm 100, các vòng 60 / 30 / 10, cộng thưởng tầm xa (giữa +10, xa +25),
 * bia vàng nhân 3, phá giáp +40. Tất cả nhân hệ số chuỗi (x1..x3, cứ 5 phát trúng
 * liên tiếp tăng 1). Bắn nhầm bù nhìn dân làng −100 và mất chuỗi.
 * `success` = trúng ít nhất 10 bia (không tính bù nhìn).
 */

import { clamp, clamp01, damp, ease, lerp, TAU } from "../core/math";
import { alpha, type Ctx, drawGlow, ellipsePath, ink, OUTLINE, roundRectPath, sparkle, starPath } from "../render/draw";
import {
  banner, comboMult, darkPanel, drawHero, hints, hudTop, K, label, MiniFx, paintClouds, paintGround, paintHills, paintMotes,
  paintSky, paintSun, paintTreeline, paintTufts, paintVignette,
} from "./kit";
import type { MiniEnv, MiniFactory, MiniGame, MiniInput, MiniOutcome, MiniView } from "./types";
import { STAGE_H, STAGE_W } from "./types";

export type TargetKind = "plain" | "gold" | "armor" | "villager";
export type TargetMode = "post" | "pop" | "rail";

export interface Target {
  id: number;
  kind: TargetKind;
  mode: TargetMode;
  row: number;
  /** Chỗ đứng trong hàng; −1 nếu chạy trên ray. */
  slot: number;
  x: number;
  vx: number;
  state: "rise" | "up" | "fall" | "hit";
  t: number;
  stay: number;
  /** Vòng đã trúng (0 = hồng tâm) khi state = "hit". */
  ring: number;
  shake: number;
  seed: number;
  /** Mũi tên đang cắm, toạ độ cục bộ so với tâm bia. */
  arrows: { dx: number; dy: number; ang: number }[];
}

interface Shot {
  /** Điểm ngắm đã cộng sai số. */
  ax: number;
  ay: number;
  /** Điểm rời cung. */
  sx: number;
  sy: number;
  t: number;
  power: number;
  wind: number;
  /** Hệ số kéo dài thời gian bay khi kéo non. */
  mul: number;
  /** Hàng kế tiếp sẽ xét (0..3). */
  next: number;
  ang: number;
}

interface Stuck {
  x: number;
  y: number;
  s: number;
  ang: number;
  t: number;
}

export const DURATION = 60;
export const ARROWS = 24;
/** Thời gian bay tới hàng xa nhất khi kéo đủ lực. */
export const FAR_TOF = 0.74;
/** Ba hàng bia: y mặt đất, tỉ lệ, độ sâu 0..1, thưởng tầm xa. */
export const ROWS = [
  { y: 486, s: 1, d: 0.42, bonus: 0 },
  { y: 384, s: 0.74, d: 0.68, bonus: 10 },
  { y: 300, s: 0.54, d: 1, bonus: 25 },
] as const;
const SLOTS = [[200, 420, 640, 860, 1080], [310, 530, 750, 970], [240, 440, 640, 840, 1040]];
const RAILS = [[150, 1130], [200, 1080], [250, 1030]];
const FACE_H = 78;
const FACE_R = 42;
const RING_EDGE = [0.24, 0.5, 0.76, 1];
const RING_PTS = [100, 60, 30, 10];
const RING_TEXT = ["HỒNG TÂM!", "TUYỆT!", "TỐT", "CHẠM MÉP"];
const RING_COLOR = [K.perfect, K.great, K.good, K.cream];
/** Giây giữ chuột để kéo căng hết dây. */
export const T_FULL = 0.5;
const MIN_POWER = 0.18;
/** Hệ số chuỗi tối đa: chỉ có 24 mũi tên nên x3 (từ phát trúng thứ 10) là đủ căng. */
const MAX_MULT = 3;
export const ARMOR_POWER = 0.9;
const WIND_PX = 62;
const DROP_PX = 150;
const RISE = 0.22;
const FALL = 0.24;
const HERO_X = 640;
const HERO_Y = 772;
const HEAD_Y = HERO_Y - 170;
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

/** Thông số theo độ khó. */
const TIERS = [
  { sweet: 0.95, tremble: 0.8, speed: 0.8, stay: 1.25, villager: 0.7, wind: false, active: 5, spread: 0.9, maxVil: 1 },
  { sweet: 0.7, tremble: 1.1, speed: 1, stay: 1, villager: 1.1, wind: false, active: 5, spread: 1, maxVil: 2 },
  { sweet: 0.5, tremble: 1.5, speed: 1.25, stay: 0.85, villager: 1.5, wind: true, active: 6, spread: 1.1, maxVil: 2 },
];

const depthScale = (d: number) =>
  d <= 0.42 ? lerp(1.5, 1, d / 0.42) : d <= 0.68 ? lerp(1, 0.74, (d - 0.42) / 0.26) : lerp(0.74, 0.54, clamp01((d - 0.68) / 0.32));

export class ArcheryGame implements MiniGame {
  done = false;
  score = 0;
  combo = 0;
  bestCombo = 0;
  arrows = ARROWS;
  fired = 0;
  hits = 0;
  bulls = 0;
  goldHits = 0;
  armorBreaks = 0;
  villagerHits = 0;
  t = 0;
  targets: Target[] = [];
  /** Gió hiện tại −1..1 (dương = thổi sang phải). Luôn 0 ở Dễ / Thường. */
  wind = 0;
  drawing = false;
  hold = 0;
  private shots: Shot[] = [];
  private stuck: Stuck[] = [];
  private windTarget = 0;
  private windT = 0;
  private windNote = 9;
  private nockT = 0;
  private shootT = 9;
  private moodT = 0;
  private mood: "happy" | "hurt" = "happy";
  private sweetPing = false;
  private spawnT = 0.1;
  private goldCd = 0;
  private nextId = 1;
  private aimX = STAGE_W / 2;
  private aimY = 340;
  private faceAng = -Math.PI / 2;
  private endT = 0;
  private ended = false;
  private bannerT = 9;
  private bannerText = "";
  private fx = new MiniFx();
  private cfg: (typeof TIERS)[number];
  private tier: number;

  constructor(private env: MiniEnv) {
    this.tier = clamp(Math.round(env.tier), 0, 2);
    this.cfg = TIERS[this.tier];
    if (this.cfg.wind) {
      this.windTarget = env.rng.pick([-0.65, -0.35, 0.35, 0.65]);
      this.wind = this.windTarget;
      this.windT = env.rng.range(8, 11);
    }
  }

  get timeLeft() {
    return Math.max(0, DURATION - this.t);
  }

  get mult() {
    return comboMult(this.combo, MAX_MULT);
  }

  /** Độ căng dây 0..1 hiện tại. */
  get power() {
    return this.drawing ? clamp01(this.hold / T_FULL) : 0;
  }

  /** Có thể bắt đầu kéo dây ngay lúc này. */
  get canDraw() {
    return !this.ended && !this.drawing && this.arrows > 0 && this.nockT <= 0;
  }

  /** Khoảng thời gian giữ [từ, đến] cho độ chính xác cao nhất. */
  get sweet(): [number, number] {
    return [T_FULL, T_FULL + this.cfg.sweet];
  }

  /* -------------------------------- logic -------------------------------- */

  update(dt: number, inp: MiniInput) {
    this.fx.update(dt);
    this.bannerT += dt;
    this.windNote += dt;
    this.shootT += dt;
    this.moodT = Math.max(0, this.moodT - dt);
    this.nockT = Math.max(0, this.nockT - dt);
    for (let i = this.stuck.length - 1; i >= 0; i--) {
      this.stuck[i].t += dt;
      if (this.stuck[i].t > 7) this.stuck.splice(i, 1);
    }

    // điểm ngắm = con trỏ + độ rung tay khi giữ quá lâu
    const [sx, sy] = this.sway();
    this.aimX = clamp(inp.mx, 24, STAGE_W - 24) + sx;
    this.aimY = clamp(inp.my, 96, 560) + sy;
    const dirA = Math.atan2(this.aimY - HEAD_Y, this.aimX - HERO_X);
    this.faceAng = damp(this.faceAng, Math.atan2(Math.sin(dirA) * 2, Math.cos(dirA)), 14, dt);

    if (this.ended) {
      this.endT -= dt;
      this.stepTargets(dt);
      this.stepShots(dt);
      if (this.endT <= 0 && !this.shots.length) this.done = true;
      return;
    }

    this.t += dt;
    this.goldCd = Math.max(0, this.goldCd - dt);
    this.stepWind(dt);
    this.stepTargets(dt);
    this.stepShots(dt);

    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = this.env.rng.range(0.4, 0.75) * (this.t < 1.2 ? 0.3 : 1);
      this.spawn();
    }

    // kéo dây và bắn
    if (this.drawing) {
      this.hold += dt;
      if (!this.sweetPing && this.hold >= T_FULL) {
        this.sweetPing = true;
        this.env.note(7, 0.09, 0.09);
        this.fx.ring(this.aimX, this.aimY, K.goldLight, 26, 8, 0.22, 4);
      }
      if (inp.upP || !inp.down) this.release();
    } else if (inp.down && this.canDraw) {
      this.drawing = true;
      this.hold = 0;
      this.sweetPing = false;
      this.env.note(-10, 0.06, 0.06);
    } else if (inp.downP && this.arrows <= 0) {
      this.env.sfx("ui", 0.3);
    }

    if (this.t >= DURATION) this.finish("HẾT GIỜ!");
    else if (this.arrows <= 0 && !this.shots.length && !this.drawing) this.finish("HẾT TÊN!");
  }

  /** Độ lệch tâm ngắm do run tay (chỉ khi giữ quá điểm ngọt). */
  private sway(): [number, number] {
    if (!this.drawing) return [0, 0];
    const over = this.hold - T_FULL - this.cfg.sweet;
    if (over <= 0) return [0, 0];
    const amp = clamp01(over / 1.5) * 20 * this.cfg.tremble;
    const h = this.hold;
    return [
      (Math.sin(h * 21) * 0.7 + Math.sin(h * 33.7 + 1) * 0.3) * amp,
      (Math.cos(h * 18.3) * 0.7 + Math.sin(h * 29.1 + 2) * 0.3) * amp,
    ];
  }

  /** Bán kính tản (px) của mũi tên nếu thả ở thời điểm đã giữ `hold` giây. */
  spreadAt(hold: number) {
    const c = this.cfg;
    if (hold < T_FULL) return (5 + 50 * Math.pow(1 - hold / T_FULL, 1.4)) * c.spread;
    const over = hold - T_FULL - c.sweet;
    if (over <= 0) return 5 * c.spread;
    return (5 + 30 * clamp01(over / 1.5) * c.tremble) * c.spread;
  }

  private stepWind(dt: number) {
    if (!this.cfg.wind) return;
    this.windT -= dt;
    if (this.windT <= 0) {
      const rng = this.env.rng;
      this.windT = rng.range(8, 11);
      const opts = [-1, -0.65, -0.35, 0.35, 0.65, 1].filter((w) => Math.abs(w - this.windTarget) > 0.4);
      this.windTarget = rng.pick(opts);
      this.windNote = 0;
      this.env.sfx("whoosh", 0.4);
    }
    this.wind = damp(this.wind, this.windTarget, 2.2, dt);
  }

  private stepTargets(dt: number) {
    for (let i = this.targets.length - 1; i >= 0; i--) {
      const t = this.targets[i];
      t.t += dt;
      t.shake = Math.max(0, t.shake - dt * 4);
      if (t.mode === "rail" && (t.state === "up" || t.state === "rise")) {
        t.x += t.vx * dt;
        const [a, b] = RAILS[t.row];
        if ((t.vx > 0 && t.x >= b) || (t.vx < 0 && t.x <= a)) {
          t.x = clamp(t.x, a, b);
          t.state = "fall";
          t.t = 0;
        }
      }
      if (t.state === "rise" && t.t >= RISE) {
        t.state = "up";
        t.t = 0;
      } else if (t.state === "up" && t.t >= t.stay) {
        t.state = "fall";
        t.t = 0;
      } else if (t.state === "fall" && t.t >= FALL) this.targets.splice(i, 1);
      else if (t.state === "hit" && t.t >= 0.62) this.targets.splice(i, 1);
    }
  }

  private spawn() {
    const rng = this.env.rng;
    const c = this.cfg;
    const live = this.targets.filter((t) => t.state === "rise" || t.state === "up");
    const vil = live.filter((t) => t.kind === "villager").length;
    const real = live.length - vil;
    const full = real >= c.active;
    const opts: { kind: TargetKind; mode: TargetMode; w: number }[] = [
      { kind: "plain", mode: "post", w: full ? 0 : 3 },
      { kind: "plain", mode: "rail", w: full ? 0 : 2 + this.tier * 0.6 },
      { kind: "plain", mode: "pop", w: full ? 0 : 2.4 },
      { kind: "gold", mode: this.tier === 2 && rng.chance(0.35) ? "rail" : "pop", w: !full && this.t > 4 && this.goldCd <= 0 ? 1.1 : 0 },
      { kind: "armor", mode: this.tier >= 1 && rng.chance(0.3) ? "rail" : "post", w: !full && this.t > 6 ? 1.3 : 0 },
      { kind: "villager", mode: this.tier === 2 && rng.chance(0.4) ? "rail" : "pop", w: this.t > 3 && vil < c.maxVil ? c.villager : 0 },
    ];
    if (!opts.some((o) => o.w > 0)) return;
    const pick = rng.weighted(opts, (o) => o.w);
    for (const r of rng.shuffle([0, 1, 2])) {
      if (pick.mode === "rail") {
        if (this.targets.some((t) => t.row === r && t.mode === "rail")) continue;
        const dir = rng.chance(0.5) ? 1 : -1;
        const speed = rng.range(90, 150) * ROWS[r].s * c.speed * (pick.kind === "gold" ? 1.2 : 1);
        this.addTarget(pick.kind, "rail", r, -1, RAILS[r][dir > 0 ? 0 : 1], dir * speed, 99);
        return;
      }
      const free = SLOTS[r].map((_, i) => i).filter((i) => !this.targets.some((t) => t.row === r && t.slot === i));
      if (!free.length) continue;
      const slot = rng.pick(free);
      const stay = (pick.kind === "gold" ? rng.range(2.2, 2.8) : pick.kind === "villager" ? rng.range(3, 4.6)
        : pick.mode === "pop" ? rng.range(2.4, 3.3) : rng.range(6.5, 9)) * c.stay;
      this.addTarget(pick.kind, pick.mode, r, slot, SLOTS[r][slot], 0, stay);
      return;
    }
  }

  private addTarget(kind: TargetKind, mode: TargetMode, row: number, slot: number, x: number, vx: number, stay: number) {
    const t: Target = { id: this.nextId++, kind, mode, row, slot, x, vx, state: "rise", t: 0, stay, ring: 0, shake: 0, seed: this.nextId * 1.7, arrows: [] };
    this.targets.push(t);
    if (kind === "gold") {
      this.goldCd = 6;
      this.env.sfx("pop", 0.6);
      const f = this.faceOf(t);
      this.fx.burst(f.x, f.y, { n: 8, kind: "spark", color: [K.goldLight, "#ffffff"], speed: 160, gravity: 60, r: 7 });
    }
  }

  /** Mặt đất dưới chân bia (bia chạy ray đứng lùi ra sau một chút). */
  private groundY(t: Target) {
    const r = ROWS[t.row];
    return r.y - (t.mode === "rail" ? 10 * r.s : 0);
  }

  /** Tâm và bán kính mặt bia trên sân khấu. Với bù nhìn là vùng đầu. */
  faceOf(t: Target) {
    const s = ROWS[t.row].s;
    const gy = this.groundY(t);
    if (t.kind === "villager") return { x: t.x, y: gy - 92 * s, r: 22 * s };
    return { x: t.x, y: gy - FACE_H * s, r: (t.kind === "gold" ? 36 : FACE_R) * s };
  }

  /** Bia đang dựng đủ cao để mũi tên cắm vào được. */
  hittable(t: Target) {
    return t.state === "up" || (t.state === "rise" && t.t > RISE * 0.6) || (t.state === "fall" && t.t < FALL * 0.35);
  }

  /** Thời gian bay tới hàng `row` khi kéo với lực `power`. */
  flightTime(row: number, power = 1) {
    return (ROWS[row].d * FAR_TOF) / (0.55 + 0.45 * clamp01(power));
  }

  /** Độ lệch ngang do gió (px) khi tới hàng `row`. */
  windDrift(row: number, wind = this.wind) {
    return wind * WIND_PX * Math.pow(ROWS[row].d, 1.6);
  }

  private release() {
    const power = clamp01(this.hold / T_FULL);
    const hold = this.hold;
    this.drawing = false;
    this.hold = 0;
    if (this.ended) return;
    if (power < MIN_POWER) {
      // chạm nhẹ: không tính là một phát bắn
      this.fx.text(this.aimX, this.aimY - 30, "Giữ để kéo dây!", K.cream, 20, 0.7);
      this.env.sfx("ui", 0.35);
      return;
    }
    const rng = this.env.rng;
    const e = this.spreadAt(hold) * Math.sqrt(rng.next());
    const a = rng.range(0, TAU);
    const dirA = Math.atan2(this.aimY - HEAD_Y, this.aimX - HERO_X);
    const sx = HERO_X + Math.cos(dirA) * 96;
    const sy = HEAD_Y + Math.sin(dirA) * 96;
    const ax = this.aimX + Math.cos(a) * e;
    const ay = this.aimY + Math.sin(a) * e;
    this.shots.push({ ax, ay, sx, sy, t: 0, power, wind: this.wind, mul: 1 / (0.55 + 0.45 * power), next: 0, ang: Math.atan2(ay - sy, ax - sx) });
    this.arrows -= 1;
    this.fired += 1;
    this.nockT = 0.3;
    this.shootT = 0;
    this.env.sfx("shoot", 0.55 + 0.35 * power);
    this.fx.burst(sx, sy, { n: 4, kind: "dot", color: "#ffffff", speed: 120, angle: dirA, spread: 0.6, gravity: 0, life: 0.25, r: 3 });
  }

  private shotDepth(s: Shot) {
    return s.t / (FAR_TOF * s.mul);
  }

  /** Vị trí mũi tên trên đường ngắm khi tới độ sâu `d` (đã tính gió và độ rơi). */
  private shotPos(s: Shot, d: number): [number, number] {
    const k = Math.pow(Math.max(0, d), 1.6);
    return [s.ax + s.wind * WIND_PX * k, s.ay + Math.pow(1 - s.power, 1.5) * DROP_PX * k];
  }

  private stepShots(dt: number) {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.t += dt;
      const d = this.shotDepth(s);
      let dead = false;
      while (!dead && s.next < 3 && d >= ROWS[s.next].d) {
        dead = this.resolve(s, s.next);
        s.next += 1;
      }
      if (!dead && s.next >= 3) {
        // bay qua cả ba hàng: cắm đất cuối sân hoặc mất hút
        const [x, y] = this.shotPos(s, 1.08);
        this.miss(x, y, 0.46, y > 262);
        dead = true;
      }
      if (dead) this.shots.splice(i, 1);
    }
  }

  /** Xét mũi tên tại mặt phẳng hàng `row`. Trả true nếu mũi tên dừng ở đây. */
  private resolve(s: Shot, row: number) {
    const R = ROWS[row];
    const [x, y] = this.shotPos(s, R.d);
    if (y > R.y + 6) {
      this.miss(x, y, R.s, true);
      return true;
    }
    let best: Target | null = null;
    let bd = 1e9;
    for (const t of this.targets) {
      if (t.row !== row || !this.hittable(t)) continue;
      const f = this.faceOf(t);
      let k = Math.hypot(x - f.x, y - f.y) / f.r;
      if (t.kind === "villager") {
        // thân bù nhìn cũng tính là trúng
        const gy = this.groundY(t);
        const bx = (x - t.x) / (30 * R.s);
        const by = (y - (gy - 54 * R.s)) / (24 * R.s);
        k = Math.min(k, Math.hypot(bx, by));
      }
      if (k <= 1 && k < bd) {
        bd = k;
        best = t;
      }
    }
    if (!best) return false;
    this.strike(s, best, x, y, bd);
    return true;
  }

  private miss(x: number, y: number, s: number, ground: boolean) {
    this.combo = 0;
    this.env.sfx("thud", 0.4);
    this.fx.text(x, y - 26, "TRƯỢT", K.miss, 20, 0.7);
    if (ground) {
      this.stuck.push({ x, y, s, ang: -Math.PI / 2 - 0.5 + (x % 7) * 0.14, t: 0 });
      if (this.stuck.length > 18) this.stuck.shift();
      this.fx.burst(x, y, { n: 6, kind: "smoke", color: "#d9c79a", speed: 90, gravity: -30, r: 7 * s + 3, life: 0.45 });
      this.fx.burst(x, y, { n: 4, kind: "leaf", color: ["#7fc65c", "#a9e07f"], speed: 160, angle: -Math.PI / 2, spread: 1.4, gravity: 500, r: 5, life: 0.5 });
    } else {
      this.fx.burst(x, y, { n: 3, kind: "spark", color: "#ffffff", speed: 40, gravity: 0, r: 5, life: 0.35 });
    }
  }

  private strike(s: Shot, t: Target, x: number, y: number, k: number) {
    const fx = this.fx;
    const f = this.faceOf(t);
    const sc = ROWS[t.row].s;
    const stick = { dx: (x - t.x) / sc, dy: (y - this.groundY(t)) / sc, ang: Math.PI / 2 + clamp((HERO_X - x) / 900, -0.6, 0.6) };
    if (t.kind === "villager") {
      this.villagerHits += 1;
      this.combo = 0;
      this.score = Math.max(0, this.score - 100);
      t.arrows.push(stick);
      t.state = "hit";
      t.t = 0;
      t.ring = 3;
      this.mood = "hurt";
      this.moodT = 1;
      this.env.sfx("hurt", 0.8);
      this.env.sfx("fail", 0.5);
      fx.text(f.x, f.y - 46, "−100", K.red, 30);
      fx.text(f.x, f.y - 78, "Đừng bắn dân làng!", K.miss, 22, 1.1);
      fx.burst(f.x, f.y, { n: 12, kind: "leaf", color: ["#f2d27a", "#e0b85a"], speed: 260, gravity: 500, r: 7 });
      fx.flash("#ff5a5a", 0.22);
      fx.shake(11, 0.3);
      return;
    }
    if (t.kind === "armor" && s.power < ARMOR_POWER) {
      // giáp sắt: lực chưa đủ thì tên bật ra
      this.combo = 0;
      t.shake = 1;
      this.env.sfx("clink", 0.9);
      fx.text(f.x, f.y - 46, "Kéo căng hơn!", "#cfd8e6", 22, 0.9);
      fx.burst(x, y, { n: 8, kind: "spark", color: ["#ffffff", "#ffe58a"], speed: 240, gravity: 300, r: 6, life: 0.35 });
      fx.burst(x, y, { n: 1, kind: "chip", color: "#e8d2a8", speed: 320, angle: Math.PI / 2 - 0.9, spread: 0.5, gravity: 900, r: 12, life: 0.8 });
      return;
    }
    let ring = 3;
    for (let i = 0; i < 4; i++) {
      if (k <= RING_EDGE[i]) {
        ring = i;
        break;
      }
    }
    this.hits += 1;
    this.combo += 1;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    const mult = this.mult;
    let base = RING_PTS[ring] + ROWS[t.row].bonus;
    if (t.kind === "gold") {
      base *= 3;
      this.goldHits += 1;
    } else if (t.kind === "armor") {
      base += 40;
      this.armorBreaks += 1;
    }
    const pts = base * mult;
    this.score += pts;
    t.arrows.push(stick);
    t.state = "hit";
    t.t = 0;
    t.ring = ring;
    this.env.note(SCALE[Math.min(SCALE.length - 1, Math.floor(this.combo / 2))] - 5, 0.12, 0.1);
    fx.text(f.x, f.y - 40 - f.r, `+${pts}`, t.kind === "gold" ? K.goldLight : K.cream, pts >= 300 ? 36 : 28);
    fx.text(f.x, f.y - 72 - f.r, t.kind === "gold" ? "BIA VÀNG x3!" : t.kind === "armor" ? "PHÁ GIÁP!" : RING_TEXT[ring], t.kind === "gold" ? K.goldLight : RING_COLOR[ring], ring === 0 ? 30 : 22);
    fx.ring(x, y, "#ffffff", 6, f.r * 1.5, 0.28, 4);
    if (ring === 0) {
      this.bulls += 1;
      this.mood = "happy";
      this.moodT = 0.8;
      this.env.sfx("crit", 0.8);
      fx.burst(f.x, f.y, { n: 14, kind: "star", color: ["#ffe58a", "#ffffff"], speed: 320, gravity: 300, r: 9 * sc + 3, life: 0.8 });
      fx.burst(f.x, f.y, { n: 12, kind: "chip", color: ["#fff6e0", "#62a8e8", "#ff6b6b", "#b98352"], speed: 340, gravity: 900, r: 8 * sc + 3, life: 0.7 });
      fx.flash("#fff3b0", 0.16);
      fx.shake(6, 0.16);
    } else {
      this.env.sfx(t.kind === "armor" ? "hitHeavy" : "hit", ring === 1 ? 0.75 : 0.55);
      fx.burst(x, y, { n: 6, kind: "chip", color: ["#fff6e0", "#e8c98a"], speed: 220, gravity: 800, r: 5 * sc + 2, life: 0.5 });
      fx.shake(2.5, 0.1);
    }
    if (t.kind === "gold") {
      this.env.sfx("coin", 0.9);
      fx.burst(f.x, f.y, { n: 16, kind: "spark", color: ["#ffe58a", "#ffd34d", "#ffffff"], speed: 360, gravity: 200, r: 9, life: 0.8 });
    } else if (t.kind === "armor") {
      fx.burst(f.x, f.y, { n: 10, kind: "chip", color: ["#c3cedc", "#8f9db0"], speed: 320, gravity: 900, r: 8 * sc + 2, life: 0.7 });
    }
    if (this.combo % 5 === 0 && this.combo <= (MAX_MULT - 1) * 5) {
      fx.text(f.x, f.y - 108 - f.r, `CHUỖI x${mult}!`, K.goldLight, 28, 1);
      fx.ring(f.x, f.y, K.goldLight, 20, 120, 0.45, 5);
    }
  }

  private finish(text: string) {
    if (this.ended) return;
    this.ended = true;
    this.drawing = false;
    this.hold = 0;
    this.endT = 1.5;
    this.bannerT = 0;
    this.bannerText = text;
    this.env.sfx(this.hits >= 10 ? "fanfare" : "waveClear", 0.7);
  }

  outcome(): MiniOutcome {
    return {
      score: Math.round(this.score),
      success: this.hits >= 10,
      stats: [
        { label: "Bia trúng", value: `${this.hits}/${this.fired}` },
        { label: "Hồng tâm", value: String(this.bulls) },
        { label: "Chuỗi dài nhất", value: String(this.bestCombo) },
        { label: "Độ chính xác", value: this.fired ? `${Math.round((this.hits / this.fired) * 100)}%` : "—" },
        { label: "Bắn nhầm dân làng", value: String(this.villagerHits) },
      ],
      events: [{ type: "bullseye", n: this.bulls }],
      detail: { hits: this.hits, shots: this.fired, bullseyes: this.bulls, gold: this.goldHits, armor: this.armorBreaks, villagers: this.villagerHits },
    };
  }

  /* --------------------------------- vẽ ---------------------------------- */

  render(ctx: Ctx, view: MiniView, time: number) {
    const fx = this.fx;
    ctx.save();
    ctx.translate(fx.ox, fx.oy);
    this.paintBackdrop(ctx, view, time);

    // từ xa tới gần; mũi tên đang bay chen giữa các hàng theo độ sâu
    for (let r = 2; r >= 0; r--) {
      this.drawRow(ctx, r);
      for (const t of this.targets) if (t.row === r && t.mode === "rail") this.drawTarget(ctx, t, time);
      for (const t of this.targets) if (t.row === r && t.mode !== "rail") this.drawTarget(ctx, t, time);
      for (const a of this.stuck) if (a.s === ROWS[r].s || (r === 2 && a.s < ROWS[2].s)) this.drawStuck(ctx, a);
      const lo = r > 0 ? ROWS[r - 1].d : -1;
      for (const s of this.shots) {
        const d = this.shotDepth(s);
        if (d > lo && (d <= ROWS[r].d || r === 2)) this.drawShot(ctx, s);
      }
    }

    this.drawProps(ctx);
    this.drawArcher(ctx, time);
    fx.draw(ctx);
    ctx.restore();

    this.drawReticle(ctx, time);
    this.drawHud(ctx, view, time);
    banner(ctx, this.bannerText, this.bannerT / 1.5, { color: this.hits >= 10 ? K.goldLight : K.cream, sub: this.ended ? `Trúng ${this.hits} bia · ${this.bulls} hồng tâm` : undefined });
    paintVignette(ctx, view, 0.26);
    fx.drawFlash(ctx, view);
  }

  private paintBackdrop(ctx: Ctx, view: MiniView, time: number) {
    const W = view.right - view.left;
    paintSky(ctx, view, [[0, "#79c6ee"], [0.6, "#c4eaf3"], [1, "#fdf2c6"]], view.top, 262);
    paintSun(ctx, 1030, 118, 42);
    paintClouds(ctx, view, time, { y: 118, n: 6, speed: 8 + Math.abs(this.wind) * 16, alpha: 0.9, band: 70 });
    paintHills(ctx, view, { baseY: 226, amp: 36, color: "#b9e2b6", seed: 2, wave: 340 });
    paintHills(ctx, view, { baseY: 250, amp: 20, color: "#98d391", seed: 7, wave: 250 });
    paintTreeline(ctx, view, { baseY: 268, color: "#5fb26c", light: "#84cd8a", seed: 4, size: 50, pines: 0.4 });
    paintGround(ctx, view, 262, "#aee384", "#69b85c", "#93d474");
    // dải cỏ đã cắt dưới mỗi hàng bia
    for (const r of ROWS) {
      ctx.fillStyle = "rgba(255,255,255,0.14)";
      ctx.fillRect(view.left, r.y - 14 * r.s, W, 38 * r.s);
    }
    paintTufts(ctx, view, { y0: 284, y1: Math.max(view.bottom, STAGE_H), n: 80, seed: 21, color: "#5fae52", light: "#cdf0a2" });

    // hàng rào cuối sân
    const fy = 280;
    ctx.lineCap = "round";
    for (const dy of [-17, -7]) {
      ctx.beginPath();
      ctx.moveTo(view.left, fy + dy);
      ctx.lineTo(view.right, fy + dy);
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.strokeStyle = "#f3dcae";
      ctx.lineWidth = 3.6;
      ctx.stroke();
    }
    for (let x = Math.floor(view.left / 58) * 58; x <= view.right; x += 58) {
      roundRectPath(ctx, x - 5, fy - 25, 10, 27, 4);
      ink(ctx, "#f3dcae", 2.6);
    }

    // dây cờ đuôi nheo giăng giữa hai cột
    const pL = 64;
    const pR = 1216;
    const top = 134;
    for (const px of [pL, pR]) {
      roundRectPath(ctx, px - 6, top, 12, 172, 5);
      ink(ctx, "#b98352", 3);
      ellipsePath(ctx, px, top, 9, 9);
      ink(ctx, K.gold, 2.6);
    }
    const yAt = (u: number) => top + 6 + Math.sin(u * Math.PI) * 42;
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const u = i / 24;
      if (i === 0) ctx.moveTo(pL, yAt(u));
      else ctx.lineTo(lerp(pL, pR, u), yAt(u));
    }
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    const cols = [K.red, K.gold, K.blue, K.green, K.violet];
    for (let i = 1; i <= 19; i++) {
      const u = i / 20;
      const x = lerp(pL, pR, u);
      const y = yAt(u);
      const sway = Math.sin(time * 3 + i * 1.3) * 4 + this.wind * 12;
      ctx.beginPath();
      ctx.moveTo(x - 13, y);
      ctx.lineTo(x + 13, y);
      ctx.lineTo(x + sway, y + 30);
      ctx.closePath();
      ink(ctx, cols[i % cols.length], 2.4);
    }

    // cờ gió trên đỉnh cột phải: rủ khi lặng gió, bay ngang khi gió mạnh
    const str = Math.abs(this.wind);
    const dir = this.wind >= 0 ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(pR, top);
    ctx.lineTo(pR, top - 46);
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 5;
    ctx.stroke();
    const pts: [number, number, number][] = [];
    for (let i = 0; i <= 8; i++) {
      const u = i / 8;
      pts.push([
        pR + dir * u * 78 * (0.22 + 0.78 * str),
        top - 32 + u * 54 * (1 - str) + Math.sin(time * (5 + str * 7) - u * 5) * 5 * u * (0.4 + str),
        13 * (1 - u * 0.85),
      ]);
    }
    ctx.beginPath();
    pts.forEach(([x, y, h], i) => (i === 0 ? ctx.moveTo(x, y - h) : ctx.lineTo(x, y - h)));
    for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i][0], pts[i][1] + pts[i][2]);
    ctx.closePath();
    ink(ctx, "#ff8a7a", 2.6);
    paintMotes(ctx, view, time, 10, "#fffbe0", 6);
  }

  /** Đường ray và biển khoảng cách của một hàng. */
  private drawRow(ctx: Ctx, r: number) {
    const R = ROWS[r];
    const [a, b] = RAILS[r];
    const y = R.y - 10 * R.s;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(a - 24 * R.s, y);
    ctx.lineTo(b + 24 * R.s, y);
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 9 * R.s;
    ctx.stroke();
    ctx.strokeStyle = "#a8703f";
    ctx.lineWidth = 5 * R.s;
    ctx.stroke();
    for (const ex of [a - 24 * R.s, b + 24 * R.s]) {
      roundRectPath(ctx, ex - 5 * R.s, y - 12 * R.s, 10 * R.s, 18 * R.s, 3);
      ink(ctx, "#8a5a3c", 2.4);
    }
    // biển khoảng cách
    const sx = [1204, 1152, 1104][r];
    roundRectPath(ctx, sx - 3 * R.s, R.y - 44 * R.s, 6 * R.s, 46 * R.s, 2);
    ink(ctx, "#b98352", 2.4);
    roundRectPath(ctx, sx - 26 * R.s, R.y - 62 * R.s, 52 * R.s, 26 * R.s, 6 * R.s);
    ink(ctx, K.cream2, 2.8);
    label(ctx, `${(r + 1) * 10}m`, sx, R.y - 48 * R.s, { size: 15 * R.s, color: OUTLINE, lw: 0 });
  }

  private drawTarget(ctx: Ctx, t: Target, time: number) {
    const s = ROWS[t.row].s;
    const gy = this.groundY(t);
    let up = 1;
    let tilt = 0;
    if (t.state === "rise") up = ease.outBack(clamp01(t.t / RISE));
    else if (t.state === "fall") up = 1 - ease.inCubic(clamp01(t.t / FALL));
    else if (t.state === "hit") {
      up = 1 - ease.inCubic(clamp01((t.t - 0.2) / 0.36));
      tilt = Math.sin(t.t * 42) * 0.07 * (1 - clamp01(t.t / 0.22));
    }
    tilt += Math.sin(time * 52) * 0.07 * t.shake;
    if (t.kind === "villager" && t.state !== "hit") tilt += Math.sin(time * 2.6 + t.seed) * 0.05;
    ctx.fillStyle = "rgba(40,24,46,0.2)";
    ellipsePath(ctx, t.x, gy + 2 * s, 30 * s, 7 * s);
    ctx.fill();
    ctx.save();
    ctx.translate(t.x, gy);
    ctx.scale(s, s * Math.max(0.02, up));
    ctx.rotate(tilt);
    // sắp hạ xuống thì nhấp nháy báo trước
    if (t.state === "up" && t.mode !== "rail" && t.stay - t.t < 0.55 && Math.sin(time * 34) > 0) ctx.globalAlpha = 0.5;
    if (t.kind === "villager") this.drawVillager(ctx, t, time);
    else this.drawFace(ctx, t, time);
    ctx.restore();
  }

  /** Bia tròn (thường / vàng / giáp). Gốc toạ độ ở chân, mặt bia cao FACE_H. */
  private drawFace(ctx: Ctx, t: Target, time: number) {
    // chân + đế (bia chạy ray có xe goòng)
    roundRectPath(ctx, -5, -FACE_H, 10, FACE_H, 4);
    ink(ctx, "#b98352", 3);
    if (t.mode === "rail") {
      roundRectPath(ctx, -24, -13, 48, 13, 5);
      ink(ctx, "#8a5a3c", 3);
      for (const wx of [-14, 14]) {
        ellipsePath(ctx, wx, 0, 6.5, 6.5);
        ink(ctx, "#5a3a40", 2.4);
      }
    } else {
      roundRectPath(ctx, -22, -7, 44, 9, 4);
      ink(ctx, "#a8703f", 3);
    }
    const cy = -FACE_H;
    const shattered = t.state === "hit" && t.ring === 0;
    if (shattered) {
      // hồng tâm: mặt bia vỡ tung, chỉ còn mảnh gỗ lởm chởm
      ctx.beginPath();
      ctx.moveTo(-16, cy + 14);
      ctx.lineTo(-9, cy - 6);
      ctx.lineTo(-2, cy + 6);
      ctx.lineTo(6, cy - 10);
      ctx.lineTo(15, cy + 14);
      ctx.closePath();
      ink(ctx, "#e8c98a", 3);
      return;
    }
    const R = t.kind === "gold" ? 36 : FACE_R;
    const cols = t.kind === "gold" ? ["#fff0a8", "#ffd34d", "#ffb347", "#fff8e0"]
      : t.kind === "armor" ? ["#c3cedc", "#8f9db0", "#dfe7f0", "#ff6b6b"] : ["#fff6e0", "#62a8e8", "#ff6b6b", "#ffd34d"];
    if (t.kind === "gold") {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, 0, cy, R * 2.3, "#ffe58a", 0.5 + 0.2 * Math.sin(time * 7));
      ctx.restore();
    }
    ellipsePath(ctx, 0, cy, R, R);
    ink(ctx, cols[0], t.kind === "armor" ? 5.5 : 4);
    ellipsePath(ctx, 0, cy, R * 0.76, R * 0.76);
    ink(ctx, cols[1], 1.6, alpha(OUTLINE, 0.55));
    ellipsePath(ctx, 0, cy, R * 0.5, R * 0.5);
    ink(ctx, cols[2], 1.6, alpha(OUTLINE, 0.55));
    ellipsePath(ctx, 0, cy, R * 0.24, R * 0.24);
    ink(ctx, cols[3], 2);
    if (t.kind === "armor") {
      // đinh tán và nẹp thép
      ctx.fillStyle = "#6f7c90";
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + 0.39;
        ellipsePath(ctx, Math.cos(a) * R * 0.88, cy + Math.sin(a) * R * 0.88, 3, 3);
        ctx.fill();
      }
      ctx.strokeStyle = alpha(OUTLINE, 0.5);
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-R * 0.72, cy);
      ctx.lineTo(-R * 0.28, cy);
      ctx.moveTo(R * 0.28, cy);
      ctx.lineTo(R * 0.72, cy);
      ctx.moveTo(0, cy - R * 0.72);
      ctx.lineTo(0, cy - R * 0.28);
      ctx.moveTo(0, cy + R * 0.28);
      ctx.lineTo(0, cy + R * 0.72);
      ctx.stroke();
    } else if (t.kind === "gold") {
      starPath(ctx, 0, cy, R * 0.2, R * 0.09, 5);
      ctx.fillStyle = "#ffb347";
      ctx.fill();
      for (let i = 0; i < 3; i++) {
        const a = time * 2.4 + (i / 3) * TAU;
        sparkle(ctx, Math.cos(a) * R * 1.15, cy + Math.sin(a) * R * 1.15, 6 + Math.sin(time * 9 + i) * 2, "#ffffff", time);
      }
    }
    // vệt sáng
    ctx.fillStyle = "rgba(255,255,255,0.4)";
    ellipsePath(ctx, -R * 0.36, cy - R * 0.5, R * 0.3, R * 0.12, -0.6);
    ctx.fill();
    for (const a of t.arrows) drawArrow(ctx, a.dx, a.dy, a.ang + Math.PI, 30, 2.6, false);
  }

  /** Bù nhìn dân làng: mũ rơm, mặt cười, áo vá. KHÔNG được bắn. */
  private drawVillager(ctx: Ctx, t: Target, time: number) {
    const hurt = t.state === "hit";
    // cọc + tay ngang
    roundRectPath(ctx, -4, -74, 8, 74, 3);
    ink(ctx, "#b98352", 3);
    roundRectPath(ctx, -40, -66, 80, 7, 3);
    ink(ctx, "#b98352", 2.6);
    // áo vá
    ctx.beginPath();
    ctx.moveTo(-22, -76);
    ctx.quadraticCurveTo(0, -82, 22, -76);
    ctx.lineTo(40, -62);
    ctx.lineTo(34, -52);
    ctx.lineTo(24, -58);
    ctx.lineTo(27, -30);
    ctx.quadraticCurveTo(0, -24, -27, -30);
    ctx.lineTo(-24, -58);
    ctx.lineTo(-34, -52);
    ctx.lineTo(-40, -62);
    ctx.closePath();
    ink(ctx, "#7ec8e3", 3);
    roundRectPath(ctx, -15, -52, 13, 12, 3);
    ink(ctx, "#ffb347", 1.8);
    roundRectPath(ctx, 6, -44, 10, 10, 3);
    ink(ctx, "#ff8fa3", 1.8);
    // rơm ở cổ tay
    ctx.strokeStyle = "#e0b85a";
    ctx.lineWidth = 3;
    for (const sd of [-1, 1]) {
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(sd * 38, -60);
        ctx.lineTo(sd * 48, -60 + i * 6 + Math.sin(time * 5 + i) * 1.5);
        ctx.stroke();
      }
    }
    // đầu bao bố mặt cười
    ellipsePath(ctx, 0, -92, 21, 20);
    ink(ctx, "#ffe6bd", 3);
    ctx.fillStyle = "rgba(255,120,140,0.5)";
    for (const sd of [-1, 1]) {
      ellipsePath(ctx, sd * 12, -87, 4.6, 3);
      ctx.fill();
    }
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.fillStyle = OUTLINE;
    if (hurt) {
      for (const sd of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(sd * 8 - 3, -97);
        ctx.lineTo(sd * 8 + 3, -91);
        ctx.moveTo(sd * 8 + 3, -97);
        ctx.lineTo(sd * 8 - 3, -91);
        ctx.stroke();
      }
      ellipsePath(ctx, 0, -83, 4, 5);
      ctx.fill();
    } else {
      for (const sd of [-1, 1]) {
        ellipsePath(ctx, sd * 8, -94, 2.6, 3.2);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(0, -89, 8, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    }
    // mũ rơm
    ellipsePath(ctx, 0, -106, 33, 8);
    ink(ctx, "#f2c14e", 3);
    ctx.beginPath();
    ctx.moveTo(-19, -107);
    ctx.quadraticCurveTo(-12, -134, 0, -136);
    ctx.quadraticCurveTo(12, -134, 19, -107);
    ctx.closePath();
    ink(ctx, "#f7d774", 3);
    ctx.beginPath();
    ctx.moveTo(-17, -112);
    ctx.quadraticCurveTo(0, -107, 17, -112);
    ctx.strokeStyle = "#ff6b6b";
    ctx.lineWidth = 4;
    ctx.stroke();
    for (const a of t.arrows) drawArrow(ctx, a.dx, a.dy, a.ang + Math.PI, 30, 2.6, false);
  }

  private drawStuck(ctx: Ctx, a: Stuck) {
    ctx.globalAlpha = clamp01((7 - a.t) / 1.2);
    drawArrow(ctx, a.x, a.y, a.ang + Math.PI, 34 * a.s + 8, 1.6 * a.s + 1, false);
    ctx.globalAlpha = 1;
  }

  private drawShot(ctx: Ctx, s: Shot) {
    const d = this.shotDepth(s);
    const [hx, hy] = this.shotPos(s, d);
    const g = Math.pow(1 - clamp01(d / ROWS[0].d), 2);
    const x = hx + (s.sx - hx) * g;
    const y = hy + (s.sy - hy) * g;
    const sc = depthScale(d);
    const len = 64 * sc * lerp(1, 0.55, clamp01(d));
    // vệt bay
    const tl = (30 + 150 * g) * sc;
    const grad = ctx.createLinearGradient(x, y, x - Math.cos(s.ang) * tl, y - Math.sin(s.ang) * tl);
    grad.addColorStop(0, "rgba(255,255,255,0.75)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - Math.cos(s.ang) * tl, y - Math.sin(s.ang) * tl);
    ctx.strokeStyle = grad;
    ctx.lineWidth = 5 * sc;
    ctx.lineCap = "round";
    ctx.stroke();
    drawArrow(ctx, x, y, s.ang, len, 2.4 * sc, true);
  }

  /** Đạo cụ tiền cảnh: kiện rơm bên trái, thùng tên bên phải. */
  private drawProps(ctx: Ctx) {
    ctx.fillStyle = "rgba(40,24,46,0.2)";
    ellipsePath(ctx, 372, 668, 96, 16);
    ctx.fill();
    roundRectPath(ctx, 292, 586, 160, 84, 16);
    ink(ctx, "#f2d27a", 4);
    ctx.strokeStyle = alpha("#b98352", 0.6);
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(304 + i * 26, 594 + (i % 2) * 6);
      ctx.lineTo(310 + i * 26, 660 - (i % 3) * 5);
      ctx.stroke();
    }
    for (const bx of [330, 414]) {
      roundRectPath(ctx, bx - 5, 584, 10, 88, 4);
      ink(ctx, "#c98a4a", 2.6);
    }
    // thùng gỗ cắm tên dự trữ
    ctx.fillStyle = "rgba(40,24,46,0.2)";
    ellipsePath(ctx, 930, 672, 50, 11);
    ctx.fill();
    const n = Math.min(6, Math.ceil(this.arrows / 4));
    for (let i = 0; i < n; i++) drawArrow(ctx, 906 + i * 10, 566 - (i % 2) * 10, Math.PI / 2 + (i - 2.5) * 0.05, 60, 2.6, false, i % 2 ? "#62a8e8" : "#ff6b6b");
    ctx.beginPath();
    ctx.moveTo(892, 604);
    ctx.lineTo(968, 604);
    ctx.lineTo(960, 672);
    ctx.lineTo(900, 672);
    ctx.closePath();
    ink(ctx, "#c98a4a", 4);
    for (const by of [618, 656]) {
      roundRectPath(ctx, 893, by, 74, 7, 3);
      ink(ctx, "#8f9db0", 2.2);
    }
  }

  /** Nhân vật nhìn từ sau lưng, cung giương theo hướng ngắm. */
  private drawArcher(ctx: Ctx, time: number) {
    const win = this.ended && this.hits >= 10;
    if (!win) {
      const dirA = Math.atan2(this.aimY - HEAD_Y, this.aimX - HERO_X);
      const pull = this.drawing ? this.power : 0;
      const twang = this.shootT < 0.25 ? Math.sin(this.shootT * 70) * (1 - this.shootT / 0.25) * 5 : 0;
      const tremor = this.drawing && this.hold > T_FULL + this.cfg.sweet ? Math.sin(time * 60) * 1.6 : 0;
      ctx.save();
      ctx.translate(HERO_X + Math.cos(dirA) * 66, HEAD_Y + Math.sin(dirA) * 66 + tremor);
      ctx.rotate(dirA);
      const R = 80 - pull * 7;
      const tipX = -10 - pull * 16;
      const nock = -10 - pull * 46 + twang;
      // dây cung
      ctx.beginPath();
      ctx.moveTo(tipX, -R);
      ctx.lineTo(nock, 0);
      ctx.lineTo(tipX, R);
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 4;
      ctx.lineJoin = "round";
      ctx.stroke();
      ctx.strokeStyle = "#fff6e0";
      ctx.lineWidth = 1.8;
      ctx.stroke();
      // thân cung
      const body = () => {
        ctx.beginPath();
        ctx.moveTo(tipX, -R);
        ctx.quadraticCurveTo(30, -R * 0.52, 16, 0);
        ctx.quadraticCurveTo(30, R * 0.52, tipX, R);
      };
      ctx.lineCap = "round";
      body();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 15;
      ctx.stroke();
      body();
      ctx.strokeStyle = "#c98a4a";
      ctx.lineWidth = 9;
      ctx.stroke();
      body();
      ctx.strokeStyle = "rgba(255,240,200,0.45)";
      ctx.lineWidth = 2.6;
      ctx.stroke();
      roundRectPath(ctx, 9, -12, 13, 24, 5);
      ink(ctx, "#7a4a34", 2.6);
      for (const sd of [-1, 1]) {
        ellipsePath(ctx, tipX, sd * R, 5, 5);
        ink(ctx, K.gold, 2.2);
      }
      // mũi tên đã lắp
      if (this.arrows > 0 && this.nockT <= 0.12 && !this.ended) drawArrow(ctx, nock + 104, 0, 0, 104, 3.2, true);
      // bàn tay kéo dây
      if (pull > 0.02) {
        ellipsePath(ctx, nock, 0, 8, 8);
        ink(ctx, this.env.look.skin, 2.6);
      }
      ctx.restore();
    }
    const shootU = this.drawing ? 0.45 * this.power : this.shootT < 0.3 ? 0.45 + (this.shootT / 0.3) * 0.55 : 0;
    drawHero(ctx, this.env, HERO_X, HERO_Y, {
      scale: 3, time,
      angle: win ? Math.PI / 2 : this.faceAng,
      anim: win ? "victory" : this.moodT > 0 && this.mood === "hurt" ? "hit" : "shoot",
      u: this.moodT > 0 && this.mood === "hurt" ? 1 - this.moodT : shootU,
      face: this.moodT > 0 ? (this.mood === "happy" ? "happy" : "hurt") : undefined,
    });
    if (!win) {
      // ống tên đeo lưng
      ctx.save();
      ctx.translate(HERO_X + 22, HERO_Y - 112);
      ctx.rotate(0.42);
      for (let i = 0; i < Math.min(3, this.arrows); i++) drawArrow(ctx, -7 + i * 7, -34 - (i % 2) * 6, Math.PI / 2, 30, 2.4, false, i === 1 ? "#62a8e8" : "#ff6b6b");
      roundRectPath(ctx, -13, -30, 26, 62, 9);
      ink(ctx, "#a8703f", 3);
      roundRectPath(ctx, -13, -30, 26, 10, 5);
      ink(ctx, "#f2c14e", 2.4);
      ctx.restore();
    }
  }

  private drawReticle(ctx: Ctx, time: number) {
    if (this.ended) return;
    const x = this.aimX;
    const y = this.aimY;
    const c = this.cfg;
    if (!this.drawing) {
      ctx.globalAlpha = this.canDraw ? 0.9 : 0.45;
      ctx.beginPath();
      ctx.arc(x, y, 15, 0, TAU);
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.strokeStyle = K.cream;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.lineCap = "round";
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * 19, y + Math.sin(a) * 19);
        ctx.lineTo(x + Math.cos(a) * 27, y + Math.sin(a) * 27);
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.strokeStyle = K.cream;
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }
      ctx.fillStyle = K.cream;
      ellipsePath(ctx, x, y, 2.6, 2.6);
      ctx.fill();
      ctx.globalAlpha = 1;
      return;
    }
    const over = this.hold - T_FULL - c.sweet;
    const inSweet = this.hold >= T_FULL && over <= 0;
    const col = this.hold < T_FULL ? K.cream : inSweet ? K.goldLight : K.red;
    const r = this.spreadAt(this.hold) + 7;
    if (inSweet) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, x, y, 42, "#ffe58a", 0.5 + 0.25 * Math.sin(time * 12));
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = col;
    ctx.lineWidth = 3;
    ctx.stroke();
    // bốn vạch ngắm
    ctx.lineCap = "round";
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * (r + 4), y + Math.sin(a) * (r + 4));
      ctx.lineTo(x + Math.cos(a) * (r + 13), y + Math.sin(a) * (r + 13));
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = col;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.fillStyle = col;
    ellipsePath(ctx, x, y, 2.6, 2.6);
    ctx.fill();
    // cung lực kéo: đầy khi căng, cạn dần khi sắp run tay
    const k = Math.min(1, this.hold / T_FULL);
    ctx.beginPath();
    ctx.arc(x, y, r + 20, -Math.PI / 2, -Math.PI / 2 + TAU * k);
    ctx.strokeStyle = alpha(OUTLINE, 0.8);
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = this.hold < T_FULL * ARMOR_POWER ? "#cfd8e6" : col;
    ctx.lineWidth = 4;
    ctx.stroke();
    if (inSweet) {
      // thời gian còn lại của điểm ngọt
      ctx.beginPath();
      ctx.arc(x, y, r + 28, -Math.PI / 2, -Math.PI / 2 + TAU * clamp01(-over / c.sweet));
      ctx.strokeStyle = alpha(K.goldLight, 0.7);
      ctx.lineWidth = 2.6;
      ctx.stroke();
    } else if (over > 0) label(ctx, "Run tay!", x, y - r - 40, { size: 18, color: K.red });
  }

  private drawHud(ctx: Ctx, view: MiniView, time: number) {
    hudTop(ctx, view, time, { score: this.score, timeLeft: this.timeLeft, timeTotal: DURATION, combo: this.combo, mult: this.mult });
    const L = Math.max(view.left, 0) + 18;
    const R = Math.min(view.right, STAGE_W) - 18;
    const B = Math.min(view.bottom, STAGE_H) - 16;
    // ống tên còn lại
    darkPanel(ctx, L, B - 74, 262, 74, 16);
    label(ctx, "MŨI TÊN", L + 16, B - 57, { size: 13, align: "left", color: "#f3dcc0", lw: 0, weight: 700 });
    label(ctx, `${this.arrows}/${ARROWS}`, L + 246, B - 57, { size: 18, align: "right", color: this.arrows <= 5 ? K.red : K.goldLight });
    for (let i = 0; i < ARROWS; i++) {
      const ax = L + 20 + (i % 12) * 20;
      const ay = B - 42 + Math.floor(i / 12) * 18;
      ctx.globalAlpha = i < this.arrows ? 1 : 0.22;
      drawArrow(ctx, ax, ay, -Math.PI / 2, 14, 1.4, true, i % 2 ? "#62a8e8" : "#ff6b6b");
    }
    ctx.globalAlpha = 1;
    // gió + hồng tâm
    darkPanel(ctx, R - 200, B - 74, 200, 74, 16);
    label(ctx, "GIÓ", R - 184, B - 55, { size: 13, align: "left", color: "#f3dcc0", lw: 0, weight: 700 });
    const lv = Math.round(Math.abs(this.wind) * 3);
    if (!this.cfg.wind || lv === 0) label(ctx, "Lặng gió", R - 16, B - 55, { size: 15, align: "right", weight: 700, lw: 3.2 });
    else {
      const dir = this.wind > 0 ? 1 : -1;
      const flash = this.windNote < 1.6 && Math.sin(time * 16) > 0;
      for (let i = 0; i < lv; i++) {
        const cx = R - 76 + dir * (i - (lv - 1) / 2) * 20;
        ctx.beginPath();
        ctx.moveTo(cx - dir * 6, B - 64);
        ctx.lineTo(cx + dir * 6, B - 55);
        ctx.lineTo(cx - dir * 6, B - 46);
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 8;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.stroke();
        ctx.strokeStyle = flash ? "#ffffff" : "#9fe8ff";
        ctx.lineWidth = 4;
        ctx.stroke();
      }
    }
    label(ctx, "Hồng tâm", R - 184, B - 24, { size: 15, align: "left", weight: 700, lw: 3.2 });
    label(ctx, String(this.bulls), R - 16, B - 24, { size: 22, align: "right", color: K.goldLight });
    if (this.cfg.wind && this.windNote < 1.8) {
      ctx.globalAlpha = clamp01((1.8 - this.windNote) / 0.5);
      label(ctx, "GIÓ ĐỔI CHIỀU!", STAGE_W / 2, 150, { size: 30, color: "#9fe8ff", lw: 6 });
      ctx.globalAlpha = 1;
    }
    if (this.t < 7 && !this.ended) {
      ctx.globalAlpha = clamp01((7 - this.t) / 1.2);
      hints(ctx, STAGE_W / 2, 108, [["Chuột", "Ngắm"], ["Giữ chuột trái", "Kéo dây"], ["Thả", "Bắn"]]);
      ctx.globalAlpha = 1;
    }
  }
}

/**
 * Mũi tên: (x, y) là đầu mũi, `ang` là hướng bay, `len` là chiều dài thân.
 * `head` = false khi đầu mũi đã cắm vào bia / đất.
 */
function drawArrow(ctx: Ctx, x: number, y: number, ang: number, len: number, w: number, head: boolean, fletch = "#ff6b6b") {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-len, 0);
  ctx.lineTo(head ? -w * 2 : 0, 0);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = w * 2.3;
  ctx.stroke();
  ctx.strokeStyle = "#e8d2a8";
  ctx.lineWidth = w;
  ctx.stroke();
  if (head) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-w * 3.6, -w * 1.9);
    ctx.lineTo(-w * 3.6, w * 1.9);
    ctx.closePath();
    ink(ctx, "#dfe9f2", w * 0.6);
  }
  ctx.beginPath();
  ctx.moveTo(-len + w * 4.4, 0);
  ctx.lineTo(-len + w * 2.6, -w * 2.3);
  ctx.lineTo(-len - w * 1.2, -w * 2.3);
  ctx.lineTo(-len, 0);
  ctx.lineTo(-len - w * 1.2, w * 2.3);
  ctx.lineTo(-len + w * 2.6, w * 2.3);
  ctx.closePath();
  ink(ctx, fletch, w * 0.6);
  ctx.restore();
}

export const create: MiniFactory = (env) => new ArcheryGame(env);
