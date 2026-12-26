/**
 * Rèn Theo Nhịp (Group C): ba công đoạn liên tiếp ở lò rèn của Bram.
 *
 *  1. Nung   (20%): giữ Space thổi bễ, giữ kim nhiệt trong vùng vàng; quá nóng bị trừ.
 *  2. Quai búa (60%): nốt chạy tới vạch đe theo nhịp của công thức, gõ đúng lúc.
 *  3. Tôi    (20%): một lần bấm khi kim nguội dần chạy tới vạch xanh.
 *
 * Điểm trả về là độ chuẩn 0..100. Nó chỉ quyết định chất lượng (Thường / Tốt /
 * Tuyệt Hảo / Hoàn Mỹ); sản phẩm là gì do công thức quyết định, host tự cấp.
 */

import { clamp01, damp, ease, lerp, smooth, TAU } from "../core/math";
import { FORGE_BY_ID, FORGE_QUALITY, FORGE_RECIPES, type ForgeRecipe, forgeQuality } from "../meta/crafting";
import { type Appearance, drawChibi, type Outfit } from "../render/chibi";
import { poseFor } from "../render/chibiAnim";
import { alpha, type Ctx, drawGlow, ellipsePath, ink, lighten, mix, OUTLINE, roundRectPath, sparkle } from "../render/draw";
import {
  banner, darkPanel, drawHero, hash, hints, hudTop, type Judge, JUDGE_COLOR, judgePop, K, label, measure, meter, MiniFx, paintGround,
  paintMoon, paintMotes, paintSky, paintVignette, panel, Swing,
} from "./kit";
import type { MiniEnv, MiniFactory, MiniGame, MiniInput, MiniOutcome, MiniView } from "./types";
import { STAGE_H, STAGE_W } from "./types";

/* --------------------------------- cấu hình -------------------------------- */

/** Thời gian làm nóng lò trước khi bắt đầu chấm điểm nung. */
export const FORGE_HEAT_LEAD = 1.6;
export const FORGE_HEAT_DUR = 8;
/** Vùng vàng và ngưỡng cháy xém của kim nhiệt (0..1). */
export const FORGE_ZONE: [number, number] = [0.6, 0.8];
const BURN = 0.92;
const HEAT_UP = 0.5;
const HEAT_DOWN = 0.36;

/** Cửa sổ chấm nhịp (giây lệch so với nốt) và giá trị của từng mức. */
export const FORGE_WIN = { perfect: 0.05, great: 0.1, good: 0.15 };
const VALUE: Record<Judge, number> = { perfect: 1, great: 0.75, good: 0.4, miss: 0 };
/** Gõ bừa khi không có nốt nào trong tầm: trừ một phần tư nốt. */
const STRAY = 0.25;
const HAMMER_GRACE = 0.5;

export const FORGE_Q_LEAD = 1.4;
export const FORGE_Q_RUN = 2.4;
const Q_TAIL = 0.5;
/** Lệch trong ±Q_PERF (tính theo bề ngang thang) là trọn điểm; hết điểm ở Q_PERF + Q_FALL. */
const Q_PERF = 0.02;
const Q_FALL = 0.12;

type Stage = "heat" | "hammer" | "quench" | "end";

const PX_BEAT = 150;
const FLOOR = 548;
const FURNACE_X = 196;
const ANVIL_X = 706;
const ANVIL_TOP = 548;
const BARREL_X = 964;
const BARREL_Y = 620;
/** Chỗ đứng của nhân vật ở từng công đoạn. */
const HERO_X: Record<Stage, number> = { heat: 598, hammer: 604, quench: 838, end: 838 };

/** Các ô nhịp (8 móc đơn / ô): x = gõ, . = nghỉ. Có nốt đôi và dấu lặng để thành câu. */
const BARS = ["x.x.x.x.", "x.x.xxx.", "x.xxx.x.", "xxx.x.x.", "x.x.x...", "x.xxx...", "xxx.xxx.", "x.x.x.xx"];

/** Câu nhạc ngũ cung Đô trưởng (nửa cung so với La4): mỗi nhát búa trúng phát một nốt. */
const MELODY = [
  3, 5, 7, 10, 7, 5, 7, 3,
  5, 7, 10, 12, 10, 7, 10, 5,
  7, 10, 12, 15, 12, 10, 12, 7,
  10, 7, 5, 3, 5, 7, 5, 3,
  0, 3, 5, 7, 10, 12, 15, 17,
];

type Shape = "sword" | "greatsword" | "bow" | "staff" | "shield" | "head" | "armor" | "pants" | "gloves" | "boots" | "stone";

export interface ForgeNote {
  /** Thời điểm chạm vạch đe, tính từ đầu công đoạn quai búa. */
  t: number;
  judge: Judge | null;
  pitch: number;
  /** Thời điểm được chấm (để vẽ hiệu ứng tan). */
  at: number;
}

function shapeOf(r: ForgeRecipe): Shape {
  if (r.kind !== "gear" || !r.target) return "stone";
  const s = r.target.slot;
  if (s === "mainHand") return r.target.weaponType ?? "sword";
  if (s === "offHand") return "shield";
  return s;
}

const STAGE_NAME: Record<Stage, string> = { heat: "Nung", hammer: "Quai búa", quench: "Tôi", end: "Hoàn tất" };
const QUALITY_COLOR = [K.cream, K.good, K.great, K.goldLight];

const BRAM_LOOK: Appearance = { gender: "male", skin: "#e0a878", hair: "#7a4a34", eyes: "#3a2a22" };
const BRAM_OUTFIT: Outfit = {
  armor: { kind: "tunic", main: "#8a5a3c", trim: "#5a3a2a", accent: "#f2c14e" },
  pants: { kind: "long", main: "#4a3a44", trim: "#32262e" },
  gloves: { main: "#6a4a3a", trim: "#4a3228" },
};

/** Màu thép theo độ nóng 0..1: đỏ sẫm → cam → vàng trắng. */
const hotColor = (g: number) => (g < 0.5 ? mix("#8a4a4a", "#ff7a3a", clamp01(g / 0.5)) : mix("#ff7a3a", "#ffe9a0", clamp01((g - 0.5) / 0.5)));

/* ----------------------------------- trò ----------------------------------- */

export class ForgeGame implements MiniGame {
  done = false;
  stage: Stage = "heat";
  readonly recipe: ForgeRecipe;
  readonly shape: Shape;
  readonly beat: number;

  // nung
  temp = 0.3;
  vel = 0;
  heatT = 0;
  inZone = 0;
  burn = 0;
  // quai búa
  notes: ForgeNote[] = [];
  hT = 0;
  cursor = 0;
  strays = 0;
  streak = 0;
  bestStreak = 0;
  counts: Record<Judge, number> = { perfect: 0, great: 0, good: 0, miss: 0 };
  private hammerSum = 0;
  // tôi
  qT = 0;
  /** Vị trí vạch xanh trên thang 0..1. */
  readonly green: number;
  /** Độ chuẩn tôi 0..1; null khi chưa nhúng. */
  quench: number | null = null;
  private quenchAt = 0;
  private qAfter = 0;

  // diễn hoạt
  private fx = new MiniFx();
  private swing = new Swing(0.22);
  private holding = false;
  private pump = 0;
  private squeeze = 0;
  private wasZone = false;
  private wasHot = false;
  private zoneSaid = false;
  private lastBeat = -1;
  private beatPulse = 0;
  private pieceBump = 0;
  private glow = 0.3;
  private px = FURNACE_X;
  private py = FLOOR - 26;
  private heroX = HERO_X.heat;
  private missRun = 0;
  private steamT = 0;
  private endT = 0;
  private endAge = 0;
  private bramT = 0;
  private bramSay = "";
  private bannerT = 0;
  private bannerText = "";
  private bannerSub = "";
  private bannerColor: string = K.goldLight;
  private bannerBig = false;
  private probe = { rx: 0, ry: 0, lx: 0, ly: 0, ang: 0, k: 1 };

  constructor(private env: MiniEnv) {
    this.recipe = FORGE_BY_ID[String(env.options.recipe ?? "")] ?? FORGE_RECIPES[0];
    this.shape = shapeOf(this.recipe);
    this.beat = 60 / Math.max(40, this.recipe.bpm);
    this.green = env.rng.range(0.55, 0.8);
    this.buildChart();
    this.setBanner("CÔNG ĐOẠN 1: NUNG", "Giữ Space thổi bễ, giữ kim nhiệt trong vùng vàng");
  }

  /** Dựng bản nhịp: đúng `notes` nốt trên lưới móc đơn, vào bằng một ô đều rồi mới biến tấu. */
  private buildChart() {
    const total = Math.max(1, Math.round(this.recipe.notes));
    const step = this.beat / 2;
    const lead = this.beat * 4;
    let s = 0;
    let first = true;
    while (this.notes.length < total) {
      const bar = first ? BARS[0] : this.env.rng.pick(BARS);
      first = false;
      for (let i = 0; i < 8 && this.notes.length < total; i++) {
        if (bar[i] !== "x") continue;
        const k = this.notes.length;
        this.notes.push({ t: lead + (s + i) * step, judge: null, pitch: MELODY[k % MELODY.length], at: 0 });
      }
      s += 8;
    }
    // nốt cuối về chủ âm cho tròn câu
    this.notes[this.notes.length - 1].pitch = 15;
  }

  /* ------------------------------- độ chuẩn ------------------------------- */

  get heatAcc() {
    return clamp01((this.inZone - 0.5 * this.burn) / FORGE_HEAT_DUR);
  }

  get hammerAcc() {
    return clamp01((this.hammerSum - STRAY * this.strays) / this.notes.length);
  }

  get quenchAcc() {
    return this.quench ?? 0;
  }

  /** Độ chuẩn tổng 0..100 với những gì đã làm; phần chưa làm tính là trượt. */
  get accuracy() {
    return Math.round(clamp01(0.2 * this.heatAcc + 0.6 * this.hammerAcc + 0.2 * this.quenchAcc) * 100);
  }

  /** Vị trí kim tôi trên thang 0..1. */
  get needle() {
    return clamp01((this.qT - FORGE_Q_LEAD) / FORGE_Q_RUN);
  }

  /* --------------------------------- logic -------------------------------- */

  update(dt: number, inp: MiniInput) {
    this.fx.update(dt);
    this.swing.update(dt);
    this.bannerT += dt;
    this.bramT = Math.max(0, this.bramT - dt);
    this.beatPulse = Math.max(0, this.beatPulse - dt * 5);
    this.pieceBump = Math.max(0, this.pieceBump - dt * 7);
    if (this.done) return;
    this.holding = false;
    switch (this.stage) {
      case "heat":
        this.stepHeat(dt, inp);
        break;
      case "hammer":
        this.stepHammer(dt, inp);
        break;
      case "quench":
        this.stepQuench(dt, inp);
        break;
      default:
        this.endT -= dt;
        this.endAge += dt;
        if (this.endT <= 0) this.done = true;
    }
    this.stepScene(dt);
  }

  private setBanner(text: string, sub: string, color: string = K.goldLight, big = false) {
    this.bannerT = 0;
    this.bannerText = text;
    this.bannerSub = sub;
    this.bannerColor = color;
    this.bannerBig = big;
  }

  private say(text: string, dur = 1.6) {
    this.bramSay = text;
    this.bramT = dur;
  }

  private stepHeat(dt: number, inp: MiniInput) {
    const hold = inp.action;
    this.holding = hold;
    this.vel = damp(this.vel, hold ? HEAT_UP : -HEAT_DOWN, 6, dt);
    this.temp += this.vel * dt;
    if (this.temp <= 0) {
      this.temp = 0;
      this.vel = Math.max(0, this.vel);
    } else if (this.temp >= 1) {
      this.temp = 1;
      this.vel = Math.min(0, this.vel);
    }
    if (hold) {
      const before = Math.floor(this.pump);
      this.pump += dt * 2.2;
      if (Math.floor(this.pump) !== before) {
        this.env.sfx("whoosh", 0.3);
        this.fx.burst(FURNACE_X, FLOOR - 40, { n: 6, kind: "spark", color: ["#ffd76a", "#ff9a4a"], speed: 240, angle: -Math.PI / 2, spread: 1.2, gravity: -40, r: 6, life: 0.7 });
      }
    }
    const from = Math.max(this.heatT, FORGE_HEAT_LEAD);
    this.heatT += dt;
    const span = Math.max(0, Math.min(this.heatT, FORGE_HEAT_LEAD + FORGE_HEAT_DUR) - from);
    const zone = this.temp >= FORGE_ZONE[0] && this.temp <= FORGE_ZONE[1];
    const hot = this.temp >= BURN;
    if (zone) this.inZone += span;
    else if (hot) this.burn += span;
    if (zone && !this.wasZone) {
      this.env.sfx("pickup", 0.4);
      if (!this.zoneSaid) {
        this.zoneSaid = true;
        this.say("Vừa lửa rồi, giữ nhé!");
      }
    }
    if (hot && !this.wasHot) {
      this.env.sfx("hurt", 0.5);
      this.fx.text(FURNACE_X, FLOOR - 190, "QUÁ NÓNG! PHÔI CHÁY XÉM", K.red, 24, 1);
      this.fx.shake(6, 0.25);
      this.say("Nóng quá! Nhả bễ ra!");
    }
    this.wasZone = zone;
    this.wasHot = hot;
    if (this.heatT >= FORGE_HEAT_LEAD + FORGE_HEAT_DUR) {
      this.stage = "hammer";
      this.hT = 0;
      this.env.sfx("upgrade", 0.5);
      this.fx.text(FURNACE_X + 40, FLOOR - 230, `Nung ${Math.round(this.heatAcc * 100)}%`, K.goldLight, 30, 1.4);
      this.setBanner("CÔNG ĐOẠN 2: QUAI BÚA", "Bấm Space hoặc chuột trái khi nốt chạm vạch đe");
      this.say("Theo nhịp búa nào!");
    }
  }

  private stepHammer(dt: number, inp: MiniInput) {
    this.hT += dt;
    const b = Math.floor(this.hT / this.beat);
    if (b !== this.lastBeat) {
      this.lastBeat = b;
      this.beatPulse = 1;
      this.env.sfx("tick", b % 4 === 0 ? 0.42 : 0.26);
    }
    const n = this.notes.length;
    while (this.cursor < n && this.hT - this.notes[this.cursor].t > FORGE_WIN.good) {
      this.judgeNote(this.notes[this.cursor], "miss");
      this.cursor += 1;
    }
    if ((inp.actionP || inp.downP) && this.hT >= HAMMER_GRACE) this.strike();
    if (this.cursor >= n && this.hT >= this.notes[n - 1].t + 0.8) {
      this.stage = "quench";
      this.qT = 0;
      this.env.sfx("upgrade", 0.5);
      this.fx.text(ANVIL_X, ANVIL_TOP - 150, `Quai búa ${Math.round(this.hammerAcc * 100)}%`, K.goldLight, 30, 1.4);
      this.setBanner("CÔNG ĐOẠN 3: TÔI", "Bấm Space khi kim chạy tới vạch xanh");
      this.say("Canh vạch xanh…");
    }
  }

  /** Một nhát búa của người chơi. */
  private strike() {
    this.swing.start();
    const note = this.notes[this.cursor];
    if (!note) return;
    const e = Math.abs(this.hT - note.t);
    if (e <= FORGE_WIN.good) {
      this.judgeNote(note, e <= FORGE_WIN.perfect ? "perfect" : e <= FORGE_WIN.great ? "great" : "good");
      this.cursor += 1;
      return;
    }
    // gõ khi không có nốt nào trong tầm
    this.strays += 1;
    this.streak = 0;
    this.env.sfx("thud", 0.5);
    this.fx.text(ANVIL_X, ANVIL_TOP - 96, "HỤT NHỊP", K.miss, 20, 0.6);
    this.fx.burst(ANVIL_X, ANVIL_TOP - 6, { n: 4, kind: "smoke", color: "#b9a8a0", speed: 90, gravity: -30, r: 8, life: 0.4 });
  }

  private judgeNote(note: ForgeNote, j: Judge) {
    note.judge = j;
    note.at = this.hT;
    this.counts[j] += 1;
    this.hammerSum += VALUE[j];
    if (j === "miss") {
      this.streak = 0;
      this.missRun += 1;
      this.env.sfx("thud", 0.3);
      judgePop(this.fx, 330, 226, j);
      if (this.missRun === 2) this.say("Bình tĩnh, nghe nhịp!");
      return;
    }
    this.missRun = 0;
    this.streak += 1;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    this.pieceBump = 1;
    this.env.sfx("clink", j === "perfect" ? 0.6 : 0.45);
    this.env.note(note.pitch, 0.22, j === "perfect" ? 0.15 : j === "great" ? 0.12 : 0.09);
    judgePop(this.fx, 330, 226, j);
    const hot = j === "perfect";
    this.fx.burst(ANVIL_X, ANVIL_TOP - 12, {
      n: hot ? 16 : j === "great" ? 10 : 6, kind: "spark", color: ["#ffe9a0", "#ff9a4a", "#ffffff"], speed: hot ? 420 : 300,
      angle: -Math.PI / 2, spread: 2.4, gravity: 700, r: hot ? 9 : 7, life: 0.6,
    });
    if (hot) this.fx.ring(ANVIL_X, ANVIL_TOP - 12, K.goldLight, 12, 80, 0.26, 5);
    this.fx.shake(hot ? 4 : 2, 0.1);
    if (this.streak === 8) this.say("Đều tay lắm!");
    else if (this.streak === 16) this.say("Tay nghề đấy!");
    else if (this.streak === 26) this.say("Không trượt nhịp nào!");
  }

  private stepQuench(dt: number, inp: MiniInput) {
    this.qT += dt;
    if (this.quench === null) {
      if (this.qT >= FORGE_Q_LEAD && (inp.actionP || inp.downP)) this.dunk(this.needle);
      else if (this.qT >= FORGE_Q_LEAD + FORGE_Q_RUN + Q_TAIL) this.dunk(null);
      return;
    }
    this.qAfter += dt;
    this.steamT -= dt;
    if (this.steamT <= 0 && this.qAfter < 0.9) {
      this.steamT = 0.1;
      this.fx.burst(BARREL_X + Math.sin(this.qAfter * 47) * 30, BARREL_Y - 104, { n: 2, kind: "smoke", color: ["#ffffff", "#dfeaf5"], speed: 120, angle: -Math.PI / 2, spread: 0.8, gravity: -150, r: 20, life: 1.2 });
    }
    if (this.qAfter >= 1.2) this.toEnd();
  }

  /** Nhúng phôi vào nước. `pos` = null nghĩa là để nguội mất, tính là trượt. */
  private dunk(pos: number | null) {
    let acc = 0;
    if (pos !== null) {
      const err = Math.abs(pos - this.green);
      acc = err <= Q_PERF ? 1 : clamp01(1 - (err - Q_PERF) / Q_FALL);
      this.quenchAt = pos;
    } else this.quenchAt = 1;
    this.quench = acc;
    const j: Judge = acc >= 0.999 ? "perfect" : acc >= 0.7 ? "great" : acc >= 0.35 ? "good" : "miss";
    judgePop(this.fx, STAGE_W / 2, 236, j);
    if (pos === null) {
      this.env.sfx("fail", 0.6);
      this.fx.text(BARREL_X, BARREL_Y - 240, "NGUỘI MẤT RỒI!", K.miss, 26, 1.1);
      return;
    }
    this.env.sfx("splash", 0.8);
    this.env.sfx("freeze", 0.4);
    if (j === "perfect") this.env.note(15, 0.4, 0.14);
    this.fx.burst(BARREL_X, BARREL_Y - 100, { n: 30, kind: "smoke", color: ["#ffffff", "#dfeaf5"], speed: 260, angle: -Math.PI / 2, spread: 1.5, gravity: -170, r: 24, life: 1.5 });
    this.fx.burst(BARREL_X, BARREL_Y - 100, { n: 14, kind: "drop", color: ["#8fd3f0", "#dff3ff"], speed: 380, angle: -Math.PI / 2, spread: 1.6, gravity: 900, r: 7 });
    this.fx.ring(BARREL_X, BARREL_Y - 100, "#dff3ff", 20, 130, 0.4, 6);
    this.fx.shake(6, 0.2);
  }

  private toEnd() {
    this.stage = "end";
    this.endT = 2.6;
    this.endAge = 0;
    const acc = this.accuracy;
    const q = forgeQuality(acc) as 0 | 1 | 2 | 3;
    this.setBanner(`CHẤT LƯỢNG: ${FORGE_QUALITY[q].toUpperCase()}`, `${this.recipe.name} · Độ chuẩn ${acc}/100`, QUALITY_COLOR[q], true);
    this.env.sfx(q >= 2 ? "fanfare" : acc >= 40 ? "upgrade" : "fail", 0.8);
    this.say(["Tạm được, rèn thêm nhé!", "Khá lắm!", "Tuyệt hảo!", "Hoàn mỹ! Ta phục rồi!"][q], 2.4);
    if (q >= 1) {
      this.fx.burst(STAGE_W / 2, 330, { n: 12 + q * 8, kind: "star", color: [QUALITY_COLOR[q], "#ffffff"], speed: 420, gravity: 300, r: 10, life: 1.2 });
      this.fx.flash("#fff3b0", 0.2 + q * 0.08);
    }
  }

  /** Kết thúc sớm: mọi phần chưa làm tính là trượt, chốt ngay. */
  finishEarly() {
    if (this.done) return;
    this.stage = "end";
    this.endT = 0;
    this.done = true;
  }

  outcome(): MiniOutcome {
    const acc = this.accuracy;
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    return {
      score: acc,
      success: acc >= 40,
      stats: [
        { label: "Nung", value: pct(this.heatAcc) },
        { label: "Quai búa", value: pct(this.hammerAcc) },
        { label: "Tôi", value: pct(this.quenchAcc) },
        { label: "Nốt Hoàn Hảo", value: `${this.counts.perfect}/${this.notes.length}` },
        { label: "Chuỗi dài nhất", value: String(this.bestStreak) },
      ],
      detail: {
        recipe: this.recipe.id, quality: forgeQuality(acc),
        heat: Math.round(this.heatAcc * 100), hammer: Math.round(this.hammerAcc * 100), quench: Math.round(this.quenchAcc * 100),
      },
    };
  }

  /** Vị trí phôi, độ nóng, bễ và chỗ đứng của nhân vật: chỉ là diễn hoạt, không ảnh hưởng điểm. */
  private stepScene(dt: number) {
    this.squeeze = damp(this.squeeze, this.holding ? 0.5 - 0.5 * Math.cos(this.pump * TAU) : 0, 14, dt);
    let tx = FURNACE_X;
    let ty = FLOOR - 26;
    let glow = this.temp;
    if (this.stage === "hammer") {
      tx = ANVIL_X - 4;
      ty = ANVIL_TOP - 14;
      glow = 0.78;
    } else if (this.stage === "quench") {
      tx = BARREL_X;
      ty = this.quench === null ? BARREL_Y - 196 : BARREL_Y - 70;
      glow = this.quench === null ? 1 - this.needle * 0.9 : 0;
    } else if (this.stage === "end") {
      tx = STAGE_W / 2;
      ty = 330;
      glow = 0;
    }
    this.px = damp(this.px, tx, 7, dt);
    this.py = damp(this.py, ty, 7, dt);
    this.heroX = damp(this.heroX, HERO_X[this.stage], 5, dt);
    this.glow = damp(this.glow, glow, 6, dt);
  }

  /* ---------------------------------- vẽ ---------------------------------- */

  render(ctx: Ctx, view: MiniView, time: number) {
    const fx = this.fx;
    ctx.save();
    ctx.translate(fx.ox, fx.oy);
    const heat = this.stage === "heat" ? this.temp : 0.5 + 0.08 * Math.sin(time * 3);
    this.paintBackdrop(ctx, view, time, heat);
    this.drawFurnace(ctx, view, time, heat);
    this.drawBellows(ctx);
    const under = this.stage === "quench" && this.quench !== null;
    if (under) this.drawPiece(ctx, time);
    this.drawBarrel(ctx, time);
    this.drawBram(ctx, time);
    this.drawAnvil(ctx);
    this.drawSmith(ctx, time);
    if (!under) this.drawPiece(ctx, time);
    fx.draw(ctx);
    ctx.restore();

    if (this.stage === "heat") this.drawThermo(ctx, time);
    else if (this.stage === "hammer") this.drawTrack(ctx);
    else if (this.stage === "quench") this.drawQuenchBar(ctx, time);

    const idx = this.stage === "heat" ? 1 : this.stage === "hammer" ? 2 : 3;
    const judged = this.cursor;
    hudTop(ctx, view, time, {
      scoreLabel: "ĐỘ CHUẨN", score: this.accuracy,
      combo: this.stage === "hammer" ? this.streak : undefined,
      right: this.stage === "hammer" ? `Nốt ${judged}/${this.notes.length}` : `${idx}/3 · ${STAGE_NAME[this.stage]}`,
      rightSub: this.recipe.name,
    });
    if (this.stage !== "end") {
      const hint: [string, string][] = this.stage === "heat" ? [["Giữ Space", "Thổi bễ giữ nhiệt"]]
        : this.stage === "hammer" ? [["Space / Chuột", "Quai búa đúng nhịp"]] : [["Space", "Nhúng nước"]];
      hints(ctx, STAGE_W / 2, Math.min(view.bottom, STAGE_H) - 30, hint);
    }
    // banner công đoạn 1 lệch sang phải và lên cao để không đè nhiệt kế và chữ "BẮT ĐẦU!" của host
    const first = this.stage === "heat";
    ctx.save();
    ctx.translate(first ? 160 : 0, 0);
    banner(ctx, this.bannerText, this.bannerT / (this.bannerBig ? 2.6 : 1.7), {
      y: this.bannerBig ? 200 : first ? 214 : 286, size: this.bannerBig ? 62 : 46, color: this.bannerColor, sub: this.bannerSub || undefined,
    });
    ctx.restore();
    paintVignette(ctx, view, 0.5);
    fx.drawFlash(ctx, view);
  }

  private paintBackdrop(ctx: Ctx, view: MiniView, time: number, heat: number) {
    // tường đá ấm của xưởng rèn ban đêm
    paintSky(ctx, view, [[0, "#2a1e36"], [0.55, "#47303f"], [1, "#6a4048"]], view.top, FLOOR);
    ctx.strokeStyle = "rgba(28,14,28,0.26)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    let row = 0;
    for (let y = FLOOR - 44; y > view.top - 60; y -= 58) {
      ctx.moveTo(view.left - 10, y);
      ctx.lineTo(view.right + 10, y);
      const off = (row % 2) * 66;
      for (let x = Math.floor(view.left / 132) * 132 + off; x < view.right + 20; x += 132) {
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 58);
      }
      row += 1;
    }
    ctx.stroke();
    this.drawWindow(ctx, time);
    // xà gỗ treo dụng cụ
    roundRectPath(ctx, 520, 250, 392, 14, 6);
    ink(ctx, "#7a4a34", 3);
    this.drawTools(ctx);
    // đèn lồng
    const lx = 952;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(lx, view.top - 10);
    ctx.lineTo(lx, 232);
    ctx.stroke();
    roundRectPath(ctx, lx - 16, 230, 32, 42, 9);
    ink(ctx, "#ffd76a", 3);
    roundRectPath(ctx, lx - 19, 224, 38, 9, 4);
    ink(ctx, "#7a4a34", 2.4);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, lx, 252, 120 + Math.sin(time * 7) * 6, "#ffc45a", 0.4);
    ctx.restore();
    // sàn đá
    paintGround(ctx, view, FLOOR, "#6a4a52", "#38253a", "#8a6462");
    ctx.strokeStyle = "rgba(28,14,28,0.22)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 1; i < 4; i++) {
      const y = FLOOR + i * i * 16;
      ctx.moveTo(view.left - 10, y);
      ctx.lineTo(view.right + 10, y);
    }
    for (let x = Math.floor(view.left / 180) * 180; x < view.right + 180; x += 180) {
      ctx.moveTo(x, FLOOR);
      ctx.lineTo(x + (x - STAGE_W / 2) * 0.36, Math.max(view.bottom, STAGE_H) + 10);
    }
    ctx.stroke();
    // ánh lửa hắt lên tường và sàn
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, FURNACE_X, FLOOR - 70, 360 + heat * 190, "#ff8a3a", 0.24 + 0.3 * heat);
    drawGlow(ctx, FURNACE_X + 60, FLOOR + 50, 480, "#ff9a4a", 0.16 + 0.2 * heat, 0.3);
    ctx.restore();
    paintMotes(ctx, view, time, 16, "#ffb45a", 9);
  }

  /** Cửa sổ vòm nhìn ra trời đêm có trăng. */
  private drawWindow(ctx: Ctx, time: number) {
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(1004, 336);
      ctx.lineTo(1004, 214);
      ctx.quadraticCurveTo(1004, 136, 1090, 136);
      ctx.quadraticCurveTo(1176, 136, 1176, 214);
      ctx.lineTo(1176, 336);
      ctx.closePath();
    };
    ctx.save();
    path();
    ctx.clip();
    const g = ctx.createLinearGradient(0, 136, 0, 336);
    g.addColorStop(0, "#1a2250");
    g.addColorStop(1, "#44488a");
    ctx.fillStyle = g;
    ctx.fillRect(1000, 130, 180, 210);
    for (let i = 0; i < 9; i++) {
      ctx.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(time * (0.7 + hash(i) * 1.4) + i));
      sparkle(ctx, 1012 + hash(i * 3.1) * 156, 150 + hash(i * 7.7) * 150, 2 + hash(i + 9) * 3, "#ffffff", 0);
    }
    ctx.globalAlpha = 1;
    paintMoon(ctx, 1128, 198, 20);
    ctx.fillStyle = "#2a2a52";
    ctx.beginPath();
    ctx.moveTo(1000, 340);
    ctx.lineTo(1000, 312);
    ctx.quadraticCurveTo(1050, 276, 1100, 306);
    ctx.quadraticCurveTo(1140, 286, 1180, 310);
    ctx.lineTo(1180, 340);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    path();
    ink(ctx, null, 9, "#7a4a34");
    ctx.strokeStyle = "#7a4a34";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(1090, 138);
    ctx.lineTo(1090, 336);
    ctx.moveTo(1006, 232);
    ctx.lineTo(1174, 232);
    ctx.stroke();
    roundRectPath(ctx, 990, 332, 200, 14, 6);
    ink(ctx, "#9a6a48", 3);
  }

  /** Kìm, búa, móng ngựa, giũa treo trên xà. */
  private drawTools(ctx: Ctx) {
    const steel = "#aab4c8";
    const hook = (x: number) => {
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, 262);
      ctx.lineTo(x, 276);
      ctx.stroke();
    };
    // kìm
    hook(574);
    for (const s of [-1, 1]) {
      ctx.save();
      ctx.translate(574, 296);
      ctx.rotate(s * 0.16);
      roundRectPath(ctx, -3, -22, 6, 84, 3);
      ink(ctx, steel, 2.4);
      ctx.restore();
    }
    ellipsePath(ctx, 574, 300, 5, 5);
    ink(ctx, "#8a8f9c", 2);
    // búa
    hook(668);
    roundRectPath(ctx, 664, 276, 8, 76, 4);
    ink(ctx, "#a8703f", 2.4);
    roundRectPath(ctx, 648, 338, 40, 22, 5);
    ink(ctx, steel, 2.8);
    // móng ngựa
    hook(762);
    ctx.beginPath();
    ctx.arc(762, 304, 22, Math.PI * 0.82, Math.PI * 2.18);
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 14;
    ctx.lineCap = "round";
    ctx.stroke();
    ctx.strokeStyle = steel;
    ctx.lineWidth = 8.5;
    ctx.stroke();
    // giũa
    hook(852);
    roundRectPath(ctx, 847, 276, 10, 22, 4);
    ink(ctx, "#a8703f", 2.4);
    roundRectPath(ctx, 848.5, 296, 7, 62, 3);
    ink(ctx, steel, 2.2);
  }

  private drawFurnace(ctx: Ctx, view: MiniView, time: number, heat: number) {
    const x = FURNACE_X;
    // ống khói chạy lên quá mép trên
    ctx.beginPath();
    ctx.rect(x - 46, view.top - 12, 92, 252 - view.top);
    ink(ctx, "#5a3a46", 4);
    // thân lò gạch
    ctx.beginPath();
    ctx.moveTo(x - 150, FLOOR + 8);
    ctx.lineTo(x - 150, 336);
    ctx.quadraticCurveTo(x - 150, 232, x, 228);
    ctx.quadraticCurveTo(x + 150, 232, x + 150, 336);
    ctx.lineTo(x + 150, FLOOR + 8);
    ctx.closePath();
    ink(ctx, "#8a5652", 4);
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = "rgba(50,24,30,0.34)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let r = 0; r < 9; r++) {
      const y = 250 + r * 36;
      ctx.moveTo(x - 160, y);
      ctx.lineTo(x + 160, y);
      for (let bx = x - 160 + (r % 2) * 32; bx < x + 160; bx += 64) {
        ctx.moveTo(bx, y);
        ctx.lineTo(bx, y + 36);
      }
    }
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ellipsePath(ctx, x - 60, 290, 70, 40, -0.4);
    ctx.fill();
    ctx.restore();
    // miệng lò
    const mouth = () => {
      ctx.beginPath();
      ctx.moveTo(x - 68, FLOOR + 4);
      ctx.lineTo(x - 68, 452);
      ctx.quadraticCurveTo(x - 68, 392, x, 390);
      ctx.quadraticCurveTo(x + 68, 392, x + 68, 452);
      ctx.lineTo(x + 68, FLOOR + 4);
      ctx.closePath();
    };
    mouth();
    ctx.fillStyle = "#2a1420";
    ctx.fill();
    ctx.save();
    mouth();
    ctx.clip();
    // lửa phập phồng theo nhiệt
    const H = 34 + heat * 124;
    const flame = (cx: number, w: number, h: number, col: string, ph: number) => {
      const sway = Math.sin(time * 9 + ph) * w * 0.35;
      const hh = h * (0.86 + 0.14 * Math.sin(time * 13 + ph * 2));
      ctx.beginPath();
      ctx.moveTo(cx - w, FLOOR + 6);
      ctx.quadraticCurveTo(cx - w * 1.15, FLOOR - hh * 0.5, cx + sway, FLOOR - hh);
      ctx.quadraticCurveTo(cx + w * 1.15, FLOOR - hh * 0.5, cx + w, FLOOR + 6);
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
    };
    flame(x - 30, 30, H * 0.8, "#ff6a3a", 0);
    flame(x + 30, 30, H * 0.86, "#ff6a3a", 2.1);
    flame(x, 40, H, "#ff8a3a", 1.1);
    flame(x - 14, 24, H * 0.7, "#ffb347", 3.2);
    flame(x + 16, 22, H * 0.62, "#ffb347", 4.4);
    flame(x, 16, H * 0.46, "#fff0a8", 5.1);
    ctx.fillStyle = "#3a1c22";
    ctx.fillRect(x - 70, FLOOR - 8, 140, 16);
    ctx.restore();
    mouth();
    ink(ctx, null, 9, "#b98a7a");
    mouth();
    ink(ctx, null, 3, OUTLINE);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, x, FLOOR - 50, 110 + heat * 150, "#ffb347", 0.3 + 0.5 * heat);
    ctx.restore();
  }

  /** Ống bễ: tấm gỗ trên ép xuống khi thổi. */
  private drawBellows(ctx: Ctx) {
    const open = lerp(62, 16, this.squeeze);
    ctx.save();
    ctx.translate(432, FLOOR + 30);
    ctx.fillStyle = "rgba(20,10,24,0.3)";
    ellipsePath(ctx, 10, 6, 96, 12);
    ctx.fill();
    roundRectPath(ctx, -104, -18, 44, 10, 4);
    ink(ctx, "#8a8f9c", 2.6);
    roundRectPath(ctx, -70, -10, 150, 14, 6);
    ink(ctx, "#9a6a48", 3);
    ctx.beginPath();
    ctx.moveTo(-64, -10);
    ctx.lineTo(76, -12 - open);
    ctx.lineTo(76, -10);
    ctx.closePath();
    ink(ctx, "#7a4a34", 3);
    ctx.strokeStyle = alpha(OUTLINE, 0.5);
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 1; i <= 4; i++) {
      const u = i / 5;
      ctx.moveTo(lerp(-64, 76, u), -10);
      ctx.lineTo(lerp(-64, 76, u), -10 - (open + 2) * u);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-70, -12);
    ctx.lineTo(82, -14 - open);
    ctx.lineTo(82, -26 - open);
    ctx.lineTo(-70, -22);
    ctx.closePath();
    ink(ctx, "#b98352", 3);
    roundRectPath(ctx, 78, -30 - open, 50, 10, 5);
    ink(ctx, "#c99a62", 2.6);
    ctx.restore();
  }

  private drawAnvil(ctx: Ctx) {
    const x = ANVIL_X;
    const y = ANVIL_TOP + 96;
    ctx.fillStyle = "rgba(20,10,24,0.32)";
    ellipsePath(ctx, x, y + 22, 92, 14);
    ctx.fill();
    roundRectPath(ctx, x - 54, y - 26, 108, 50, 12);
    ink(ctx, "#9a6a48", 3.4);
    ctx.strokeStyle = alpha(OUTLINE, 0.35);
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const dx of [-28, 0, 26]) {
      ctx.moveTo(x + dx, y - 18);
      ctx.lineTo(x + dx + 3, y + 16);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 72, y - 96);
    ctx.lineTo(x + 50, y - 96);
    ctx.quadraticCurveTo(x + 98, y - 95, x + 108, y - 80);
    ctx.lineTo(x + 40, y - 72);
    ctx.lineTo(x + 26, y - 46);
    ctx.lineTo(x + 46, y - 22);
    ctx.lineTo(x - 46, y - 22);
    ctx.lineTo(x - 26, y - 46);
    ctx.lineTo(x - 40, y - 72);
    ctx.lineTo(x - 72, y - 76);
    ctx.closePath();
    ink(ctx, "#6f7890", 4);
    ctx.fillStyle = mix("#aab4c8", "#ffe9a0", this.beatPulse * 0.5);
    roundRectPath(ctx, x - 66, y - 93, 114, 6, 3);
    ctx.fill();
  }

  private drawBarrel(ctx: Ctx, time: number) {
    const x = BARREL_X;
    const y = BARREL_Y;
    ctx.fillStyle = "rgba(20,10,24,0.32)";
    ellipsePath(ctx, x, y + 2, 74, 13);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - 60, y - 100);
    ctx.quadraticCurveTo(x - 74, y - 50, x - 58, y);
    ctx.lineTo(x + 58, y);
    ctx.quadraticCurveTo(x + 74, y - 50, x + 60, y - 100);
    ctx.closePath();
    ink(ctx, "#9a6a48", 4);
    ctx.strokeStyle = alpha(OUTLINE, 0.35);
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const dx of [-36, -12, 12, 36]) {
      ctx.moveTo(x + dx, y - 96);
      ctx.quadraticCurveTo(x + dx * 1.16, y - 50, x + dx, y - 2);
    }
    ctx.stroke();
    for (const dy of [-78, -24]) {
      ctx.beginPath();
      ctx.moveTo(x - 66, y + dy);
      ctx.quadraticCurveTo(x, y + dy + 10, x + 66, y + dy);
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 11;
      ctx.lineCap = "butt";
      ctx.stroke();
      ctx.strokeStyle = "#8a8f9c";
      ctx.lineWidth = 6;
      ctx.stroke();
    }
    ellipsePath(ctx, x, y - 100, 60, 15);
    ink(ctx, "#5bb6d6", 3.4);
    ctx.strokeStyle = "rgba(255,255,255,0.6)";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      const u = (time * 0.5 + i / 3) % 1;
      ctx.globalAlpha = Math.sin(u * Math.PI) * 0.8;
      ctx.beginPath();
      ctx.ellipse(x + (i - 1) * 16, y - 100, 10 + u * 28, 2.5 + u * 6, 0, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /** Thợ rèn Bram đứng cổ vũ, có bong bóng lời thoại ngắn. */
  private drawBram(ctx: Ctx, time: number) {
    const x = 1136;
    const y = 612;
    const q = forgeQuality(this.accuracy);
    const anim = this.stage === "end" && q >= 2 ? "victory" : this.bramT > 0 ? "emote" : "idle";
    drawChibi(ctx, { x, y, scale: 2.7, angle: Math.PI - 0.7, pose: poseFor(anim, 0, time, null, false), look: BRAM_LOOK, outfit: BRAM_OUTFIT, time });
    label(ctx, "Bram", x, y + 22, { size: 14, color: "#fff6e0", lw: 3 });
    if (this.bramT > 0 && this.bramSay) {
      const w = measure(ctx, this.bramSay, 17, 700) + 30;
      const bx = Math.min(x - w / 2, STAGE_W - w - 16);
      ctx.globalAlpha = clamp01(this.bramT / 0.25);
      panel(ctx, bx, y - 286, w, 40, { r: 14, shadow: 4, lw: 3 });
      label(ctx, this.bramSay, bx + w / 2, y - 265, { size: 17, color: OUTLINE, lw: 0, weight: 700 });
      ctx.globalAlpha = 1;
    }
  }

  private drawSmith(ctx: Ctx, time: number) {
    const y = 604;
    const x = this.heroX;
    const target = HERO_X[this.stage];
    const moving = Math.abs(target - x) > 8;
    if (moving) {
      drawHero(ctx, this.env, x, y, { scale: 2.4, angle: target > x ? 0.3 : Math.PI - 0.3, time, anim: "run", tool: this.stage === "hammer" ? "hammer" : null });
      return;
    }
    if (this.stage === "heat") {
      // đứng cạnh bễ, nhún người ép tay bễ
      drawHero(ctx, this.env, x, y, { scale: 2.4, angle: Math.PI - 0.45, time, anim: this.holding ? "chop" : "idle", u: this.pump % 1 });
      return;
    }
    if (this.stage === "hammer") {
      drawHero(ctx, this.env, x, y, {
        scale: 2.4, angle: 0.3, time, tool: "hammer", anim: this.swing.active ? "chop" : "idle", u: this.swing.u,
        face: this.streak >= 10 ? "happy" : undefined,
      });
      return;
    }
    if (this.stage === "quench" && this.quench === null) {
      // cặp phôi bằng kìm, giơ trên thùng nước
      drawHero(ctx, this.env, x, y, { scale: 2.4, angle: 0.3, time, anim: "idle", probe: this.probe, face: "focus" });
      ctx.lineCap = "round";
      for (const d of [-5, 5]) {
        ctx.beginPath();
        ctx.moveTo(this.probe.rx, this.probe.ry);
        ctx.lineTo(this.px - 36, this.py + d);
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 8;
        ctx.stroke();
        ctx.strokeStyle = "#8a8f9c";
        ctx.lineWidth = 4;
        ctx.stroke();
      }
      return;
    }
    const good = this.stage === "end" && this.accuracy >= 40;
    drawHero(ctx, this.env, x, y, { scale: 2.4, angle: this.stage === "end" ? 1.1 : 0.3, time, anim: good ? "victory" : "idle" });
  }

  /** Phôi: từ thỏi thép đổi hình dần thành món đang rèn theo tiến độ quai búa. */
  private drawPiece(ctx: Ctx, time: number) {
    const done = this.stage === "end";
    const prog = this.stage === "heat" ? 0 : clamp01(this.cursor / this.notes.length);
    const cold = this.stage === "end" || (this.stage === "quench" && this.quench !== null);
    const g = this.glow;
    const steel = this.shape === "stone" ? "#9fe8ff" : this.shape === "bow" || this.shape === "staff" ? "#d9a66e" : "#c8d2e2";
    const fill = cold ? mix(steel, hotColor(g), clamp01(g * 2)) : hotColor(g);
    const edge = cold ? OUTLINE : mix(OUTLINE, "#a8402a", clamp01(g) * 0.6);
    const s = done ? 1.2 + 0.7 * ease.outBack(clamp01(this.endAge / 0.5)) : 1;
    ctx.save();
    ctx.translate(this.px, this.py + (done ? Math.sin(time * 2.4) * 6 : 0));
    if (!cold || g > 0.05) {
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, 0, 0, 70 + g * 70, "#ff9a4a", 0.2 + 0.5 * g);
      ctx.globalCompositeOperation = "source-over";
    }
    if (done) {
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, 0, 0, 190, QUALITY_COLOR[forgeQuality(this.accuracy)], 0.5);
      ctx.globalCompositeOperation = "source-over";
    }
    ctx.scale(s * (1 + this.pieceBump * 0.14), s * (1 - this.pieceBump * 0.14));
    const k = smooth(prog);
    const ga = ctx.globalAlpha;
    if (k < 1) {
      ctx.globalAlpha = ga * (1 - k);
      roundRectPath(ctx, -44 - k * 16, -13 + k * 4, 88 + k * 32, 26 - k * 8, 8);
      ink(ctx, fill, 3, edge);
      ctx.fillStyle = "rgba(255,255,255,0.3)";
      roundRectPath(ctx, -36, -9, 60, 5, 2.5);
      ctx.fill();
    }
    if (k > 0) {
      ctx.globalAlpha = ga * k;
      ctx.save();
      ctx.scale(0.72 + 0.28 * k, 0.72 + 0.28 * k);
      drawItemShape(ctx, this.shape, fill, edge, lighten(fill, 0.5));
      ctx.restore();
    }
    ctx.globalAlpha = ga;
    if (done) {
      for (let i = 0; i < 5; i++) {
        const a = time * 1.6 + (i * TAU) / 5;
        sparkle(ctx, Math.cos(a) * 62, Math.sin(a) * 40, 5 + 3 * Math.sin(time * 6 + i), "#ffffff", a);
      }
    }
    ctx.restore();
  }

  /** Nhiệt kế dọc cạnh lò: vùng vàng ở giữa, vùng đỏ trên cùng là cháy xém. */
  private drawThermo(ctx: Ctx, time: number) {
    const x = 392;
    const y0 = 150;
    const h = 290;
    const w = 38;
    const yAt = (v: number) => y0 + h * (1 - v);
    darkPanel(ctx, x - 22, y0 - 44, 178, h + 88, 18);
    label(ctx, "NHIỆT LÒ", x + 67, y0 - 22, { size: 15, color: "#f3dcc0", lw: 0, weight: 700 });
    roundRectPath(ctx, x - 3, y0 - 3, w + 6, h + 6, 12);
    ctx.fillStyle = OUTLINE;
    ctx.fill();
    ctx.save();
    roundRectPath(ctx, x, y0, w, h, 10);
    ctx.clip();
    ctx.fillStyle = "#4a3040";
    ctx.fillRect(x, y0, w, h);
    ctx.fillStyle = "rgba(255,90,90,0.55)";
    ctx.fillRect(x, y0, w, yAt(BURN) - y0);
    const inZone = this.temp >= FORGE_ZONE[0] && this.temp <= FORGE_ZONE[1];
    ctx.fillStyle = alpha("#ffd76a", inZone ? 0.75 + 0.2 * Math.sin(time * 10) : 0.5);
    ctx.fillRect(x, yAt(FORGE_ZONE[1]), w, yAt(FORGE_ZONE[0]) - yAt(FORGE_ZONE[1]));
    ctx.fillStyle = hotColor(this.temp);
    ctx.fillRect(x + 11, yAt(this.temp), w - 22, h);
    ctx.restore();
    const ny = yAt(this.temp);
    ctx.beginPath();
    ctx.moveTo(x + w + 4, ny);
    ctx.lineTo(x + w + 24, ny - 12);
    ctx.lineTo(x + w + 24, ny + 12);
    ctx.closePath();
    ink(ctx, inZone ? K.goldLight : this.temp >= BURN ? K.red : K.cream, 3);
    const zy = (yAt(FORGE_ZONE[0]) + yAt(FORGE_ZONE[1])) / 2;
    label(ctx, "VỪA LỬA", x + w + 70, zy, { size: 15, color: K.goldLight, lw: 3.4 });
    label(ctx, "CHÁY XÉM", x + w + 72, y0 + 12, { size: 13, color: K.miss, lw: 3.2 });
    const scored = clamp01((this.heatT - FORGE_HEAT_LEAD) / FORGE_HEAT_DUR);
    label(ctx, scored > 0 ? `Giữ lửa ${Math.round(this.heatAcc * 100)}%` : "Làm nóng lò…", x + 67, y0 + h + 12, { size: 14, color: K.cream, lw: 3 });
    // thời gian nung còn lại
    meter(ctx, x - 6, y0 + h + 27, 146, 8, 1 - scored, { color: K.gold });
  }

  /** Đường nhịp: nốt than hồng chạy từ phải sang vạch đe bên trái. */
  private drawTrack(ctx: Ctx) {
    const x0 = 230;
    const w = 920;
    const y = 104;
    const h = 92;
    const hitX = 330;
    const cy = y + h / 2;
    const pps = PX_BEAT / this.beat;
    darkPanel(ctx, x0, y, w, h, 24);
    ctx.save();
    roundRectPath(ctx, x0 + 4, y + 4, w - 8, h - 8, 20);
    ctx.clip();
    const b0 = Math.floor(this.hT / this.beat);
    for (let b = b0; b < b0 + 8; b++) {
      const x = hitX + (b * this.beat - this.hT) * pps;
      if (x < hitX) continue;
      ctx.fillStyle = `rgba(255,246,224,${b % 4 === 0 ? 0.3 : 0.13})`;
      ctx.fillRect(x - 1.5, y + 10, 3, h - 20);
    }
    for (const n of this.notes) {
      const x = hitX + (n.t - this.hT) * pps;
      if (x > x0 + w + 30) break;
      if (n.judge && n.judge !== "miss") {
        const age = (this.hT - n.at) / 0.22;
        if (age < 1) {
          ctx.beginPath();
          ctx.arc(hitX, cy, 22 + age * 26, 0, TAU);
          ctx.strokeStyle = alpha(JUDGE_COLOR[n.judge], 1 - age);
          ctx.lineWidth = 6 * (1 - age) + 1;
          ctx.stroke();
        }
        continue;
      }
      if (x < x0 - 30) continue;
      const missed = n.judge === "miss";
      if (!missed) {
        ctx.globalCompositeOperation = "lighter";
        drawGlow(ctx, x, cy, 40, "#ff9a4a", 0.7);
        ctx.globalCompositeOperation = "source-over";
      }
      ctx.globalAlpha = missed ? 0.4 : 1;
      ellipsePath(ctx, x, cy, 20, 20);
      ink(ctx, missed ? "#7a6a6a" : "#ffb347", 3.4);
      ellipsePath(ctx, x, cy, 11, 11);
      ctx.fillStyle = missed ? "#5a4a4a" : "#ffe9a0";
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    // vạch đe
    const r = 23 + this.beatPulse * 5;
    ctx.beginPath();
    ctx.arc(hitX, cy, r, 0, TAU);
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 9;
    ctx.stroke();
    ctx.strokeStyle = mix("#fff6e0", "#ffe58a", this.beatPulse);
    ctx.lineWidth = 5;
    ctx.stroke();
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(hitX - 9, cy + s * (h / 2 - 2));
      ctx.lineTo(hitX + 9, cy + s * (h / 2 - 2));
      ctx.lineTo(hitX, cy + s * (h / 2 - 14));
      ctx.closePath();
      ink(ctx, K.goldLight, 2.6);
    }
    const first = this.notes[0].t;
    if (this.hT < first - this.beat * 0.4) {
      const left = Math.ceil((first - this.hT) / this.beat);
      label(ctx, left <= 4 ? String(left) : "", hitX, cy + 1, { size: 26, color: K.goldLight });
    }
  }

  /** Thang màu nguội dần: kim chạy từ trắng nóng sang đỏ sẫm, vạch xanh là lúc nhúng. */
  private drawQuenchBar(ctx: Ctx, time: number) {
    const x0 = 290;
    const w = 700;
    const y = 106;
    darkPanel(ctx, x0, y, w, 96, 22);
    const bx = x0 + 34;
    const bw = w - 68;
    const by = y + 44;
    const bh = 28;
    label(ctx, "TÔI THÉP", bx, y + 22, { size: 15, align: "left", color: "#f3dcc0", lw: 0, weight: 700 });
    label(ctx, "Trắng nóng", bx + 110, y + 22, { size: 13, align: "left", color: "#fff6c8", lw: 0, weight: 700 });
    label(ctx, "Nguội", bx + bw, y + 22, { size: 13, align: "right", color: "#c9a8a8", lw: 0, weight: 700 });
    roundRectPath(ctx, bx - 3, by - 3, bw + 6, bh + 6, 12);
    ctx.fillStyle = OUTLINE;
    ctx.fill();
    ctx.save();
    roundRectPath(ctx, bx, by, bw, bh, 10);
    ctx.clip();
    const g = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    g.addColorStop(0, "#fff6c8");
    g.addColorStop(0.28, "#ffd76a");
    g.addColorStop(0.55, "#ff8a3a");
    g.addColorStop(0.8, "#d0483a");
    g.addColorStop(1, "#5a3040");
    ctx.fillStyle = g;
    ctx.fillRect(bx, by, bw, bh);
    // vùng xanh: lõi trọn điểm + viền nhạt còn điểm cao
    const gx = bx + this.green * bw;
    ctx.fillStyle = "rgba(124,240,160,0.4)";
    ctx.fillRect(gx - (Q_PERF + Q_FALL * 0.3) * bw, by, (Q_PERF + Q_FALL * 0.3) * 2 * bw, bh);
    ctx.fillStyle = "#7cf0a0";
    ctx.fillRect(gx - Q_PERF * bw, by, Q_PERF * 2 * bw, bh);
    ctx.restore();
    label(ctx, "NHÚNG!", gx, by + bh + 14, { size: 14, color: "#7cf0a0", lw: 3.2 });
    const pos = this.quench === null ? this.needle : this.quenchAt;
    const nx = bx + pos * bw;
    const bob = this.quench === null ? Math.sin(time * 18) * 1.5 : 0;
    ctx.beginPath();
    ctx.moveTo(nx, by + 2 + bob);
    ctx.lineTo(nx - 12, by - 16 + bob);
    ctx.lineTo(nx + 12, by - 16 + bob);
    ctx.closePath();
    ink(ctx, "#ffffff", 3);
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(nx - 2.5, by, 5, bh);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(nx - 1, by + 1, 2, bh - 2);
  }
}

/** Hình dáng món đồ đang rèn, vẽ quanh gốc toạ độ trong khung khoảng 150×80. */
function drawItemShape(ctx: Ctx, shape: Shape, fill: string, edge: string, shine: string) {
  const I = () => ink(ctx, fill, 3, edge);
  const hi = (x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = alpha(shine, 0.7);
    roundRectPath(ctx, x, y, w, h, Math.min(w, h) / 2);
    ctx.fill();
  };
  switch (shape) {
    case "sword":
      ctx.beginPath();
      ctx.moveTo(-34, -7);
      ctx.lineTo(52, -6);
      ctx.lineTo(72, 0);
      ctx.lineTo(52, 6);
      ctx.lineTo(-34, 7);
      ctx.closePath();
      I();
      hi(-28, -4, 74, 3);
      roundRectPath(ctx, -43, -18, 10, 36, 4);
      I();
      roundRectPath(ctx, -68, -4.5, 27, 9, 4);
      I();
      break;
    case "greatsword":
      ctx.beginPath();
      ctx.moveTo(-30, -13);
      ctx.lineTo(46, -15);
      ctx.lineTo(76, 0);
      ctx.lineTo(46, 15);
      ctx.lineTo(-30, 13);
      ctx.closePath();
      I();
      hi(-24, -8, 66, 4);
      roundRectPath(ctx, -41, -25, 12, 50, 5);
      I();
      roundRectPath(ctx, -74, -5.5, 35, 11, 5);
      I();
      break;
    case "bow":
      ctx.beginPath();
      ctx.moveTo(-62, 24);
      ctx.quadraticCurveTo(0, -56, 62, 24);
      ctx.quadraticCurveTo(0, -30, -62, 24);
      ctx.closePath();
      I();
      ctx.beginPath();
      ctx.moveTo(-60, 24);
      ctx.lineTo(60, 24);
      ctx.strokeStyle = edge;
      ctx.lineWidth = 2;
      ctx.stroke();
      break;
    case "staff":
      roundRectPath(ctx, -72, -4.5, 112, 9, 4);
      I();
      ctx.beginPath();
      ctx.arc(52, 0, 17, 0, TAU);
      I();
      ctx.beginPath();
      ctx.arc(52, 0, 7, 0, TAU);
      ink(ctx, shine, 2, edge);
      break;
    case "shield":
      ctx.beginPath();
      ctx.moveTo(-36, -30);
      ctx.quadraticCurveTo(0, -42, 36, -30);
      ctx.quadraticCurveTo(40, 12, 0, 38);
      ctx.quadraticCurveTo(-40, 12, -36, -30);
      ctx.closePath();
      I();
      hi(-24, -26, 22, 5);
      ctx.beginPath();
      ctx.arc(0, -4, 10, 0, TAU);
      I();
      break;
    case "head":
      ctx.beginPath();
      ctx.moveTo(-38, 20);
      ctx.quadraticCurveTo(-42, -38, 0, -38);
      ctx.quadraticCurveTo(42, -38, 38, 20);
      ctx.lineTo(14, 20);
      ctx.lineTo(10, 0);
      ctx.lineTo(-10, 0);
      ctx.lineTo(-14, 20);
      ctx.closePath();
      I();
      hi(-24, -28, 22, 5);
      roundRectPath(ctx, -4.5, -50, 9, 16, 3);
      I();
      break;
    case "armor":
      ctx.beginPath();
      ctx.moveTo(-42, -28);
      ctx.lineTo(-16, -36);
      ctx.quadraticCurveTo(0, -22, 16, -36);
      ctx.lineTo(42, -28);
      ctx.lineTo(33, -6);
      ctx.lineTo(31, 34);
      ctx.quadraticCurveTo(0, 42, -31, 34);
      ctx.lineTo(-33, -6);
      ctx.closePath();
      I();
      hi(-22, -14, 5, 30);
      break;
    case "pants":
      ctx.beginPath();
      ctx.moveTo(-32, -28);
      ctx.lineTo(32, -28);
      ctx.lineTo(35, 36);
      ctx.lineTo(8, 36);
      ctx.lineTo(0, -2);
      ctx.lineTo(-8, 36);
      ctx.lineTo(-35, 36);
      ctx.closePath();
      I();
      roundRectPath(ctx, -35, -38, 70, 12, 5);
      I();
      break;
    case "gloves":
      roundRectPath(ctx, -42, -15, 40, 30, 8);
      I();
      roundRectPath(ctx, -8, -21, 48, 42, 15);
      I();
      roundRectPath(ctx, 4, -36, 17, 22, 8);
      I();
      hi(0, -12, 28, 4);
      break;
    case "boots":
      ctx.beginPath();
      ctx.moveTo(-26, -34);
      ctx.lineTo(6, -34);
      ctx.lineTo(8, 4);
      ctx.quadraticCurveTo(44, 6, 44, 32);
      ctx.lineTo(-26, 32);
      ctx.closePath();
      I();
      roundRectPath(ctx, -31, -42, 42, 12, 5);
      I();
      break;
    default:
      // viên đá cường hoá: lục giác có mặt cắt
      ctx.beginPath();
      ctx.moveTo(0, -38);
      ctx.lineTo(32, -17);
      ctx.lineTo(32, 17);
      ctx.lineTo(0, 38);
      ctx.lineTo(-32, 17);
      ctx.lineTo(-32, -17);
      ctx.closePath();
      I();
      ctx.beginPath();
      ctx.moveTo(0, -38);
      ctx.lineTo(0, 38);
      ctx.moveTo(-32, -17);
      ctx.lineTo(0, 0);
      ctx.lineTo(32, -17);
      ctx.strokeStyle = alpha(edge, 0.5);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = alpha(shine, 0.7);
      ctx.beginPath();
      ctx.moveTo(-24, -14);
      ctx.lineTo(-4, -28);
      ctx.lineTo(-4, -4);
      ctx.closePath();
      ctx.fill();
  }
}

export const create: MiniFactory = (env) => new ForgeGame(env);
